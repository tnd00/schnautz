/*
 * Rausschmiss: Meldungen und Klänge kommen, wenn die Figur dort steht, nach einem Funkloch aber nie verspätet. Dazu die
 * Sätze beim ersten Mal
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
const sfx = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx }));

import { raLogic } from '../../src/game/raus';
import { registerLogic } from '../../src/game/lazy-games';
import { RA_SAY } from '../../src/content/texts/raus-say';
import { RA_SHOW } from '../../src/game/constants';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import type { LevelCtx } from '../../src/ui/levels';
import { KLANG } from '../../src/ui/raus/klang';
import { raKlang, raSays, raTipp } from '../../src/ui/raus/say';
import { dran, ra, stell, tisch, wirf, zieh } from './raus-tisch';

registerLogic('raus', raLogic);

/** Alles seit `prev` in einem Schub, wie effects es tut */
function schub(prev: View, st: State): void {
  const v = viewFor(st, 'h');
  App.view = v;
  const c: LevelCtx = { prev, v, fresh: v.log.filter((e) => e.n > prev.log.at(-1)!.n), me: 'h', seqd: false };
  for (const e of c.fresh) {
    raKlang(c, e);
    raSays(c, e);
  }
}
/** Ich stehe zwei Felder vor p1, der noch weit zu laufen hat */
function lage(): State {
  const st = tisch(2);
  stell(st, { h: [ra(st).L - 2, -1, -1], p1: [0, -1, -1] });
  return st;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  emit.mockReset();
  sfx.mockReset();
  App.me = 'h';
  App.code = 'ABCDE';
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ein Rauswurf wird erst gemeldet, wenn die Figur ankommt', () => {
  const st = lage();
  const prev = viewFor(st, 'h');
  wirf(st, 2);
  zieh(st, 0);
  schub(prev, st);
  const an = RA_SHOW.roll + 2 * RA_SHOW.step;
  const raus = emit.mock.calls.find(([, m]) => m.to === 'p1');
  // Mittlere Meldungen warten über delay, große kommen später
  if (raus) expect(raus[1].delay).toBe(60 + an);
  else {
    vi.advanceTimersByTime(an - 1);
    expect(emit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(emit.mock.calls[0][1]).toMatchObject({ to: 'p1' });
  }
  vi.advanceTimersByTime(5000);
  // Statt des letzten Schritts klingt der Rauswurf, und zwar mit der Meldung
  expect(sfx.mock.calls.map(([n]) => n)).toEqual([KLANG.wuerfel, KLANG.schritt]);
});

it('nach einem Funkloch mit vielen Zügen klingt nichts nach und keine Meldung wartet', () => {
  const st = lage();
  const prev = viewFor(st, 'h');
  wirf(st, 2);
  zieh(st, 0);
  // Zwanzig verpasste Würfe danach
  for (let i = 0; i < 20; i++) {
    stell(st, {}, i % 2 ? 'h' : 'p1');
    wirf(st, 1);
    if (ra(st).pick) zieh(st, 0);
  }
  schub(prev, st);
  expect(emit.mock.calls.length).toBeGreaterThan(0);
  for (const [, m] of emit.mock.calls) expect(m.delay ?? 60).toBe(60);
  const n = emit.mock.calls.length;
  vi.advanceTimersByTime(60_000);
  expect(emit).toHaveBeenCalledTimes(n);
  expect(sfx).not.toHaveBeenCalled();
});

/** Alles, was zu hören ist, mit Zeit ab dem Schub: aus raKlang und aus den Meldungen */
function toene(prev: View, st: State): [string, number][] {
  const los = Date.now();
  const out: [string, number][] = [];
  sfx.mockImplementation((n: string) => void out.push([n, Date.now() - los]));
  emit.mockImplementation((_c, m) => m.sfx && void out.push([m.sfx, Date.now() - los + (m.sfxIn ?? 0)]));
  schub(prev, st);
  vi.advanceTimersByTime(20_000);
  return out.sort((a, b) => a[1] - b[1]);
}
const { roll, step } = RA_SHOW;

