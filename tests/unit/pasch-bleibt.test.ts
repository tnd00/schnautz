/*
 * W125: Wer sich über einen guten Wurf freut und dabei das Handy bewegt, würfelt nichts neu. Ein Pasch, der jetzt zählt,
 * sperrt jeden Wurf (`five` in src/ui/pasch/table.ts), Schütteln wirft ab dem zweiten Wurf erst, wenn seit der Landung
 * ein Würfel gehalten oder freigegeben wurde (`shakeLock` in src/ui/pasch/throw.ts). Beides nur in der Oberfläche.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { PA_FIELDS } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, PaCard, PaField, PaRules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { PA_SAY } from '../../src/content/texts/pasch-say';
import '../../src/ui/pasch/index';
import { App } from '../../src/ui/app';
import { setPref } from '../../src/ui/prefs';
import { TAP_FLING } from '../../src/ui/pasch/dice3d';
import { paFlights } from '../../src/ui/pasch/fx';
import { paReset, paSync } from '../../src/ui/pasch/input';
import { SHAKE } from '../../src/ui/pasch/shake';
import { cupWhy, PA, paWhy } from '../../src/ui/pasch/table';
import { initThrow, isShaking, paShake, rollAct, throwDice } from '../../src/ui/pasch/throw';
import { paSkipOpen, rngF } from './helpers';
import { RUHIG } from './tisch-pasch-hilfe';

const doAct = vi.hoisted(() => vi.fn<(a: Action) => void>());
const fb = vi.hoisted(() => ({ emit: vi.fn(), showReject: vi.fn(), noteTap: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct }));
vi.mock('../../src/ui/render/index', () => ({ render: vi.fn() }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), ...fb }));
vi.mock('../../src/ui/sound', () => ({
  audio: () => null,
  master: vi.fn(),
  sfx: vi.fn(() => () => undefined),
  sfxCalm: vi.fn(),
  unlockAudio: vi.fn(),
  musicDuck: vi.fn(),
  musicSync: vi.fn(),
}));

let st: State;
const hoer: Record<string, (e: unknown) => void> = {};
const wuerfe = (): number => doAct.mock.calls.filter(([a]) => a.type === 'paroll').length;
const wait = (ms: number): void => void vi.advanceTimersByTime(ms);

/** Der Stand kommt an wie in applyView, der Wurf landet sofort */
function zeig(): void {
  const prev = App.view!;
  const v = viewFor(st, 'h');
  const seen = Math.max(0, ...prev.log.map((e) => e.n));
  Object.assign(App, { view: v, busy: false });
  paSync(prev, v);
  const fresh = v.log.filter((e) => e.n > seen);
  paFlights(prev, v, null, fresh);
}
/** Wurf mit festen Augen, gelandet und die Nachlaufzeit vorbei */
function wurf(dice: number[], keep: number[] = []): void {
  expect(act(st, 'h', { type: 'paroll', keep }, rngF(5))).toBeNull();
  st.pa!.dice = dice;
  zeig();
  wait(SHAKE.grace + 50);
}
function halte(i: number): void {
  expect(act(st, 'h', { type: 'pahold', i })).toBeNull();
  zeig();
}
/** Neue Partie, h ist dran */
function tisch(pa: Partial<PaRules> = {}): void {
  const rng = rngF(3);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { pa } }, rng);
  addPlayer(st, 'a', 'Ben');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  paSkipOpen(st, rng);
  st.turn = 0;
  paReset();
  Object.assign(App, { me: 'h', role: 'host', busy: false, code: 'TEST', view: viewFor(st, 'h') });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', (t: string, f: (e: unknown) => void) => void (hoer[t] = f));
  vi.stubGlobal('DeviceMotionEvent', class {});
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', {
    ...RUHIG,
    hidden: false,
    activeElement: null,
    addEventListener: () => undefined,
    querySelector: (q: string) => (q === '#scr-game' ? { getClientRects: () => [{}] } : null),
    body: {
      classList: { contains: () => false, add: () => undefined, remove: () => undefined },
      style: { removeProperty: () => undefined },
    },
  });
  setPref('shake', true);
  tisch();
  for (const f of [doAct, ...Object.values(fb)]) f.mockClear();
});

