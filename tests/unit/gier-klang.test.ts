/*
 * Gier klingt: feste Tonstufen beim Aufdecken, Stille nach dem eigenen „Futsch“ und die Trommel für die Person am Zug.
 * Jeder Zug geht durch applyView wie am echten Tisch, auf der Webseite und unter dem Tisch der App. Es gibt hier kein
 * einziges Kartenelement, der Klang hängt also am Stand und nicht an der Zeichnung.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GI_SHOW } from '../../src/game/constants';
import { giLogic } from '../../src/game/gier';
import type { State, View } from '../../src/game/types';
import { command, start } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { resetCeremony, stopCeremony } from '../../src/ui/ceremony';
import '../../src/ui/ceremony-kino';
import { resetAnnouncements } from '../../src/ui/feedback';
import { giMusic } from '../../src/ui/gier/fx';
import { giTones, KLANG } from '../../src/ui/gier/klang';
import { giReset } from '../../src/ui/gier/logic';
import './helpers';
import { gi, gib, kommt, nimm, stopp, tisch } from './gier-tisch';

/** Die Testuhr finge sonst in jedem Fall wieder bei jetzt an, also vor dem Klang aus dem Fall davor */
let uhr = Date.now();

const { sfx, musicSync } = vi.hoisted(() => ({
  sfx: vi.fn((_n: string, _v?: number, _r?: number) => () => undefined),
  musicSync: vi.fn(),
}));
vi.mock('../../src/ui/sound', () => ({
  sfx,
  sfxCalm: (name: string) => void sfx(name),
  sfxCount: () => 0,
  noteInput: vi.fn(),
  audio: () => null,
  unlockAudio: vi.fn(),
  musicSync,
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
const kopie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const stufe = (halb: number): number => 2 ** (halb / 12);
/** Töne der Karten samt Tempo, ohne Meldungen und Zug-Ton */
const toene = (): [string, number?][] =>
  sfx.mock.calls.filter(([n]) => !['msg', 'turn', 'sit'].includes(n)).map(([n, , r]) => (r ? [n, r] : [n]));
const wen = (st: State, me: string): View => ({ ...kopie(st), me }) as unknown as View;
const musik = (st: State, me: string) => {
  App.me = me;
  return giMusic(wen(st, me));
};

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
});
afterEach(() => {
  command({ t: 'tisch', an: false });
  resetCeremony();
  resetAnnouncements();
  giReset();
  Object.assign(App, { me: '', role: null, zerHide: '', view: null, code: '', holdUntil: 0 });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Töne zwischen zwei Ständen', () => {
  const neu = (st: State, tu: () => void) => {
    const vor = kopie(gi(st));
    tu();
    return giTones(vor, gi(st));
  };

  it('jede Zahl hebt die Stufe, auch die Null, Bonus und Sonderkarten nicht', () => {
    const st = tisch(2, 'z5 z6');
    stopp(st, 'h');
    expect(neu(st, () => nimm(st, 'z0'))).toEqual([{ s: KLANG.karte, rate: stufe(2) }]);
    expect(neu(st, () => nimm(st, 'p4'))).toEqual([{ s: KLANG.bonus }]);
    expect(neu(st, () => nimm(st, 'schwein'))).toEqual([{ s: KLANG.schwein }]);
    expect(neu(st, () => nimm(st, 'z1'))).toEqual([{ s: KLANG.karte, rate: stufe(3) }]);
    for (const [k, halb] of [
      ['z2', 5],
      ['z3', 7],
      ['z4', 10],
    ] as const)
      expect(neu(st, () => nimm(st, k))).toEqual([{ s: KLANG.karte, rate: stufe(halb) }]);
    expect(neu(st, () => nimm(st, 'z7'))).toEqual([{ s: KLANG.karte, rate: 2 }]);
  });

  it('beim Nachschlag zählt die Reihe der Person, die die Karten bekommt', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'z7');
    nimm(st, 'drei');
    gib(st, 'h');
    // h hat schon zwei Zahlen, p1 nur eine
    expect(neu(st, () => nimm(st, 'z8'))).toEqual([{ s: KLANG.karte, rate: stufe(3) }]);
  });

  it('beim Austeilen klingen gleiche Stufen nur einmal', () => {
    const st = tisch(8, 'z1 z2 z3 z4 z5 z6 z7 z8');
    expect(giTones(undefined, gi(st))).toEqual([{ s: KLANG.karte, rate: 1 }]);
  });
});

