/*
 * 2.30: Konten nach einem Wechsel des Gastgebers. Was am Tisch steht, hat ein anderer geprüft (oder keiner, etwa sein
 * eigenes), deshalb beweist jeder Gast seines dem Neuen noch einmal. Aus der Durchsicht von web-sicherheit (24.12.2026):
 * Lena mit umgebautem Gerät ist Gastgeberin und trägt an ihrem Platz ein fremdes Konto, Mia und Tom sind ehrlich.
 * Übergabe, Uhren und Beweis sind echt, Netz und Server nachgebaut.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/net/tablock', async (o) => ({
  ...(await o<object>()),
  tryHostLock: async () => true,
  releaseHostLock: vi.fn(),
}));
vi.mock('../../src/net/guest', async (o) => ({
  ...(await o<object>()),
  guestStart: vi.fn(),
  guestStop: vi.fn(),
  sendToHost: vi.fn(() => true),
}));
vi.mock('../../src/net/peerlib', () => ({
  loadPeer: () => new Promise(() => undefined),
  peerLib: () => ({
    Peer: class {
      open = false;
      on(ev: string, fn: () => void) {
        if (ev === 'open') setTimeout(() => ((this.open = true), fn()), 5);
      }
      disconnect() {
        this.open = false;
      }
      destroy() {
        this.open = false;
      }
    },
  }),
}));

import { APP_VERSION } from '../../src/content/version';
import { act, goStake } from '../../src/game/actions';
import { countEvening } from '../../src/game/evening';
import { toBot } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { resultOf } from '../../src/game/result';
import { openSeats } from '../../src/game/seats';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import '../../src/net/beleg';
import '../../src/net/call';
import { G, guestStart } from '../../src/net/guest';
import * as HO from '../../src/net/handover';
import { H, hostCommit, hostMsg, hostResume } from '../../src/net/host';
import { proof } from '../../src/net/proof';
import { provenSeal } from '../../src/net/siegel';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

const [LENA, MIA, TOM] = ['h-00000000000c', 'p-00000000000a', 'p-00000000000b'];
const acc = (x: string) => `${x.repeat(8)}-4e5f-4a6b-8c7d-9e0f1a2b3c4d`;
const [VICTIM, AMIA, ATOM] = [acc('a'), acc('b'), acc('c')];
/** Ein Siegel je Gerät, unterschrieben wie in siegel.ts */
const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const b64 = (b: ArrayBuffer) => Buffer.from(b).toString('base64url');
const keys: Record<string, CryptoKeyPair> = {};
const sl: Record<string, string> = {};
async function sealed(pid: string, nonce: string): Promise<{ pk: string; sg: string }> {
  const { x, y } = await crypto.subtle.exportKey('jwk', keys[pid].publicKey);
  const text = new TextEncoder().encode(`schnautz-platz:ABCDE:${pid}:${nonce}`);
  return {
    pk: `${x}.${y}`,
    sg: b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys[pid].privateKey, text)),
  };
}
beforeAll(async () => {
  for (const id of [LENA, MIA, TOM]) {
    keys[id] = await crypto.subtle.generateKey(CURVE, true, ['sign', 'verify']);
    const p = await sealed(id, 'n-1');
    sl[id] = await provenSeal(p.pk, p.sg, 'n-1', 'ABCDE', id);
  }
});
type Msg = Record<string, unknown>;
/** Beim Server angemeldet, eine Zeile je Konto */
const reg = new Map<string, string>();
let asked = 0;

function conn(nonce: string) {
  const on = new Map<string, Set<(m: unknown) => void>>();
  const c = {
    open: true,
    sent: [] as Msg[],
    send: (m: Msg) => void c.sent.push(m),
    close: () => void (c.open = false),
    on: (e: string, f: (m: unknown) => void) => void on.set(e, (on.get(e) ?? new Set()).add(f)),
    off: (e: string, f: (m: unknown) => void) => void on.get(e)?.delete(f),
    emit: (e: string, m: unknown) => on.get(e)?.forEach((f) => f(m)),
  };
  H.info.set(c as unknown as DataConnection, { seen: Date.now(), chat: 0, replaced: false, nonce });
  return c;
}
type Conn = ReturnType<typeof conn>;
const wire = (c: Conn) => c as unknown as DataConnection;
const realTimeout = globalThis.setTimeout;
const flush = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
};
const pass = async (ms: number) => {
  await flush();
  for (let t = 0; t < ms; t += 250) {
    await vi.advanceTimersByTimeAsync(Math.min(250, ms - t));
    await flush();
  }
};
const seat = (id: string) => H.st?.players.find((p) => p.id === id);
const errs = (c: Conn) => c.sent.filter((m) => m.t === 'err' || m.t === 'reject').map((m) => m.e);
const views = (c: Conn) => c.sent.filter((m) => m.t === 'state').map((m) => m.s as View);

