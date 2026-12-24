/*
 * 2.30: Beweis fürs Konto (src/net/beleg.ts) am Draht: echtes hostMsg und echte Frage (directory.ts) gegen einen
 * nachgebauten Server, der sich wie konto_platz und tisch_belege aus der Migration (Swift-Repo) Konto, Code und
 * Einmalwert merkt, eine Zeile je Konto.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));

import { act } from '../../src/game/actions';
import { setOpenGuard } from '../../src/game/open-guard';
import { addPlayer, newState } from '../../src/game/state';
import type { Action } from '../../src/game/types';
import { accSaid } from '../../src/net/beleg';
import { setChain } from '../../src/net/dirkeys';
import { H, hostMsg } from '../../src/net/host';
import { App } from '../../src/ui/app';

type Msg = Record<string, unknown>;
const CODE = 'ABCDE';
const TOM = 'p-00000000000a';
const EVA = 'p-00000000000b';
const ACC = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const OTHER = '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const HOST = '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

const conn = (nonce: string) => {
  const sent: Msg[] = [];
  const c = { open: true, sent, send: (m: Msg) => void sent.push(m), close: () => undefined, on: () => undefined };
  H.info.set(c as unknown as DataConnection, { seen: 0, chat: 0, replaced: false, nonce });
  return c;
};
type Conn = ReturnType<typeof conn>;
const wire = (c: Conn): DataConnection => c as unknown as DataConnection;
/** Diese Verbindung sitzt jetzt auf dem Platz */
function sit(pid: string, nonce: string): Conn {
  const c = conn(nonce);
  H.info.get(wire(c))!.pid = pid;
  H.conns.set(pid, wire(c));
  return c;
}
const seat = (id = TOM) => H.st!.players.find((p) => p.id === id)!;
const errs = (c: Conn) => c.sent.filter((m) => m.t === 'err').map((m) => m.e);

