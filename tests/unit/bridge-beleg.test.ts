/*
 * Brücke 3 (2.30): Um Coins meldet die App ihr Konto beim Server an, bevor es an den Platz geht. Die Beispiele
 * nachricht-beleg.json, befehl-beleg*.json und nachricht-error-beleg.json entstehen hier (neu schreiben mit
 * BRIDGE_FIXTURES=1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REJECT_TEXT } from '../../src/content/texts/reject';
import type { Action, State } from '../../src/game/types';

vi.mock('../../src/ui/screens', async (orig) => ({ ...(await orig<object>()), screenNow: 'lobby' }));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '', hidden: true }) }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), unlockAudio: vi.fn() }));
/** Was die Brücke an den Tisch schickt */
const acts = vi.hoisted(() => [] as Action[]);
vi.mock('../../src/net/dispatch', async (orig) => ({ ...(await orig<object>()), doAct: (a: Action) => acts.push(a) }));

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
function example(f: string, is: unknown): Record<string, unknown> {
  const url = new URL(f, DIR);
  if (process.env.BRIDGE_FIXTURES) writeFileSync(url, `${JSON.stringify(is, null, 2)}\n`);
  const o = JSON.parse(readFileSync(url, 'utf8')) as Record<string, unknown>;
  expect(o, f).toEqual(JSON.parse(JSON.stringify(is)));
  return o;
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
const NEW = '9a1d4c7e-2b3f-4e5a-8c6d-0f1e2d3c4b5a';
const N1 = 'n-4f1c09ab77de';
const N2 = 'n-0b52e6d1c3aa';

let br: typeof import('../../src/native/bridge');
let App: typeof import('../../src/ui/app').App;
let watch: typeof import('../../src/ui/app').watch;
let G: typeof import('../../src/net/guest').G;
let viewFor: typeof import('../../src/game/view').viewFor;
let posted: Record<string, unknown>[];
let st: State;

const asks = () => posted.filter((m) => m.e === 'beleg').map((m) => m.beleg);
const errors = () => posted.filter((m) => m.e === 'error');
const accs = () => acts.flatMap((a) => (a.type === 'acc' ? [a.id] : []));
/** Die Zeit läuft im Takt der Brücke */
const run = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
};
const see = async () => {
  App.view = viewFor(st, App.me);
  watch.fn?.();
  await flush();
};
const TEXT = REJECT_TEXT['stake.proof'] as string;
const refuse = async () => {
  watch.rej?.('stake.proof', 'acc', TEXT);
  await flush();
};

