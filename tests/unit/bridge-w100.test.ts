/*
 * Brücke zu „Bereit oder raus“ (W100): Konto am eigenen Platz, wer kein Konto dabei hat, die Uhr in Lobby und Partie,
 * canStake und leave ohne Rückfrage. Die Beispiele befehl-canstake*.json, befehl-leave-stake.json und
 * nachricht-state-*-uhr.json entstehen hier (neu schreiben mit BRIDGE_FIXTURES=1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, State } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'lobby' }));
const leaveTable = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), leaveTable }));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
// Wie die echte Fassung, nur ohne DOM: Die Brücke hört jede Ablehnung über watch.rej
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  toast: vi.fn(),
  showReject: async (r: { e: string }, act?: string) =>
    (await import('../../src/ui/app')).watch.rej?.(r.e, act ?? null, 'Text'),
}));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '', hidden: true }) }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), unlockAudio: vi.fn() }));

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
/** Beispiel schreiben (BRIDGE_FIXTURES=1) oder lesen, der Stand muss derselbe sein */
function example(f: string, is: unknown): void {
  const url = new URL(f, DIR);
  if (process.env.BRIDGE_FIXTURES) writeFileSync(url, `${JSON.stringify(is, null, 2)}\n`);
  expect(JSON.parse(readFileSync(url, 'utf8')), f).toEqual(JSON.parse(JSON.stringify(is)));
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;

let br: typeof import('../../src/native/bridge');
let posted: Record<string, unknown>[];
const errors = () => posted.filter((m) => m.e === 'error');

beforeEach(async () => {
  scr.now = 'lobby';
  posted = [];
  leaveTable.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: 1_798_000_000_000 });
  br = await import('../../src/native/bridge');
  // syncNext zählt im Dokument mit
  vi.stubGlobal('document', { querySelectorAll: () => [] });
});
afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  Object.assign(App, { role: null, view: null, code: '', me: '', noStake: '', coins: false });
  Object.assign(H, { st: null, live: false, coins: new Set() });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Offener Tisch mit Einsatz: Gastgeberin Tina, Ben und Kim. `see` zeigt den Stand auf diesem Gerät */
async function table(me = 'h') {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState, addPlayer } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  const { syncNext } = await import('../../src/ui/nextround');
  const { act } = await import('../../src/game/actions');
  const st: State = newState('h', 'Tina');
  st.evening!.since = 1_797_990_000_000;
  addPlayer(st, 'g', 'Ben');
  addPlayer(st, 'k', 'Kim');
  Object.assign(st.rules, { open: true, stake: 400, fill: false });
  st.players.forEach((p, i) => i < 2 && (p.acc = ACC(i)));
  st.game = 'schnautz';
  Object.assign(App, { role: me === 'h' ? 'host' : 'guest', me, code: 'ABCDE', net: 'online' });
  H.st = me === 'h' ? st : null;
  const see = async (call?: { ms: number; wait: string[] }): Promise<void> => {
    App.view = { ...viewFor(st, me), ...(call ? { call } : {}) };
    syncNext(App.view);
    (await import('../../src/ui/app')).watch.fn?.();
    await flush();
  };
  const state = () => ({ e: 'state', state: { ...br.bridgeState(), name: '', version: 'x' } });
  await see();
  return { st, App, H, act, see, state };
}

