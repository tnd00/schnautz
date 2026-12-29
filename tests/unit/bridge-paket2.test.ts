/*
 * Brücke, Paket 2 (2.19): Chat melden und `dev` (W34), Blockierte mit Namen (W18), Brückenversion (W35), cue (W10),
 * Rahmen offen (W11), Ergebnis der Partie (W36). Die Beispiele in tests/fixtures/bridge entstehen hier.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State, View } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'game' }));
const cue = vi.hoisted(() => ({ fn: null as ((c: { level: string; kind: string }) => void) | null }));
const report = vi.hoisted(() => vi.fn(async () => true));
const notifyAppReady = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/directory', async (orig) => ({ ...(await orig<object>()), report }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  toast: vi.fn(),
  onCue: (fn: typeof cue.fn) => ((cue.fn = fn), () => {}),
}));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '', hidden: true }) }));
vi.mock('@capgo/capacitor-updater', () => ({ CapacitorUpdater: { notifyAppReady } }));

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
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

let br: typeof import('../../src/native/bridge');
let posted: Record<string, unknown>[];
const events = (e: string) => posted.filter((m) => m.e === e);

beforeEach(async () => {
  scr.now = 'game';
  posted = [];
  cue.fn = null;
  report.mockClear();
  notifyAppReady.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  Object.assign(App, { role: null, view: null, code: '', zerHide: '' });
  H.st = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Befehle', () => {
  it('jedes neue Beispiel kommt unverändert durch asCommand', () => {
    for (const f of ['befehl-frame-offen.json', 'befehl-frame-zu.json', 'befehl-report-chat.json'])
      expect(br.asCommand(load(f)), f).toEqual(load(f));
  });

  it('lässt kaputte liegen', () => {
    expect(br.asCommand({ t: 'frame' })).toBeNull();
    expect(br.asCommand({ t: 'frame', open: 1 })).toBeNull();
    expect(br.asCommand({ t: 'report', code: 'ABCDE', name: 'X', grund: 'spam', kind: 'chat' })).toBeNull();
    // Eine unbekannte Art fällt weg, die Meldung bleibt
    expect(br.asCommand({ t: 'report', code: 'ABCDE', name: 'X', grund: 'spam', kind: 'tisch', text: 'x' })).toEqual({
      t: 'report',
      code: 'ABCDE',
      name: 'X',
      grund: 'spam',
    });
    expect(br.asCommand({ t: 'block', dh: 'cd'.repeat(8), name: 3 })).toEqual({ t: 'block', dh: 'cd'.repeat(8) });
  });
});

describe('W11 Rahmen offen', () => {
  it('frame schaltet die Pause am Tisch', async () => {
    const { frameOpen } = await import('../../src/ui/frame-pause');
    br.frame.send(load('befehl-frame-offen.json'));
    expect(frameOpen()).toBe(true);
    br.frame.send(load('befehl-frame-zu.json'));
    expect(frameOpen()).toBe(false);
  });
});

describe('W34 Chat melden, W18 Blockierte mit Namen', () => {
  it('report mit kind chat gibt die Nachricht als fünftes Argument mit', () => {
    br.frame.send(load('befehl-report-chat.json'));
    expect(report).toHaveBeenCalledWith('ABCDE', 'Rüpel', 'verhalten', 'ab'.repeat(8), 'Wer verliert, holt die Pizza.');
  });

  it('block merkt den Namen aus dem Befehl, sonst den am Tisch', async () => {
    const { App } = await import('../../src/ui/app');
    const { newState, mkPlayer } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    const st = newState('h', 'Tina');
    st.players.push({ ...mkPlayer('g', 'Ben', 3), dh: 'ab'.repeat(8) });
    App.view = viewFor(st, 'h');
    br.frame.send({ t: 'block', dh: 'ab'.repeat(8) });
    br.frame.send({ t: 'block', dh: 'cd'.repeat(8), name: 'Rüpel' });
    br.frame.send({ t: 'block', dh: 'ef'.repeat(8) });
    expect(br.bridgeState().blocked).toEqual([
      { dh: 'ab'.repeat(8), name: 'Ben' },
      { dh: 'cd'.repeat(8), name: 'Rüpel' },
      { dh: 'ef'.repeat(8), name: '' },
    ]);
    const want = (load('nachricht-state.json').state as { blocked: unknown[] }).blocked;
    expect(want).toEqual([{ dh: 'cd'.repeat(8), name: 'Rüpel' }]);
  });
});

describe('W34 dev an Chatzeilen', () => {
  it('nur der Mensch, der die Zeile schrieb: leer bei KI-Zeilen und nach Übernahme des Platzes', async () => {
    const { App } = await import('../../src/ui/app');
    const { newState, addPlayer } = await import('../../src/game/state');
    const { act } = await import('../../src/game/actions');
    const { quitPlayer } = await import('../../src/game/flow');
    const { takeSeat } = await import('../../src/game/seats');
    const { viewFor } = await import('../../src/game/view');
    const st = newState('h', 'Tina');
    addPlayer(st, 'g', 'Ben');
    addPlayer(st, 'k', 'Kim');
    Object.assign(st.players[1], { dh: 'ab'.repeat(8) });
    Object.assign(st.players[2], { dh: 'cd'.repeat(8) });
    expect(act(st, 'h', { type: 'start' })).toBeNull();
    act(st, 'g', { type: 'chat', text: 'Ben vorher' });
    act(st, 'k', { type: 'chat', text: 'Kim vorher' });
    // Ben geht, die KI spielt unter seinem Namen weiter, sein dh bleibt am Platz
    quitPlayer(st, 'g');
    act(st, 'g', { type: 'chat', text: 'KI auf Bens Platz', bot: true });
    // Kim geht, Lea übernimmt den Platz
    quitPlayer(st, 'k');
    takeSeat(st, 'k', 'Lea');
    act(st, 'k', { type: 'chat', text: 'Lea' });
    st.phase = 'lobby';
    scr.now = 'lobby';
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', view: viewFor(st, 'h') });
    const chat = br.bridgeState().lobby!.chat.map((c) => [c.text, c.dev]);
    expect(chat).toEqual([
      ['Ben vorher', 'ab'.repeat(8)],
      ['Kim vorher', ''],
      ['KI auf Bens Platz', ''],
      ['Lea', ''],
    ]);
  });
});

describe('W35 Brückenversion', () => {
  it('ready trägt die Zahl wie im Beispiel', () => {
    br.initBridge();
    expect(posted[0]).toMatchObject({ e: 'ready', bridge: 5 });
    expect(load('nachricht-ready.json').bridge).toBe(br.BRIDGE_VERSION);
  });

  it('passt ohne schnautzNative, ohne Liste und mit der eigenen Zahl', () => {
    expect(br.bridgeFits()).toBe(true);
    vi.stubGlobal('schnautzNative', {});
    expect(br.bridgeFits()).toBe(true);
    vi.stubGlobal('schnautzNative', { bridge: [1, br.BRIDGE_VERSION] });
    expect(br.bridgeFits()).toBe(true);
    expect(posted).toEqual([]);
  });

  it('meldet bridge.mismatch, wenn die App die Zahl nicht kennt', () => {
    vi.stubGlobal('schnautzNative', { bridge: [1] });
    expect(br.bridgeFits()).toBe(false);
    expect(posted).toEqual([load('nachricht-error-bridge.json')]);
    vi.stubGlobal('schnautzNative', { bridge: br.BRIDGE_VERSION });
    expect(br.bridgeFits()).toBe(false);
  });

  it('der Updater bestätigt Capgo nur, wenn es passt', async () => {
    const u = await import('../../src/native/updater');
    u.ready();
    await flush();
    expect(notifyAppReady).toHaveBeenCalledTimes(1);
    vi.stubGlobal('schnautzNative', { bridge: [1] });
    u.ready();
    await flush();
    expect(notifyAppReady).toHaveBeenCalledTimes(1);
    expect(events('error')).toEqual([load('nachricht-error-bridge.json')]);
  });
});

describe('Frage 90 klemmt', () => {
  it('Die Wache läuft nur, wenn die App es ansagt, und meldet wie im Beispiel', async () => {
    const want = load('nachricht-klemmt.json');
    const wache = vi.fn((melde: (k: unknown) => void) => melde(want));
    vi.doMock('../../src/native/klemmt', () => ({ wache }));
    br.initBridge();
    vi.stubGlobal('schnautzNative', { klemmt: true });
    br.initBridge();
    // Das Stück lädt nach, unter Last dauert das länger als flush. Ohne Ansage wäre die erste Brücke vorher dran
    await vi.waitFor(() => expect(events('klemmt')).toEqual([want]), 10_000);
    expect(wache).toHaveBeenCalledTimes(1);
    vi.doUnmock('../../src/native/klemmt');
  });
});

describe('W10 cue', () => {
  it('jede Meldung am Tisch geht wie im Beispiel an Swift', () => {
    br.initBridge();
    const want = load('nachricht-cue.json');
    cue.fn?.({ level: want.level as string, kind: want.kind as string });
    expect(posted.at(-1)).toEqual(want);
  });
});

describe('W78 tisch', () => {
  it('ein an:false, während das Stück noch lädt, gilt', async () => {
    vi.stubGlobal('schnautzNative', { tisch: [1] });
    vi.stubGlobal('document', {
      querySelector: () => null,
      documentElement: { classList: { add: vi.fn(), toggle: vi.fn() } },
    });
    const { watch } = await import('../../src/ui/app');
    br.initBridge();
    const { send } = (globalThis as unknown as { schnautzFrame: { send: (x: unknown) => void } }).schnautzFrame;
    send({ t: 'tisch', an: true, v: 1 });
    send({ t: 'tisch', an: false });
    await import('../../src/native/tisch/index');
    await flush();
    expect(watch.scene).toBeUndefined();
    send({ t: 'tisch', an: true, v: 1 });
    expect(watch.scene).toBeTypeOf('function');
    send({ t: 'tisch', an: false });
  });

  it('W105: Die Chatzeile am Tisch trägt die Seltenheit eines Kurzspruchs, freie und getippte nicht, die Lobby nie', async () => {
    vi.stubGlobal('schnautzNative', { tisch: [1] });
    vi.stubGlobal('document', {
      querySelector: () => null,
      documentElement: { classList: { add: vi.fn(), toggle: vi.fn() } },
    });
    const { App } = await import('../../src/ui/app');
    const { act } = await import('../../src/game/actions');
    const { addPlayer, newState } = await import('../../src/game/state');
    const { viewFor } = await import('../../src/game/view');
    const st = newState('h', 'Tina');
    act(st, 'h', { type: 'game', game: 'durak' }, Math.random);
    addPlayer(st, 'g', 'Ben');
    const say = (text: string, ph?: string): void =>
      void st.log.push({ n: ++st.n, k: 'chat', p: 'g', name: 'Ben', text, ...(ph ? { ph } : {}) } as never);
    say('Alles nach Plan', 'plan');
    Object.assign(App, { me: 'h', role: 'host', code: 'ABCDE', view: viewFor(st, 'h') });
    scr.now = 'lobby';
    expect(br.bridgeState().lobby?.chat.map((c) => 'seltenheit' in c)).toEqual([false]);
    scr.now = 'game';
    expect(act(st, 'h', { type: 'start' }, Math.random)).toBeNull();
    say('Autsch', 'autsch');
    say('Hallo zusammen');
    say('x', 'gibtesnicht');
    App.view = viewFor(st, 'h');
    br.initBridge();
    const { send } = (globalThis as unknown as { schnautzFrame: { send: (x: unknown) => void } }).schnautzFrame;
    send({ t: 'tisch', an: true, v: 1 });
    const m = await import('../../src/native/tisch/index');
    await flush();
    m.flush();
    const text = (posted as unknown[]).filter((x): x is string => typeof x === 'string').at(-1)!;
    const { chat } = (JSON.parse(text) as { szene: { chat: { seltenheit?: string }[] } }).szene;
    expect(chat.slice(-4).map((c) => c.seltenheit)).toEqual(['selten', undefined, undefined, undefined]);
    send({ t: 'tisch', an: false });
  });
});

describe('W36 result', () => {
  /** Shithead zu viert wie im Beispiel nachricht-state-lobby.json: Ben fertig, dann Tina, die KI zuletzt */
  async function table(): Promise<State> {
    const { newState, mkPlayer } = await import('../../src/game/state');
    const seats = (
      load('nachricht-state-lobby.json').state as { lobby: { seats: { id: string; name: string; bot: boolean }[] } }
    ).lobby.seats;
    const st = newState('h', 'Tina');
    st.game = 'shithead';
    st.players = seats.map((s) => mkPlayer(s.id, s.name, 3, s.bot));
    Object.assign(st.evening!, { since: 1765289000000, games: 3 });
    const P = { hand: [], up: [], down: [] };
    st.sh = {
      deck: [],
      pile: [],
      burned: [],
      P: Object.fromEntries(seats.map((s) => [s.id, P])),
      finished: ['g', 'h', 'b-00000000002a'],
      shithead: 'b-00000000002b',
      bombs: { h: 1, g: 2 },
    };
    st.players.forEach((p, i) => (p.place = [2, 1, 3, 4][i]));
    // Auf dem dritten Platz saß ein Mensch, der mitten in der Partie ging
    Object.assign(st.players[2], { left: true, gone: true });
    return st;
  }

  /** Ansicht von `me` mit dem Verlauf bis `n`, nur so voll, wie resultOf sie liest, ohne `evening` wie in der Partie */
  const view = (st: State, phase: State['phase'], n: number, me = 'h'): View =>
    ({
      ...structuredClone({ ...st, evening: undefined }),
      phase,
      me,
      log: [{ k: 'shend', n }],
      eve: [st.evening!.since, st.evening!.games],
    }) as unknown as View;

  async function show(v: View): Promise<void> {
    const { App, watch } = await import('../../src/ui/app');
    App.view = v;
    watch.fn?.();
    await flush();
  }

  it('einmal je Partieende, beim Gastgeber wie im Beispiel', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const st = await table();
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
    H.st = st;
    br.initBridge();
    await show(view(st, 'play', 1));
    await show(view(st, 'over', 2));
    await show(view(st, 'over', 3));
    expect(events('result')).toEqual([load('nachricht-result.json')]);
    // Die nächste Partie endet wieder
    await show(view(st, 'play', 4));
    await show(view(st, 'over', 5));
    expect(events('result')).toHaveLength(2);
  });

  it('beim Gast nach Neuladen mitten in der Partie, aus seiner Sicht', async () => {
    const { App } = await import('../../src/ui/app');
    const st = await table();
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE' });
    br.initBridge();
    await show(view(st, 'play', 1, 'g'));
    await show(view(st, 'over', 2, 'g'));
    expect(events('result')).toEqual([{ ...load('nachricht-result.json'), place: 1, bombs: 2 }]);
  });

  it('W123: nur die eigenen Momente, wie im Beispiel', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { viewFor } = await import('../../src/game/view');
    const st = await table();
    const rk = (load('nachricht-result.json').ranking as { id: string; place: number }[]).map(
      (r) => [r.id, r.place, r.id.startsWith('b-') ? (r.place === 3 ? 3 : 2) : 0] as [string, number, number],
    );
    st.prev = {
      g: 'shithead',
      s: 1765289000000,
      m: 3,
      rk,
      b: { h: 1, g: 2 },
      mo: { h: { verbrannt: 2, bombe: 1, kein: 1 }, g: { bombe: 2 } },
    };
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
    H.st = st;
    br.initBridge();
    await show(view(st, 'play', 1));
    await show({ ...view(st, 'over', 2), prev: viewFor(st, 'h').prev });
    expect(events('result')).toEqual([load('nachricht-result-momente.json')]);
    expect(viewFor(st, 'g').prev?.mo).toEqual({ g: { bombe: 2 } });
  });

  it('wartet, bis die Zeremonie den Verlierer enthüllt hat', async () => {
    const { App, watch } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const st = await table();
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
    H.st = st;
    br.initBridge();
    await show(view(st, 'play', 1));
    App.zerHide = 'b-00000000002b';
    await show(view(st, 'over', 2));
    await show(view(st, 'over', 3));
    expect(events('result')).toEqual([]);
    App.zerHide = '';
    watch.fn?.();
    await flush();
    expect(events('result')).toEqual([load('nachricht-result.json')]);
  });

  it('wer vor der Enthüllung geht, meldet es noch, vor dem Stand ohne Tisch', async () => {
    const { App, watch } = await import('../../src/ui/app');
    const st = await table();
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE' });
    br.initBridge();
    await show(view(st, 'play', 1, 'g'));
    App.zerHide = 'b-00000000002b';
    await show(view(st, 'over', 2, 'g'));
    expect(events('result')).toEqual([]);
    posted = [];
    // Wie leaveDone (src/ui/events.ts): Oberfläche geräumt, der Code bleibt
    Object.assign(App, { zerHide: '', role: null, view: null });
    watch.fn?.();
    await flush();
    expect(posted.map((m) => m.e)).toEqual(['result', 'state']);
    expect(posted[0]).toEqual({ ...load('nachricht-result.json'), place: 1, bombs: 2 });
  });

  it('echte Partie je Spiel über act(): genau ein result, gleich resultOf', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { newState, addPlayer } = await import('../../src/game/state');
    const { act } = await import('../../src/game/actions');
    const { viewFor } = await import('../../src/game/view');
    const { resultOf } = await import('../../src/game/result');
    // Die Hilfen laden Pasch samt Oberfläche, die sich an window hängt
    const { PLAYABLE, playOut, rngF } = await import('./helpers');
    br.initBridge();
    for (const game of PLAYABLE) {
      posted = [];
      const rng = rngF(5);
      const st = newState('h', 'Tina');
      addPlayer(st, 'g', 'Ben');
      addPlayer(st, 'k', 'Kim');
      Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
      H.st = st;
      if (game !== 'schnautz') act(st, 'h', { type: 'game', game }, rng);
      await show(viewFor(st, 'h'));
      expect(act(st, 'h', { type: 'start' }, rng), game).toBeNull();
      await show(viewFor(st, 'h'));
      playOut(st, rng);
      await show(viewFor(st, 'h'));
      await show(viewFor(st, 'h'));
      expect(events('result'), game).toEqual([{ e: 'result', ...resultOf(viewFor(st, 'h'), 'ABCDE') }]);
      expect(events('result')[0], game).toMatchObject({ game, of: 3, n: 1, table: `ABCDE-${st.evening!.since}` });
    }
  });

  it('W37 Fall 12: Abbruch mit Einsatz meldet result mit abort genau einmal, beim Gastgeber und beim Gast', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { newState, addPlayer } = await import('../../src/game/state');
    const { act } = await import('../../src/game/actions');
    const { viewFor } = await import('../../src/game/view');
    const { begin } = await import('./helpers');
    br.initBridge();
    for (const me of ['h', 'g']) {
      const st = newState('h', 'Tina');
      addPlayer(st, 'g', 'Ben');
      addPlayer(st, 'k', 'Kim');
      Object.assign(st.rules, { open: true, stake: 100 });
      st.players.forEach((p) => (p.sl = 'a'.repeat(32)));
      Object.assign(st.evening!, { since: 1765289000000, games: 2, starts: 2 });
      // In der Lobby nach dem Abbruch sieht jedes Gerät nur die eigene Konto-Kennung (viewFor)
      st.players[0].acc = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
      st.game = 'shithead';
      posted = [];
      Object.assign(App, { role: me === 'h' ? 'host' : 'guest', me, code: 'ABCDE' });
      H.st = me === 'h' ? st : null;
      await show(viewFor(st, me));
      expect(begin(st)).toBeNull();
      await show(viewFor(st, me));
      expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
      await show(viewFor(st, me));
      await show(viewFor(st, me));
      if (me === 'h') expect(events('result')).toEqual([load('nachricht-result-abort.json')]);
      // Am Tisch mit Einsatz trägt die Wertung alle Konten, der Gast meldet dieselbe vollständige Liste
      else expect(events('result')).toEqual([{ ...load('nachricht-result-abort.json'), place: 1 }]);
    }
  });

  it('W37 Fall 12: Absturz, der Gast hat den Gastgeber blockiert und wartet ohne Ansicht, meldet den Abbruch trotzdem', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const { setMuted } = await import('../../src/ui/blocked');
    const { newState, addPlayer } = await import('../../src/game/state');
    const { begin } = await import('./helpers');
    const { viewFor } = await import('../../src/game/view');
    const { lobbyFromView } = await import('../../src/game/flow');
    br.initBridge();
    const st = newState('h', 'Tina');
    addPlayer(st, 'g', 'Ben');
    addPlayer(st, 'k', 'Kim');
    Object.assign(st.rules, { open: true, stake: 100 });
    st.players.forEach((p) => (p.sl = 'a'.repeat(32)));
    st.game = 'durak';
    Object.assign(App, { role: 'guest', me: 'k', code: 'FALL12' });
    H.st = null;
    await show(viewFor(st, 'k'));
    expect(begin(st)).toBeNull();
    const mid = viewFor(st, 'k');
    await show(mid);
    // Kim hat Tina blockiert: ihre Einträge (Chat, Emotes) bleiben stumm, ihr Abbruch nicht
    setMuted((_v, e) => 'p' in e && e.p === 'h');
    posted = [];
    // Tinas Tab ist zu: Kim sucht ohne Ansicht, dann baut Ben als Nachfolger die Lobby
    App.view = null;
    await show(null as unknown as View);
    const lobby = lobbyFromView(viewFor(st, 'g'), 'g');
    lobby.log.push({ k: 'emote', n: 9e6, p: 'g', e: 'party' } as never);
    await show(viewFor(lobby, 'k'));
    setMuted(() => false);
    const r = events('result');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ abort: true, game: 'durak', n: 1, table: `FALL12-${st.evening!.since}` });
    expect((r[0].ranking as unknown[]).at(-1)).toMatchObject({ id: 'h', left: true });
    // Nach der Lücke keine alten Emotes, der Wechsel des Gastgebers kommt
    expect(events('emote')).toEqual([]);
    expect(events('host')).toHaveLength(1);
  });

  it('nach Laden oder Beitritt am Partieende wird nichts nachgespielt', async () => {
    const { App } = await import('../../src/ui/app');
    const { H } = await import('../../src/net/host');
    const st = await table();
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
    H.st = st;
    App.view = view(st, 'over', 7);
    br.initBridge();
    await show(view(st, 'over', 8));
    expect(events('result')).toEqual([]);
  });
});