describe('Musik', () => {
  it('nach dem eigenen Futsch ist Ruhe bis zur nächsten Runde, für die anderen läuft sie weiter', () => {
    const st = tisch(2, 'z5 z6');
    expect(musik(st, 'h').still).toBe(false);
    nimm(st, 'z5');
    expect(musik(st, 'h').still).toBe(true);
    expect(musik(st, 'p1').still).toBe(false);
    stopp(st, 'p1');
    expect(st.phase).toBe('end');
    expect(musik(st, 'h').still).toBe(true);
    giLogic.nextRound(st, kommt(st, 'z1 z2'));
    expect(gi(st).r).toBe(2);
    expect(musik(st, 'h').still).toBe(false);
  });

  it('nach Partieende und in der Lobby schweigt nichts, vor der Enthüllung schon', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'z5');
    st.phase = 'over';
    App.zerHide = 'h';
    expect(musik(st, 'h').still).toBe(true);
    App.zerHide = '';
    expect(musik(st, 'h').still).toBe(false);
    st.phase = 'lobby';
    expect(musik(st, 'h').still).toBe(false);
  });

  it('die Trommel wird ab der dritten Zahl lauter und gilt der Person am Zug', () => {
    const [drei, vier, fuenf, sechs] = KLANG.trommel;
    expect([...KLANG.trommel].sort((a, b) => a - b)).toEqual(KLANG.trommel);
    const st = tisch(2, 'z5 z6');
    stopp(st, 'h');
    const laut: (number | undefined)[] = [];
    for (const k of ['z1', 'z2', 'z3', 'z4']) {
      nimm(st, k);
      laut.push(musik(st, 'h').drum?.gain);
    }
    expect(laut).toEqual([undefined, drei, vier, fuenf]);
    expect(musik(st, 'h').drum).toMatchObject({ who: 'p1' });
    nimm(st, 'z8');
    expect(musik(st, 'h').drum?.gain).toBe(sechs);
    stopp(st, 'p1');
    expect(musik(st, 'h').drum).toBeUndefined();
  });
});