afterEach(() => {
  paReset();
  Object.assign(App, { me: '', role: null, busy: false, code: '', view: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const VOLL: PaCard = { n1: 3, n2: 6, n3: 9, n4: 12, n5: 15, n6: 18, k3: 20, k4: 0, full: 25, small: 30, large: 0 };
const D = [3, 3, 3, 3, 3];

describe('Liegt ein Pasch, der zählt, geht kein Wurf mehr', () => {
  type Fall = [string, boolean, Partial<PaRules>, PaCard, PaField?, number[]?];
  it.each<Fall>([
    ['Pasch ist frei', true, {}, {}],
    ['weiterer Pasch mit Bonus', true, {}, { pasch: 50 }],
    ['weiterer Pasch mit Joker-Pflicht', true, { force: true }, { pasch: 50 }],
    ['Pasch angesagt', true, { call: true }, {}, 'pasch'],
    ['weiterer Pasch, Full House angesagt: zählt dort voll', true, { call: true }, { pasch: 50 }, 'full'],
    ['der Reihe nach, Pasch ist dran', true, { order: true }, VOLL],
    ['nur vier Gleiche', false, {}, {}, undefined, [3, 3, 3, 3, 1]],
    ['anderes Feld angesagt', false, { call: true }, {}, 'full'],
    ['weiterer Pasch, Sechser angesagt: zählt dort null', false, { call: true }, { pasch: 50 }, 'n6'],
    ['der Reihe nach, oben ist noch frei', false, { order: true }, {}],
    ['Pasch gestrichen', false, {}, { pasch: 0 }],
    ['Pasch vergeben, ohne weitere Pasche', false, { more: false }, { pasch: 50 }],
    ['kurze Partie kennt keinen Pasch', false, { short: true }, {}],
    ['wenigste Punkte gewinnen', false, { low: true }, {}],
  ])('%s: gesperrt %s', (_, zu, pa, card, c, dice = D) => {
    tisch(pa);
    st.pa!.P.h = { ...card };
    wurf(dice);
    if (c) st.pa!.c = c;
    zeig();
    const v = App.view!;
    expect(paWhy(v, rollAct(v))?.e).toBe(zu ? 'pa.five' : undefined);
    expect(cupWhy(v)?.e).toBe(zu ? 'pa.five' : undefined);
    throwDice(v, TAP_FLING);
    expect(wuerfe()).toBe(zu ? 0 : 1);
    if (zu) expect(fb.showReject).toHaveBeenCalledWith({ e: 'pa.five' }, 'paroll');
    // Niemand hängt fest: Irgendein Feld nimmt den Wurf immer
    expect(PA_FIELDS.some((f) => !act(structuredClone(st), 'h', { type: 'pascore', f }))).toBe(true);
    // Die Regeln beim Gastgeber kennen die Sperre nicht, ältere Fassungen würfeln weiter
    expect(act(st, 'h', { type: 'paroll', keep: [] }, rngF(1))).toBeNull();
  });

  it('auch Schütteln und Rühren werfen nicht, mit Grund, auch nach dem Halten', () => {
    wurf(D);
    const grund = 'Besser wird es nicht. Trag deinen Pasch ein.';
    expect(paShake('start')).toBe(grund);
    expect(paShake('end')).toBe(true);
    halte(0);
    expect(paShake('start')).toBe(grund);
    expect(paShake('end')).toBe(true);
    expect(paShake('start', true)).toBe(false);
    expect(isShaking()).toBe(false);
    expect(wuerfe()).toBe(0);
  });

  it('solange er fliegt, verrät der Becher nichts, ein Tipp wirft trotzdem nicht', () => {
    wurf(D);
    PA.land = true;
    expect(cupWhy(App.view!)).toBeNull();
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(0);
  });
});

describe('Doppeltipp auf „Würfeln“', () => {
  it('wirft nicht noch einmal, solange der eigene Wurf fliegt, danach schon', () => {
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(1);
    // Beim Gastgeber ist die Antwort sofort da, die Würfel fliegen noch
    wurf([6, 6, 6, 2, 1]);
    PA.land = true;
    App.busy = false;
    wait(250);
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(1);
    // Kaum liegen sie, geht der nächste, der Knopf wirkt nicht träge
    wait(650);
    PA.land = false;
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(2);
  });

  it('fliegt der Wurf von jemand anderem, wirft mein nächster trotzdem', () => {
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(1);
    // Beim Anwürfeln und Stechen bin ich nach einem fremden Wurf gleich wieder dran, dessen Würfel fliegen noch
    st.turn = 1;
    zeig();
    wait(1000);
    st.turn = 0;
    zeig();
    PA.land = true;
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(2);
  });

  it('bleibt die Landung aus, geht es nach drei Sekunden trotzdem weiter', () => {
    throwDice(App.view!, TAP_FLING);
    wurf([6, 6, 6, 2, 1]);
    PA.land = true;
    App.busy = false;
    wait(3100);
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(2);
  });
});

describe('Schütteln nach der Landung', () => {
  const GUT = [6, 6, 6, 2, 1];

  it('der erste Wurf geht wie immer', () => {
    expect(paShake('start')).toBe(true);
    expect(isShaking()).toBe(true);
    paShake('end');
    expect(wuerfe()).toBe(1);
  });

  it('danach bleibt der Wurf liegen, das end dazu tut nichts', () => {
    wurf(GUT);
    for (let i = 0; i < 3; i++) {
      expect(paShake('start')).toBe(PA_SAY.shakeLock);
      expect(isShaking()).toBe(false);
      expect(paShake('end')).toBe(true);
      wait(1000);
    }
    expect(doAct).not.toHaveBeenCalled();
  });

  it('auch gleich nach der Landung, in der Nachlaufzeit', () => {
    wurf(GUT);
    expect(act(st, 'h', { type: 'paroll', keep: [0, 1, 2] }, rngF(5))).toBeNull();
    zeig();
    expect(paShake('start')).toBe(PA_SAY.shakeLock);
    wait(SHAKE.grace + 50);
    expect(isShaking()).toBe(false);
    expect(paShake('end')).toBe(true);
    expect(wuerfe()).toBe(0);
  });

  it('nach dem Halten wirft es, nach dem Freigeben auch', () => {
    wurf(GUT);
    halte(0);
    expect(paShake('start')).toBe(true);
    expect(isShaking()).toBe(true);
    paShake('end');
    expect(wuerfe()).toBe(1);
    // Neuer Zug mit einem Würfel, der von vorher liegt
    tisch();
    wurf(GUT);
    halte(0);
    wurf(GUT, [0]);
    expect(paShake('start')).toBe(PA_SAY.shakeLock);
    paShake('end');
    halte(0);
    expect(paShake('start')).toBe(true);
  });

  it('jeder Wurf stellt es zurück, auch wenn dieselben Würfel liegen bleiben', () => {
    wurf(GUT);
    halte(0);
    halte(1);
    wurf([6, 6, 5, 4, 1], [0, 1]);
    expect(App.view!.pa!.held).toEqual([true, true, false, false, false]);
    expect(paShake('start')).toBe(PA_SAY.shakeLock);
    paShake('end');
    expect(wuerfe()).toBe(0);
  });

  it('Halten im Flug zählt nicht', () => {
    wurf(GUT);
    PA.land = true;
    halte(0);
    PA.land = false;
    expect(paShake('start')).toBe(PA_SAY.shakeLock);
  });

  it('begann das Schütteln vor dem Halten, wirft sein Ende nicht', () => {
    wurf(GUT);
    paShake('start');
    halte(0);
    expect(paShake('end')).toBe(true);
    expect(wuerfe()).toBe(0);
    expect(paShake('start')).toBe(true);
  });

  it('Tipp und Finger am Becher fragen nicht', () => {
    wurf(GUT);
    expect(paShake('start', true)).toBe(true);
    expect(isShaking()).toBe(true);
    paShake('stop');
    throwDice(App.view!, TAP_FLING);
    expect(wuerfe()).toBe(1);
  });

  it('nach dem dritten Wurf und ohne „Schütteln zum Würfeln“ bleibt es beim bisherigen Fehler', () => {
    wurf(GUT);
    setPref('shake', false);
    expect(paShake('start')).toBe(false);
    setPref('shake', true);
    wurf(GUT);
    wurf(GUT);
    expect(paShake('start')).toBe(false);
  });
});

describe('Schütteln im Browser', () => {
  /** `n` Messwerte im Abstand von 100 ms */
  const bewege = (m: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      wait(100);
      hoer.devicemotion({ acceleration: { x: m, y: 0, z: 0 } });
    }
  };
  const gesagt = (): unknown[] => fb.emit.mock.calls.map(([, m]: { text: string }[]) => m.text);

  it('wirft nicht nach der Landung und sagt es einmal je Wurf, nach dem Halten fliegt es', () => {
    initThrow();
    wurf([6, 6, 6, 2, 1]);
    fb.emit.mockClear();
    for (let i = 0; i < 2; i++) {
      bewege(22, 8);
      bewege(0, 12);
    }
    expect(wuerfe()).toBe(0);
    expect(isShaking()).toBe(false);
    expect(gesagt()).toEqual([PA_SAY.shakeLock]);

    halte(0);
    bewege(22, 8);
    expect(isShaking()).toBe(true);
    bewege(0, 12);
    expect(wuerfe()).toBe(1);

    wurf([6, 6, 6, 2, 1], [0]);
    fb.emit.mockClear();
    bewege(22, 8);
    bewege(0, 12);
    expect(wuerfe()).toBe(1);
    expect(gesagt()).toEqual([PA_SAY.shakeLock]);
  });
});
