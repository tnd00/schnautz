/*
 * W114: Das Verzeichnis weiß, welche Partie um Coins dran ist. Gastgeber, Uhren (call.ts) und Meldung (directory.ts)
 * sind echt, Netz und Server nachgebaut: tisch_melden wie in tisch_nummer.sql (Swift-Repo), nur Zeiten, Nummer, Konten.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({ showReject: vi.fn(), toast: vi.fn(), annLeft: () => 0 }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));

import { act } from '../../src/game/actions';
import { lobbyFromView } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { seatGuest } from '../../src/game/seats';
import { addBot, newState } from '../../src/game/state';
import type { Action, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { H, hostCommit } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { showReject, toast } from '../../src/ui/feedback';

type Msg = Record<string, unknown>;
type Dir = typeof import('../../src/net/directory');
const CODE = 'ABCDE';
const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
const SINCE = 1_797_000_000_123;

/** Server. `old`: noch ohne Migration, `down`: Störung, `hold`: Antworten warten auf `free` */
const S = {
  row: null as { since: unknown; n: unknown; at: number; konten: unknown } | null,
  log: [] as Msg[],
  free: [] as (() => void)[],
  old: false,
  down: false,
  hold: false,
};
function melden(b: Msg): [number, unknown] {
  S.log.push(b);
  if (S.down) return [503, {}];
  if (S.old && ('p_n' in b || 'p_since' in b)) return [404, { code: 'PGRST202' }];
  const { p_since: since = null, p_n: n = null } = b;
  const other = n !== null && (since !== S.row?.since || n !== S.row?.n);
  if (S.row && !other && S.row.at >= Date.now() - 5000) return [200, { gesperrt: [], verworfen: true }];
  S.row = { since, n, at: Date.now(), konten: b.p_konten };
  return [200, { gesperrt: [] }];
}
const nums = () => S.log.map((b) => b.p_n);

const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 250) {
    await vi.advanceTimersByTimeAsync(250);
    await flush();
  }
};
const free = async (n = S.free.length) => {
  S.free.splice(0, n).forEach((f) => f());
  await flush();
};

