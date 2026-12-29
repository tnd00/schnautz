/* Bunt beim Gastgeber: die Frist zum Rufen (src/net/bunt.ts). Ihre Regeln stehen in bunt.test.ts */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BU_RUF_MS } from '../../src/game/constants';
import { toBot } from '../../src/game/flow';
import type { State } from '../../src/game/types';
import { BU_GRACE_MS, buSync } from '../../src/net/bunt';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { arten, bu, eintrag, lage, leg, ok, zahl } from './bunt-tisch';

/** Vier Sekunden und die Karenz für den Weg */
const FRIST = BU_RUF_MS + BU_GRACE_MS;
const versand = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: versand,
}));

function gastgeber(st: State): State {
  App.role = 'host';
  H.st = st;
  H.live = true;
  buSync(st);
  return st;
}
const tisch = (am = 'h'): State => gastgeber(lage(['16 21', '17 22', '36 37 38'], { am }));

beforeEach(() => {
  vi.useFakeTimers();
  versand.mockReset();
  versand.mockImplementation(() => H.st && buSync(H.st));
});
afterEach(() => {
  buSync(lage(['16 21', '17 22']));
  App.role = null;
  H.st = null;
  H.live = false;
  vi.useRealTimers();
});

it('trägt sich beim Gastgeber ein, neben der Frist von Mau-Mau', () => {
  expect(H.buSync).toBe(buSync);
  expect(H.mauSync).not.toBe(buSync);
});

it('nach vier Sekunden und der Karenz kommt die Strafe, genau einmal, und geht hinaus', () => {
  const st = tisch();
  leg(st, '16');
  buSync(st);
  vi.advanceTimersByTime(FRIST - 1);
  // Ein anderer Versand dazwischen verlängert nichts
  buSync(st);
  expect(bu(st).late).toEqual(['h']);
  vi.advanceTimersByTime(1);
  expect(zahl(st, 'h')).toBe(3);
  expect(versand).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60_000);
  expect(arten(st).filter((k) => k === 'buforgot')).toHaveLength(1);
});

it('H11: Ein Ruf aus der letzten Zehntelsekunde kommt trotz des Wegs noch an, zwei Fristen laufen für sich', () => {
  const st = tisch();
  leg(st, '16');
  buSync(st);
  vi.advanceTimersByTime(3000);
  leg(st, '17');
  buSync(st);
  vi.advanceTimersByTime(BU_RUF_MS - 3000 + 300);
  ok(st, { type: 'buruf' }, 'h');
  buSync(st);
  vi.advanceTimersByTime(FRIST - 1301);
  expect(eintrag(st, 'buforgot')).toBeUndefined();
  vi.advanceTimersByTime(1);
  expect(eintrag(st, 'buforgot')).toMatchObject({ p: 'p1' });
  expect(zahl(st, 'h')).toBe(1);
});

it('R18: Geht jemand mit offener Frist, ruft die KI sofort, auch nach einem Gastgeberwechsel', () => {
  for (const wechsel of [false, true]) {
    let st = tisch('p1');
    leg(st, '17');
    buSync(st);
    vi.advanceTimersByTime(1000);
    toBot(st, 'p1');
    if (wechsel) st = structuredClone(st);
    gastgeber(st);
    expect(eintrag(st, 'buruf')).toMatchObject({ p: 'p1' });
    vi.advanceTimersByTime(60_000);
    expect(arten(st)).not.toContain('buforgot');
  }
});

it('R18: Eine KI, die selbst vergessen hat, zahlt, und wer nur weg ist, auch', () => {
  for (const wie of ['bot', 'frueher', 'away'] as const) {
    const st = lage(['16 21', '17 22', '36 37 38'], { am: 'p1' });
    if (wie === 'bot') st.players[1].bot = true;
    if (wie === 'frueher') toBot(st, 'p1');
    if (wie === 'away') st.players[1].away = true;
    gastgeber(st);
    leg(st, '17');
    buSync(st);
    expect(bu(st).late, wie).toEqual(['p1']);
    vi.advanceTimersByTime(FRIST);
    expect(eintrag(st, 'buforgot'), wie).toMatchObject({ p: 'p1' });
  }
});

it('Mit einem neuen Stand läuft die Frist ganz neu, als Gast passiert nichts', () => {
  const alt = tisch();
  leg(alt, '16');
  buSync(alt);
  vi.advanceTimersByTime(3000);
  const st = gastgeber(structuredClone(alt));
  vi.advanceTimersByTime(FRIST - 1);
  expect(bu(st).late).toEqual(['h']);
  App.role = 'guest';
  vi.advanceTimersByTime(10_000);
  expect(bu(st).late).toEqual(['h']);
  expect(bu(alt).late).toEqual(['h']);
  expect(versand).not.toHaveBeenCalled();
});
