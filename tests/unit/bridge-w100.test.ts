/*
 * Brücke zu „Bereit oder raus“ (W100): Konto am eigenen Platz, wer kein Konto dabei hat, die Uhr in Lobby und Partie,
 * canStake und leave ohne Rückfrage. Die Beispiele befehl-canstake*.json, befehl-leave-stake.json und
 * nachricht-state-*-uhr.json entstehen hier (neu schreiben mit BRIDGE_FIXTURES=1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action, State, View } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'lobby', liste: undefined as 'missing' | 'gone' | undefined }));
const leaveTable = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));
// Was das Verzeichnis dazu weiß, prüft directory.test.ts
vi.mock('../../src/net/directory', async (orig) => ({ ...(await orig<object>()), dirListing: () => scr.liste }));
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
const asks = () => posted.filter((m) => m.e === 'ask');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  // Jedes Mal neu, sonst liest leaveAsk die App des ersten Tests (vi.mock bleibt über resetModules hinweg)
  vi.doMock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), leaveTable }));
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
  st.players.forEach((p, i) => i < 2 && Object.assign(p, { acc: ACC(i), sl: String(i).repeat(32) }));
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
  it('W116: nennt beim Verbinden einen Gastgeber mit älterer Version, sonst nie', async () => {
    const { App } = await import('../../src/ui/app');
    const { G } = await import('../../src/net/guest');
    const alt = () => br.bridgeState().hostOld;
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', net: 'reconnecting' });
    scr.now = 'wait';
    expect(br.bridgeState()).not.toHaveProperty('hostOld');
    G.oldAt = Date.now();
    expect(alt()).toBe(true);
    example('nachricht-state-gastgeber-alt.json', {
      e: 'state',
      state: { ...br.bridgeState(), name: '', version: 'x' },
    });
    // Zurück auf der Startseite, und wer danach selbst einen Tisch aufmacht, wartet auf niemanden
    scr.now = 'start';
    expect(alt()).toBeUndefined();
    scr.now = 'wait';
    App.role = 'host';
    expect(alt()).toBeUndefined();
    G.oldAt = 0;
  });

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

  it('2.30: Der Tisch wartet auf den Server, in Lobby und Ergebnis ohne Uhr', async () => {
    const { st, App, see, state } = await table('g');
    const hold = async (h: 'wait' | 'long') => {
      const { viewFor } = await import('../../src/game/view');
      App.view = { ...viewFor(st, 'g'), hold: h };
      (await import('../../src/ui/app')).watch.fn?.();
      await flush();
    };
    expect(br.bridgeState().lobby).not.toHaveProperty('hold');
    await hold('wait');
    expect(br.bridgeState().lobby).toMatchObject({ hold: 'wait' });
    expect(br.bridgeState().lobby).not.toHaveProperty('call');
    example('nachricht-state-lobby-hold.json', state());
    scr.now = 'game';
    st.phase = 'over';
    st.winner = 'g';
    await hold('long');
    expect(br.bridgeState().party).toMatchObject({ hold: 'long' });
    example('nachricht-state-over-hold.json', state());
    await see();
    expect(br.bridgeState().party).not.toHaveProperty('hold');
  });

  it('Am Knopf steht die Frist in jeder Fassung, auch neben der Revanche und beim Herausgeforderten', async () => {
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
    // Ben ist der Herausgeforderte, sein Knopf bleibt, wie er war (Party-Abend 29.12.2026, Punkt 9)
    st.rematch = { game: 1, can: ['h'], by: 'h' };
    st.rematchDuel = { by: 'h', vs: 'g', game: 2, n: 1 };
    await see(call);
    expect(ready()).toEqual([expect.stringMatching(new RegExp(`Neue Partie.*${cd}`))]);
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

  it('allein mit KIs lässt sich auch um Coins starten, ganz allein nur mit Auffüllen', async () => {
    const { st, see } = await table();
    st.rules.fill = false;
    st.players[1].bot = st.players[2].bot = true;
    await see();
    expect(br.bridgeState().lobby).toMatchObject({ canStart: true, startWhy: '' });
    st.players.length = 1;
    await see();
    expect(br.bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'seat.tooFew' });
    st.rules.fill = true;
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
    // Ohne `left`: Der Server hat das Setzen abgelehnt, die Person ging nicht selbst
    expect(leaveTable).toHaveBeenCalledExactlyOnceWith(undefined, false);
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
      br.frame.send({ t: 'canStake', why: '' });
      await see();
      br.frame.send({ t: 'act', a: { type: 'ready' } });
      await flush();
      st.players[0].ready = true;
      await see();
      expect(st.players[0].ready, phase).toBe(true);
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

describe('match.own, die Zusage dieses Geräts', () => {
  const own = () => br.bridgeState().match?.own;
  const tap = (a: Action) => br.frame.send({ t: 'act', a });
  /** Die Partie beginnt, wie beim Gastgeber gezählt */
  const play = (st: State, phase: State['phase'] = 'play') => {
    st.evening!.starts++;
    st.phase = phase;
    scr.now = 'game';
  };
  /** Ben am Tisch, seine Züge gehen hinaus und verhallen, der Stand kommt vom Test */
  async function ben() {
    const t = await table('g');
    const { G } = await import('../../src/net/guest');
    G.conn = { open: true, send: () => undefined } as never;
    br.initBridge();
    return t;
  }

  it.each(['ready', 'rematch'] as const)('%s zählt für die nächste Partie und nur für die', async (type) => {
    const { st, see } = await ben();
    if (type === 'rematch') st.phase = 'over';
    await see();
    tap({ type } as Action);
    play(st);
    await see();
    expect(own()).toBe(true);
    st.phase = 'over';
    await see();
    expect(own()).toBe(true);
    // Der Gastgeber fängt noch eine an, ohne dass hier jemand getippt hat
    play(st);
    await see();
    expect(own()).toBe(false);
  });

  it('allein mit KIs begonnen setzt niemand, auch nach dem Neuladen, zu zweit zählt der Tipp, auch wenn einer geht', async () => {
    const { st, see } = await table();
    const { goStake } = await import('../../src/game/actions');
    const { toBot } = await import('../../src/game/flow');
    const { viewFor } = await import('../../src/game/view');
    const { sanitizeView } = await import('../../src/net/sanitize-view');
    br.initBridge();
    const [h, g, k] = st.players;
    [h, g, k].forEach((p) => (p.online = true));
    g.bot = k.bot = true;
    await see();
    tap({ type: 'start' });
    expect(h.ready).toBe(true);
    expect(goStake(st)).toBeNull();
    scr.now = 'game';
    await see();
    expect(own()).toBe(false);
    // Jemand übernimmt mittendrin eine KI, die Partie bleibt ohne Einsatz
    delete g.bot;
    await see();
    expect(own()).toBe(false);
    g.bot = true;

    // Neu geladen: Module frisch, die Zusage steht noch im Speicher
    const v = JSON.parse(JSON.stringify(viewFor(st, 'h')));
    expect(sanitizeView(v)).toBe(true);
    vi.resetModules();
    br = await import('../../src/native/bridge');
    const { App } = await import('../../src/ui/app');
    Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', view: v });
    expect(own()).toBe(false);
    // Gibt er den Tisch ab und spielt als Gast weiter, setzt er auch nicht nachträglich
    Object.assign(App, { role: 'guest', view: { ...v, solo: undefined } });
    expect(own()).toBe(false);
    Object.assign(App, { role: null, view: null });

    // Dieselbe Runde, jetzt mit Ben um Coins
    vi.resetModules();
    localStorage.clear();
    br = await import('../../src/native/bridge');
    const t = await table();
    br.initBridge();
    t.st.solo = 7;
    t.st.players[2].bot = true;
    Object.assign(t.st.players[1], { online: true, ready: true });
    await t.see();
    tap({ type: 'start' });
    expect((await import('../../src/game/actions')).goStake(t.st)).toBeNull();
    await t.see();
    expect(own()).toBe(true);
    toBot(t.st, 'g');
    await t.see();
    expect(t.st.players.filter((p) => !p.bot)).toHaveLength(1);
    expect(own()).toBe(true);
  });

  it('Q36: stakers zählt, wer gesetzt hat, und fehlt, solange es nicht sicher ist', async () => {
    const { st, see } = await table();
    const { toBot, unpaidSeat } = await import('../../src/game/flow');
    const zahl = async (): Promise<unknown> => (await see(), br.bridgeState().match?.stakers);
    // Der Server hat noch nicht alle Einsätze bestätigt
    play(st, 'pot');
    expect(await zahl()).toBeUndefined();
    st.phase = 'play';
    expect(await zahl()).toBeUndefined();
    st.paid = st.evening!.starts;
    expect(await zahl()).toBe(3);
    // Wer geht, hat trotzdem gesetzt, außer der Einsatz kam nie an
    toBot(st, 'k');
    expect(await zahl()).toBe(3);
    unpaidSeat(st, 'k');
    expect(await zahl()).toBe(2);
    // Spielt niemand mehr dagegen, gewinnt beim Abbruch auch niemand
    toBot(st, 'g');
    expect(await zahl()).toBeUndefined();
    st.phase = 'over';
    expect(await zahl()).toBeUndefined();
    // Die nächste Partie ist noch nicht geprüft
    st.players.forEach((p) => delete p.bot);
    play(st);
    expect(await zahl()).toBeUndefined();
  });

  it('8.3: Auch Gäste sehen, wie viele gesetzt haben, aber erst, wenn es sicher ist', async () => {
    const { sanitizeView } = await import('../../src/net/sanitize-view');
    const { viewFor } = await import('../../src/game/view');
    const { st, App } = await table('g');
    // Wie über das Netz: als JSON und geprüft
    const zahl = (x?: unknown): unknown => {
      const v = JSON.parse(JSON.stringify({ ...viewFor(st, 'g'), ...(x === undefined ? {} : { stakers: x }) })) as View;
      expect(sanitizeView(v)).toBe(true);
      expect(v).not.toHaveProperty('paid');
      App.view = v;
      return br.bridgeState().match?.stakers;
    };
    play(st);
    expect(zahl()).toBeUndefined();
    st.paid = st.evening!.starts;
    expect(zahl()).toBe(3);
    for (const x of [2, 8]) expect(zahl(x)).toBe(x);
    for (const x of [0, 1, 9, 2.5, -3, '3', null, {}, [3], true]) expect(zahl(x), JSON.stringify(x)).toBeUndefined();
    // Ein umgebauter Gastgeber lockt damit auch nicht im Vorraum oder nach dem Ende
    for (const phase of ['pot', 'over'] as const) {
      st.phase = phase;
      expect(zahl(5), phase).toBeUndefined();
    }
    expect(zahl()).toBeUndefined();
    // Ein Rest aus einem übergebenen Stand zählt nicht
    Object.assign(st, { stakers: 5 });
    expect(zahl()).toBeUndefined();
  });

  it('W134: Der Gastgeber erfährt, dass sein Tisch nicht in der Liste steht, wie im Beispiel', async () => {
    const { App, state } = await table();
    expect(br.bridgeState()).not.toHaveProperty('listing');
    scr.liste = 'gone';
    expect(br.bridgeState().listing).toBe('gone');
    scr.liste = 'missing';
    const want = JSON.parse(
      readFileSync(new URL('../fixtures/bridge/nachricht-state-liste.json', import.meta.url), 'utf8'),
    ) as ReturnType<typeof state>;
    expect(want.state.listing).toBe('missing');
    expect(Object.keys(want.state).sort()).toEqual(Object.keys(state().state).sort());
    App.role = 'guest';
    expect(br.bridgeState()).not.toHaveProperty('listing');
    scr.liste = undefined;
  });

  it('ein Gast glaubt dem Gastgeber nicht, dass die Partie ohne Einsatz läuft', async () => {
    const { st, see } = await ben();
    await see();
    tap({ type: 'ready' });
    play(st);
    st.solo = st.evening!.starts;
    await see();
    expect(br.bridgeState().match).toMatchObject({ own: true });
    expect(br.bridgeState().match?.solo).toBeUndefined();
  });

  it('R1: Wer rausfiel und in eine Partie ohne Einsatz dazukommt, hat für sie nicht zugesagt', async () => {
    const { st, see } = await ben();
    await see();
    tap({ type: 'ready' });
    const alt = localStorage.getItem('schnautz:zusage');
    expect(alt).toContain('"id":"g"');
    // Neu geladen: Die Zusage liegt noch da, die Partie begann ohne ihn, er sitzt jetzt auf dem Platz einer KI
    play(st);
    st.solo = st.evening!.starts;
    st.players[1].id = 'ki-platz';
    st.players[1].joined = true;
    const { App, watch } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    Object.assign(App, { me: 'ki-platz', view: viewFor(st, 'ki-platz') });
    watch.fn?.();
    await flush();
    expect(br.bridgeState().match).toMatchObject({ own: false, solo: true });
    // Kein `left`, wenn er geht: Diese Partie war nie seine
    expect(localStorage.getItem('schnautz:played')).toBeNull();
  });

  it('die Rückfrage beim Verlassen sagt, was mit dem Einsatz passiert', async () => {
    const ask = () => {
      posted = [];
      br.frame.send({ t: 'leave' });
      return posted.at(-1)?.text;
    };
    const { st, see } = await ben();
    st.rules.stake = 1600;
    st.players[1].online = true;
    await see();
    expect(ask()).toBe('Tisch wirklich verlassen?');
    tap({ type: 'ready' });
    play(st);
    await see();
    expect(ask()).toBe('Tisch verlassen? Deine 1.600 Coins Einsatz sind dann weg, die KI spielt für dich zu Ende.');
    st.phase = 'over';
    await see();
    expect(ask()).toBe('Tisch wirklich verlassen?');
    // Nicht gesetzt: kein Wort vom Einsatz, aber auch kein Versprechen, dass man zurückkann
    play(st);
    await see();
    expect(own()).toBe(false);
    expect(ask()).toBe('Tisch verlassen? Die KI spielt für dich zu Ende.');
  });

  it('W117: Beginnt die Partie, während die Frage offen ist, fragt das Ja noch einmal und nennt den Einsatz', async () => {
    const { st, see } = await ben();
    st.players[1].online = true;
    await see();
    tap({ type: 'ready' });
    await see();
    posted = [];
    br.frame.send({ t: 'leave' });
    expect(posted.at(-1)?.text).toBe('Tisch wirklich verlassen?');
    play(st);
    await see();
    posted = [];
    br.frame.send({ t: 'answer', yes: true });
    expect(leaveTable).not.toHaveBeenCalled();
    // Erst nach einer Pause: Im selben Moment zeigt iOS kein zweites Fenster (App 0.15.0). Ein doppeltes Ja zählt nicht mit
    expect(asks()).toEqual([]);
    br.frame.send({ t: 'answer', yes: true });
    await pause(500);
    expect(asks()).toEqual([]);
    expect(leaveTable).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(asks()).toMatchObject([
        {
          op: 'leave',
          text: 'Tisch verlassen? Deine 400 Coins Einsatz sind dann weg, die KI spielt für dich zu Ende.',
        },
      ]),
    );
    // Das zweite Ja gilt, ein Nein lässt einen sitzen
    br.frame.send({ t: 'answer', yes: false });
    expect(leaveTable).not.toHaveBeenCalled();
    br.frame.send({ t: 'leave' });
    br.frame.send({ t: 'answer', yes: true });
    expect(leaveTable).toHaveBeenCalledTimes(1);
  });

  it.each(['Der Tisch ist weg', 'Man geht selbst noch einmal'])(
    'W117, Pause vor der zweiten Frage: %s',
    async (was) => {
      const { App } = await import('../../src/ui/app');
      const { st, see } = await ben();
      st.players[1].online = true;
      await see();
      tap({ type: 'ready' });
      await see();
      br.frame.send({ t: 'leave' });
      play(st);
      await see();
      posted = [];
      br.frame.send({ t: 'answer', yes: true });
      if (was === 'Der Tisch ist weg') App.role = null;
      else br.frame.send({ t: 'leave' });
      await pause(900);
      expect(asks()).toHaveLength(App.role ? 1 : 0);
      expect(leaveTable).not.toHaveBeenCalled();
    },
  );

  it('W118: Kommt „Bereit“ am Rundenende nicht an, bleibt die Zusage für die laufende Partie', async () => {
    const { st, see } = await ben();
    const { watch } = await import('../../src/ui/app');
    await see();
    tap({ type: 'ready' });
    play(st);
    st.phase = 'end';
    await see();
    expect(own()).toBe(true);
    watch.rej?.('net.noConn', 'ready', 'Text');
    expect(own()).toBe(true);
    // In der Lobby gilt das abgelehnte „Bereit“ der nächsten Partie und fällt weiter weg
    st.phase = 'over';
    await see();
    tap({ type: 'ready' });
    expect(localStorage.getItem('schnautz:zusage')).not.toBeNull();
    watch.rej?.('net.noConn', 'ready', 'Text');
    expect(localStorage.getItem('schnautz:zusage')).toBeNull();
  });

  it('der Gastgeber erfährt beim Übergeben und beim Auflösen dasselbe, allein mit KIs bleibt der alte Satz', async () => {
    const ask = () => {
      posted = [];
      br.frame.send({ t: 'leave' });
      return posted.at(-1)?.text;
    };
    const { st, see } = await table();
    br.initBridge();
    st.players.forEach((p) => (p.online = true));
    await see();
    tap({ type: 'start' });
    play(st);
    await see();
    expect(own()).toBe(true);
    expect(ask()).toMatch(/^Tisch verlassen\? .+ übernimmt den Tisch\. Deine 400 Coins Einsatz sind dann weg\.$/);
    // Ohne Nachfolger ist es ein Abbruch (Frage 89), egal ob Ben offline ist oder nur weg (dreimal Zeit um)
    const weg =
      'Tisch auflösen? Deine 400 Coins Einsatz sind dann weg. Wer noch mitspielt, bekommt den eigenen Einsatz zurück. Der Tisch ist für alle zu.';
    st.players.slice(1).forEach((p) => (p.online = false));
    await see();
    expect(ask()).toBe(weg);
    st.players.slice(1).forEach((p) => Object.assign(p, { online: true, away: true }));
    await see();
    expect(ask()).toBe(weg);
    st.players.slice(1).forEach((p) => Object.assign(p, { bot: true, gone: true, online: true }));
    await see();
    expect(ask()).toBe('Tisch auflösen? Deine 400 Coins Einsatz sind dann weg. Spielst du zu Ende, gewinnst du.');
    st.solo = st.evening!.starts;
    await see();
    expect(ask()).toBe('Tisch auflösen? Dann ist der Tisch für alle zu.');
  });

  it('ohne Tipp ist es false, auch wenn der Gastgeber den Platz als bereit zeigt', async () => {
    const { st, see } = await ben();
    st.players[1].ready = true;
    await see();
    play(st);
    await see();
    expect(own()).toBe(false);
  });

  it('jeder Knopf zum Starten zählt beim Gastgeber, auch der Countdown aus „Gleich spielen“', async () => {
    for (const [phase, a] of [
      ['lobby', { type: 'start' }],
      ['over', { type: 'force' }],
      ['over', { type: 'restart' }],
      ['play', { type: 'restart' }],
      ['lobby', null],
    ] as const) {
      const { st, see } = await table();
      br.initBridge();
      play(st, phase);
      await see();
      if (a) tap(a as Action);
      else {
        const { autoStart } = await import('../../src/net/autostart');
        autoStart(0);
        await new Promise((r) => setTimeout(r, 5));
      }
      play(st);
      await see();
      expect(own(), `${phase} ${a?.type}`).toBe(true);
      localStorage.clear();
    }
  });

  it('anderes Spiel oder anderer Einsatz löscht sie, auch wenn danach wieder das Alte dasteht', async () => {
    const { st, see } = await ben();
    const back = { game: st.game, stake: st.rules.stake };
    for (const change of [() => (st.game = 'durak'), () => (st.rules.stake = 800)]) {
      st.phase = 'lobby';
      await see();
      tap({ type: 'ready' });
      change();
      await see();
      Object.assign(st, { game: back.game });
      Object.assign(st.rules, { stake: back.stake });
      await see();
      play(st);
      await see();
      expect(own()).toBe(false);
    }
  });

  it('gilt für genau eine Partie, auch wenn der Gastgeber den Beginn des Abends verbiegt', async () => {
    const { st, see } = await ben();
    const since = st.evening!.since;
    tap({ type: 'ready' });
    play(st);
    await see();
    expect(own()).toBe(true);
    for (const s of [since + 1000, since + 2000, since]) {
      st.evening!.since = s;
      await see();
      expect(own(), String(s - since)).toBe(false);
    }
  });

  it('fällt das „Bereit“ am Platz weg, etwa zurück in der Lobby, ist auch die Zusage weg', async () => {
    const { st, see } = await ben();
    st.phase = 'over';
    await see();
    tap({ type: 'ready' });
    // Eine verspätete Ansicht von vor dem Tipp ändert nichts
    await see();
    st.players[1].ready = true;
    await see();
    st.phase = 'lobby';
    st.players[1].ready = false;
    await see();
    play(st);
    await see();
    expect(own()).toBe(false);
    // Beginnt die Partie, räumt der Gastgeber „Bereit“ ebenso, da bleibt sie
    st.phase = 'over';
    await see();
    tap({ type: 'ready' });
    st.players[1].ready = true;
    await see();
    st.players[1].ready = false;
    play(st);
    await see();
    expect(own()).toBe(true);
    // Am Ende ist der Platz auch nicht bereit, zugesagt war diese Partie trotzdem
    st.phase = 'over';
    await see();
    expect(own()).toBe(true);
  });

  it('fällt „Bereit“ weg, während die Seite neu lädt, ist die Zusage auch weg', async () => {
    const { st, see } = await ben();
    tap({ type: 'ready' });
    st.players[1].ready = true;
    await see();
    vi.resetModules();
    br = await import('../../src/native/bridge');
    br.initBridge();
    const { App, watch } = await import('../../src/ui/app');
    const { viewFor } = await import('../../src/game/view');
    const back = async (): Promise<void> => {
      Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', net: 'online', view: viewFor(st, 'g') });
      watch.fn?.();
      await flush();
    };
    st.players[1].ready = false;
    await back();
    play(st);
    await back();
    expect(own()).toBe(false);
  });

  it('zurückgenommen und gleich neu getippt: Die verspätete Ansicht löscht die neue Zusage nicht', async () => {
    const { st, see } = await ben();
    tap({ type: 'ready' });
    st.players[1].ready = true;
    await see();
    tap({ type: 'ready', off: true });
    tap({ type: 'ready' });
    // Antwort auf das Zurücknehmen, erst danach die auf den neuen Tipp
    st.players[1].ready = false;
    await see();
    st.players[1].ready = true;
    await see();
    st.players[1].ready = false;
    play(st);
    await see();
    expect(own()).toBe(true);
  });

  it('zurückgenommen oder abgelehnt zählt sie nicht', async () => {
    const { st, see } = await ben();
    const { watch } = await import('../../src/ui/app');
    const { G } = await import('../../src/net/guest');
    const nos = [
      () => tap({ type: 'ready', off: true }),
      () => watch.rej?.('stake.noAcc', 'ready', 'Text'),
      // Ging gar nicht hinaus
      () => ((G.conn = null), tap({ type: 'ready' })),
    ];
    for (const no of nos) {
      st.phase = 'lobby';
      await see();
      tap({ type: 'ready' });
      no();
      play(st);
      await see();
      expect(own()).toBe(false);
    }
  });

  it('übersteht ein Neuladen in der Lobby und den Wechsel des Gastgebers, gilt aber nur an diesem Tisch', async () => {
    const { st } = await ben();
    tap({ type: 'ready' });
    vi.resetModules();
    br = await import('../../src/native/bridge');
    const { App, watch } = await import('../../src/ui/app');
    // Frisch geladen ist noch kein Tisch da
    br.initBridge();
    watch.fn?.();
    await flush();
    const { viewFor } = await import('../../src/game/view');
    st.host = 'k';
    play(st);
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', net: 'online', view: viewFor(st, 'g') });
    expect(own()).toBe(true);
    App.code = 'ZZZZZ';
    expect(own()).toBe(false);
  });

  it('wer den Tisch verlässt und unter demselben Code wiederkommt, sagt neu zu', async () => {
    const { st, see, App } = await ben();
    const { watch } = await import('../../src/ui/app');
    await see();
    tap({ type: 'ready' });
    // Sucht der Gast den Gastgeber nur neu, bleibt sie
    App.view = null;
    watch.fn?.();
    await flush();
    play(st);
    await see();
    expect(own()).toBe(true);
    Object.assign(App, { view: null, role: null });
    watch.fn?.();
    await flush();
    App.role = 'guest';
    await see();
    expect(own()).toBe(false);
  });

  it('auch der Knopf am nativen Tisch sagt zu', async () => {
    const { st, see } = await ben();
    const { actHit } = await import('../../src/native/tisch/base');
    st.phase = 'over';
    await see();
    const { App } = await import('../../src/ui/app');
    actHit('ready')(App.view!, { mine: () => undefined } as never);
    play(st);
    await see();
    expect(own()).toBe(true);
  });

  it('ein „Bereit“, das nicht von hier kommt, nimmt die Brücke zurück, das eigene bleibt', async () => {
    const { st, see } = await table();
    br.initBridge();
    st.players[0].ready = true;
    await see();
    expect(st.players[0].ready).toBe(false);
    vi.setSystemTime(Date.now() + 10_000);
    tap({ type: 'ready' });
    await see();
    await see();
    expect(st.players[0].ready).toBe(true);
  });

  it('ohne Einsatz fehlt das Feld', async () => {
    const { st, see } = await ben();
    delete st.rules.stake;
    play(st);
    await see();
    expect(br.bridgeState().match).toEqual({ table: expect.any(String), n: 1 });
  });
});

it('Ob dieses Konto setzen kann, sagt nur die eigene App, nicht der Gastgeber', async () => {
  await table('g');
  br.initBridge();
  const { guestMsg } = await import('../../src/net/guest');
  posted = [];
  for (const e of ['stake.low', 'stake.locked', 'stake.refund', 'stake.dir']) guestMsg({ t: 'err', e, act: 'ready' });
  await flush();
  expect(errors().map((m) => m.code)).toEqual(['stake.dir']);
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