let st: State;
let dir: Dir;
let hb: ReturnType<typeof setInterval>;
const running = () => !['lobby', 'over'].includes(st.phase);
async function go(id: string, a: Action): Promise<void> {
  expect(act(st, id, a)).toBeNull();
  hostCommit();
  await flush();
}
function join(id: string): void {
  const c = { open: true, send: () => undefined, close: () => undefined, on: () => undefined };
  H.conns.set(id, c as unknown as DataConnection);
  H.keys[id] = 'k-' + id;
}
/** `me` ist mit diesem Stand Gastgeber, der Takt läuft */
async function host(next: State, me: string): Promise<void> {
  st = next;
  Object.assign(App, { role: 'host', me, code: CODE });
  const peer = { open: true, on: () => undefined, disconnect: vi.fn() };
  Object.assign(H, { st, live: true, peer, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  st.players.forEach((p) => !p.bot && p.id !== me && join(p.id));
  hostCommit();
  await flush();
  hb = setInterval(() => H.st && dir.dirTick(H.st, CODE), 5000);
}
/** Lobby mit Anna und Ben, drei Partien sind schon gespielt */
function table(...guests: string[]): State {
  const s = newState('h', 'Host');
  Object.assign(s.rules, { open: true, fill: false, stake: 400 });
  s.game = 'schnautz';
  s.evening = { since: SINCE, games: 3, starts: 3, rows: [] };
  guests.forEach((id) => expect(seatGuest(s, id, id === ANNA ? 'Anna' : 'Ben')).toEqual({ id }));
  s.players.forEach((p, i) => Object.assign(p, { acc: ACC(i), sl: String(i).repeat(32), since: 1 + i, online: true }));
  return s;
}
/** Alle bereit bis auf den Gastgeber, der Tisch steht seit 20 Sekunden */
async function almost(): Promise<void> {
  await host(table(ANNA, BEN), 'h');
  await wait(20_000);
  await go(ANNA, { type: 'ready' });
  await go(BEN, { type: 'ready' });
}

beforeEach(async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    now: 1_798_000_000_000,
  });
  Object.assign(S, { row: null, log: [], free: [], old: false, down: false, hold: false });
  vi.mocked(showReject).mockClear();
  vi.mocked(toast).mockClear();
  const kept = new Map<string, string>();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  for (const k of ['localStorage', 'sessionStorage'])
    vi.stubGlobal(k, {
      getItem: (x: string) => kept.get(k + x) ?? null,
      setItem: (x: string, v: string) => void kept.set(k + x, v),
      removeItem: (x: string) => void kept.delete(k + x),
    });
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    if (!url.endsWith('/tisch_melden')) return new Response('null');
    const [status, body] = melden(JSON.parse(init.body) as Msg);
    if (S.hold) await new Promise<void>((r) => S.free.push(r));
    return new Response(JSON.stringify(body), { status });
  });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  dir = await import('../../src/net/directory');
  await import('../../src/net/call');
});
afterEach(async () => {
  clearInterval(hb);
  dir.dirTick(st, CODE, true);
  H.st = null;
  S.hold = false;
  await free();
  await wait(1000);
  H.live = false;
  setOpenGuard(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Die Nummer steigt erst, wenn alle bereit sind, und dann sofort und nur einmal', async () => {
  await almost();
  await wait(2000);
  expect(new Set(nums())).toEqual(new Set([3]));
  expect(S.log.every((b) => b.p_since === SINCE)).toBe(true);
  // Kurz nach einer Meldung: Darauf wartet der Start nicht
  while (Date.now() - S.row!.at > 1000) await wait(250);
  const before = S.log.length;
  await go('h', { type: 'start' });
  expect(nums().slice(before)).toEqual([4]);
  await wait(500);
  expect([running(), st.evening!.starts]).toEqual([true, 4]);
  // In der Partie bleibt es ihre Nummer
  await wait(40_000);
  expect(new Set(nums().slice(before))).toEqual(new Set([4]));
});

it('Der Start wartet auf die Bestätigung genau dieser Nummer', async () => {
  await almost();
  S.hold = true;
  // Die Regelmeldung mit der alten Nummer ist noch unterwegs
  while (!S.free.length) await wait(250);
  await go('h', { type: 'start' });
  expect(nums().slice(-2)).toEqual([3, 4]);
  await free(1);
  await wait(1500);
  expect([st.phase, H.call]).toEqual(['lobby', {}]);
  S.hold = false;
  await free();
  await wait(500);
  expect([running(), S.row!.n]).toEqual([true, 4]);
});

it('Verwirft der Server die Meldung, beginnt noch nichts', async () => {
  await almost();
  // Er kennt die 4 schon von eben, etwa weil die Meldung mit der 3 dazwischen verloren ging
  S.row = { since: SINCE, n: 4, at: Date.now(), konten: [] };
  await go('h', { type: 'start' });
  await wait(3000);
  expect(st.phase).toBe('lobby');
  await wait(4000);
  expect(running()).toBe(true);
  expect(S.row.konten).toEqual([ACC(0), ACC(1), ACC(2)]);
});

it('Nimmt jemand „Bereit“ zurück, geht sofort die alte Nummer hinaus, danach zählt nur die neue Antwort', async () => {
  await almost();
  S.hold = true;
  await go('h', { type: 'start' });
  expect(S.row!.n).toBe(4);
  await go(BEN, { type: 'ready', off: true });
  expect(S.row!.n).toBe(3);
  await go(BEN, { type: 'ready' });
  expect([S.row!.n, S.free.length]).toEqual([4, 3]);
  // Die Antwort auf die erste 4 sagt nichts mehr, inzwischen galt wieder die 3
  await free(2);
  await wait(1000);
  expect(st.phase).toBe('lobby');
  S.hold = false;
  await free();
  await wait(500);
  expect(running()).toBe(true);
});

it('Geht jemand, gilt sofort wieder die alte Nummer', async () => {
  await almost();
  S.hold = true;
  await go('h', { type: 'start' });
  expect(S.row!.n).toBe(4);
  st.players.find((p) => p.id === BEN)!.ready = false;
  H.conns.delete(BEN);
  st.players = st.players.filter((p) => p.id !== BEN && p.id !== ANNA);
  hostCommit();
  await flush();
  expect(S.row).toMatchObject({ n: 3, konten: [ACC(0)] });
});

it('Klappt der Start nicht, gilt sofort wieder die alte Nummer', async () => {
  await almost();
  S.hold = true;
  await go('h', { type: 'start' });
  expect(S.row!.n).toBe(4);
  // Keine Antwort: Der Gastgeber ist nicht mehr bereit
  S.hold = false;
  await wait(6000);
  expect(vi.mocked(showReject).mock.calls.map(([r]) => r.e)).toEqual(['stake.dir']);
  expect([st.phase, S.row!.n]).toEqual(['lobby', 3]);
  await go('h', { type: 'start' });
  await wait(500);
  expect([running(), S.row!.n]).toEqual([true, 4]);
});

it('Ein Nachfolger meldet die Nummer aus seinem Stand, auch nach einem Absturz mitten in der Partie', async () => {
  await almost();
  await go('h', { type: 'start' });
  await wait(500);
  expect(running()).toBe(true);
  const v = JSON.parse(JSON.stringify(viewFor(st, ANNA))) as View;
  clearInterval(hb);
  Object.assign(S, { row: null, log: [] });
  await host(lobbyFromView(v, ANNA), ANNA);
  await wait(10_000);
  expect(S.log.length).toBeGreaterThan(0);
  expect(new Set(S.log.map((b) => [b.p_since, b.p_n].join()))).toEqual(new Set([`${SINCE},4`]));
});

it('Allein mit KIs wartet der Start auf nichts, die Nummer geht gleichzeitig hinaus', async () => {
  const s = table();
  expect(addBot(s)).toBeNull();
  await host(s, 'h');
  await wait(20_000);
  S.hold = true;
  const before = S.log.length;
  await go('h', { type: 'start' });
  expect([running(), nums().slice(before)]).toEqual([true, [4]]);
});

it('Ohne Migration bleibt der Tisch in der Liste und der Start klappt', async () => {
  // Zuletzt, denn directory.ts merkt sich das Nein für die ganze Sitzung
  S.old = true;
  await almost();
  // Einmal abgelehnt und sofort ohne wiederholt, danach nie wieder
  expect(nums().slice(0, 3)).toEqual([3, undefined, undefined]);
  expect(S.log[1]).not.toHaveProperty('p_since');
  await go('h', { type: 'start' });
  await wait(500);
  expect([running(), S.log.filter((b) => 'p_n' in b).length]).toEqual([true, 1]);
  expect(S.row!.konten).toEqual([ACC(0), ACC(1), ACC(2)]);
  expect([toast, showReject].map((f) => vi.mocked(f).mock.calls)).toEqual([[], []]);
});
