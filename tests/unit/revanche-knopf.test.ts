/*
 * Fordert nach der Partie jemand Revanche, heißt der Knopf des Siegers weiter „Neue Partie“, und derselbe Tipp nimmt an
 * (Party-Abend 29.12.2026, Punkt 9). Echter Gastgeber (hostCommit) und echter Tisch (applyView), die App hört als
 * Tischstück mit.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { reignOf } from '../../src/game/games';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import type { J } from '../../src/native/tisch/base';
import { command, flush, start } from '../../src/native/tisch/index';
import { resetClock } from '../../src/net/clock';
import { H, hostCommit, resetHostTimers } from '../../src/net/host';
import { newRateBook } from '../../src/net/rate';
import { App } from '../../src/ui/app';
import { playOut, rngF } from './helpers';

vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: vi.fn() }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(() => vi.fn()) }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
// Die KI fordert hier nur, wenn der Test es sagt
vi.mock('../../src/net/bots', async (orig) => ({ ...(await orig<object>()), botTick: vi.fn(), botChatter: vi.fn() }));

/** Element, das alles schluckt */
const element = (): object => ({
  style: { setProperty: vi.fn(), removeProperty: vi.fn() },
  dataset: {},
  classList: { add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), contains: (c: string) => c === 'ingame' },
  append: vi.fn(),
  appendChild: vi.fn(),
  remove: vi.fn(),
  setAttribute: vi.fn(),
  addEventListener: vi.fn(),
  querySelector: () => null,
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
});

let sent: unknown[] = [];
let tag = 1_810_000_000_000;
const szene = (): J => (JSON.parse(sent.filter((m) => typeof m === 'string').at(-1) as string) as { szene: J }).szene;
const knopf = (): unknown =>
  ((szene().ergebnis as J).leiste as { knoepfe: J[] }).knoepfe.find((k) => k.id === 'ready')?.text;

beforeEach(() => {
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) => (q === '#announce' ? element() : null),
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    documentElement: element(),
    body: element(),
    head: element(),
    createElement: element,
  });
  vi.stubGlobal('window', {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.useFakeTimers({ now: (tag += 1e7) });
  sent = [];
});
afterEach(() => {
  command({ t: 'tisch', an: false });
  resetHostTimers();
  resetClock();
  Object.assign(H, { st: null, live: false });
  Object.assign(App, { me: '', role: null, view: null, code: '', holdUntil: 0, zerHide: '' });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Shithead zu dritt, zu Ende gespielt: Lena (Gastgeber) hat gewonnen, `wer` ist Shithead. Ben ist ein Mensch */
function ende(wer: 'ben' | 'ki'): { st: State; ki: string } {
  for (let seed = 1; seed < 400; seed++) {
    const rng = rngF(seed);
    const st = newState('h', 'Lena');
    addPlayer(st, 'ben', 'Ben');
    addBot(st, rng);
    const ki = st.players.find((p) => p.bot)!.id;
    act(st, 'h', { type: 'game', game: 'shithead' }, rng);
    act(st, 'h', { type: 'rules', rules: { turnSecs: 20 } }, rng);
    act(st, 'h', { type: 'start' }, rng);
    playOut(st, rng);
    if (reignOf(st)?.win === 'h' && st.sh?.shithead === (wer === 'ki' ? ki : 'ben')) return { st, ki };
  }
  throw new Error('Kein Startwert mit diesem Ausgang');
}

async function auf(st: State): Promise<void> {
  st.players.forEach((p) => (p.online = true));
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', holdUntil: 0, zerHide: '', busy: false });
  Object.assign(App, { view: null, lastSig: null, seenN: st.n });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
  Object.assign(H, { memoUntil: 0, showUntil: 0, rate: newRateBook() });
  start({ post: (m) => void sent.push(m), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1 });
  hostCommit();
  await vi.waitFor(() => (flush(), expect(sent.some((m) => typeof m === 'string')).toBe(true)));
}
const tut = async (st: State, id: string, a: Parameters<typeof act>[2]): Promise<void> => {
  expect(act(st, id, a, rngF(7))).toBeNull();
  hostCommit();
  await vi.advanceTimersByTimeAsync(300);
  flush();
};
const bereit = (st: State, id: string): boolean => !!st.players.find((p) => p.id === id)!.ready;

it('Eine KI fordert, der Sieger hat noch nicht getippt: Sein Knopf heißt weiter „Neue Partie“ und nimmt an', async () => {
  const { st, ki } = ende('ki');
  await auf(st);
  await tut(st, 'ben', { type: 'ready' });
  await tut(st, ki, { type: 'rematch', bot: true });
  expect([st.phase, bereit(st, 'h')]).toEqual(['over', false]);
  expect(knopf()).toBe('Neue Partie');
  expect(((szene().ergebnis as J).spruch as J).text).toMatch(/will Revanche\. Traust du dich\?/);
  await tut(st, 'h', { type: 'ready' });
  expect([st.phase, st.rematchDuel?.by, st.rematchDuel?.vs]).toEqual(['swap', ki, 'h']);
});

it('Ein Mensch fordert: Auch dann bleibt es bei „Neue Partie“', async () => {
  const { st } = ende('ben');
  await auf(st);
  expect(knopf()).toBe('Neue Partie');
  await tut(st, 'ben', { type: 'rematch' });
  expect([st.phase, bereit(st, 'h'), knopf()]).toEqual(['over', false, 'Neue Partie']);
  expect(((szene().ergebnis as J).spruch as J).text).toMatch(/^Ben will Revanche/);
  await tut(st, 'h', { type: 'ready' });
  expect([st.phase, st.rematchDuel?.by, st.rematchDuel?.vs]).toEqual(['swap', 'ben', 'h']);
});
