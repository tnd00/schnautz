/* Mau-Mau beim Gastgeber: die Frist zum Rufen (src/net/mau.ts). Ihre Regeln stehen in maumau.test.ts */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MM_MAU_MS } from '../../src/game/constants';
import type { State } from '../../src/game/types';
import { H } from '../../src/net/host';
import { mauSync, MM_GRACE_MS } from '../../src/net/mau';
import { App } from '../../src/ui/app';
import { eintrag, lage, leg, mm, ok } from './maumau-tisch';

/** Vier Sekunden und die Karenz für den Weg */
const FRIST = MM_MAU_MS + MM_GRACE_MS;
const versand = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: versand,
}));

function gastgeber(st: State): State {
  App.role = 'host';
  H.st = st;
  H.live = true;
  mauSync(st);
  return st;
}
const tisch = (): State => gastgeber(lage(['HK C10', 'HA CA', 'D9 DA S9']));

beforeEach(() => {
  vi.useFakeTimers();
  versand.mockReset();
  versand.mockImplementation(() => H.st && mauSync(H.st));
});
afterEach(() => {
  mauSync(lage(['HK C10', 'HA CA']));
  App.role = null;
  H.st = null;
  H.live = false;
  vi.useRealTimers();
});

it('trägt sich beim Gastgeber ein', () => expect(H.mauSync).toBe(mauSync));

it('nach vier Sekunden und der Karenz kommt die Strafe, genau einmal, und geht hinaus', () => {
  const st = tisch();
  leg(st, 'HK');
  mauSync(st);
  vi.advanceTimersByTime(FRIST - 1);
  // Ein anderer Versand dazwischen verlängert nichts
  mauSync(st);
  expect(mm(st).late).toEqual(['h']);
  vi.advanceTimersByTime(1);
  expect(mm(st).P.h).toHaveLength(3);
  expect(versand).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60_000);
  expect(st.log.filter((e) => e.k === 'mmforgot')).toHaveLength(1);
});

it('M4: Ein Ruf aus der letzten Zehntelsekunde kommt trotz des Wegs noch rechtzeitig an', () => {
  const st = tisch();
  leg(st, 'HK');
  mauSync(st);
  vi.advanceTimersByTime(MM_MAU_MS + 300);
  ok(st, { type: 'mmmau' }, 'h');
  mauSync(st);
  vi.advanceTimersByTime(10_000);
  expect(eintrag(st, 'mmforgot')).toBeUndefined();
});

it('wer rechtzeitig ruft, bekommt nichts, und zwei Fristen laufen für sich', () => {
  const st = tisch();
  leg(st, 'HK');
  mauSync(st);
  vi.advanceTimersByTime(3000);
  leg(st, 'HA');
  mauSync(st);
  vi.advanceTimersByTime(500);
  ok(st, { type: 'mmmau' }, 'h');
  mauSync(st);
  vi.advanceTimersByTime(FRIST - 501);
  expect(eintrag(st, 'mmforgot')).toBeUndefined();
  vi.advanceTimersByTime(1);
  expect(eintrag(st, 'mmforgot')).toMatchObject({ p: 'p1' });
  expect(mm(st).P.h).toHaveLength(1);
});

it('M12: Mit einem neuen Stand (Neuladen, Übergabe) läuft die Frist ganz neu, die alte trifft niemanden', () => {
  const alt = tisch();
  leg(alt, 'HK');
  mauSync(alt);
  vi.advanceTimersByTime(3000);
  const st = gastgeber(structuredClone(alt));
  vi.advanceTimersByTime(FRIST - 1);
  expect(mm(st).late).toEqual(['h']);
  vi.advanceTimersByTime(1);
  expect(mm(st).late).toEqual([]);
  expect(mm(alt).late).toEqual(['h']);
});

it('als Gast oder am nächsten Tisch passiert nichts', () => {
  const st = tisch();
  leg(st, 'HK');
  mauSync(st);
  App.role = 'guest';
  vi.advanceTimersByTime(10_000);
  expect(mm(st).late).toEqual(['h']);
  expect(versand).not.toHaveBeenCalled();
});
