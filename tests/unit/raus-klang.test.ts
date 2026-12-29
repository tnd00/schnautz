/*
 * Das Ende von Rausschmiss klingt der Reihe nach: Die letzte Figur kommt heim, der Sieg wartet auf den Plumpser, und wer
 * auf dem letzten Platz sitzt, hört danach den Stubenhocker. Jeder Zug geht durch applyView, auf der Webseite und unter
 * dem Tisch der App.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { command, start } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { resetCeremony, stopCeremony } from '../../src/ui/ceremony';
// Sonst lädt das Stück erst nach, hier ist die Uhr falsch
import '../../src/ui/ceremony-kino';
import { resetAnnouncements } from '../../src/ui/feedback';
import './helpers';
import { stell, tisch, wirf, zieh } from './raus-tisch';

/** Später als der Fall davor, sonst gelten gemerkte Zeitpunkte noch */
let uhr = Date.now();
const { sfx, aus } = vi.hoisted(() => ({ sfx: vi.fn(), aus: vi.fn() }));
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
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.useFakeTimers();
  vi.setSystemTime((uhr += 3_600_000));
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
  ['Webseite', false],
  ['App', true],
] as const)('%s', (_name, app) => {
  let st: State;
  let me = '';
  let los = 0;
  const j: [string, number][] = [];
  const zeig = (): void => applyView(JSON.parse(JSON.stringify(viewFor(st, me))));
  const wann = (n: string): number => j.find(([k]) => k === n)?.[1] ?? NaN;
  const klang = (): string[] => j.map(([n]) => n).filter((n) => n[0] === 'j' || n === 'ra_heim');

  /** `h` bringt mit einer Eins die letzte Figur heim, zu dritt ist p2 Letzter, zu zweit p1. Wurf und Zug kommen wie am Tisch */
  async function ende(wer: string, leute: 2 | 3, zusammen: boolean): Promise<void> {
    me = wer;
    st = tisch(leute);
    // Zu zweit ist das Ziel nach 32 Schritten erreicht, zu dritt nach 30
    const w = st.ra!.W;
    stell(st, { h: [w - 1, w + 1, w + 2], p1: [9, -1, -1], ...(leute > 2 ? { p2: [-1, -1, -1] } : {}) });
    Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: `RA${++codes}` });
    Object.assign(App, { view: null, lastSig: null, seenN: 0, holdUntil: 0 });
    if (app) {
      start({ post: vi.fn(), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
      command({ t: 'tisch', an: true, v: 1 });
    }
    zeig();
    await wait(3000);
    j.length = 0;
    los = Date.now();
    aus.mockReset();
    sfx.mockImplementation((n: string) => {
      j.push([n, Date.now() - los]);
      return () => void aus(n);
    });
    wirf(st, 1);
    if (!zusammen) {
      zeig();
      await wait(2000);
    }
    zieh(st, 0);
    expect(st.phase).toBe('over');
    zeig();
  }

  it.each([
    ['Wurf und Zug zusammen, der Sieg wartet', true],
    ['der Zug allein, der Plumpser ist schon vorbei', false],
  ])('%s: heim, Sieg, dann der Stubenhocker', async (_n, zusammen) => {
    await ende('p1', 2, zusammen);
    await wait(12_000);
    expect(klang()).toEqual(['ra_heim', 'jwin_ra', 'jfail_ra']);
    const pause = wann('jwin_ra') - wann('ra_heim');
    expect(pause).toBeGreaterThanOrEqual(850);
    // Gut eine halbe Sekunde ist das Höchste, ohne Warten kommt der Sieg nie später als 1300 ms nach der Figur
    if (zusammen) expect(pause).toBeLessThanOrEqual(870);
    else expect(pause).toBeLessThanOrEqual(1320);
    expect(Math.abs(wann('jfail_ra') - wann('jwin_ra') - 4000)).toBeLessThanOrEqual(20);
  });

  it.each([
    ['h', 'wer gewinnt'],
    ['p1', 'wer in der Mitte landet'],
  ])('%s: Den Stubenhocker hört nicht, %s', async (wer) => {
    await ende(wer, 3, true);
    await wait(12_000);
    expect(klang()).toEqual(['ra_heim', 'jwin_ra']);
  });

  it('zu dritt hört ihn der letzte Platz', async () => {
    await ende('p2', 3, true);
    await wait(12_000);
    expect(klang()).toEqual(['ra_heim', 'jwin_ra', 'jfail_ra']);
  });

  it('übersprungen: Er kommt nicht nach', async () => {
    await ende('p1', 2, true);
    while (!klang().includes('jwin_ra')) await wait(50);
    stopCeremony(true);
    await wait(12_000);
    expect(klang()).toEqual(['ra_heim', 'jwin_ra']);
    expect(aus).toHaveBeenCalledWith('jwin_ra');
  });

  it('die nächste Partie läuft schon: Er bleibt aus, und mittendrin hört er auf', async () => {
    const weiter = (): void => {
      st = tisch(2);
      st.games = 2;
      zeig();
    };
    await ende('p1', 2, true);
    while (!klang().includes('jwin_ra')) await wait(50);
    await wait(3900);
    weiter();
    await wait(9000);
    expect(klang()).not.toContain('jfail_ra');

    await ende('p1', 2, true);
    while (!klang().includes('jfail_ra')) await wait(50);
    await wait(1000);
    expect(aus).not.toHaveBeenCalledWith('jfail_ra');
    weiter();
    expect(aus).toHaveBeenCalledWith('jfail_ra');
  });
});