/** Server: Anmeldungen je Konto, gültiger Schlüssel des Tisches, alle Fragen */
const S = { at: new Map<string, string>(), key: '' as string, asked: [] as Msg[] };
/** Wie konto_platz: Das Konto kommt aus der Anmeldung, nie aus dem Aufruf */
const register = (acc: string, beleg: string, code = CODE) => S.at.set(acc, `${code}|${beleg}`);
let mode: 'ok' | 'down' | '500' | 'short' | 'null' | 'hold' = 'ok';
let held: (() => void)[] = [];
async function server(url: string, init: { body: string }): Promise<Response> {
  if (!url.endsWith('/tisch_belege')) return new Response('{"gesperrt":[]}');
  const b = JSON.parse(init.body) as { p_code: string; p_schluessel: string; p_konten: string[]; p_belege: string[] };
  S.asked.push(b);
  if (mode === 'down') throw new Error('weg');
  if (mode === '500') return new Response('kaputt', { status: 500 });
  if (!S.key) return new Response('{"code":"PT409"}', { status: 409 });
  if (S.key !== b.p_schluessel) return new Response('{"code":"PT410"}', { status: 410 });
  const belegt = b.p_konten.map((k, i) => S.at.get(k) === `${b.p_code}|${b.p_belege[i]}`);
  if (mode === 'hold') await new Promise<void>((go) => held.push(go));
  return new Response(
    JSON.stringify({ belegt: mode === 'short' ? [] : mode === 'null' ? [null] : belegt, gesetzt: null }),
  );
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const pass = async (ms: number) => {
  await flush();
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
};
const say = (c: Conn, a: Action) => hostMsg(wire(c), { t: 'act', a });
const name = async (c: Conn, id: string | null) => {
  say(c, { type: 'acc', id });
  await pass(0);
};

let now = 1_798_000_000_000;
let tom: Conn;
beforeEach(() => {
  now += 1_000_000;
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now });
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
  vi.stubGlobal('fetch', server);
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  Object.assign(App, { role: 'host', me: 'h', code: CODE });
  const st = newState('h', 'Mia');
  addPlayer(st, TOM, 'Tom');
  addPlayer(st, EVA, 'Eva');
  Object.assign(st.rules, { open: true, fill: false, stake: 400 });
  st.players[0].acc = HOST;
  // Nicht live: hostCommit speichert und verschickt nichts
  Object.assign(H, { live: false, keys: {}, alias: {}, conns: new Map(), coins: new Set(), st });
  S.at.clear();
  Object.assign(S, { key: 'a'.repeat(24), asked: [] });
  setChain(CODE, [S.key]);
  mode = 'ok';
  held = [];
  tom = sit(TOM, 'n-tom1');
});
afterEach(() => {
  setOpenGuard(null);
  H.st = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('Erst mit der Bestätigung steht das Konto am Platz', async () => {
  register(ACC, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC.toUpperCase());
  expect(S.asked).toEqual([{ p_code: CODE, p_schluessel: S.key, p_konten: [ACC], p_belege: ['n-tom1'] } satisfies Msg]);
  expect(JSON.stringify(H.st)).not.toContain(ACC);
  expect(accSaid(TOM)).toBe(false);
  held[0]();
  await pass(0);
  expect(accSaid(TOM)).toBe(true);
  expect(seat().acc).toBe(ACC);
  expect(errs(tom)).toEqual([]);
});

it.each([
  ['das Konto einer anderen Person', () => register(ACC, 'n-eva1')],
  ['ein Konto, das niemand angemeldet hat', () => undefined],
  ['eine Anmeldung an einem anderen Tisch', () => register(ACC, 'n-tom1', 'ZZZZZ')],
  ['der Einmalwert der vorigen Verbindung', () => register(ACC, 'n-tom0')],
])('Nein: %s', async (_, prepare) => {
  prepare();
  await name(tom, ACC);
  expect(seat()).not.toHaveProperty('acc');
  expect(tom.sent).toEqual([{ t: 'err', e: 'stake.proof', act: 'acc' }]);
  expect(accSaid(TOM)).toBe(true);
  // Gefragt wird danach erst wieder, wenn der Gast es noch einmal nennt
  await pass(60_000);
  expect(S.asked).toHaveLength(1);
  register(ACC, 'n-tom1');
  await name(tom, ACC);
  expect(seat().acc).toBe(ACC);
});

it.each(['down', '500', 'short', 'null'] as const)(
  'Unklar (%s) ist kein Nein, alle 5 s kommt die Frage neu',
  async (m) => {
    register(ACC, 'n-tom1');
    mode = m;
    await name(tom, ACC);
    // Der Gast schickt es von selbst mehrmals, das fragt nicht öfter
    await name(tom, ACC);
    await pass(4900);
    expect(S.asked).toHaveLength(1);
    await pass(200);
    expect(S.asked).toHaveLength(2);
    expect(seat()).not.toHaveProperty('acc');
    expect([errs(tom), accSaid(TOM)]).toEqual([[], false]);
    mode = 'ok';
    await pass(5000);
    expect(seat().acc).toBe(ACC);
    await pass(60_000);
    expect(S.asked).toHaveLength(3);
  },
);

it('Hängt eine Anfrage, kommt nach 8 s die nächste, und ihre späte Antwort zählt nicht mehr', async () => {
  mode = 'hold';
  await name(tom, ACC);
  await pass(7900);
  // Wer jetzt dazukommt, wartet nur auf die hängende
  const eva = sit(EVA, 'n-eva1');
  register(OTHER, 'n-eva1');
  await name(eva, OTHER);
  expect(S.asked).toHaveLength(1);
  mode = 'ok';
  register(ACC, 'n-tom1');
  await pass(200);
  await pass(1000);
  expect([S.asked.length, seat().acc, seat(EVA).acc]).toEqual([2, ACC, OTHER]);
  held[0]();
  await pass(0);
  expect([seat().acc, errs(tom)]).toEqual([ACC, []]);
});

it('Nach einem Wechsel zu früh (PT409) oder noch der alte Schlüssel (PT410): weiter fragen', async () => {
  register(ACC, 'n-tom1');
  const key = S.key;
  S.key = '';
  await name(tom, ACC);
  await pass(20_000);
  S.key = 'b'.repeat(24);
  await pass(5000);
  expect(S.asked.length).toBeGreaterThan(4);
  expect(S.asked.at(-1)!.p_schluessel).toBe(key);
  expect([seat().acc, errs(tom)]).toEqual([undefined, []]);
  setChain(CODE, [S.key]);
  await pass(5000);
  expect(seat().acc).toBe(ACC);
});

it('Neu verbunden: Die späte Antwort zur alten Verbindung setzt nichts, die neue braucht einen neuen Beweis', async () => {
  register(ACC, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC);
  const again = sit(TOM, 'n-tom2');
  mode = 'ok';
  held[0]();
  await pass(0);
  expect(seat()).not.toHaveProperty('acc');
  expect(accSaid(TOM)).toBe(false);
  await name(again, ACC);
  await pass(1000);
  expect(errs(again)).toEqual(['stake.proof']);
  register(ACC, 'n-tom2');
  await name(again, ACC);
  await pass(1000);
  expect(seat().acc).toBe(ACC);
});

it.each(['zu', 'weg'])('Verbindung %s: keine Frage und kein Konto mehr', async (how) => {
  mode = 'down';
  register(ACC, 'n-tom1');
  await name(tom, ACC);
  if (how === 'zu') tom.open = false;
  else H.conns.delete(TOM);
  mode = 'ok';
  await pass(30_000);
  expect([S.asked.length, seat().acc]).toEqual([1, undefined]);
});

it('Anderes Konto genannt: Nur das letzte zählt', async () => {
  register(ACC, 'n-tom1');
  register(OTHER, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC);
  await name(tom, OTHER);
  mode = 'ok';
  held[0]();
  await pass(0);
  expect(seat()).not.toHaveProperty('acc');
  await pass(1000);
  expect(seat().acc).toBe(OTHER);
});

it('Abgemeldet, während die Frage läuft', async () => {
  register(ACC, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC);
  await name(tom, null);
  // Wer sich abmeldet, wartet auf nichts mehr
  expect(accSaid(TOM)).toBe(true);
  held[0]();
  await pass(10_000);
  expect([S.asked.length, seat().acc, errs(tom)]).toEqual([1, undefined, []]);
});

it('Steht das Konto schon am Platz, fragt niemand. Ein anderes löst es sofort ab, samt „Bereit“', async () => {
  Object.assign(seat(), { acc: ACC, ready: true });
  await name(tom, ACC);
  expect([S.asked.length, seat().acc, seat().ready]).toEqual([0, ACC, true]);
  mode = 'down';
  await name(tom, OTHER);
  expect([S.asked.length, seat().acc, seat().ready]).toEqual([1, undefined, false]);
});

it('Kommt das Konto nach einem Absturz erst wieder an, bleibt „Bereit“ stehen (W100)', async () => {
  seat().ready = true;
  register(ACC, 'n-tom1');
  await name(tom, ACC);
  expect([seat().acc, seat().ready]).toEqual([ACC, true]);
});

it('Was ohnehin nicht geht, lehnt der Gastgeber ohne Frage ab', async () => {
  register(ACC, 'n-tom1');
  seat(EVA).acc = ACC;
  await name(tom, ACC);
  delete seat(EVA).acc;
  H.st!.phase = 'play';
  await name(tom, ACC);
  expect([errs(tom), S.asked.length]).toEqual([['acc.taken', 'acc.locked'], 0]);
});

it('Beginnt die Partie, während die Frage läuft, bleibt der Platz, wie er war', async () => {
  register(ACC, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC);
  H.st!.phase = 'play';
  held[0]();
  await pass(0);
  expect([seat().acc, errs(tom)]).toEqual([undefined, ['acc.locked']]);
});

it('Zwei Gäste warten: eine Frage, jede Antwort an ihren Platz', async () => {
  const eva = sit(EVA, 'n-eva1');
  register(OTHER, 'n-eva1');
  say(tom, { type: 'acc', id: ACC });
  say(eva, { type: 'acc', id: OTHER });
  await pass(0);
  expect(S.asked).toHaveLength(1);
  expect(S.asked[0]).toMatchObject({ p_konten: [ACC, OTHER], p_belege: ['n-tom1', 'n-eva1'] });
  expect([seat().acc, seat(EVA).acc]).toEqual([undefined, OTHER]);
  expect([errs(tom), errs(eva)]).toEqual([['stake.proof'], []]);
});

it('Wer ständig andere Konten nennt, löst höchstens eine Frage je Sekunde aus', async () => {
  mode = 'down';
  for (let i = 0; i < 30; i++) {
    await name(tom, i % 2 ? ACC : OTHER);
    await pass(100);
  }
  expect(S.asked.length).toBeLessThanOrEqual(4);
});

it('Ohne Einsatz merkt sich der Gastgeber kein Konto, mit dem Einsatz fällt ein altes an jedem Platz weg', async () => {
  const st = H.st!;
  Object.assign(st.rules, { open: false });
  delete st.rules.stake;
  await name(tom, ACC);
  expect([seat().acc, S.asked.length, errs(tom)]).toEqual([undefined, 0, []]);
  seat().acc = ACC;
  expect(act(st, 'h', { type: 'rules', rules: { open: true, stake: 400 } })).toBeNull();
  expect(st.rules).toMatchObject({ open: true, stake: 400 });
  expect([st.players[0].acc, seat().acc]).toEqual([undefined, undefined]);
  // Eine Änderung danach räumt nichts mehr
  register(ACC, 'n-tom1');
  await name(tom, ACC);
  expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 30 } })).toBeNull();
  expect(seat().acc).toBe(ACC);
});

it.each(['VITE_NO_LIVE', 'VITE_UPDATE_BASE'])('Ein Testbau (%s) fragt den Server nicht', async (k) => {
  vi.stubEnv(k, '1');
  await name(tom, ACC);
  expect([S.asked.length, seat().acc]).toEqual([0, ACC]);
});

it('Fällt der Einsatz weg, während die Frage läuft, zählt die Antwort nicht', async () => {
  register(ACC, 'n-tom1');
  mode = 'hold';
  await name(tom, ACC);
  delete H.st!.rules.stake;
  held[0]();
  await pass(10_000);
  expect([seat().acc, S.asked.length, errs(tom)]).toEqual([undefined, 1, []]);
});