let codes = 0;
describe.each([
  ['Webseite, Gastgeber', 'h', false],
  ['Webseite, Gast', 'p1', false],
  ['App, Gastgeber', 'h', true],
  ['App, Gast', 'p1', true],
] as const)('%s', (_name, me, app) => {
  let st: State;
  const zeig = (): void => applyView(wen(st, me));
  async function setze(karten: string): Promise<void> {
    st = tisch(2, karten);
    Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', zerHide: '', busy: false, code: `GK${++codes}` });
    Object.assign(App, { view: null, lastSig: null, seenN: 0, holdUntil: 0 });
    if (app) {
      start({ post: vi.fn(), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
      command({ t: 'tisch', an: true, v: 1 });
    }
    zeig();
    await wait(3000);
    sfx.mockClear();
    musicSync.mockClear();
  }

  it('eine neue Zahl klingt sofort in ihrer Stufe und die Musik fragt nach', async () => {
    await setze('z5 z6');
    nimm(st, 'z1');
    zeig();
    expect(toene()).toEqual([[KLANG.karte, stufe(2)]]);
    expect(musicSync).toHaveBeenCalled();
  });

  it('doppelt: Die Karte klingt beim Hinlegen ohne Stufe, Futsch und Stille kommen erst danach', async () => {
    await setze('z5 z6');
    nimm(st, 'z5');
    zeig();
    expect(toene()).toEqual([[KLANG.doppelt, 1]]);
    expect(giMusic(App.view!).still).toBe(false);
    await wait(GI_SHOW.hold - 50);
    expect(toene()).toHaveLength(1);
    expect(giMusic(App.view!).still).toBe(false);
    musicSync.mockClear();
    await wait(100);
    expect(giMusic(App.view!).still).toBe(me === 'h');
    expect(musicSync).toHaveBeenCalled();
    expect(toene().map(([n]) => n)).toEqual(me === 'h' ? [KLANG.doppelt, KLANG.futsch] : [KLANG.doppelt]);
  });

  it('Futsch: Musik und Trommel sind weg, wenn der Klang beginnt, und keinen Moment früher', async () => {
    await setze('z5 z6');
    for (const k of ['z1', '', 'z2']) {
      if (k) nimm(st, k);
      else stopp(st, 'p1');
      zeig();
      await wait(3000);
    }
    expect(giMusic(App.view!)).toMatchObject({ still: false, drum: { who: 'h', gain: KLANG.trommel[0] } });
    let still = 0;
    let klang = 0;
    musicSync.mockImplementation(() => {
      const m = giMusic(App.view!);
      if (!m.drum && !still) still = Date.now();
      if (me === 'h' && !m.drum) expect(m.still).toBe(true);
    });
    sfx.mockImplementation((n) => {
      if (n === KLANG.futsch) klang = Date.now();
      return () => undefined;
    });
    nimm(st, 'z5');
    zeig();
    const da = Date.now();
    await wait(3000);
    musicSync.mockReset();
    sfx.mockReset();
    // Die doppelte Karte liegt erst da, so lange schlägt die Trommel weiter
    expect(still - da).toBeGreaterThanOrEqual(GI_SHOW.hold);
    if (me === 'h') expect(Math.abs(klang - still)).toBeLessThanOrEqual(20);
    else expect(klang).toBe(0);
  });

  /** Letzte Karte der Partie, danach die Zeiten der Jingles und der Enthüllung, gezählt ab dieser Karte */
  async function ende(letzte: string, weiter?: () => void) {
    vi.setSystemTime((uhr += 3_600_000));
    await setze('z5 z6');
    st.rules.gi.goal = 200;
    gi(st).sum.h = 250;
    gi(st).sum.p1 = 205;
    nimm(st, 'z1');
    stopp(st, 'p1');
    for (const k of ['z2', 'z3', 'z4', 'z7']) nimm(st, k);
    zeig();
    await wait(4000);
    const los = Date.now();
    const j: Record<string, number> = {};
    sfx.mockImplementation((n) => {
      if (n[0] === 'j') j[n] = Date.now() - los;
      return () => undefined;
    });
    nimm(st, letzte);
    zeig();
    expect(st.phase).toBe('over');
    let auf = 0;
    for (let i = 0; i < 1000; i++) {
      await wait(10);
      if (!auf && !App.zerHide) {
        auf = Date.now() - los;
        weiter?.();
      }
    }
    sfx.mockReset();
    return { j, auf };
  }

  it.each([
    ['Futsch', 'z5', 'jfail_gi', 850],
    ['sieben Verschiedene', 'z8', 'jout_gi', 2300],
  ] as const)(
    'Partieende nach %s: Der Sieg wartet auf den Klang davor, die Enthüllung nicht',
    async (_n, k, vor, ms) => {
      const { j, auf } = await ende(k);
      // Futsch hört nur, wen es trifft. Für die anderen kommt der Sieg gleich mit der Enthüllung
      const hoert = k === 'z8' || me === 'h';
      expect(Object.keys(j)).toEqual(hoert ? [vor, 'jwin_gi'] : ['jwin_gi']);
      if (hoert) {
        // Mit der Enthüllung, aber nie in den Klang davor hinein
        expect(j.jwin_gi).toBeGreaterThanOrEqual(j[vor] + ms);
        expect(Math.abs(j.jwin_gi - Math.max(j[vor] + ms, auf))).toBeLessThanOrEqual(20);
        if (k === 'z8') expect(auf).toBeLessThan(j.jwin_gi - 100);
      } else expect(Math.abs(auf - j.jwin_gi)).toBeLessThanOrEqual(10);
    },
  );

  it('Partieende übersprungen, während der Sieg noch wartet: Er kommt nicht nach', async () => {
    const { j } = await ende('z8', () => stopCeremony(true));
    expect(Object.keys(j)).toEqual(['jout_gi']);
  });

  it('das Schwein rettet: derselbe Klang, vier Halbtöne höher', async () => {
    await setze('z5 z6');
    nimm(st, 'schwein');
    zeig();
    stopp(st);
    zeig();
    await wait(3000);
    sfx.mockClear();
    nimm(st, 'z5');
    zeig();
    await wait(GI_SHOW.hold + 50);
    expect(toene()).toEqual([
      [KLANG.doppelt, 1],
      [KLANG.schwein, stufe(4)],
    ]);
  });
});
