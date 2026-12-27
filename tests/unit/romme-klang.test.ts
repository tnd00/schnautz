/*
 * Rommé klingt: Jeder Zug geht durch applyView wie am echten Tisch, auf der Webseite und unter dem Tisch der App, beim
 * Gastgeber und beim Gast. Geprüft wird, dass genau der Klang des Ereignisses kommt und am Ende nichts zu früh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoAction } from '../../src/game/romme-typen';
import type { State } from '../../src/game/types';
import { command, start } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { resetCeremony } from '../../src/ui/ceremony';
// Sonst lädt das Stück erst nach, hier ist die Uhr falsch
import '../../src/ui/ceremony-kino';
import { resetAnnouncements } from '../../src/ui/feedback';
import { RO_OUT_MS } from '../../src/ui/romme/ceremony';
import { lage, type Lage, ok, ro, sicht, zieh } from './romme-tisch';

const sfx = vi.hoisted(() => vi.fn((_name: string, _x?: number) => () => undefined));
vi.mock('../../src/ui/sound', () => ({
  sfx,
  sfxCalm: (name: string) => void sfx(name),
  sfxCount: () => 0,
  noteInput: vi.fn(),
  audio: () => null,
  unlockAudio: vi.fn(),
  musicSync: vi.fn(),
  musicDuck: vi.fn(),
  setSbVolume: vi.fn(),
  renderSoundBtn: vi.fn(),
}));
vi.mock('../../src/ui/animations', async (orig) => ({ ...(await orig<object>()), confetti: vi.fn() }));
vi.mock('../../src/ui/render/index', () => ({ render: () => watch.table?.() }));
vi.mock('../../src/ui/render/log', async (orig) => ({
  ...(await orig<object>()),
  renderLog: vi.fn(),
  resetLog: vi.fn(),
}));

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

const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
/** Klänge dieses Tests, um die es geht. Meldeton und Zug-Ton laufen daneben */
const klaenge = (): string[] => sfx.mock.calls.map(([n]) => n).filter((n) => !['msg', 'turn', 'sit'].includes(n));

const FIG: Lage['figs'] = [{ by: 'h', k: 'run', c: ['S5', 'S6', 'S7'], at: 5 }];
let codes = 0;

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
});
afterEach(() => {
  command({ t: 'tisch', an: false });
  resetCeremony();
  resetAnnouncements();
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, code: '', holdUntil: 0 });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ['Webseite, Gastgeber', 'h', false],
  ['Webseite, Gast', 'p1', false],
  ['App, Gastgeber', 'h', true],
  ['App, Gast', 'p1', true],
] as const)('%s', (_name, me, app) => {
  let st: State;
  const zeig = (): void => applyView(sicht(st, me));
  /** Tisch zeigen, danach zählen nur noch neue Klänge */
  async function setze(l: Lage, runden = 1): Promise<void> {
    st = lage(l, { rounds: runden });
    Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: `RK${++codes}` });
    Object.assign(App, { view: null, lastSig: null, seenN: 0, holdUntil: 0 });
    if (app) {
      start({ post: vi.fn(), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
      command({ t: 'tisch', an: true, v: 1 });
    }
    zeig();
    zieh(st, 'D9');
    zeig();
    await wait(3000);
    sfx.mockClear();
  }
  const zug = (a: RoAction): void => {
    ok(st, a);
    zeig();
  };

  it('Auslegen, Anlegen und Jokertausch', async () => {
    await setze({
      h: 'S10 SB SD SK S8 H4 H2',
      figs: [...FIG, { by: 'p1', k: 'run', c: ['H3', 'X1', 'H5'], at: 3 }],
      open: ['h', 'p1'],
    });
    zug({ type: 'rolay', cards: ['S10', 'SB', 'SD'] });
    expect(klaenge()).toEqual(['meld']);
    sfx.mockClear();
    zug({ type: 'roadd', f: 1, cards: ['S8'] });
    expect(klaenge()).toEqual(['layoff']);
    sfx.mockClear();
    zug({ type: 'roswap', f: 2, card: 'H4' });
    expect(klaenge()).toEqual(['rojoker']);
    sfx.mockClear();
    zug({ type: 'roback' });
    expect(klaenge()).toEqual(['card']);
  });

  it('Partieende: erst ausgemacht, der Sieger-Jingle danach, nie Pech', async () => {
    await setze({ h: 'S8', p1: 'CK CD CB C10 DK DD DB', figs: FIG, open: ['h'] });
    zug({ type: 'roadd', f: 1, cards: ['S8'] });
    await wait(500);
    sfx.mockClear();
    zug({ type: 'rodrop', card: 'D9' });
    expect(st.phase).toBe('over');
    await wait(RO_OUT_MS - 50);
    expect(klaenge().sort()).toEqual(['card', 'jout_rm']);
    await wait(100);
    expect(klaenge().filter((x) => x[0] === 'j')).toEqual(['jout_rm', 'jwin_rm']);
    await wait(8000);
    expect(klaenge().filter((x) => x[0] === 'j')).toEqual(['jout_rm', 'jwin_rm']);
  });

  it('Rundenende: Pech ab 60 Punkten auf der Hand, nach dem Ausmachen', async () => {
    await setze({ h: 'S8', p1: 'CK CD CB C10 DK DD DB', figs: FIG, open: ['h'] }, 3);
    zug({ type: 'roadd', f: 1, cards: ['S8'] });
    zug({ type: 'rodrop', card: 'D9' });
    expect(st.phase).toBe('end');
    await wait(RO_OUT_MS - 50);
    expect(klaenge().filter((x) => x[0] === 'j')).toEqual(['jout_rm']);
    await wait(100);
    expect(klaenge().filter((x) => x[0] === 'j')).toEqual(['jout_rm', 'jfail_rm']);
  });

  it('kein Pech mit wenig auf der Hand und keins, wenn die nächste Runde schon läuft', async () => {
    await setze({ h: 'S8', p1: 'CK', figs: FIG, open: ['h'] }, 3);
    zug({ type: 'roadd', f: 1, cards: ['S8'] });
    zug({ type: 'rodrop', card: 'D9' });
    await wait(9000);
    expect(klaenge()).not.toContain('jfail_rm');

    await setze({ h: 'S8', p1: 'CK CD CB C10 DK DD DB', figs: FIG, open: ['h'] }, 3);
    zug({ type: 'roadd', f: 1, cards: ['S8'] });
    zug({ type: 'rodrop', card: 'D9' });
    await wait(500);
    st.phase = 'play';
    ro(st).r++;
    zeig();
    await wait(9000);
    expect(klaenge()).not.toContain('jfail_rm');
  });
});
