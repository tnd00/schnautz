/*
 * 2.30: Absturz des Gastgebers in der Lobby eines Tisches um Coins, alles echt außer Netz und Server: Uhren (call.ts),
 * Beweis fürs Konto (beleg.ts), Verzeichnis und Schlüssel (directory.ts, dirkeys.ts). Der nachgebaute Server hält wie
 * tisch_melden und tisch_belege (Migration im Swift-Repo) den vorigen Gastgeber 75 Sekunden lang für da.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({ showReject: vi.fn(), toast: vi.fn(), annLeft: () => 0 }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));

import { lobbyFromView } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { seatGuest } from '../../src/game/seats';
import { newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { dirTick } from '../../src/net/directory';
import { renewKey } from '../../src/net/dirkeys';
import { H, hostCommit, hostMsg, REJOIN_MS } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { leaveTable } from '../../src/ui/events';
import { showReject } from '../../src/ui/feedback';
import '../../src/net/beleg';
import '../../src/net/call';

type Msg = Record<string, unknown>;
const CODE = 'ABCDE';
const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const CEM = 'p-00000000000c';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
const OLD = '0'.repeat(24);
const HEIR = 'a'.repeat(24);

/** Server: Zeile des Tisches, Anmeldungen je Konto, wann er Anna angenommen hat */
const S = {
  key: OLD,
  at: 0,
  konten: [] as string[],
  tisch: new Map<string, string>(),
  took: 0,
  down: false,
  busy: false,
  other: false,
};
function answer(name: string, b: Msg): [number, unknown] {
  const k = b.p_schluessel as string;
  if (name === 'tisch_belege') {
    if (k === HEIR) return [409, { code: 'PT409' }];
    if (k !== S.key) return [410, { code: 'PT410' }];
    const n = b.p_belege as string[];
    const belegt = (b.p_konten as string[]).map((a, i) => S.tisch.get(a) === `${b.p_code as string}|${n[i]}`);
    return [200, { belegt, gesetzt: null }];
  }
  if (name !== 'tisch_melden') return [200, null];
  if (k === HEIR && !S.other) {
    if (Date.now() < S.at + 75_000) return [409, { code: 'PT409' }];
    Object.assign(S, { key: b.p_neu, took: Date.now() });
  } else if (k !== S.key) return [410, { code: 'PT410' }];
  Object.assign(S, { at: Date.now(), konten: b.p_konten });
  return [200, { gesperrt: [] }];
}
const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
};
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 250) {
    await vi.advanceTimersByTimeAsync(250);
    await flush();
  }
};

let st: State;
let sent: Record<string, Msg[]>;
const ids = () => st.players.map((p) => p.id);
const seat = (id: string) => st.players.find((p) => p.id === id)!;
/** Meldet sich beim neuen Gastgeber zurück wie in hostHello */
function back(id: string, nonce: string): DataConnection {
  sent[id] = [];
  const c = { open: true, send: (m: Msg) => void sent[id].push(m), close: () => undefined, on: () => undefined };
  const conn = c as unknown as DataConnection;
  H.info.set(conn, { seen: Date.now(), chat: 0, replaced: false, nonce, pid: id });
  H.conns.set(id, conn);
  const p = seat(id);
  p.online = true;
  delete p.offSince;
  delete p.rejoin;
  hostCommit();
  return conn;
}
/** Die App meldet das Konto beim Server an, danach nennt der Gast es */
function prove(conn: DataConnection, acc: string, nonce: string): void {
  S.tisch.set(acc, `${CODE}|${nonce}`);
  hostMsg(conn, { t: 'act', a: { type: 'acc', id: acc } });
}
let hb: ReturnType<typeof setInterval>;

