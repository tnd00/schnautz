/*
 * Klingelstreich klingt: Die Klingel kommt sofort, das Urteil 0,55 s danach, egal wie schnell der Gastgeber entscheidet.
 * Wer selbst geklingelt hat, hört die Klingel nur einmal, die anderen hören sie mit dem Urteil. Der Sieg wartet, bis der
 * letzte Haufen geholt ist.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import '../../src/game/glocke';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { resetCeremony } from '../../src/ui/ceremony';
// Sonst lädt das Stück erst nach, hier ist die Uhr falsch
import '../../src/ui/ceremony-kino';
import { needUI } from '../../src/ui/game-ui';
import { onCue, resetAnnouncements } from '../../src/ui/feedback';
import '../../src/ui/glocke/index';
import { bell, VERDICT_MS } from '../../src/ui/glocke/input';
import './helpers';

const sfx = vi.hoisted(() => vi.fn((_name: string, _vol?: number) => () => undefined));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx,
  sfxCalm: (name: string) => void sfx(name),
  unlockAudio: vi.fn(),
  musicSync: vi.fn(),
  musicDuck: vi.fn(),
}));
vi.mock('../../src/ui/render/index', () => ({ render: vi.fn() }));
vi.mock('../../src/ui/render/log', async (orig) => ({
  ...(await orig<object>()),
  renderLog: vi.fn(),
  resetLog: vi.fn(),
}));
vi.mock('../../src/ui/animations', async (orig) => ({ ...(await orig<object>()), confetti: vi.fn() }));

const classes = () => ({ add: vi.fn(), remove: vi.fn(), toggle: vi.fn(), contains: (c: string) => c === 'ingame' });
/** Element, das alles schluckt */
const element = (): object => ({
  style: { setProperty: vi.fn(), removeProperty: vi.fn() },
  dataset: {},
  classList: classes(),
  append: vi.fn(),
  appendChild: vi.fn(),
  remove: vi.fn(),
  setAttribute: vi.fn(),
  addEventListener: vi.fn(),
  matches: () => false,
  querySelector: () => null,
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
});

beforeEach(() => {
  const da: Record<string, object> = {};
  for (const q of ['#announce', '#zer', '#overlay', '#opps']) da[q] = element();
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) => da[q] ?? null,
    querySelectorAll: () => [],
    getElementById: () => null,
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
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.useFakeTimers();
  sfx.mockClear();
});
afterEach(() => {
  resetCeremony();
  resetAnnouncements();
  Object.assign(App, { me: '', role: null, view: null, zerHide: '', code: '', holdUntil: 0 });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Klänge ohne den leisen Meldeton */
const klaenge = (): string[] => sfx.mock.calls.map(([n]) => n).filter((n) => n !== 'msg');

/** Ein Urteil trifft bei `me` ein */
function urteil(me: string, e: Partial<LogEntry> & { k: string }): void {
  const st: State = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'glocke' }, () => 0);
  addPlayer(st, 'p1', 'Kofi');
  expect(act(st, 'h', { type: 'start' }, () => 0)).toBeNull();
  const v: View = viewFor(st, me);
  Object.assign(App, { me, view: v });
  const eintrag = { n: 999, ...e } as LogEntry;
  needUI('glocke').effect({ prev: v, v, fresh: [eintrag], me, seqd: false }, eintrag);
}

it.each([
  ['richtig', { k: 'glwin', p: 'h', cnt: 5 }, 'gl_richtig'],
  ['falsch', { k: 'glfalse', p: 'h', who: ['p1'] }, 'gl_falsch'],
] as const)('%s: Klingel sofort, Urteil 0,55 s nach ihr', async (_name, e, name) => {
  bell();
  expect(klaenge()).toEqual(['gl_klingel']);
  // Der Gastgeber braucht 100 ms
  await vi.advanceTimersByTimeAsync(100);
  urteil('h', e as never);
  await vi.advanceTimersByTimeAsync(VERDICT_MS - 101);
  expect(klaenge()).toEqual(['gl_klingel']);
  await vi.advanceTimersByTimeAsync(2);
  expect(klaenge()).toEqual(['gl_klingel', name]);
});

it('ein langes Rennen: Das Urteil wartet nicht noch einmal', async () => {
  bell();
  await vi.advanceTimersByTimeAsync(1200);
  urteil('h', { k: 'glwin', p: 'h', cnt: 5 } as never);
  await vi.advanceTimersByTimeAsync(1);
  expect(klaenge()).toEqual(['gl_klingel', 'gl_richtig']);
});

it('bei den anderen kommt erst die Klingel, dann das Urteil', async () => {
  urteil('p1', { k: 'glwin', p: 'h', cnt: 5 } as never);
  expect(klaenge()).toEqual(['gl_klingel']);
  await vi.advanceTimersByTimeAsync(VERDICT_MS + 1);
  expect(klaenge()).toEqual(['gl_klingel', 'gl_richtig']);
});

it.each([
  ['h', 'gewinnt', 1500],
  // „Du bist raus!“ steht rund 1,7 s, danach kommt die Krone ohne eine zweite Pause
  ['p1', 'ist raus', 2000],
])('der letzte Haufen, %s %s: Erst das Urteil, dann der Sieg', async (me, _was, spaet) => {
  const st: State = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'glocke' }, () => 0);
  addPlayer(st, 'p1', 'Kofi');
  expect(act(st, 'h', { type: 'start' }, () => 0)).toBeNull();
  const G = st.gl!;
  Object.assign(G, { pot: [], t: G.t + 1, turn: 'h' });
  G.P = { h: { n: 50, o: ['a21'] }, p1: { n: 0, o: ['a31'] } };
  G.five = G.t;
  Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', view: null, lastSig: null, seenN: 0, code: `GL${me}` });
  const zeig = (): void => applyView(JSON.parse(JSON.stringify(viewFor(st, me))));
  zeig();
  await vi.advanceTimersByTimeAsync(3000);

  const wann: Record<string, number> = {};
  const los = Date.now();
  sfx.mockImplementation((n) => {
    wann[n] ??= Date.now() - los;
    return () => undefined;
  });
  const gesagt: string[] = [];
  const still = onCue((_c, m) => void gesagt.push([m.title, m.sub ?? m.text].filter(Boolean).join(' ')));
  expect(act(st, 'h', { type: 'gljudge', v: { win: 'h', ms: 400 } }, undefined, true)).toBeNull();
  expect(st.phase).toBe('over');
  zeig();
  still();
  // Kleine Meldungen warten auf große: Wer raus ist, läse den letzten Haufen sonst erst nach der Krone
  const allein = gesagt.filter((x) => x.startsWith('klingelt und holt'));
  const imAus = gesagt.filter((x) => /^Du bist raus! Mia klingelt und holt .+\.$/.test(x));
  expect([allein.length, imAus.length]).toEqual(me === 'h' ? [1, 0] : [0, 1]);
  await vi.advanceTimersByTimeAsync(12_000);
  // Der Haufen fliegt gut eine halbe Sekunde
  expect(wann.jwin_rm - wann.gl_richtig).toBeGreaterThanOrEqual(520);
  expect(wann.jwin_rm).toBeLessThanOrEqual(spaet);
});