describe('Stand', () => {
  it('Lobby beim Gastgeber: eigenes Konto, Kim ohne Konto, die Uhr zählt herunter', async () => {
    const { see, state, H } = await table();
    expect(br.bridgeState().lobby).not.toHaveProperty('call');
    await see({ ms: 18_400, wait: ['g', 'k'] });
    const seats = br.bridgeState().lobby!.seats;
    expect(seats.map((s) => [s.acc, s.coins])).toEqual([
      [true, undefined],
      [undefined, undefined],
      [undefined, false],
    ]);
    expect(br.bridgeState().lobby!.call).toEqual({ who: 'guests', secs: 19, wait: ['g', 'k'] });
    example('nachricht-state-lobby-uhr.json', state());
    vi.setSystemTime(Date.now() + 5000);
    expect(br.bridgeState().lobby!.call!.secs).toBe(14);
    // Kims Gerät hat ein Konto, es steht nur noch nicht am Platz
    H.coins.add('k');
    expect(br.bridgeState().lobby!.seats[2]).not.toHaveProperty('coins');
  });

  it('Gast nach der Partie: Der Gastgeber fehlt, fremde Konten bleiben unerwähnt', async () => {
    const { st, see, state } = await table('g');
    // Wer kein Konto dabei hat, sagt nur der Gastgeber
    expect(br.bridgeState().lobby!.seats.some((x) => 'coins' in x)).toBe(false);
    scr.now = 'game';
    st.phase = 'over';
    st.winner = 'g';
    st.players[1].ready = true;
    await see({ ms: 30_000, wait: ['h'] });
    const p = br.bridgeState().party!;
    expect(p.call).toEqual({ who: 'host', secs: 30, wait: ['h'] });
    expect(p.seats.map((s) => [s.acc, s.coins])).toEqual([
      [undefined, undefined],
      [true, undefined],
      [undefined, undefined],
    ]);
    example('nachricht-state-over-uhr.json', state());
    await see({ ms: 0, wait: [] });
    expect(br.bridgeState().party!.call).toEqual({ who: 'start', secs: 0, wait: [] });
  });

  it('Am Knopf steht die Frist in jeder Fassung, auch neben der Revanche und beim Annehmen', async () => {
    const { App, st, see } = await table('g');
    const { peekHTML, renderSheet } = await import('../../src/ui/render/result');
    Object.assign(st, { phase: 'over', winner: 'h', games: 1, reign: { schnautz: { win: 'h' } } });
    const SHEET = { icon: '', title: '', rows: [], bets: '', next: 'game' } as never;
    const ready = () => {
      const h = renderSheet(App.view!, SHEET);
      return /<button[^>]*data-act="ready".*?<\/button>/.exec(h)![0].split('class="bshort"');
    };
    const cd = '<b class="callcd">20</b>';
    const call = { ms: 20_000, wait: ['g'] };
    await see(call);
    expect(ready()).toEqual([expect.stringContaining(cd)]);
    expect(peekHTML(App.view!, App.view!.players[1])).toContain(cd);
    // Fordern darf, wer verloren hat: lang und kurz
    st.rematch = { game: 1, can: ['g'], by: null };
    await see(call);
    expect(ready()).toEqual([expect.stringContaining(cd), expect.stringContaining(cd)]);
    // Ben ist der Herausgeforderte
    st.rematch = { game: 1, can: ['h'], by: 'h' };
    st.rematchDuel = { by: 'h', vs: 'g', game: 2, n: 1 };
    await see(call);
    expect(ready()).toEqual([expect.stringMatching(new RegExp(`Revanche annehmen.*${cd}`))]);
    // Gastgeber mit Frist und Revanche: „Zur Lobby“ macht Platz (360 px), sonst steht es da
    const lobby = () => renderSheet(App.view!, SHEET).includes('data-act="lobbynow"');
    Object.assign(App, { role: 'host', me: 'g' });
    st.rematchDuel = null;
    st.rematch = { game: 1, can: ['g'], by: null };
    await see(call);
    expect(lobby()).toBe(false);
    await see();
    expect(lobby()).toBe(true);
    st.rematch = null;
    await see(call);
    expect(lobby()).toBe(true);
    App.role = 'guest';
    // Läuft die Uhr gegen jemand anderen, steht nichts am Knopf
    await see({ ms: 20_000, wait: ['k'] });
    expect(ready().join()).not.toContain('callcd');
  });

  it('allein mit KIs lässt sich um Coins nicht starten', async () => {
    const { st, see } = await table();
    st.players[1].bot = st.players[2].bot = true;
    await see();
    expect(br.bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'seat.tooFew' });
    delete st.players[1].bot;
    await see();
    expect(br.bridgeState().lobby).toMatchObject({ canStart: true, startWhy: '' });
  });
});

