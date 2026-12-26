/*
 * Brücke, Paket 1 nach 2.18 (W33 samt Tipps, W40): Bilanz des Abends im Lobby-Block und das Herz des Abends. Die
 * Beispiele nachricht-state-lobby.json (vier Plätze, drei Partien) und nachricht-state-lobby-abend.json (drei
 * Menschen, eine KI, drei Partien in zwei Spielen mit Tipps und Herzen) entstehen hier aus echten Zählungen.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../src/game/types';

const hostCommit = vi.hoisted(() => vi.fn());
const scr = vi.hoisted(() => ({ now: 'lobby' }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '' }) }));

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

const DIR = new URL('../fixtures/bridge/', import.meta.url);
const load = (f: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
type Lobby = import('../../src/native/bridge').BridgeLobby;
const lobbyOf = (f: string): Lobby => (load(f).state as { lobby: Lobby }).lobby;
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

let br: typeof import('../../src/native/bridge');
let posted: Record<string, unknown>[];

beforeEach(async () => {
  scr.now = 'lobby';
  posted = [];
  hostCommit.mockReset();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  App.role = null;
  App.view = null;
  H.st = null;
  H.live = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Tisch wie im Beispiel nachricht-state-lobby.json mit drei Partien des Abends */
async function evening(): Promise<State> {
  const { newState, mkPlayer, countGame } = await import('../../src/game/state');
  const st = newState('h', 'Tina');
  st.game = 'shithead';
  Object.assign(st.rules, { fill: true, seats: 4 });
  st.players = lobbyOf('nachricht-state-lobby.json').seats.map((s) => mkPlayer(s.id, s.name, 3, s.bot));
  st.evening!.since = 1765289000000;
  countGame(st, 'shithead', 'g', ['b-00000000002a']);
  countGame(st, 'shithead', 'h', ['g']);
  countGame(st, 'durak', 'b-00000000002b', ['h']);
  return st;
}

async function show(st: State, me: string): Promise<Lobby['evening'] | undefined> {
  const { App } = await import('../../src/ui/app');
  const { viewFor } = await import('../../src/game/view');
  App.role = me === st.host ? 'host' : 'guest';
  App.me = me;
  App.view = viewFor(st, me);
  return br.bridgeState().lobby?.evening;
}

/**
 * Abend des Beispiels nachricht-state-lobby-abend.json: Mia übernimmt Kalles KI-Platz vor der ersten Partie, dann zwei
 * Partien Shithead und eine Durak mit Tipps der Fertigen, dazu drei Herzen.
 */
async function party(): Promise<State> {
  const { newState, mkPlayer, countGame } = await import('../../src/game/state');
  const { takeSeat } = await import('../../src/game/seats');
  const { shSettleBets } = await import('../../src/game/bets');
  const { act } = await import('../../src/game/actions');
  const st = newState('h', 'Tina');
  Object.assign(st.rules, { fill: true, seats: 4 });
  st.players = lobbyOf('nachricht-state-lobby.json').seats.map((s) => mkPlayer(s.id, s.name, 3, s.bot));
  st.evening!.since = 1765289000000;
  takeSeat(st, 'b-00000000002a', 'Mia');
  const game = (g: 'shithead' | 'durak', win: string, last: string, bets: Record<string, [string, number]>) => {
    st.game = g;
    const part = { finished: [], P: {}, bets: {} as Record<string, unknown> };
    Object.entries(bets).forEach(([p, [on, q]], n) => (part.bets[p] = { on, q, n }));
    if (g === 'shithead') st.sh = part as never;
    else st.dk = part as never;
    countGame(st, g, win, [last]);
    shSettleBets(st, last);
  };
  game('shithead', 'g', 'b-00000000002b', { h: ['b-00000000002b', 2] });
  game('shithead', 'b-00000000002a', 'h', { g: ['h', 1], 'b-00000000002a': ['b-00000000002b', 2] });
  game('durak', 'h', 'g', { 'b-00000000002a': ['g', 1] });
  st.sh = null;
  st.dk = null;
  st.game = 'durak';
  expect(act(st, 'h', { type: 'heart', to: 'b-00000000002a' })).toBeNull();
  expect(act(st, 'g', { type: 'heart', to: 'b-00000000002a' })).toBeNull();
  expect(act(st, 'b-00000000002a', { type: 'heart', to: 'g' })).toBeNull();
  return st;
}

