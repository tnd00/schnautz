/*
 * 2.30: Wer nicht gesetzt hat, dessen Platz spielt die KI (src/net/unpaid.ts), am echten Gastgeber mit nachgebauten
 * Verbindungen und nachgebauter Antwort des Servers. Den Draht zu tisch_belege prüft beleg.test.ts.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Belege } from '../../src/net/directory';

type Q = { code: string; konten: string[]; since: number; n: number; end?: true };
const srv = vi.hoisted(() => ({ asked: [] as unknown[], say: (() => null) as (q: never) => unknown }));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveDone: vi.fn() }));
const hostUnpaid = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/handover', () => ({ hostUnpaid }));
vi.mock('../../src/ui/feedback', () => ({ showReject: vi.fn(), toast: vi.fn(), annLeft: () => 0 }));
vi.mock('../../src/net/beleg', () => ({ accSaid: () => true }));
vi.mock('../../src/net/directory', () => ({
  dirTick: () => undefined,
  dirNext: () => undefined,
  dirSure: () => 'wait',
  dirEarly: () => false,
  dirLost: () => false,
  dirAllowed: () => true,
  testMs: (ms: number) => ms,
  belege: async (code: string, konten: string[], q: object) => {
    const x = { code, konten, ...q };
    srv.asked.push(x);
    return srv.say(x as never);
  },
}));

import { act, goStake, potStake } from '../../src/game/actions';
import { DEFAULT_RULES } from '../../src/game/constants';
import { beginGame, lobbyFromView, toBot, toLobby, unpaidSeat } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { abortResultOf, resultOf } from '../../src/game/result';
import { helloSeat, seatGuest, setHost, takeSeat } from '../../src/game/seats';
import { APP_VERSION } from '../../src/content/version';
import { addLog, newState } from '../../src/game/state';
import type { LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { BOTS } from '../../src/net/bots';
import '../../src/net/call';
import { H, hostCommit, hostHello } from '../../src/net/host';
import { sanitizeView } from '../../src/net/sanitize-view';
import { PAY } from '../../src/net/unpaid';
import { App } from '../../src/ui/app';
import { logLine } from '../../src/ui/render/log';
import { rulesDocOf } from '../../src/ui/render/rules-doc';
import { leaveDone } from '../../src/ui/events';
import { potText } from '../../src/ui/table/spec';
import { TABLE } from '../../src/content/texts/table';
import { rngF } from './helpers';

type Msg = { t: string; e?: string; s?: View };
const conn = () => {
  const sent: Msg[] = [];
  return { open: true, sent, send: (m: Msg) => void sent.push(m), close: () => undefined, on: () => undefined };
};
const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
let st: State;
let conns: Record<string, ReturnType<typeof conn>>;

const asked = () => srv.asked as Q[];
/** Der Server kennt genau diese Einsätze */
const paid = (...no: string[]) => void (srv.say = (q: Q): Belege => q.konten.map((k) => !no.includes(k)));
const seat = (id: string) => st.players.find((p) => p.id === id)!;
const seen = (id: string): View => conns[id].sent.filter((m) => m.t === 'state').at(-1)!.s!;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const commit = async () => (hostCommit(), await wait(0));
const n = () => st.evening!.starts;
const tobot = (v: { log: LogEntry[] }) =>
  v.log.filter((e) => e.k === 'tobot').map((e) => [e.p, e.k === 'tobot' && e.pay]);
function sit(id: string, name: string): void {
  expect(seatGuest(st, id, name)).toEqual({ id });
  const i = st.players.length - 1;
  Object.assign(st.players[i], { online: true, acc: ACC(i), sl: String(i).repeat(32), since: 10 + i });
  conns[id] = conn();
  H.conns.set(id, conns[id] as unknown as DataConnection);
  H.keys[id] = 'k-' + id;
}
/** Neue Partie wie nach „alle bereit“, niemand zieht (keine Uhr, KI steht) */
async function start(): Promise<void> {
  expect(beginGame(st, rngF(3))).toBeNull();
  await commit();
}
const untouched = () => {
  expect(st.players.map((p) => !!p.bot)).toEqual([false, false, false]);
  expect(conns[BEN].sent.some((m) => m.t === 'reject')).toBe(false);
  expect(H.keys[BEN]).toBe('k-' + BEN);
};