/** Lena trägt `mine` als eigenes Konto */
function lenas(mine = VICTIM, tomAcc?: string): State {
  const st = newState(LENA, 'Lena');
  addPlayer(st, MIA, 'Mia');
  addPlayer(st, TOM, 'Tom');
  Object.assign(st.rules, { open: true, fill: false, stake: 400 });
  st.players.forEach((p) => Object.assign(p, { online: true, ready: true, sl: sl[p.id], dh: 'ab'.repeat(8) }));
  [mine, AMIA, tomAcc].forEach((a, i) => a && (st.players[i].acc = a));
  return st;
}
/** Lena gibt weiter, danach ist dieses Gerät Mia als Gastgeberin. Zurück kommt Lenas Schlüssel für ihren Platz */
async function handToMia(st: State): Promise<string> {
  const mia = conn('n-mia000000001');
  Object.assign(H, {
    st,
    peer: { open: true, destroy: () => undefined, on: () => undefined },
    live: true,
    conns: new Map([[MIA, wire(mia)]]),
    keys: { [MIA]: 'k-mia', [TOM]: 'k-tom' },
    alias: {},
    coins: new Set(),
  });
  Object.assign(App, { role: 'host', me: LENA, code: 'ABCDE', name: 'Lena' });
  expect(act(st, LENA, { type: 'host', id: MIA })).toBeNull();
  HO.handOff();
  const parts = mia.sent.filter((m) => m.t === 'handover');
  mia.emit('data', { t: 'handover-ok' });
  const key = vi.mocked(guestStart).mock.calls[0][3]!;
  Object.assign(App, { role: 'guest', me: MIA, code: 'ABCDE', name: 'Mia', key: 'k-mia' });
  for (const m of parts) await HO.heirPart(m as never);
  HO.heirMoving();
  await pass(250);
  expect([App.role, H.live, H.st?.host]).toEqual(['host', true, MIA]);
  return key;
}
async function join(pid: string, name: string, key: string, nonce: string): Promise<Conn> {
  const c = conn(nonce);
  hostMsg(wire(c), {
    t: 'hello',
    v: APP_VERSION,
    ac: 1,
    dh: 'cd'.repeat(8),
    pid,
    key: '',
    kh: await proof(key, nonce),
    name,
    sl: sl[pid],
    ...(await sealed(pid, nonce)),
  });
  // Der Beweis rechnet in echter Zeit, die falsche Uhr wartet darauf nicht
  for (let i = 0; i < 500 && H.conns.get(pid) !== wire(c); i++) await new Promise((r) => realTimeout(r, 10));
  await pass(50);
  expect(H.conns.get(pid)).toBe(wire(c));
  return c;
}
const tomJoins = (nonce = 'n-tom000000001') => join(TOM, 'Tom', 'k-tom', nonce);
/** Tom meldet sich ehrlich an, dann nennt er sein Konto */
async function tomProves(c: Conn, nonce = 'n-tom000000001'): Promise<void> {
  reg.set(ATOM, nonce);
  hostMsg(wire(c), { t: 'act', a: { type: 'acc', id: ATOM } });
  await pass(2500);
}

