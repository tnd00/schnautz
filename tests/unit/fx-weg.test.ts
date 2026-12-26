/*
 * Was am Tisch noch lädt oder wartet, kommt nach dem Weg in die Lobby oder vom Tisch nicht nach (Punkt 82): Feuerwerk,
 * Klänge der Kosmetik, der eigene Wurf vor dem Karussell. Und das Wackeln am Ziel lässt der Kachel ihre Lage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/ui/app';
import { boardSfx } from '../../src/ui/soundboard';
import { fireworks, playToss, resetToss, TOSS } from '../../src/ui/toss';
import { wobble } from '../../src/ui/toss-land';

const sfx = vi.hoisted(() => vi.fn());
const da = vi.hoisted(() => ({ klang: false }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  sfx,
  sfxCalm: vi.fn(),
  audio: () => ({ currentTime: 0 }),
  sbBus: () => null,
}));
// Jede Aufnahme braucht 500 ms, bis sie da ist
vi.mock('../../src/ui/samples', async (orig) => ({
  ...(await orig<object>()),
  hasSample: () => false,
  playSample: () => (da.klang ? 1 : null),
  wantSample: () => new Promise((ok) => setTimeout(() => ok((da.klang = true)), 500)),
}));

const animate = vi.fn((_f: Keyframe[], _o: KeyframeAnimationOptions) => ({}));
const element = () => ({
  style: { setProperty: vi.fn(), overflowY: 'visible' },
  classList: { contains: () => true, add: vi.fn(), remove: vi.fn() },
  setAttribute: vi.fn(),
  matches: () => false,
  remove: vi.fn(),
  appendChild: vi.fn(),
  animate,
  decode: () => Promise.resolve(),
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 96, height: 96 }),
});
let ebene: ReturnType<typeof element>;
const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  ebene = element();
  const el = element();
  vi.stubGlobal('document', {
    querySelector: (q: string) => (q === '#fly' ? ebene : q.includes('modal') ? null : el),
    querySelectorAll: () => [],
    documentElement: { classList: { contains: () => false } },
    body: element(),
    createElement: element,
  });
  vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('getComputedStyle', () => ({ overflowY: 'visible' }));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  vi.useFakeTimers();
  da.klang = false;
  Object.assign(App, { me: 'h', view: null, muted: false, sbOff: false, sbHeard: 0 });
  sfx.mockClear();
  animate.mockClear();
});
afterEach(() => {
  resetToss();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Vom Tisch gegangen, während noch etwas lädt', () => {
  it('Feuerwerk: bleibt man, kommen Bild und Klang, geht man, kommt beides nicht mehr', async () => {
    fireworks('a');
    await wait(600);
    expect(ebene.appendChild).toHaveBeenCalledTimes(1);
    expect(sfx).toHaveBeenCalledWith('emote_feuerwerk');

    ebene.appendChild.mockClear();
    sfx.mockClear();
    fireworks('a');
    await wait(200);
    resetToss();
    await wait(5000);
    expect(ebene.appendChild).not.toHaveBeenCalled();
    expect(sfx).not.toHaveBeenCalled();
  });

  it('Feuerwerk unter dem nativen Tisch: Standbild im Web, aber der ganze Klang, das Bild bewegt die App', async () => {
    (document.documentElement.classList as unknown as { contains: () => boolean }).contains = () => true;
    fireworks('a');
    await wait(600);
    expect(sfx).toHaveBeenCalledWith('emote_feuerwerk');
    sfx.mockClear();
    fireworks('a');
    resetToss();
    await wait(5000);
    expect(sfx).not.toHaveBeenCalled();
  });

  it('Klang der Kosmetik: spielt, wenn er geladen ist, nach dem Gehen nicht mehr', async () => {
    boardSfx('gong');
    await wait(600);
    expect(App.sbHeard).toBe(1);
    await wait(3000);

    da.klang = false;
    boardSfx('gong');
    await wait(200);
    resetToss();
    await wait(5000);
    expect(App.sbHeard).toBe(1);
  });

  it('eigener Wurf, der auf das Karussell wartet: fliegt danach los, nach dem Gehen nicht mehr', async () => {
    const wurf = { k: 'toss', n: 1, p: 'h', to: 'a', item: 'tomato' } as const;
    TOSS.waitUntil = Date.now() + 400;
    playToss(wurf);
    await wait(450);
    expect(ebene.appendChild).toHaveBeenCalledTimes(1);

    resetToss();
    ebene.appendChild.mockClear();
    TOSS.waitUntil = Date.now() + 400;
    playToss(wurf);
    await wait(200);
    resetToss();
    await wait(5000);
    expect(ebene.appendChild).not.toHaveBeenCalled();
  });
});

it('Wackeln am Ziel kommt zur Lage der Kachel dazu, denn im Karussell steckt sie im transform', () => {
  wobble(element() as unknown as Element);
  expect(animate.mock.calls[0][1]).toMatchObject({ duration: 300, composite: 'add' });
});