beforeEach(async () => {
  vi.useFakeTimers();
  srv.asked = [];
  paid();
  conns = {};
  vi.mocked(leaveDone).mockClear();
  hostUnpaid.mockReset();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  BOTS.hold = true;
  st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'rules', rules: { open: true, fill: false, stake: 400 } })).toBeNull();
  st.rules.turnSecs = 0;
  st.game = 'durak';
  Object.assign(st.players[0], { acc: ACC(0), sl: 'f'.repeat(32), since: 1 });
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE' });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  sit(ANNA, 'Anna');
  sit(BEN, 'Ben');
  await start();
});
afterEach(async () => {
  H.st = null;
  await wait(PAY.max * 2);
  Object.assign(H, { live: false });
  BOTS.hold = false;
  App.view = null;
  setOpenGuard(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Fragen', () => {
  it('nach 30 Sekunden alle, nach 45 endgültig nur noch, wer nicht gesetzt hat', async () => {
    paid(ACC(2));
    await wait(PAY.ask - 1);
    expect(asked()).toEqual([]);
    await wait(1);
    const q = { code: 'ABCDE', since: st.evening!.since, n: n() };
    expect(asked()).toEqual([{ ...q, konten: [ACC(0), ACC(1), ACC(2)] }]);
    await wait(PAY.gap - 1);
    untouched();
    await wait(1);
    expect(asked().slice(1)).toEqual([{ ...q, konten: [ACC(2)], end: true }]);
    expect(seat(BEN).bot).toBe(true);
    // Einmal je Partie
    await wait(300_000);
    expect(asked()).toHaveLength(2);
  });

  it('auf dem Platz spielt die KI nur, sie reagiert nicht im Namen der Person', async () => {
    const seen = async (): Promise<boolean> => {
      const from = st.n;
      vi.spyOn(Math, 'random').mockReturnValue(0);
      // Nachlegen auf Anna, die schon aufnimmt: Darauf zeigt eine KI mit dem Finger
      addLog(st, { k: 'dktake', p: ANNA });
      addLog(st, { k: 'dkattack', p: BEN, cards: ['H6'] });
      await commit();
      await wait(3000);
      vi.mocked(Math.random).mockRestore();
      return st.log.some((e) => e.n > from && e.p === BEN && (e.k === 'emote' || e.k === 'chat'));
    };
    paid(ACC(2));
    await wait(PAY.ask + PAY.gap);
    expect([seat(BEN).bot, seat(BEN).left]).toEqual([true, undefined]);
    expect(await seen()).toBe(false);
    // Gegenprobe: eine gewöhnliche KI ohne Konto
    delete seat(BEN).acc;
    expect(await seen()).toBe(true);
  });

  it('nach der Partie fordert die KI auf dem Platz keine Revanche für die Person', async () => {
    paid(ACC(2));
    await wait(PAY.ask + PAY.gap);
    st.phase = 'over';
    st.rematch = { can: [ANNA, BEN], by: null } as unknown as State['rematch'];
    await commit();
    expect(seat(BEN).acc).toBeUndefined();
    expect(st.rematch!.can).toEqual([ANNA]);
  });

  it('haben alle gesetzt, reicht eine Frage', async () => {
    await wait(300_000);
    expect(asked()).toHaveLength(1);
    expect(st.paid).toBe(n());
    untouched();
  });

  it('kommt der Einsatz zwischen beiden Fragen an, bleibt der Platz', async () => {
    paid(ACC(2));
    await wait(PAY.ask);
    paid();
    await wait(300_000);
    expect(asked()).toHaveLength(2);
    untouched();
  });

  it.each([
    ['Fehler', () => null],
    ['zu früh', () => 'soon'],
    ['unklar', (q: Q) => q.konten.map(() => null)],
    ['keine Antwort', () => new Promise(() => undefined)],
  ] as const)('%s ist nie ein Nein, auch nicht bei der zweiten Frage', async (_, bad) => {
    srv.say = bad as never;
    await wait(200_000);
    untouched();
    // Immer seltener, aber es hört nicht auf
    expect(asked().length).toBeGreaterThan(3);
    expect(asked().length).toBeLessThan(9);
    expect(asked().every((q) => !q.end)).toBe(true);
    // Einmal ein klares Nein, danach wieder nichts Klares
    srv.say = (q: Q) => ((srv.say = bad as never), q.konten.map((k) => k !== ACC(2)));
    await wait(PAY.max + PAY.wait + 200_000);
    expect(asked().at(-1)!.end).toBe(true);
    untouched();
    expect(st.paid).toBeUndefined();
    paid(ACC(2));
    await wait(PAY.max + PAY.wait);
    expect(seat(BEN).bot).toBe(true);
  });

  it('ein klares Nein zählt auch neben einem unklaren Konto, das unklare nie', async () => {
    srv.say = (q: Q) => q.konten.map((k) => (k === ACC(2) ? false : k === ACC(1) ? null : true));
    await wait(PAY.ask + PAY.gap);
    expect([ANNA, BEN].map((id) => !!seat(id).bot)).toEqual([false, true]);
  });

  it('ist die Partie vorher aus, zählt nichts davon für die nächste', async () => {
    paid(ACC(2));
    await wait(PAY.ask + 1000);
    toLobby(st);
    await commit();
    await start();
    await wait(PAY.ask - 1);
    expect(asked()).toHaveLength(1);
    untouched();
    await wait(1);
    // Wieder die erste Frage, mit der neuen Nummer
    expect(asked()[1]).toMatchObject({ n: n(), konten: [ACC(0), ACC(1), ACC(2)] });
    expect(asked()[1].end).toBeUndefined();
    untouched();
  });

  it('beginnt die nächste Partie, während die Antwort unterwegs ist, zählt sie nicht mehr', async () => {
    paid(ACC(2));
    await wait(PAY.ask);
    let go: (x: Belege) => void = () => undefined;
    srv.say = () => new Promise((r) => (go = r as never));
    await wait(PAY.gap);
    toLobby(st);
    await start();
    go([false]);
    await wait(1000);
    untouched();
  });

  it('wurde die Partie vor einem Gastgeberwechsel schon geprüft, fragt niemand mehr', async () => {
    st.paid = n();
    await commit();
    await wait(300_000);
    expect(asked()).toEqual([]);
    expect(viewFor(st, ANNA)).not.toHaveProperty('paid');
  });

  it('begann die Partie mit nur einem Menschen, fragt niemand, auch wenn später jemand dazukommt', async () => {
    st.solo = n();
    paid(ACC(0), ACC(1), ACC(2));
    await commit();
    await wait(300_000);
    expect(asked()).toEqual([]);
    untouched();
    // Die nächste zählt wieder
    toLobby(st);
    await commit();
    await start();
    await wait(PAY.ask);
    expect(asked()).toHaveLength(1);
  });

  it('ohne Einsatz fragt niemand', async () => {
    toLobby(st);
    delete st.rules.stake;
    await commit();
    await start();
    await wait(300_000);
    expect(asked()).toEqual([]);
  });
});

describe('Übernahme', () => {
  beforeEach(async () => {
    paid(ACC(2));
    await wait(PAY.ask + PAY.gap);
  });

  it('die Person verlässt den Tisch mit Grund, ohne Sperre, alle sehen warum', () => {
    expect(conns[BEN].sent.at(-1)).toMatchObject({ t: 'reject', e: 'stake.unpaid' });
    expect(H.conns.has(BEN)).toBe(false);
    expect(H.keys[BEN]).toBeUndefined();
    expect(st.ban ?? []).toEqual([]);
    expect(seat(BEN)).toMatchObject({ bot: true, acc: ACC(2), name: 'Ben' });
    for (const k of ['left', 'gone', 'sl'] as const) expect(seat(BEN)[k]).toBeUndefined();
    const v = structuredClone(seen(ANNA));
    expect(sanitizeView(v)).toBeTruthy();
    expect(tobot(v)).toEqual([[BEN, true]]);
    expect(running(st)).toBe(true);
  });

  it('in dieser Partie kommt niemand mehr auf den Platz, danach jeder', async () => {
    const hello = (pid: string, key: string) => helloSeat(st, H.keys, H.alias, pid, key, 'Ben', () => 'p-0000000000ff');
    expect(hello(BEN, 'k-' + BEN)).toEqual({ k: 'new', pid: 'p-0000000000ff' });
    expect(seatGuest(st, 'p-0000000000ff', 'Ben')).toHaveProperty('err');
    st.phase = 'over';
    await commit();
    await wait(0);
    expect(hello(BEN, 'k-neu')).toEqual({ k: 'take', pid: BEN });
    takeSeat(st, BEN, 'Ben');
    expect(act(st, BEN, { type: 'acc', id: ACC(2) })).toBeNull();
    expect(seat(BEN).acc).toBe(ACC(2));
  });

  it('wer weg war und in dieser Partie zurückkommt, erfährt den Grund, danach ist er wieder willkommen', async () => {
    const hello = (key: string) => {
      const c = conn();
      const m = { t: 'hello', pid: BEN, key, name: 'Ben', v: APP_VERSION, sl: '2'.repeat(32), ac: true } as const;
      hostHello(c as unknown as DataConnection, st, m as unknown as Parameters<typeof hostHello>[2]);
      return c.sent.find((x) => x.t !== 'state');
    };
    for (const key of ['k-' + BEN, 'k-neu']) expect(hello(key)).toMatchObject({ t: 'reject', e: 'stake.unpaid' });
    expect(seat(BEN).bot).toBe(true);
    st.phase = 'over';
    await commit();
    await wait(0);
    expect(hello('k-neu')).toMatchObject({ t: 'welcome', pid: BEN });
    expect(seat(BEN).bot).toBeFalsy();
  });

  it('wer in dieser Partie von selbst ging, bekommt den Platz weiter zurück', async () => {
    toBot(st, ANNA);
    await commit();
    const c = conn();
    const m = { t: 'hello', pid: ANNA, key: 'k-' + ANNA, name: 'Anna', v: APP_VERSION, sl: '1'.repeat(32), ac: true };
    H.info.set(c as unknown as DataConnection, { seen: 0, chat: 0, replaced: false, sl: '1'.repeat(32) });
    hostHello(c as unknown as DataConnection, st, m as unknown as Parameters<typeof hostHello>[2]);
    expect(c.sent.find((x) => x.t !== 'state')).toMatchObject({ t: 'welcome', pid: ANNA });
  });

  it('das Ergebnis ist bei allen gleich, der Platz zählt mit Konto und nicht als gegangen', async () => {
    const m = n();
    for (let i = 0; i < 4000 && running(st); i++) {
      const { botDecide } = await import('../../src/bots/index');
      const p = st.players.find((x) => botDecide(viewFor(st, x.id), rngF(i), 'normal'));
      const a = p && botDecide(viewFor(st, p.id), rngF(i), 'normal');
      if (!p || !a) break;
      act(st, p.id, a, rngF(i));
    }
    expect(st.phase).toBe('over');
    await commit();
    await wait(0);
    const [h, a] = [viewFor(st, 'h'), seen(ANNA)].map((v) => resultOf(v, 'ABCDE')!);
    expect(a.ranking).toEqual(h.ranking);
    expect(a).toMatchObject({ n: m, of: 3, humans: 2, bots: 1 });
    const r = a.ranking.find((x) => x.id === BEN)!;
    expect(r).toEqual({ id: BEN, place: r.place, acc: ACC(2) });
    // Schon die erste Ansicht vom Ende trägt die Wertung, danach ist das Konto vom Platz
    const first = conns[ANNA].sent.find((x) => x.s?.phase === 'over')!.s!;
    expect(resultOf(first, 'ABCDE')).toEqual(a);
    expect(seat(BEN).acc).toBeUndefined();
  });

  it('bei Abbruch und nach einem Absturz steht der Platz genauso in der Wertung', async () => {
    const alt = structuredClone(seen(ANNA));
    expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
    await commit();
    await wait(0);
    for (const v of [seen(ANNA), viewFor(lobbyFromView(alt, ANNA), ANNA)]) {
      const e = v.log.find((x) => x.k === 'abort') as Extract<LogEntry, { k: 'abort' }>;
      const r = abortResultOf(v, e, 'ABCDE')!.ranking.find((x) => x.id === BEN)!;
      expect(r).toEqual({ id: BEN, place: r.place, acc: ACC(2) });
    }
    expect(st.players.find((p) => p.id === BEN)?.acc).toBeUndefined();
  });
});

describe('Sonderfälle', () => {
  it('wer ohne Einsatz schon gegangen ist, holt sich den Platz nicht zurück', async () => {
    paid(ACC(2));
    toBot(st, BEN);
    await commit();
    const hello = () => helloSeat(st, H.keys, H.alias, BEN, 'k-' + BEN, 'Ben', () => 'p-0000000000ff');
    expect(hello()).toEqual({ k: 'reclaim', pid: BEN });
    await wait(PAY.ask + PAY.gap);
    expect(hello()).toEqual({ k: 'new', pid: 'p-0000000000ff' });
    // Am Tisch ändert sich nichts, auch keine zweite Meldung
    expect(tobot(st)).toEqual([[BEN, undefined]]);
    expect(seat(BEN).gone).toBe(true);
  });

  it('hat der Gastgeber nicht gesetzt, übernimmt die KI erst die anderen, zuletzt gibt er ab', async () => {
    paid(ACC(0), ACC(2));
    hostUnpaid.mockImplementation(() => void expect(seat(BEN).bot).toBe(true));
    await wait(PAY.ask + PAY.gap);
    await vi.waitFor(() => expect(hostUnpaid).toHaveBeenCalledOnce());
    expect(st.paid).toBe(n());
    // Vom Tisch geht er erst, wenn der Nachfolger übernommen hat (handover.test.ts)
    expect(leaveDone).not.toHaveBeenCalled();
    (hostUnpaid.mock.calls[0][0] as () => void)();
    expect(leaveDone).toHaveBeenCalledExactlyOnceWith('unpaid');
  });

  it('gibt es niemanden zum Übernehmen, spielt er weiter', async () => {
    paid(ACC(0), ACC(1), ACC(2));
    const real = await vi.importActual<typeof import('../../src/net/handover')>('../../src/net/handover');
    hostUnpaid.mockImplementation(real.hostUnpaid);
    await wait(PAY.ask + PAY.gap + 60_000);
    await vi.waitFor(() => expect(hostUnpaid).toHaveBeenCalledOnce());
    expect(leaveDone).not.toHaveBeenCalled();
    expect(st.players.map((p) => !!p.bot)).toEqual([false, true, true]);
    expect(running(st)).toBe(true);
    expect(H.live).toBe(true);
  });

  it('auch der Platz des alten Gastgebers zählt nicht als gegangen', () => {
    setHost(st, ANNA, 'unpaid');
    unpaidSeat(st, 'h');
    expect(seat('h')).toMatchObject({ bot: true, acc: ACC(0) });
    expect([seat('h').left, seat('h').gone]).toEqual([undefined, undefined]);
  });
});

describe('Texte', () => {
  it('Verlauf und Regeln nennen den Einsatz, sonst bleibt alles wie bisher', () => {
    const line = (e: object, me = ANNA) => logLine(viewFor(st, me), { n: 1, ...e } as LogEntry)?.[1];
    expect(line({ k: 'tobot', p: BEN, pay: true })).toBe(
      'Der Einsatz von <b>Ben</b> ist nicht angekommen. Ab jetzt spielt die KI weiter.',
    );
    expect(line({ k: 'tobot', p: BEN })).toContain('ist gegangen');
    expect(line({ k: 'host', p: ANNA, from: 'h', fn: 'Host', why: 'unpaid' }, BEN)).toBe(
      '<b>Anna</b> übernimmt den Tisch.',
    );
    const titles = (stake?: number) =>
      rulesDocOf('durak', { ...DEFAULT_RULES, ...(stake && { stake }) }, true).sections.map((s) => s.title);
    expect(titles(400)).toEqual([...titles(), 'Einsatz']);
    // Q36: Was ein Abbruch kostet
    const einsatz = rulesDocOf('durak', { ...DEFAULT_RULES, stake: 400 }, true).sections.at(-1)!;
    expect(einsatz.paragraphs.join(' ')).toContain('Wer noch mitspielt, bekommt den vollen Einsatz zurück');
  });
});

/* W124: Um Coins kommt nach „alle bereit“ erst der Topf, dann das Geben */
describe('Erst zahlen, dann geben', () => {
  /** Alle bereit, die Nummer steht fest, die Apps setzen */
  async function topf(): Promise<void> {
    toLobby(st);
    st.players.forEach((p) => (p.ready = true));
    srv.asked = [];
    expect(potStake(st, rngF(3))).toBeNull();
    await commit();
  }
  /** Der Server kennt noch keine Zahlung oder antwortet nicht */
  const stumm = () => void (srv.say = () => null);

  it('gegeben wird, sobald alle gesetzt haben, mit derselben Nummer', async () => {
    stumm();
    await topf();
    const nr = n();
    await wait(12_000);
    expect([st.phase, st.dk, seen(BEN).phase, seen(BEN).dk]).toEqual(['pot', null, 'pot', null]);
    expect(seen(BEN).players.map((p) => p.acc)).toEqual([ACC(0), ACC(1), ACC(2)]);
    paid(ACC(1));
    await wait(PAY.poll);
    expect(st.phase).toBe('pot');
    // Alle sehen, wer schon gesetzt hat und auf wen es noch wartet
    expect(seen(BEN).players.map((p) => p.ready)).toEqual([true, false, true]);
    const { me } = App;
    const texte = [ANNA, BEN].map((id) => ((App.me = id), potText(seen(id))));
    App.me = me;
    expect(texte).toEqual([TABLE.pot.waitMe, 'Es fehlt noch Anna.']);
    paid();
    await wait(PAY.poll);
    expect([st.phase, n(), st.paid]).toEqual(['play', nr, nr]);
    expect(asked().every((q) => q.n === nr && !q.end)).toBe(true);
    const zahl = asked().length;
    await wait(300_000);
    expect(asked()).toHaveLength(zahl);
    untouched();
  });

  it('wer nach 45 Sekunden klar nicht gesetzt hat, ist vor dem Geben raus', async () => {
    paid(ACC(2));
    await topf();
    await wait(PAY.pot - 1);
    expect([st.phase, seat(BEN).bot]).toEqual(['pot', undefined]);
    await wait(PAY.poll + 1);
    expect([st.phase, seat(BEN).bot, seat(BEN).acc]).toEqual(['play', true, ACC(2)]);
    expect(asked().at(-1)).toMatchObject({ konten: [ACC(2)], end: true });
    // Karten hat Ben nie gesehen
    expect(conns[BEN].sent.filter((m) => m.t === 'state' && m.s!.phase === 'play' && m.s!.eve?.[2] === n())).toEqual(
      [],
    );
  });

  it('ist die letzte Frage zu früh, wartet der Tisch, statt trotzdem zu geben', async () => {
    srv.say = (q: Q) => (q.end ? 'soon' : q.konten.map((k) => k !== ACC(2)));
    await topf();
    await wait(PAY.pot + 20_000);
    expect(st.phase).toBe('pot');
    paid(ACC(2));
    await wait(PAY.poll);
    expect([st.phase, seat(BEN).bot]).toEqual(['play', true]);
  });

  it('eine Störung nach einem klaren Nein bringt niemandem Karten', async () => {
    paid(ACC(2));
    await topf();
    await wait(PAY.pot - PAY.poll);
    stumm();
    await wait(PAY.poll * 4);
    expect(st.phase).toBe('pot');
    paid(ACC(2));
    await wait(PAY.poll);
    expect([st.phase, seat(BEN).bot]).toEqual(['play', true]);
  });

  it('lässt sich nichts geben, endet die Partie und in der Lobby fragt niemand weiter', async () => {
    stumm();
    await topf();
    // Kommt im Spiel nicht vor, potStake prüft vorher: mehr Leute, als Durak erlaubt
    for (let i = 0; i < 6; i++)
      st.players.push({ ...structuredClone(st.players[0]), id: `b${i}`, bot: true, acc: undefined });
    await wait(PAY.pot + PAY.poll);
    expect(st.phase).toBe('lobby');
    const zahl = asked().length;
    paid(ACC(2));
    await wait(300_000);
    expect(asked()).toHaveLength(zahl);
    expect(seat(BEN).bot).toBeFalsy();
  });

  it('ohne klare Antwort beginnt die Partie nach 45 Sekunden wie bisher, gefragt wird weiter', async () => {
    stumm();
    await topf();
    await wait(PAY.pot - 1);
    expect(st.phase).toBe('pot');
    await wait(PAY.poll + 1);
    expect(st.phase).toBe('play');
    untouched();
    paid(ACC(2));
    await wait(PAY.again * 2 + PAY.gap);
    expect(seat(BEN).bot).toBe(true);
  });

  it('hat der Gastgeber nicht gesetzt, gibt erst der Nachfolger', async () => {
    paid(ACC(0));
    await topf();
    hostUnpaid.mockImplementation(() => void expect(st.phase).toBe('pot'));
    await wait(PAY.pot + PAY.poll);
    await vi.waitFor(() => expect(hostUnpaid).toHaveBeenCalledOnce());
    expect(st.paid).toBe(n());
  });

  it('wer im Topf geht, bleibt mit Konto in der Wertung und gilt als gegangen', async () => {
    stumm();
    await topf();
    toBot(st, BEN);
    await commit();
    paid();
    await wait(PAY.poll * 2);
    expect(st.phase).toBe('play');
    expect(seat(BEN)).toMatchObject({ bot: true, gone: true, left: true, acc: ACC(2) });
  });

  it('gehen alle anderen, zählt der Einsatz trotzdem', async () => {
    stumm();
    await topf();
    toBot(st, ANNA);
    toBot(st, BEN);
    await commit();
    paid();
    await wait(PAY.poll * 2);
    expect([st.phase, st.solo]).toEqual(['play', undefined]);
  });

  it('im Topf spielt niemand, und ein Abbruch gibt allen alles zurück', async () => {
    stumm();
    await topf();
    const nr = n();
    expect(act(st, ANNA, { type: 'dktake' })?.e).toBe('stake.pot');
    expect(goStake(structuredClone(st))).toBeNull();
    expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
    const e = st.log.filter((x) => x.k === 'abort').pop() as Extract<LogEntry, { k: 'abort' }>;
    expect(e.m).toBe(nr);
    const r = abortResultOf(viewFor(st, ANNA), e, 'ABCDE')!;
    expect(r.ranking.map((x) => [x.acc, x.left])).toEqual([0, 1, 2].map((i) => [ACC(i), true]));
  });

  it('eine geforderte Revanche übersteht den Topf', async () => {
    stumm();
    toLobby(st);
    st.phase = 'over';
    st.players.forEach((p) => (p.ready = true));
    st.rematchDuel = { by: BEN, vs: ANNA, game: st.games + 1, n: 1 };
    expect(potStake(st, rngF(3))).toBeNull();
    expect(goStake(st, rngF(3))).toBeNull();
    expect(st.rematchDuel).toMatchObject({ by: BEN, vs: ANNA, game: st.games });
  });
});

function running(s: State): boolean {
  return !['lobby', 'over'].includes(s.phase);
}