// Wurf und Zug in einem Schub. Ich stehe auf Feld 3, p1 weit weg, W ist zu zweit 32
it.each([
  [
    'Weiterziehen',
    [3, -1, -1],
    [9, -1, -1],
    2,
    [
      [KLANG.schritt, 1],
      [KLANG.schritt, 2],
    ],
    0,
  ],
  ['Neue Figur', [-1, -1, -1], [9, -1, -1], 6, [[KLANG.tuer, 1]], 0],
  [
    'Rauswurf',
    [17, -1, -1],
    [4, -1, -1],
    3,
    [
      [KLANG.schritt, 1],
      [KLANG.schritt, 2],
      [KLANG.raus, 3],
    ],
    1,
  ],
  ['Rauswurf am Tor', [-1, -1, -1], [16, -1, -1], 6, [[KLANG.raus, 1]], 1],
  [
    'Ziel',
    [30, -1, -1],
    [9, -1, -1],
    2,
    [
      [KLANG.schritt, 1],
      [KLANG.heim, 2],
    ],
    1,
  ],
  ['Die letzte ins Ziel', [31, 33, 34], [9, -1, -1], 1, [[KLANG.heim, 1]], 0],
] as [string, number[], number[], number, [string, number][], number][])(
  '%s: jeder Klang genau einmal, gemeldet wird nur, was besonders ist',
  (_name, h, p1, wurf, klang, meldungen) => {
    const st = tisch(2);
    stell(st, { h, p1 });
    const prev = viewFor(st, 'h');
    wirf(st, wurf);
    zieh(st, 0);
    expect(toene(prev, st)).toEqual([[KLANG.wuerfel, 0], ...klang.map(([n, k]) => [n, roll + k * step])]);
    expect(emit).toHaveBeenCalledTimes(meldungen);
  },
);

it('ein Wurf, mit dem etwas geht, wird nicht gemeldet, der letzte ohne Zug schon', () => {
  const st = tisch(2);
  stell(st, { h: [3, -1, -1] });
  let prev = viewFor(st, 'h');
  wirf(st, 2);
  schub(prev, st);
  vi.advanceTimersByTime(20_000);
  expect(emit).not.toHaveBeenCalled();
  // Eine steht im Ziel, die anderen warten: Mit einer Eins geht erst beim dritten Wurf wirklich nichts mehr
  stell(st, { h: [ra(st).W + 2, -1, -1] });
  prev = viewFor(st, 'h');
  while (dran(st) === 'h') wirf(st, 1);
  schub(prev, st);
  vi.advanceTimersByTime(20_000);
  expect(emit).toHaveBeenCalledTimes(1);
  expect(emit.mock.calls[0][1]).toMatchObject({ pid: 'h', ...RA_SAY.nothing });
});

it('beim ersten Mal je eigenem Zug ein Satz, wer schon würfelt, bekommt ihn beim nächsten', () => {
  const st = tisch(5);
  const zug = (wer: string, vorher = (): void => undefined): string[] => {
    ra(st).z++;
    stell(st, { h: [3, -1, -1] }, wer);
    App.view = viewFor(st, 'h');
    raTipp(App.view, []);
    vorher();
    vi.advanceTimersByTime(5000);
    // Dieselbe Lage noch einmal gezeichnet: Er kommt nicht doppelt
    raTipp(App.view, []);
    vi.advanceTimersByTime(5000);
    const da = emit.mock.calls.map(([, m]) => m.text as string);
    emit.mockReset();
    return da;
  };
  expect(zug('p1')).toEqual([]);
  expect(
    zug('h', () => {
      wirf(st, 2);
      App.view = viewFor(st, 'h');
    }),
  ).toEqual([]);
  expect(zug('h')).toEqual([RA_SAY.tips[0]]);
  expect(zug('h')).toEqual([RA_SAY.tips[1]]);
  expect(zug('h')).toEqual([RA_SAY.across]);
  expect(zug('h')).toEqual([]);
});
