/*
 * Pasch-KI am Tisch (src/net/bots.ts): Vor jedem Wurf klappert der Becher (pashake), 500 bis 900 ms später fliegen
 * die Würfel mit Geste (fl). Beim Vorspulen und im Testmodus würfelt sie ohne Pause.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { BOT_SHAKE_MS, BOTS, botTick, resetBots } from '../../src/net/bots';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

registerLogic('pasch', paLogic);

/** Gastgeber h und KI b, die KI ist dran */
function table(): State {
  const rng = rngF(3);
  const st = newState('h', 'Hanna');
  addPlayer(st, 'b', 'Bodo');
  st.players[1].bot = true;
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, fill: false } }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.turn = 1;
  App.role = 'host';
  H.st = st;
  return st;
}

afterEach(() => {
  resetBots();
  BOTS.quick = false;
  BOTS.hold = false;
  H.st = null;
  App.role = null;
  vi.useRealTimers();
});

describe('Pasch-KI schüttelt vor dem Wurf', () => {
  it('erst pashake, nach der Pause paroll mit Geste', () => {
    vi.useFakeTimers();
    const st = table();
    botTick();
    const kinds = (): string[] => st.log.filter((e) => e.k === 'pashake' || e.k === 'paroll').map((e) => e.k);
    for (let i = 0; i < 100 && !kinds().length; i++) vi.advanceTimersByTime(50);
    expect(kinds()).toEqual(['pashake']);
    vi.advanceTimersByTime(BOT_SHAKE_MS - 60);
    expect(kinds()).toEqual(['pashake']);
    vi.advanceTimersByTime(460);
    expect(kinds()).toEqual(['pashake', 'paroll']);
    const roll = st.log.find((e) => e.k === 'paroll');
    expect(roll?.k === 'paroll' && roll.fl).toMatchObject({ a: expect.any(Number), v: expect.any(Number) });
    if (roll?.k === 'paroll' && roll.fl) {
      expect(Math.abs(roll.fl.a)).toBeLessThanOrEqual(15);
      expect(roll.fl.v).toBeGreaterThanOrEqual(55);
    }
  });

  it('im Testmodus ohne Becherpause', () => {
    vi.useFakeTimers();
    const st = table();
    BOTS.quick = true;
    botTick();
    vi.advanceTimersByTime(3000);
    expect(st.log.some((e) => e.k === 'pashake')).toBe(false);
    expect(st.log.some((e) => e.k === 'paroll')).toBe(true);
  });
});

describe('Angehaltene KI (BOTS.hold)', () => {
  it('ein schon geplanter Zug zieht nicht, nach dem Lösen geht es mit botTick weiter', () => {
    vi.useFakeTimers();
    const st = table();
    botTick();
    expect(BOTS.timer).not.toBeNull();
    BOTS.hold = true;
    vi.advanceTimersByTime(30_000);
    expect(st.log.some((e) => e.k === 'pashake' || e.k === 'paroll')).toBe(false);
    BOTS.hold = false;
    botTick();
    for (let i = 0; i < 100 && !st.log.some((e) => e.k === 'pashake'); i++) vi.advanceTimersByTime(50);
    expect(st.log.some((e) => e.k === 'pashake')).toBe(true);
  });

  it('auch zwischen Becher und Wurf hält hold die Würfel zurück', () => {
    vi.useFakeTimers();
    const st = table();
    botTick();
    for (let i = 0; i < 100 && !st.log.some((e) => e.k === 'pashake'); i++) vi.advanceTimersByTime(50);
    BOTS.hold = true;
    vi.advanceTimersByTime(10_000);
    expect(st.log.some((e) => e.k === 'paroll')).toBe(false);
  });
});