describe('Befehle', () => {
  it('kommen durch asCommand, Unbekanntes fällt weg', () => {
    for (const [f, c] of [
      ['befehl-canstake.json', { t: 'canStake', why: 'stake.low' }],
      ['befehl-canstake-frei.json', { t: 'canStake', why: '' }],
      ['befehl-leave-stake.json', { t: 'leave', why: 'stake' }],
    ] as const) {
      example(f, c);
      expect(br.asCommand(c), f).toEqual(c);
    }
    expect(br.asCommand({ t: 'canStake', why: 'seat.kicked' })).toBeNull();
    expect(br.asCommand({ t: 'canStake' })).toBeNull();
    expect(br.asCommand({ t: 'leave', why: 'x' })).toEqual({ t: 'leave' });
  });

  it('leave mit why geht ohne Frage, ohne why fragt es wie bisher', async () => {
    await table();
    br.initBridge();
    br.frame.send({ t: 'leave' });
    expect(posted.at(-1)).toMatchObject({ e: 'ask', op: 'leave' });
    expect(leaveTable).not.toHaveBeenCalled();
    br.frame.send({ t: 'leave', why: 'stake' });
    expect(leaveTable).toHaveBeenCalledExactlyOnceWith();
  });

  it('account sagt dem hello, dass es ein Konto gibt', async () => {
    const { App } = await table();
    br.initBridge();
    br.frame.send({ t: 'account', id: ACC(0) });
    expect(App.coins).toBe(true);
    br.frame.send({ t: 'account', id: null });
    expect(App.coins).toBe(false);
  });
});

describe('canStake', () => {
  const low = { t: 'canStake', why: 'stake.low' };
  const sets: Action[] = [
    { type: 'ready' },
    { type: 'start' },
    { type: 'force' },
    { type: 'restart' },
    { type: 'rematch' },
  ];

  it('zwischen zwei Partien wird man nicht bereit, der Grund kommt als error, danach geht es ohne Neuladen', async () => {
    const { st, see } = await table();
    br.initBridge();
    br.frame.send(low);
    for (const phase of ['lobby', 'over'] as const) {
      st.phase = phase;
      await see();
      for (const a of sets) {
        posted = [];
        br.frame.send({ t: 'act', a });
        await flush();
        expect(errors(), `${phase} ${a.type}`).toMatchObject([{ op: 'act', code: 'stake.low' }]);
      }
      expect(st.players[0].ready).toBe(false);
    }
    // Die Auszahlung kommt erst nach dem Ergebnis
    br.frame.send({ t: 'canStake', why: '' });
    posted = [];
    br.frame.send({ t: 'act', a: { type: 'ready' } });
    await flush();
    expect(errors()).toEqual([]);
    expect(st.players[0].ready).toBe(true);
  });

  it('auch der Knopf am Ergebnisblatt meldet den Grund an die App', async () => {
    const { st, see } = await table();
    const { doAct } = await import('../../src/net/dispatch');
    br.initBridge();
    st.phase = 'over';
    await see();
    br.frame.send(low);
    posted = [];
    doAct({ type: 'ready' });
    await flush();
    expect(errors()).toMatchObject([{ op: 'act', code: 'stake.low' }]);
    expect(st.players[0].ready).toBe(false);
  });

  it('am Rundenende gilt es nicht, wer weiterspielt, hat schon gesetzt', async () => {
    const { st, see } = await table();
    br.initBridge();
    st.phase = 'end';
    await see();
    br.frame.send(low);
    posted = [];
    br.frame.send({ t: 'act', a: { type: 'ready' } });
    await flush();
    expect(errors()).toEqual([]);
    expect(st.players[0].ready).toBe(true);
  });

  it('nimmt ein „Bereit“ zurück, aber nur zwischen zwei Partien', async () => {
    const { st, see } = await table();
    br.initBridge();
    for (const phase of ['play', 'end', 'lobby', 'over'] as const) {
      st.phase = phase;
      st.players[0].ready = true;
      br.frame.send({ t: 'canStake', why: '' });
      await see();
      vi.setSystemTime(Date.now() + 10_000);
      br.frame.send(low);
      await see();
      expect(st.players[0].ready, phase).toBe(phase === 'play' || phase === 'end');
    }
  });

  it('ohne Einsatz ist es egal', async () => {
    const { st, see } = await table();
    br.initBridge();
    delete st.rules.stake;
    await see();
    br.frame.send(low);
    br.frame.send({ t: 'act', a: { type: 'ready' } });
    await flush();
    expect(st.players[0].ready).toBe(true);
    await see();
    expect(st.players[0].ready).toBe(true);
  });
});

it('Eine späte Absage aus der Uhr (stake.dir) kommt an, andere Ablehnungen ohne Zug der App nicht', async () => {
  await table();
  br.initBridge();
  const { watch } = await import('../../src/ui/app');
  posted = [];
  watch.rej?.('stake.dir', 'start', 'Text');
  watch.rej?.('any.running', 'start', 'Text');
  expect(errors()).toMatchObject([{ op: 'act', code: 'stake.dir' }]);
});
