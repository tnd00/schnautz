/*
 * 2.30: Der Tisch überlebt im Verzeichnis jeden Wechsel des Gastgebers. Echte Schlüssel und Meldungen (directory.ts,
 * dirkeys.ts) gegen einen nachgebauten Server: tisch_melden und tisch_schliessen aus tisch_nachfolger.sql und
 * tisch_nummer.sql (Swift-Repo), nur Schlüssel, Zeiten, Liste und Nummer der Partie. Aus der Durchsicht von web-sicherheit (24.12.2026), Gastgeber und Peer sind Attrappen.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toBot } from '../../src/game/flow';
import { seatGuest } from '../../src/game/seats';
import { newState } from '../../src/game/state';
import type { State } from '../../src/game/types';

vi.mock('../../src/net/host', () => ({ H: {}, hostCommit: vi.fn(), hostSend: vi.fn() }));
vi.mock('../../src/ui/native', () => ({ isApp: () => true }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/feedback', () => ({ toast: vi.fn() }));

const CODE = 'ABCDE';
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

type Row = { key: string; heirs: string[]; at: number; since: number | null; n: number | null };
const S = { row: null as Row | null, log: [] as (number | string)[], skip: false };
function server(name: string, b: Record<string, unknown>): number | string {
  const now = Date.now();
  const k = b.p_schluessel as string;
  if (name === 'tisch_schliessen') {
    if (S.row?.key === k) Object.assign(S.row, { at: Math.min(S.row.at, now - 91_000), heirs: [] });
    return 200;
  }
  const neu = b.p_neu as string | undefined;
  const heirs = b.p_nachfolger as string[];
  const { p_since = 0, p_n = -1 } = b as { p_since?: number; p_n?: number };
  // Nur mit Einsatz und nur beides zusammen, sonst zählt es wie nicht geschickt
  const gilt = b.p_stake != null && p_since > 0 && p_n >= 0 && p_n <= 100_000;
  const [since, n] = gilt ? [p_since, p_n] : [null, null];
  const row = S.row && S.row.at < now - 3_600_000 ? null : S.row;
  if (!row) {
    S.row = { key: neu ?? k, heirs, at: now, since, n };
    return 200;
  }
  const heir = row.key !== k && row.key !== neu;
  if (heir) {
    if (!row.heirs.includes(k)) return 'PT410';
    if (row.at > now - 75_000) return 'PT409';
    if (!neu || row.heirs.includes(neu)) return '22023';
  }
  const change = heir || (row.key === k && !!neu && neu !== k);
  // Keine 5 s nach der letzten übernommenen verwirft er eine Meldung, antwortet mit 200 und sagt es dazu. Nur eine neuere
  // Nummer nimmt er immer (W114)
  const newer = n !== null && (row.n === null || since! > row.since! || (since === row.since && n > row.n));
  S.skip = !change && !newer && row.at >= now - 5000;
  if (!S.skip) S.row = { key: change ? neu! : row.key, heirs, at: now, since, n };
  return 200;
}

/** Ein Gerät, das gerade Gastgeber ist */
interface Dev {
  dir: typeof import('../../src/net/directory');
  keys: typeof import('../../src/net/dirkeys');
  mem: Map<string, string>;
  peer: { open: boolean; fire: () => void; disconnect: ReturnType<typeof vi.fn> };
  conns: Map<string, { open: boolean }>;
  info: WeakMap<object, object>;
  seats: Record<string, string>;
  st: State;
}
let H: Record<string, unknown>;
let cur: Dev;
/** Letzter Schlüssel, den ein Gast bekommen hat */
let got: Record<string, string> = {};
let mode: 'ok' | 'lostReq' | 'lostResp' | 'late' | 'slowReq' = 'ok';
/** Meldungen, die noch nicht beim Server sind */
let slow: (() => void)[] = [];
let late: { dev: Dev; go: () => void }[] = [];