describe('Abend im Lobby-Block', () => {
  it('passt zum Beispiel nachricht-state-lobby.json', async () => {
    expect(await show(await evening(), 'h')).toEqual(lobbyOf('nachricht-state-lobby.json').evening);
  });

  it('passt zum Beispiel mit drei Menschen, einer KI, Tipps und Herzen', async () => {
    const st = await party();
    const want = load('nachricht-state-lobby-abend.json');
    const ev = await show(st, 'b-00000000002a');
    expect(ev).toEqual((want.state as { lobby: Lobby }).lobby.evening);
    expect(ev?.myHeart).toBe('g');
    expect(ev?.rows.map((r) => [r.name, r.bot, r.played, r.bets, r.betHits, r.betPts, r.hearts])).toEqual([
      ['Tina', false, 3, 1, 1, 2, 0],
      ['Ben', false, 3, 1, 1, 1, 1],
      ['Mia', false, 3, 2, 1, 1, 2],
      ['Uschi', true, 3, 0, 0, 0, 0],
    ]);
    expect(Object.keys(want.state as object).sort()).toEqual(Object.keys(br.bridgeState()).sort());
    // Sitzplätze des Beispiels passen zum Tisch
    expect((want.state as { lobby: Lobby }).lobby.seats.map((s) => [s.id, s.name, s.bot])).toEqual(
      st.players.map((p) => [p.id, p.name, !!p.bot]),
    );
  });

  it('ohne Abend in der Ansicht (alter Gastgeber) oder krumm: leer, wer sitzt, steht mit null da', async () => {
    const st = await evening();
    delete st.evening;
    const ev = await show(st, 'g');
    expect(ev).toMatchObject({ since: 0, games: 0 });
    expect(ev).not.toHaveProperty('myHeart');
    expect(ev?.rows.map((r) => [r.id, r.me, r.played, r.hearts])).toEqual([
      ['h', false, 0, 0],
      ['g', true, 0, 0],
      ['b-00000000002a', false, 0, 0],
      ['b-00000000002b', false, 0, 0],
    ]);
    (st as { evening?: unknown }).evening = { since: 1, games: 2, rows: 'kaputt' };
    expect((await show(st, 'g'))?.games).toBe(0);
  });

  it('fehlt außerhalb der Lobby wie der ganze Block', async () => {
    const st = await evening();
    scr.now = 'game';
    await show(st, 'h');
    expect(br.bridgeState()).not.toHaveProperty('lobby');
  });
});

describe('Befehl heart (W40)', () => {
  /** Tina ist Gastgeberin, hostCommit zeigt die Ansicht wie applyView */
  async function live(): Promise<State> {
    const { App, watch } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { viewFor } = await import('../../src/game/view');
    const st = await evening();
    App.role = 'host';
    App.me = 'h';
    H.st = st;
    H.live = true;
    hostCommit.mockImplementation(() => {
      App.view = viewFor(st, 'h');
      watch.fn?.();
    });
    vi.stubGlobal('document', { querySelectorAll: () => [] });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    br.initBridge();
    hostCommit();
    await flush();
    posted = [];
    return st;
  }
  const errors = () => posted.filter((m) => m.e === 'error');

  it('jedes Beispiel kommt unverändert durch asCommand, kaputte bleiben liegen', () => {
    for (const f of ['befehl-heart.json', 'befehl-heart-zurueck.json'])
      expect(br.asCommand(load(f)), f).toEqual(load(f));
    expect(br.asCommand({ t: 'heart' })).toBeNull();
    expect(br.asCommand({ t: 'heart', to: 3 })).toBeNull();
  });

  it('vergeben, zurücknehmen und die Ablehnung als error', async () => {
    await live();
    br.frame.send(load('befehl-heart.json'));
    await flush();
    expect(errors()).toEqual([]);
    let ev = br.bridgeState().lobby?.evening;
    expect(ev?.myHeart).toBe('g');
    expect(ev?.rows.find((r) => r.id === 'g')?.hearts).toBe(1);
    br.frame.send(load('befehl-heart-zurueck.json'));
    await flush();
    ev = br.bridgeState().lobby?.evening;
    expect(ev).not.toHaveProperty('myHeart');
    expect(ev?.rows.every((r) => r.hearts === 0)).toBe(true);
    br.frame.send({ t: 'heart', to: 'b-00000000002a' });
    await vi.waitFor(() => expect(errors()).toHaveLength(1));
    expect(errors()[0]).toEqual(load('nachricht-error-heart.json'));
  });
});

describe('Ansicht bleibt klein', () => {
  it('16 Zeilen mit allen Spielen, Tipps und Herzen passen locker unter die Grenze', async () => {
    const { newState, addPlayer, removePlayer, countGame } = await import('../../src/game/state');
    const { viewFor, fitView, VIEW_MAX_BYTES } = await import('../../src/game/view');
    const { countEveningBet, setHeart } = await import('../../src/game/evening');
    const { GAMES } = await import('../../src/game/games');
    const host = 'h-0000000000ff';
    const st = newState(host, 'Sechzehn Zeichen');
    st.rules.seats = 8;
    for (let i = 0; i < 24; i++) {
      const id = `p-${String(i).padStart(12, '0')}`;
      expect(addPlayer(st, id, `Gast mit Namen${String(i).padStart(2, '0')}`)).toBeNull();
      for (const g of GAMES) {
        countGame(st, g, id, [id]);
        st.game = g;
        countEveningBet(st, id, true, 999);
      }
      // Nicht jedes Spiel hat acht Plätze (Rommé sechs)
      st.game = 'schnautz';
      expect(setHeart(st, st.players[0], id)).toBeNull();
      if (i < 17) removePlayer(st, id);
    }
    // Volle Runde: auch die sieben Gäste vergeben ihre Herzen
    st.players.slice(1).forEach((p, i, all) => expect(setHeart(st, p, all[(i + 1) % all.length].id)).toBeNull());
    const bytes = new TextEncoder().encode(JSON.stringify(st.evening)).length;
    expect(st.evening?.rows).toHaveLength(16);
    expect(Object.keys(st.evening?.hearts ?? {})).toHaveLength(8);
    // Sieben Spiele seit 2.35, die ganze Lobby misst view.test.ts
    expect(bytes).toBeLessThan(VIEW_MAX_BYTES / 3);
    expect(new TextEncoder().encode(JSON.stringify(fitView(viewFor(st, host)))).length).toBeLessThan(VIEW_MAX_BYTES);
  });
});
