/*
 * Mau-Mau klingt: Jeder Zug geht durch applyView wie am echten Tisch, auf der Webseite und unter dem Tisch der App, beim
 * Gastgeber und beim Gast. Alle am Tisch hören dasselbe, nur Pech gehört der Person, die es trifft.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../src/game/types';
import { command, start } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { resetCeremony } from '../../src/ui/ceremony';
// Sonst lädt das Stück erst nach, hier ist die Uhr falsch
import '../../src/ui/ceremony-kino';
import { resetAnnouncements } from '../../src/ui/feedback';
import { MM_RUF } from '../../src/content/texts/maumau-say';
import { MM_RUF as MM_RUF_EN } from '../../src/content/texts/maumau-say.en';
import { MM_OUT_MS } from '../../src/ui/maumau/ceremony';
import { lage, leg, ok, sicht } from './maumau-tisch';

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

it('auf Englisch klopft es bei der letzten Karte, miaut wird nur auf Deutsch', () => {
  expect(MM_RUF).toEqual({ mau: 'mm_mau', out: 'mm_maumau' });
  expect(MM_RUF_EN).toEqual({ mau: 'mm_letzte', out: 'jout_rm' });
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
  async function setze(...l: Parameters<typeof lage>): Promise<void> {
    st = lage(...l);
    Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: `MK${++codes}` });
    Object.assign(App, { view: null, lastSig: null, seenN: 0, holdUntil: 0 });
    if (app) {
      start({ post: vi.fn(), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
      command({ t: 'tisch', an: true, v: 1 });
    }
    zeig();
    await wait(3000);
    sfx.mockClear();
  }
  /** Zug zeigen und sagen, was dabei klang */
  async function hoer(...zuege: (() => void)[]): Promise<string[]> {
    sfx.mockClear();
    zuege.forEach((z) => z());
    zeig();
    await wait(700);
    return klaenge().sort();
  }

  it('Karte, Sieben, Acht, Richtung und Wunsch', async () => {
    await setze(['H7 HK HA S7', 'C8 CK CD', 'D9 DK DD'], {}, { nine: true });
    expect(await hoer(() => leg(st, 'HK'))).toEqual(['card']);

    await setze(['H7 HK HA', 'C8 CK CD', 'D9 DK DD']);
    expect(await hoer(() => leg(st, 'H7'))).toEqual(['mm_sieben']);
    // Zwei Karten sind noch kein Haufen
    expect(await hoer(() => ok(st, { type: 'mmdraw' }))).toEqual(['draw']);

    await setze(['H8 HK HA', 'C8 CK CD', 'D9 DK DD']);
    expect(await hoer(() => leg(st, 'H8'))).toEqual(['card', 'mm_aussetzen']);

    await setze(['H9 HK HA', 'C8 CK CD', 'D9 DK DD'], { pile: 'HD' }, { nine: true });
    expect(await hoer(() => leg(st, 'H9'))).toEqual(['card', 'mm_richtung']);

    await setze(['HB HK HA', 'C8 CK CD', 'D9 DK DD']);
    expect(await hoer(() => leg(st, 'HB'))).toEqual(['card']);
    expect(await hoer(() => ok(st, { type: 'mmwish', s: 'C' }))).toEqual(['mm_wunsch']);
  });

  it('ein Haufen Karten: Pech hört nur, wer ihn zieht, und dort geht es der Sieben vor', async () => {
    // Zu zweit: h legt die erste Sieben, p1 die zweite, h zieht vier
    const haende = ['H7 HK HA', 'S7 CK CD'];
    await setze(haende);
    await hoer(() => leg(st, 'H7'));
    expect(await hoer(() => leg(st, 'S7'))).toEqual(['mm_sieben']);
    expect(await hoer(() => ok(st, { type: 'mmdraw' }))).toEqual(me === 'h' ? ['draw', 'jfail_mm'] : ['draw']);

    // Beides in einem Schub, etwa nach einem kurzen Aussetzer der Verbindung
    await setze(haende);
    await hoer(() => leg(st, 'H7'));
    const beides = await hoer(
      () => leg(st, 'S7'),
      () => ok(st, { type: 'mmdraw' }),
    );
    expect(beides).toEqual(me === 'h' ? ['card', 'jfail_mm'] : ['mm_sieben']);
  });

  it('„Mau“ gerufen und vergessen', async () => {
    await setze(['HK HA', 'C8 CK CD', 'D9 DK DD']);
    await hoer(() => leg(st, 'HK'));
    expect(await hoer(() => ok(st, { type: 'mmmau' }, 'h'))).toEqual(['mm_mau']);

    await setze(['HK HA', 'C8 CK CD', 'D9 DK DD']);
    await hoer(() => leg(st, 'HK'));
    expect(await hoer(() => ok(st, { type: 'mmlate', p: 'h' }, 'h'))).toEqual(['mm_vergessen']);
  });

  it('Partieende: erst „Mau-Mau“, der Sieger-Jingle danach, nie Pech', async () => {
    await setze(['HK', 'C8 CK CD', 'D9 DK DD'], { mau: ['h'] });
    leg(st, 'HK');
    zeig();
    expect(st.phase).toBe('over');
    await wait(MM_OUT_MS - 50);
    expect(klaenge().sort()).toEqual(['card', 'mm_maumau']);
    await wait(9000);
    expect(klaenge().filter((x) => x[0] === 'j')).toEqual(['jwin_mm']);
  });

  it('Rundenende: Pech bleibt wie bisher und klingt nur, wer hinten liegt', async () => {
    await setze(['HK', 'C8 CK CD', 'D9 D8'], { mau: ['h'] }, { rounds: 3 });
    leg(st, 'HK');
    zeig();
    expect(st.phase).toBe('end');
    await wait(MM_OUT_MS + 50);
    expect(klaenge().sort()).toEqual(me === 'p1' ? ['card', 'jfail_rm', 'mm_maumau'] : ['card', 'mm_maumau']);
  });
});