/** Frische Seite. `from`: dieselbe Person lädt neu und behält Speicher und Platzschlüssel */
async function dev(from?: Dev, stake = false): Promise<Dev> {
  vi.resetModules();
  const dir = await import('../../src/net/directory');
  const keys = await import('../../src/net/dirkeys');
  const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };
  (await import('../../src/game/open-guard')).setOpenGuard(guard);
  (await import('../../src/ui/app')).App.me = 'h';
  const host = await import('../../src/net/host');
  H = host.H as unknown as Record<string, unknown>;
  const st = newState('h', 'Host');
  st.rules.open = true;
  st.players[0].dh = 'ab'.repeat(8);
  if (stake)
    Object.assign(st, { rules: { ...st.rules, stake: 400 }, evening: { since: 7, games: 2, starts: 2, rows: [] } });
  seatGuest(st, 'b', 'Bea');
  seatGuest(st, 'c', 'Cem');
  const on: (() => void)[] = [];
  const peer = {
    open: true,
    on: (_: string, f: () => void) => on.push(f),
    disconnect: vi.fn(() => (peer.open = false)),
    fire: () => {
      peer.open = true;
      on.forEach((f) => f());
    },
  };
  const d: Dev = {
    dir,
    keys,
    peer,
    st,
    mem: from?.mem ?? new Map(),
    seats: from?.seats ?? {},
    conns: new Map(),
    info: new WeakMap(),
  };
  use(d);
  vi.mocked(host.hostSend).mockImplementation((conn, m) => {
    const pid = [...cur.conns].find(([, c]) => c === (conn as unknown))?.[0];
    if (m.t === 'dirkey' && pid) got[pid] = m.k;
  });
  return d;
}
function use(d: Dev): void {
  cur = d;
  Object.assign(H, { dirOn: true, conns: d.conns, info: d.info, peer: d.peer, keys: d.seats });
}
function join(d: Dev, ...pids: string[]): void {
  for (const pid of pids) {
    const c = { open: true };
    d.conns.set(pid, c);
    d.info.set(c, {});
    d.seats[pid] ??= 'k-' + pid;
  }
}
async function tick(d: Dev, ms = 0): Promise<void> {
  advance(ms);
  use(d);
  d.dir.dirTick(d.st, CODE);
  await flush();
}
async function run(d: Dev, ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 5000) await tick(d, 5000);
}
/** Übernahme nach einem Absturz mit dem Schlüssel aus `got`: Sekunden, bis der Server sie annimmt, sonst null */
async function take(d: Dev, key: string): Promise<number | null> {
  use(d);
  d.keys.renewKey(CODE, [key]);
  const t0 = Date.now();
  while (Date.now() - t0 < 200_000) {
    S.log = [];
    await tick(d, 5000);
    if (S.log.at(-1) === 200) return (Date.now() - t0) / 1000;
  }
  return null;
}
/** Tisch mit Bea und Cem, seit einer Minute offen */
async function table(stake = false): Promise<Dev> {
  const a = await dev(undefined, stake);
  await tick(a);
  // Einen Platzschlüssel hat auch, wer den Tisch einmal übernommen hat
  a.seats.h = 'k-h';
  join(a, 'b', 'c');
  await run(a, 60_000);
  expect(S.row!.heirs).toEqual([got.b, got.c]);
  return a;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: 1_798_000_000_000 });
  Object.assign(S, { row: null, log: [] });
  got = {};
  mode = 'ok';
  late = [];
  slow = [];
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => cur.mem.get(k) ?? null,
      setItem: (k: string, v: string) => void cur.mem.set(k, v),
      removeItem: (k: string) => void cur.mem.delete(k),
    },
  });
  vi.stubGlobal('location', { hostname: 'localhost' });
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    const m = mode;
    if (m === 'lostReq') throw new Error('weg');
    if (m === 'slowReq') await new Promise<void>((go) => slow.push(go));
    S.skip = false;
    const r = server(url.split('/').at(-1)!, JSON.parse(init.body) as Record<string, unknown>);
    const { skip } = S;
    S.log.push(r);
    if (m === 'lostResp') throw new Error('weg');
    const d = cur;
    if (m === 'late') await new Promise<void>((go) => late.push({ dev: d, go }));
    return r === 200
      ? new Response(JSON.stringify({ gesperrt: [], ...(skip ? { verworfen: true } : {}) }))
      : new Response(JSON.stringify({ code: r }), { status: r === 'PT409' ? 409 : r === 'PT410' ? 410 : 400 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Absturz im ruhigen Betrieb: Der Nachfolger bekommt den Tisch nach der Wartezeit', async () => {
  await table();
  expect(await take(await dev(), got.b)).toBeLessThanOrEqual(80);
});

it.each([0, 5000, 15_000, 45_000])('Gastgeber lädt neu und fällt %i ms danach aus', async (gap) => {
  const a = await table();
  const { b, c } = got;
  advance(4000);
  const again = await dev(a);
  await tick(again);
  expect(S.row!.heirs).toEqual([b, c]);
  join(again, 'b', 'c');
  await run(again, gap);
  // Wer neu verbunden ist, bekommt denselben Schlüssel noch einmal
  expect(got).toEqual({ b, c });
  advance(60_000);
  expect(await take(await dev(), b)).not.toBeNull();
});