beforeEach(async () => {
  posted = [];
  acts.length = 0;
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: 1_798_000_000_000 });
  br = await import('../../src/native/bridge');
  ({ App, watch } = await import('../../src/ui/app'));
  ({ G } = await import('../../src/net/guest'));
  ({ viewFor } = await import('../../src/game/view'));
  const { newState, addPlayer } = await import('../../src/game/state');
  st = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  Object.assign(st.rules, { open: true, stake: 400, fill: false });
  Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', net: 'online' });
  G.nonce = N1;
  br.initBridge();
  await see();
});
afterEach(() => {
  Object.assign(App, { role: null, view: null, code: '', me: '', coins: false });
  G.nonce = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const account = async (id: string | null) => {
  br.frame.send({ t: 'account', id });
  await flush();
};
const answer = async (beleg: string, ok: boolean) => {
  br.frame.send({ t: 'beleg', beleg, ok });
  await flush();
};

it('Erst anmelden, dann das Konto an den Platz', async () => {
  await account(ACC);
  example(
    'nachricht-beleg.json',
    posted.find((m) => m.e === 'beleg'),
  );
  expect([asks(), accs()]).toEqual([[N1], []]);
  await run(1000);
  expect([asks(), accs()]).toEqual([[N1], []]);
  br.frame.send(example('befehl-beleg.json', { t: 'beleg', beleg: N1, ok: true }));
  await flush();
  expect(accs()).toEqual([ACC]);
  st.players[1].acc = ACC;
  await see();
  await run(60_000);
  expect([asks(), accs()]).toEqual([[N1], [ACC]]);
});

it('Ohne Antwort oder bei nein kommt die Bitte neu, nach dreien seltener', async () => {
  await account(ACC);
  br.frame.send(example('befehl-beleg-nein.json', { t: 'beleg', beleg: N1, ok: false }));
  await run(4000);
  expect(asks()).toHaveLength(1);
  await run(1500);
  expect(asks()).toHaveLength(2);
  await run(5000);
  expect(asks()).toHaveLength(3);
  await run(25_000);
  expect(asks()).toHaveLength(3);
  await run(6000);
  expect(asks()).toHaveLength(4);
  expect(accs()).toEqual([]);
  await answer(N1, true);
  expect(accs()).toEqual([ACC]);
});

it('Neue Verbindung: neue Anmeldung, die späte Antwort zur alten zählt nicht', async () => {
  await account(ACC);
  // Beim Verbinden ist der Wert kurz leer
  G.nonce = '';
  await run(1000);
  G.nonce = N2;
  await run(500);
  expect(asks()).toEqual([N1, N2]);
  await answer(N1, true);
  expect(accs()).toEqual([]);
  await answer(N2, true);
  expect(accs()).toEqual([ACC]);
});

it('Reißt die Verbindung danach ab, geht das Konto nach neuer Anmeldung noch einmal hinaus', async () => {
  await account(ACC);
  await answer(N1, true);
  // Der Gastgeber wartet noch auf den Server, die Versuche sind verbraucht
  await run(20_000);
  expect(accs()).toHaveLength(3);
  G.nonce = N2;
  await run(500);
  await answer(N2, true);
  expect([asks(), accs()]).toEqual([
    [N1, N2],
    [ACC, ACC, ACC, ACC],
  ]);
});

it('Steht das Konto noch am Platz, braucht eine neue Verbindung keine Anmeldung', async () => {
  st.players[1].acc = ACC;
  await see();
  await account(ACC);
  G.nonce = N2;
  await run(30_000);
  expect([asks(), accs()]).toEqual([[], []]);
});

it('Sagt der Gastgeber nein, auch spät, meldet sich die App neu an, nach drei Absagen ist Schluss', async () => {
  await account(ACC);
  await answer(N1, true);
  await run(20_000);
  for (let i = 1; i < 3; i++) {
    acts.length = 0;
    await refuse();
    expect(errors()).toEqual([]);
    await run(4000);
    expect(asks()).toHaveLength(i);
    await run(1500);
    expect(asks()).toHaveLength(i + 1);
    await answer(N1, true);
    expect(accs()).toEqual([ACC]);
  }
  await refuse();
  expect(errors()).toEqual([
    example('nachricht-error-beleg.json', { e: 'error', op: 'account', code: 'stake.proof', text: TEXT }),
  ]);
  await run(120_000);
  expect(asks()).toHaveLength(3);
  // Ein Gastgeber, der nicht aufhört, stört die App nicht weiter
  await refuse();
  expect(errors()).toHaveLength(1);
  await run(10_000);
  // Nennt die App ihr Konto noch einmal, geht es von vorn los
  await account(ACC);
  expect(asks()).toHaveLength(4);
});

it('Schickt die App ihr Konto mit jeder Antwort noch einmal, dreht sich nichts im Kreis', async () => {
  await account(ACC);
  await answer(N1, true);
  for (let i = 0; i < 5; i++) await account(ACC);
  expect(asks()).toEqual([N1]);
});

it('Anderes Konto: neue Anmeldung auf derselben Verbindung. Abmelden geht ohne', async () => {
  await account(ACC);
  await answer(N1, true);
  await account(NEW);
  expect([asks(), accs()]).toEqual([[N1, N1], [ACC]]);
  await answer(N1, true);
  expect(accs()).toEqual([ACC, NEW]);
  st.players[1].acc = NEW;
  await see();
  await account(null);
  expect([asks().length, accs()]).toEqual([2, [ACC, NEW, null]]);
});

it('Gastgeber und Tische ohne Einsatz brauchen keine Anmeldung', async () => {
  delete st.rules.stake;
  await see();
  await account(ACC);
  expect([asks(), accs()]).toEqual([[], [ACC]]);
  // Kommt der Einsatz erst später dazu, räumt der Gastgeber das Konto und die App beweist es
  st.rules.stake = 400;
  await see();
  expect(asks()).toEqual([N1]);
  App.role = 'host';
  App.me = 'h';
  posted.length = 0;
  acts.length = 0;
  await see();
  expect([asks(), accs()]).toEqual([[], [ACC]]);
});

it.each(['VITE_NO_LIVE', 'VITE_UPDATE_BASE'])('Ein Testbau (%s) bittet die App nie um eine Anmeldung', async (k) => {
  vi.stubEnv(k, '1');
  await account(ACC);
  expect([asks(), accs()]).toEqual([[], [ACC]]);
});

it('Je Verbindung zählt nur der erste Einmalwert des Gastgebers', async () => {
  const { guestMsg } = await import('../../src/net/guest');
  await account(ACC);
  for (let i = 0; i < 20; i++) guestMsg({ t: 'nonce', n: `n-00000000000${i % 10}` });
  await run(1000);
  expect([G.nonce, asks()]).toEqual([N1, [N1]]);
  // Beim Verbinden ist er leer
  G.nonce = '';
  guestMsg({ t: 'nonce', n: N2 });
  expect(G.nonce).toBe(N2);
});

it('Einen krummen Einmalwert vom Gastgeber bekommt die App nicht', async () => {
  G.nonce = 'n-<script>';
  await account(ACC);
  G.nonce = 'x'.repeat(65);
  await run(10_000);
  expect([asks(), accs()]).toEqual([[], []]);
});

it.each([{ t: 'beleg' }, { t: 'beleg', beleg: N1 }, { t: 'beleg', beleg: 7, ok: true }, { t: 'beleg', ok: true }])(
  'Krumme Antwort %j zählt nicht',
  (c) => expect(br.asCommand(c)).toBeNull(),
);