/** Lobby mit Anna, Ben und Cem, alle bereit. Der Gastgeber meldet sich zuletzt vor `ago` ms, dann übernimmt Anna */
async function crash(ago: number): Promise<void> {
  const old = newState('h', 'Host');
  Object.assign(old.rules, { open: true, fill: false, stake: 400 });
  old.game = 'schnautz';
  [ANNA, BEN, CEM].forEach((id, i) => {
    expect(seatGuest(old, id, ['Anna', 'Ben', 'Cem'][i])).toEqual({ id });
    Object.assign(seatOf(old, id), { acc: ACC(i + 1), sl: String(i).repeat(32), since: 10 + i, ready: true });
  });
  S.at = Date.now() - ago;
  const v = JSON.parse(JSON.stringify(viewFor(old, ANNA))) as View;
  // In der Lobby kennt Anna nur ihr eigenes Konto
  expect(v.players.map((p) => !!p.acc)).toEqual([false, true, false, false]);
  const now = Date.now();
  st = lobbyFromView(v, ANNA, now, now + REJOIN_MS);
  Object.assign(App, { role: 'host', me: ANNA, code: CODE });
  renewKey(CODE, [HEIR]);
  const peer = { open: true, on: () => undefined, disconnect: vi.fn() };
  Object.assign(H, { st, live: true, peer, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  hostCommit();
  dirTick(st, CODE);
  hb = setInterval(() => H.st && dirTick(H.st, CODE), 5000);
  await flush();
}
const seatOf = (s: State, id: string) => s.players.find((p) => p.id === id)!;

/** Läuft über alle Tests weiter, directory.ts merkt sich die letzte Meldung */
let start = 1_798_000_000_000;
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    now: (start += 1_000_000),
  });
  Object.assign(S, { key: OLD, at: 0, konten: [], tisch: new Map(), took: 0, down: false, busy: false, other: false });
  sent = {};
  vi.mocked(leaveTable).mockClear();
  vi.mocked(showReject).mockClear();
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
    if (S.down) throw new Error('weg');
    if (S.busy) return new Response('Service Unavailable', { status: 503 });
    const [status, body] = answer(url.split('/').at(-1)!, JSON.parse(init.body) as Msg);
    return new Response(JSON.stringify(body), { status });
  });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
});
afterEach(async () => {
  clearInterval(hb);
  H.st = null;
  await wait(1000);
  H.live = false;
  setOpenGuard(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([60_000, 5000])(
  'Bis der Server antwortet, fliegt niemand, danach geht es von selbst los (letzte Meldung vor %i ms)',
  async (ago) => {
    await crash(ago);
    await wait(2000);
    prove(back(BEN, 'n-ben00001'), ACC(2), 'n-ben00001');
    prove(back(CEM, 'n-cem00001'), ACC(3), 'n-cem00001');
    await wait(500);
    while (!S.took) {
      expect(ids()).toEqual(expect.arrayContaining([ANNA, BEN, CEM]));
      expect([seat(BEN).acc, seat(CEM).acc]).toEqual([undefined, undefined]);
      // Eine Uhr läuft höchstens für den, der gar nicht wieder da ist
      expect(Object.keys(H.call ?? {}).filter((id) => id !== 'h')).toEqual([]);
      await wait(500);
      expect(Date.now()).toBeLessThan(S.at + 90_000);
    }
    await wait(20_000);
    expect(ids()).toEqual([ANNA, BEN, CEM]);
    expect(st.phase).not.toBe('lobby');
    // Der Server kennt vor dem Start genau die Konten am Tisch
    expect(S.konten).toEqual([ACC(1), ACC(2), ACC(3)]);
    expect([showReject, leaveTable].map((f) => vi.mocked(f).mock.calls)).toEqual([[], []]);
    expect([sent[BEN], sent[CEM]].flat().filter((m) => m.t === 'err' || m.t === 'reject')).toEqual([]);
  },
);

it('Bis dahin sagt die Ansicht, dass der Tisch auf den Server wartet', async () => {
  await crash(5000);
  prove(back(BEN, 'n-ben00001'), ACC(2), 'n-ben00001');
  const hold = () => (sent[BEN].filter((m) => m.t === 'state').at(-1)!.s as View).hold;
  await wait(5000);
  expect(hold()).toBe('wait');
  while (!S.took) await wait(500);
  await wait(1000);
  expect(hold()).toBeUndefined();
});

it('Hat jemand anderes übernommen, erfahren die Gäste den wahren Grund', async () => {
  await crash(60_000);
  // Cem war schneller, ab da gilt nur noch sein Schlüssel
  Object.assign(S, { key: 'c'.repeat(24), other: true });
  prove(back(BEN, 'n-ben00001'), ACC(2), 'n-ben00001');
  await wait(40_000);
  expect(ids()).toEqual([ANNA]);
  expect(sent[BEN].filter((m) => m.t === 'reject').map((m) => m.e)).toEqual(['stake.table']);
});

it('Wer ein fremdes Konto nennt, fliegt danach, die anderen spielen', async () => {
  await crash(30_000);
  prove(back(BEN, 'n-ben00001'), ACC(2), 'n-ben00001');
  hostMsg(back(CEM, 'n-cem00001'), { t: 'act', a: { type: 'acc', id: ACC(7) } });
  while (!S.took) await wait(500);
  expect(ids()).toContain(CEM);
  await wait(6000);
  expect(sent[CEM].filter((m) => m.t === 'err').map((m) => m.e)).toEqual(['stake.proof']);
  await wait(35_000);
  expect(ids()).toEqual([ANNA, BEN]);
  expect(st.phase).not.toBe('lobby');
});

it.each(['down', 'busy'] as const)(
  'Antwortet der Server lange nicht oder nur mit einer Störung (%s), fliegt niemand, und danach geht es los',
  async (how) => {
    S[how] = true;
    await crash(30_000);
    prove(back(BEN, 'n-ben00001'), ACC(2), 'n-ben00001');
    await wait(240_000);
    expect([ids(), st.phase]).toEqual([[ANNA, BEN], 'lobby']);
    S[how] = false;
    await wait(30_000);
    expect(ids()).toEqual([ANNA, BEN]);
    expect(st.phase).not.toBe('lobby');
  },
);