it('Netzwechsel: Alle Verbindungen reißen ab, dann fällt der Gastgeber aus', async () => {
  const a = await table();
  a.conns.forEach((c) => (c.open = false));
  a.peer.open = false;
  await tick(a, 5000);
  a.peer.fire();
  await run(a, 40_000);
  expect(S.row!.heirs).toEqual([got.b, got.c]);
  advance(60_000);
  expect(await take(await dev(), got.c)).not.toBeNull();
});

it('Zwei Abstürze: Cem ist schon bei Bea, sie fällt aus, bevor der Server sie nimmt', async () => {
  await table();
  const cem = got.c;
  advance(30_000);
  const bea = await dev();
  bea.keys.renewKey(CODE, [got.b]);
  join(bea, 'c');
  await tick(bea);
  expect(S.log.at(-1)).toBe('PT409');
  await run(bea, 10_000);
  // Einen neuen bekommt er erst, wenn der Server den kennt. Bis dahin gilt sein alter
  expect(got.c).toBe(cem);
  expect(await take(await dev(), got.c)).not.toBeNull();
});

it('nach der Übernahme bekommen die anderen bald neue Schlüssel, die alten gelten nicht mehr', async () => {
  await table();
  const cem = got.c;
  advance(60_000);
  const bea = await dev();
  join(bea, 'c');
  expect(await take(bea, got.b)).not.toBeNull();
  await run(bea, 15_000);
  expect(got.c).not.toBe(cem);
  expect(S.row!.heirs).toEqual([got.c]);
});

it.each([3000, 6000, 9000])('geordnete Übergabe, der Neue fällt nach %i ms aus', async (gap) => {
  const a = await table();
  const chain = a.keys.chainOf(CODE);
  a.keys.dropKeys(CODE);
  advance(2000);
  const bea = await dev();
  bea.keys.renewKey(CODE, chain);
  join(bea, 'c');
  await tick(bea);
  await tick(bea, gap);
  // Die erste Meldung hat die Liste ersetzt, also bekommt Cem auch gleich mit ihr seinen neuen Schlüssel
  expect(S.row!.heirs).toEqual([got.c]);
  advance(60_000);
  expect(await take(await dev(), got.c)).not.toBeNull();
});

it.each([
  ['geordnet', 5, 5],
  ['nach einem Absturz mit einer kleineren', 1, 1],
])('W114: Wer den Tisch %s übernimmt, meldet die Nummer aus seinem Stand', async (how, starts, n) => {
  const a = await table(true);
  expect(S.row).toMatchObject({ since: 7, n: 2 });
  const chain = a.keys.chainOf(CODE);
  const bea = await dev(undefined, true);
  bea.st.evening!.starts = starts;
  if (how === 'geordnet') {
    bea.keys.renewKey(CODE, chain);
    await tick(bea, 1000);
  } else expect(await take(bea, got.b)).not.toBeNull();
  expect(S.row).toMatchObject({ since: 7, n });
});

it('Allein am Tisch, der Tab ist versteckt und taktet einmal je Minute: keine Trennung', async () => {
  const a = await dev();
  a.st.players.splice(1);
  for (let i = 0; i < 10; i++) await tick(a, 60_000);
  expect(a.peer.disconnect).not.toHaveBeenCalled();
  expect(S.log).toHaveLength(10);
});

it('Wer geht, steht nicht mehr in der nächsten Meldung, ein neuer Mensch am Platz bekommt einen eigenen', async () => {
  const a = await table();
  const cem = got.c;
  toBot(a.st, 'c');
  await run(a, 15_000);
  expect(S.row!.heirs).toEqual([got.b]);
  a.st.players[2].bot = false;
  a.seats.c = 'k-neu';
  join(a, 'c');
  await run(a, 25_000);
  const dora = got.c;
  expect(dora).not.toBe(cem);
  expect(S.row!.heirs).toEqual([got.b, dora]);
  // Auch wenn der Platz zwischen zwei Meldungen wechselt
  a.seats.c = 'k-noch-neuer';
  join(a, 'c');
  await run(a, 25_000);
  expect(got.c).not.toBe(dora);
  expect(S.row!.heirs).toEqual([got.b, got.c]);
});

it('Eine Meldung, die der Server still verwirft, zählt für neue Schlüssel nicht', async () => {
  const a = await table();
  // Neu geladen, gleich danach setzt sich Dora: Diese Meldung kommt zu dicht nach der letzten
  while (Date.now() - S.row!.at > 1000) await tick(a, 5000);
  seatGuest(a.st, 'd', 'Dora');
  const again = await dev(a);
  seatGuest(again.st, 'd', 'Dora');
  join(again, 'b', 'c', 'd');
  await tick(again, 1000);
  expect(S.log.at(-1)).toBe(200);
  expect(S.row!.heirs).toHaveLength(2);
  expect(got.d).toBeUndefined();
  await run(again, 15_000);
  expect(S.row!.heirs).toEqual([got.b, got.c, got.d]);
});

