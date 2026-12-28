/* Rausschmiss: Meldungen und Klänge kommen, wenn die Figur dort steht, nach einem Funkloch aber nie verspätet */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
const sfx = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx }));

import { raLogic } from '../../src/game/raus';
import { registerLogic } from '../../src/game/lazy-games';
import { RA_SHOW } from '../../src/game/constants';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import type { LevelCtx } from '../../src/ui/levels';
import { raKlang, raSays } from '../../src/ui/raus/say';
import { ra, stell, tisch, wirf, zieh } from './raus-tisch';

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
  emit.mockReset();
  sfx.mockReset();
  App.me = 'h';
  App.code = 'ABCDE';
});
afterEach(() => vi.useRealTimers());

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
  expect(sfx.mock.calls.map(([n]) => n)).toEqual(['dice', 'diceplace', 'diceplace']);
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