/** Läuft über alle Tests weiter, beleg.ts merkt sich die letzte Frage */
let start = 1_798_000_000_000;
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    now: (start += 1_000_000),
  });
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
  reg.clear();
  asked = 0;
  vi.stubGlobal('fetch', async (url: string, i: { body: string }) => {
    if (!url.endsWith('/tisch_belege')) return new Response('{"gesperrt":[]}');
    asked++;
    const b = JSON.parse(i.body) as { p_konten: string[]; p_belege: string[] };
    return new Response(JSON.stringify({ belegt: b.p_konten.map((k, j) => reg.get(k) === b.p_belege[j]) }));
  });
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  Object.assign(G, { last: null, heir: null, parts: [], dirkey: '', stopped: false, conn: null, note: false });
  vi.mocked(guestStart).mockClear();
});
afterEach(async () => {
  H.st = null;
  await pass(1000);
  H.live = false;
  if (H.hb) clearInterval(H.hb);
  H.hb = null;
  setOpenGuard(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Übergabe in der Lobby: Das ungeprüfte Konto fällt weg, „Bereit“ allein reicht nicht', async () => {
  const key = await handToMia(lenas());
  await join(LENA, 'Lena', key, 'n-lena00000001');
  await pass(500);
  expect([seat(LENA)!.acc, seat(MIA)!.acc, seat(MIA)!.ready]).toEqual([undefined, AMIA, true]);
  expect(H.st!.phase).toBe('lobby');
});

it('Das fremde Konto gehört Tom, der ehrlich daneben sitzt: Er bekommt seinen Platz damit', async () => {
  await handToMia(lenas(ATOM));
  const tom = await tomJoins();
  await tomProves(tom);
  expect([seat(TOM)!.acc, seat(TOM)!.ready, errs(tom)]).toEqual([ATOM, true, []]);
});

it('Absturz mitten in der Partie: Konten aus der Ansicht zählen nicht, die Wertung behält sie', async () => {
  const st = lenas(VICTIM, ATOM);
  expect(goStake(st)).toBeNull();
  Object.assign(App, { role: 'guest', me: MIA, code: 'ABCDE', name: 'Mia', key: 'k-mia' });
  // Eben kam noch etwas an, Mia hat also selbst Netz (outage.ts)
  Object.assign(G, { last: viewFor(st, MIA), dirkey: 'd4'.repeat(12), lastPong: Date.now() });
  await HO.hostLost(200_000, true, 60_000);
  await pass(500);
  expect([App.role, H.st!.phase]).toEqual(['host', 'lobby']);
  expect(H.st!.players.map((p) => p.acc)).toEqual([undefined, AMIA, undefined]);
  const abort = H.st!.log.find((e) => e.k === 'abort') as { rk?: unknown[][] };
  expect(abort.rk!.map((r) => r[3]).sort()).toEqual([VICTIM, AMIA, ATOM]);
});

it('Übergabe mitten in der Partie: Bis zum Ende bleibt alles stehen, erst danach beweist jeder neu', async () => {
  const st = lenas(VICTIM, ATOM);
  expect(goStake(st)).toBeNull();
  const key = await handToMia(st);
  const lena = await join(LENA, 'Lena', key, 'n-lena00000001');
  const tom = await tomJoins();
  await pass(3000);
  const s = H.st!;
  expect(s.players.map((p) => p.acc)).toEqual([VICTIM, AMIA, ATOM]);
  s.phase = 'over';
  s.winner = TOM;
  countEvening(s, 'schnautz', TOM, [LENA]);
  s.players.forEach((p) => (p.ready = true));
  const n = views(tom).length;
  hostCommit();
  await pass(300);
  // Jede Ansicht nach dem Ende trägt das volle Ergebnis, auch die ohne Konten an den Plätzen
  const after = views(tom).slice(n);
  expect(after.length).toBeGreaterThan(1);
  for (const v of after) expect(resultOf(v, 'ABCDE')!.ranking.filter((r) => r.acc)).toHaveLength(3);
  expect([seat(LENA)!.acc, seat(MIA)!.acc, seat(TOM)!.acc, seat(TOM)!.ready]).toEqual([
    undefined,
    AMIA,
    undefined,
    true,
  ]);
  await tomProves(tom);
  reg.set(VICTIM, 'n-ganz-woanders');
  hostMsg(wire(lena), { t: 'act', a: { type: 'acc', id: VICTIM } });
  await pass(2500);
  expect([seat(TOM)!.acc, errs(tom)]).toEqual([ATOM, []]);
  expect([seat(LENA)!.acc, errs(lena)]).toEqual([undefined, ['stake.proof']]);
  // Einmal geräumt, danach bleibt ein bewiesenes Konto stehen
  hostCommit();
  await pass(3000);
  expect(seat(TOM)!.acc).toBe(ATOM);
});

it.each(['play', 'over'])(
  'Hält eine KI Toms Platz, bleibt er für ihn frei, sein Konto beweist er nach der Partie neu (zurück in %s)',
  async (when) => {
    const st = lenas(VICTIM, ATOM);
    expect(goStake(st)).toBeNull();
    toBot(st, TOM);
    await handToMia(st);
    const s = H.st!;
    const over = async () => {
      s.phase = 'over';
      s.winner = MIA;
      hostCommit();
      await pass(300);
    };
    if (when === 'over') {
      await over();
      // Kein Fremder bekommt den Platz
      expect([seat(TOM)!.bot, seat(TOM)!.acc, openSeats(s)]).toEqual([true, ATOM, 0]);
    }
    const tom = await tomJoins();
    expect(seat(TOM)!.bot).toBeFalsy();
    if (when === 'play') {
      expect(seat(TOM)!.acc).toBe(ATOM);
      await over();
    }
    expect(seat(TOM)!.acc).toBeUndefined();
    await tomProves(tom);
    expect([seat(TOM)!.acc, errs(tom)]).toEqual([ATOM, []]);
  },
);

it.each(['lobby', 'over'] as const)(
  'Hängt die vorige Gastgeberin einer KI Toms Konto an, sperrt ihn das nicht aus (%s)',
  async (phase) => {
    const st = lenas();
    expect(addBot(st, rngF(1))).toBeNull();
    const bot = st.players.at(-1)!;
    // Mit `left`, sonst räumt call.ts das Konto schon als nicht gesetzt (2.30, unpaid.ts)
    Object.assign(bot, { acc: ATOM, left: true });
    if (phase === 'over') Object.assign(st, { phase, winner: MIA });
    await handToMia(st);
    const tom = await tomJoins();
    expect(seat(bot.id)!.acc).toBe(ATOM);
    await tomProves(tom);
    expect([seat(TOM)!.acc, seat(bot.id)?.acc, errs(tom)]).toEqual([ATOM, undefined, []]);
  },
);

it('Hat Tom sein Konto hier bewiesen, bleibt es auch am KI-Platz seins, niemand sonst bekommt es', async () => {
  const key = await handToMia(lenas());
  const tom = await tomJoins();
  await tomProves(tom);
  const s = H.st!;
  Object.assign(s, { phase: 'over', winner: MIA });
  toBot(s, TOM);
  hostCommit();
  const lena = await join(LENA, 'Lena', key, 'n-lena00000001');
  reg.set(ATOM, 'n-lena00000001');
  hostMsg(wire(lena), { t: 'act', a: { type: 'acc', id: ATOM } });
  await pass(2500);
  expect([seat(TOM)!.acc, seat(LENA)!.acc, errs(lena)]).toEqual([ATOM, undefined, ['acc.taken']]);
});

it('Beginnt die Partie, bevor der Server antwortet, bleibt das Konto am KI-Platz für die Wertung stehen', async () => {
  const st = lenas();
  expect(addBot(st, rngF(1))).toBeNull();
  const bot = st.players.at(-1)!;
  Object.assign(bot, { acc: ATOM, left: true });
  await handToMia(st);
  const tom = await tomJoins();
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/tisch_belege')) H.st!.phase = 'play';
    return new Response('{"gesperrt":[],"belegt":[true]}');
  });
  hostMsg(wire(tom), { t: 'act', a: { type: 'acc', id: ATOM } });
  await pass(2500);
  expect([seat(bot.id)!.acc, seat(TOM)!.acc, errs(tom)]).toEqual([ATOM, undefined, ['acc.locked']]);
});

it('Eigenes Neuladen: Auch die Konten aus dem Speicher beweist jeder neu, „Bereit“ bleibt', async () => {
  const st = lenas(acc('d'), ATOM);
  Object.assign(App, { me: LENA, code: 'ABCDE', name: 'Lena' });
  hostResume({ code: 'ABCDE', me: LENA, name: 'Lena', st, keys: { [MIA]: 'k-mia', [TOM]: 'k-tom' }, ts: Date.now() });
  await pass(250);
  expect([seat(LENA)!.acc, seat(TOM)!.acc]).toEqual([acc('d'), undefined]);
  const tom = await tomJoins();
  await tomProves(tom);
  expect([seat(TOM)!.acc, seat(TOM)!.ready, errs(tom), asked]).toEqual([ATOM, true, [], 1]);
});

it('Ohne Einsatz kommt beim neuen Gastgeber kein Konto an, auch nicht aus einem Stand von früher', async () => {
  const st = lenas(VICTIM, ATOM);
  delete st.rules.stake;
  await handToMia(st);
  await pass(1000);
  expect(H.st!.players).toHaveLength(3);
  expect(H.st!.players.map((p) => p.acc)).toEqual([undefined, undefined, undefined]);
});