it('Stillstand: erst neu anmelden, und um Coins gilt nichts mehr als bestätigt, bis der Server es neu sagt', async () => {
  for (const stake of [false, true]) {
    S.row = null;
    const a = await table(stake);
    const sure = () => a.dir.dirSure(a.st, CODE, Date.now());
    expect(sure()).toBe('ok');
    S.log = [];
    await tick(a, 90_000);
    expect(a.peer.disconnect).toHaveBeenCalledTimes(1);
    expect(S.log).toEqual([]);
    if (stake) expect(sure()).toBe('wait');
    // Dasselbe, wenn die Leitung beim Aufwachen schon als getrennt gemeldet ist
    a.peer.fire();
    await run(a, 20_000);
    expect(sure()).toBe('ok');
    a.peer.open = false;
    await tick(a, 90_000);
    if (stake) expect(sure()).toBe('wait');
    S.log = [];
    a.peer.fire();
    await tick(a, 1000);
    expect(S.log).toEqual([200]);
    await run(a, 10_000);
    expect(sure()).toBe('ok');
    expect(a.peer.disconnect).toHaveBeenCalledTimes(1);
  }
});

it('Kette aus drei Schlüsseln: Jeder Wechsel kommt nach zehn Sekunden, nicht nach dreißig', async () => {
  const [K1, K2, K3] = ['a1', 'b2', 'c3'].map((x) => x.repeat(12));
  const b = await dev();
  S.row = { key: K1, heirs: [], at: Date.now() - 20_000, since: null, n: null };
  b.keys.setChain(CODE, [K1, K2, K3]);
  await tick(b);
  expect(S.row.key).toBe(K2);
  await run(b, 10_000);
  expect(S.row.key).toBe(K3);
});

it('Zufall: Übergaben, verlorene und späte Antworten, Neuladen. Am Ende gilt der Schlüssel des Gastgebers', async () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(x: readonly T[]): T => x[Math.floor(rnd() * x.length)];
  const answerLate = async (h: Dev) => {
    const l = late.shift();
    if (!l) return;
    use(l.dev);
    l.go();
    await flush();
    use(h);
  };
  for (let r = 0; r < 60; r++) {
    S.row = null;
    late = [];
    let h = await dev();
    const trace: string[] = [];
    await tick(h);
    for (let i = 0; i < 10; i++) {
      const what = pick([
        'ok',
        'ok',
        'lostReq',
        'lostResp',
        'late',
        'lädt neu',
        'gibt',
        'gibt',
        'scheitert',
        'Antwort',
      ]);
      trace.push(what);
      const ms = pick([500, 7000, 11_000, 31_000]);
      if (what === 'ok' || what === 'lostReq' || what === 'lostResp' || what === 'late') {
        mode = what;
        await tick(h, ms);
        mode = 'ok';
      } else if (what === 'lädt neu') {
        advance(ms);
        const gone = h;
        late = late.filter((x) => x.dev !== gone);
        h = await dev(h);
        await tick(h);
      } else if (what === 'Antwort') await answerLate(h);
      else {
        advance(ms);
        use(h);
        const chain = h.keys.chainOf(CODE);
        // Eine späte Antwort trifft auch zwischen Senden und Bestätigung ein
        if (rnd() < 0.5) await answerLate(h);
        if (what === 'scheitert') h.keys.renewKey(CODE);
        else {
          h.keys.dropKeys(CODE);
          h = await dev();
          h.keys.renewKey(CODE, chain);
        }
      }
    }
    while (late.length) await answerLate(h);
    S.log = [];
    for (let i = 0; i < 5; i++) {
      await tick(h, 31_000);
      if (!h.peer.open) h.peer.fire();
      await tick(h);
    }
    use(h);
    expect(h.keys.chainOf(CODE), trace.join(', ')).toEqual([S.row!.key]);
    expect(new Set(S.log), trace.join(', ')).toEqual(new Set([200]));
  }
}, 120_000);

it('Kommt eine Meldung von vor einem Schlüsselwechsel spät an, gilt der Tisch nicht als verloren', async () => {
  const a = await table(true);
  mode = 'slowReq';
  await run(a, 35_000);
  expect(slow).toHaveLength(1);
  mode = 'ok';
  // Gescheiterte Übergabe (failed in handover.ts): Der Stand samt Schlüssel kann angekommen sein
  a.keys.renewKey(CODE);
  await run(a, 10_000);
  expect(S.row!.key).toBe(a.keys.chainOf(CODE)[0]);
  S.log = [];
  slow[0]();
  await flush();
  expect([S.log, a.dir.dirLost(a.st)]).toEqual([['PT410'], false]);
});
