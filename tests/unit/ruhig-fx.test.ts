/*
 * Ruhig (Klasse calm an html): Reaktionen stehen still statt aufzusteigen, und ein Wurf auf jemanden außerhalb des
 * Bilds zeigt auch ohne Flug das Schild am Rand, sonst wüsste niemand, wen es traf.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), sfxCalm: vi.fn() }));
vi.mock('../../src/ui/a11y/say', async (orig) => ({ ...(await orig<object>()), cosmSay: vi.fn() }));
vi.mock('../../src/ui/toss-land', () => ({ LAND_MS: {}, bodyOf: () => null, burst: vi.fn() }));

import { EMOTES } from '../../src/game/constants';
import { emojiFly } from '../../src/ui/animations';
import { App } from '../../src/ui/app';
import { setPref } from '../../src/ui/prefs';
import { playToss, resetToss } from '../../src/ui/toss';

let ruhig: boolean;
/** Was in die Effekt-Ebene kam, samt den Keyframes seiner Animation */
let ebene: { className: string; innerHTML: string; frames: Keyframe[] }[];
const element = (rect = { left: 0, right: 390, top: 0, bottom: 100, width: 390, height: 100 }) => {
  const el = {
    className: '',
    innerHTML: '',
    frames: [] as Keyframe[],
    style: {} as Record<string, string>,
    dataset: {},
    classList: { contains: (c: string) => c === 'ingame' || (c === 'calm' && ruhig) },
    matches: (s: string) => s === '.opp',
    setAttribute: vi.fn(),
    remove: vi.fn(),
    querySelector: () => null,
    getBoundingClientRect: () => rect,
    appendChild: (x: (typeof ebene)[number]) => void ebene.push(x),
    animate: (f: Keyframe[]) => ((el.frames = f), {}),
  };
  return el;
};

beforeEach(() => {
  vi.useFakeTimers();
  ebene = [];
  // Die Kachel von Lena liegt rechts neben der Leiste, im Karussell also nicht im Bild
  const weg = element({ left: 500, right: 600, top: 0, bottom: 100, width: 100, height: 100 });
  const da = element();
  vi.stubGlobal('document', {
    documentElement: da,
    body: da,
    querySelector: (q: string) => (q.includes('modal') ? null : q.includes('data-pid="b"') ? weg : da),
    querySelectorAll: () => [],
    createElement: () => element(),
  });
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  Object.assign(App, { me: 'h', view: { players: [{ id: 'b', name: 'Lena' }], log: [] } });
});
afterEach(() => {
  resetToss();
  setPref('calm', 'auto');
  Object.assign(App, { me: '', view: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Eine Reaktion steigt nur auf, wenn es nicht ruhig ist, zu sehen ist sie immer', () => {
  for (const r of [false, true]) {
    ruhig = r;
    ebene = [];
    emojiFly('b', EMOTES[0]);
    const { frames } = ebene[0];
    expect(frames.some((f) => 'transform' in f)).toBe(!r);
    expect(frames.some((f) => f.opacity === 1)).toBe(true);
  }
});

it('Ruhig zeigt ein Wurf auf jemanden außerhalb des Bilds, wen er traf', () => {
  ruhig = true;
  setPref('calm', 'on');
  playToss({ n: 1, k: 'toss', p: 'a', to: 'b', item: 'tomato' } as Parameters<typeof playToss>[0]);
  const schild = ebene.find((x) => x.className === 'tosslbl');
  expect(schild?.innerHTML).toContain('Lena');
});
