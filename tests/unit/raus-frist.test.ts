/* Rausschmiss beim Gastgeber: Der einzige Zug läuft nach drei Sekunden allein (src/net/raus.ts). Regeln in raus.test.ts */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { raLogic } from '../../src/game/raus';
import { registerLogic } from '../../src/game/lazy-games';
import type { State } from '../../src/game/types';
import { H } from '../../src/net/host';
import { RA_ALONE_MS, raSync } from '../../src/net/raus';
import { App } from '../../src/ui/app';
import { dran, letzter, ra, stell, tisch, wirf, zieh } from './raus-tisch';

const versand = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: versand,
}));

registerLogic('raus', raLogic);

/** p1 hat gewürfelt und kann nur mit einer Figur ziehen */
function einer(): State {
  const st = tisch(2);
  stell(st, { p1: [4, -1, -1] }, 'p1');
  App.role = 'host';
  H.st = st;
  H.live = true;
  H.memoUntil = 0;
  wirf(st, 3);
  return st;
}
const weit = (st: State): number => ra(st).P.p1[0];

beforeEach(() => {
  vi.useFakeTimers();
  versand.mockReset();
  versand.mockImplementation(() => H.st && raSync(H.st));
});
afterEach(() => {
  raSync(tisch(2));
  App.role = null;
  H.st = null;
  H.live = false;
  H.memoUntil = 0;
  vi.useRealTimers();
});

it('trägt sich beim Gastgeber ein', () => expect(H.raSync).toBe(raSync));

it('nach drei Sekunden läuft sie genau einmal, ein Versand dazwischen verlängert nichts', () => {
  const st = einer();
  raSync(st);
  vi.advanceTimersByTime(RA_ALONE_MS - 1);
  raSync(st);
  expect(weit(st)).toBe(4);
  vi.advanceTimersByTime(1);
  expect(weit(st)).toBe(7);
  expect(letzter(st, 'ramove')).toMatchObject({ p: 'p1', auto: true });
  expect(versand).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60_000);
  expect(versand).toHaveBeenCalledTimes(1);
  expect(dran(st)).toBe('h');
});

it('wer selbst zieht, ist schneller', () => {
  const st = einer();
  raSync(st);
  vi.advanceTimersByTime(1000);
  zieh(st, 0);
  raSync(st);
  vi.advanceTimersByTime(10_000);
  expect(letzter(st, 'ramove')).not.toHaveProperty('auto');
  expect(versand).not.toHaveBeenCalled();
});

it('beginnt erst, wenn der Würfel liegt', () => {
  const st = einer();
  H.memoUntil = Date.now() + 1100;
  raSync(st);
  vi.advanceTimersByTime(RA_ALONE_MS + 1099);
  expect(weit(st)).toBe(4);
  vi.advanceTimersByTime(1);
  expect(weit(st)).toBe(7);
});

it('war der Gastgeber beim Ablauf nicht verbunden, beginnt die Zeit danach mit demselben Stand neu', () => {
  const st = einer();
  raSync(st);
  H.live = false;
  vi.advanceTimersByTime(RA_ALONE_MS);
  expect(weit(st)).toBe(4);
  H.live = true;
  raSync(st);
  vi.advanceTimersByTime(RA_ALONE_MS - 1);
  expect(weit(st)).toBe(4);
  vi.advanceTimersByTime(1);
  expect(weit(st)).toBe(7);
});

it('nicht bei einer echten Wahl, nicht für die KI und nicht für jemanden, der weg ist', () => {
  const wahl = einer();
  stell(wahl, { p1: [4, 9, -1] }, 'p1');
  wirf(wahl, 3);
  raSync(wahl);
  vi.advanceTimersByTime(60_000);
  expect(ra(wahl).pick).toBe(true);
  for (const k of ['bot', 'away'] as const) {
    const st = einer();
    st.players[1][k] = true;
    raSync(st);
    vi.advanceTimersByTime(60_000);
    expect(weit(st), k).toBe(4);
  }
});

it('mit einem neuen Stand (Neuladen, Übergabe) läuft die Zeit ganz neu, die alte trifft niemanden', () => {
  const alt = einer();
  raSync(alt);
  vi.advanceTimersByTime(2000);
  const st = structuredClone(alt);
  H.st = st;
  raSync(st);
  vi.advanceTimersByTime(RA_ALONE_MS - 1);
  expect(weit(st)).toBe(4);
  vi.advanceTimersByTime(1);
  expect(weit(st)).toBe(7);
  expect(weit(alt)).toBe(4);
});
