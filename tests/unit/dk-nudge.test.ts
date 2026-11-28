/*
 * Passen-Erinnerung bei Durak (2.9): Wann nur noch Passen geht (dkMustPass) und dass die Erinnerung einmal je Lage
 * nach DK_NUDGE_MS kommt, nur an diesem Gerät (emit, kein Logeintrag, keine Aktion).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, DkPair, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { DK_NUDGE_MS, dkNudge, dkNudgeLit } from '../../src/ui/durak/nudge';
import { dkMustPass } from '../../src/ui/render/durak';
import { rngF } from './helpers';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', () => ({ emit }));

/** Durak zu dritt, Trumpf Herz, h greift a an, b legt mit nach. */
function table(o: { table: DkPair[]; h?: Card[]; take?: boolean; done?: string[]; limit?: number }): State {
  const rng = rngF(3);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const D = st.dk!;
  D.trump = 'H6';
  D.P = { h: o.h ?? ['C7', 'S8', 'DK'], a: ['C9', 'S7', 'D6'], b: ['D7', 'S10', 'CA'] };
  Object.assign(D, { att: 'h', def: 'a', table: o.table, take: !!o.take, done: o.done ?? [], limit: o.limit ?? 6 });
  return st;
}

const must = (st: State, me = 'h'): boolean => {
  App.me = me;
  return dkMustPass(viewFor(st, me));
};

afterEach(() => {
  App.me = '';
});

describe('dkMustPass', () => {
  it('alles geschlagen, kein Wert passt: nur noch Passen', () => {
    expect(must(table({ table: [{ by: 'h', a: 'D9', d: 'DA' }] }))).toBe(true);
  });
  it('ein Wert passt: kein Hinweis', () => {
    expect(must(table({ table: [{ by: 'h', a: 'C9', d: 'CK' }] }))).toBe(false);
  });
  it('schon gepasst, offene Karten oder Verteidiger: kein Hinweis', () => {
    expect(must(table({ table: [{ by: 'h', a: 'D9', d: 'DA' }], done: ['h'] }))).toBe(false);
    expect(must(table({ table: [{ by: 'h', a: 'D9' }] }))).toBe(false);
    expect(must(table({ table: [{ by: 'h', a: 'D9', d: 'DA' }] }), 'a')).toBe(false);
  });
  it('Verteidiger nimmt auf und nichts passt: auch dann nur Passen', () => {
    expect(must(table({ table: [{ by: 'h', a: 'D9' }], take: true }))).toBe(true);
  });
  it('passender Wert, aber kein Platz mehr: nur Passen', () => {
    expect(must(table({ table: [{ by: 'h', a: 'D7', d: 'DA' }], limit: 1 }))).toBe(true);
    expect(must(table({ table: [{ by: 'h', a: 'D7', d: 'DA' }], limit: 2 }))).toBe(false);
  });
});

describe('dkNudge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { querySelector: () => null });
    dkNudge(false, () => false);
    emit.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('einmal je Lage nach der Wartezeit, Neuzeichnen startet nichts neu', () => {
    dkNudge(true, () => true);
    vi.advanceTimersByTime(DK_NUDGE_MS - 10);
    dkNudge(true, () => true);
    expect(emit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20);
    expect(emit).toHaveBeenCalledTimes(1);
    expect(dkNudgeLit()).toBe(true);
    dkNudge(true, () => true);
    vi.advanceTimersByTime(DK_NUDGE_MS * 2);
    expect(emit).toHaveBeenCalledTimes(1);
    // Gepasst oder neuer Wert: Lage vorbei, die nächste erinnert wieder
    dkNudge(false, () => false);
    expect(dkNudgeLit()).toBe(false);
    dkNudge(true, () => true);
    vi.advanceTimersByTime(DK_NUDGE_MS);
    expect(emit).toHaveBeenCalledTimes(2);
  });
  it('endet die Lage vor Ablauf, kommt nichts', () => {
    dkNudge(true, () => true);
    dkNudge(false, () => false);
    vi.advanceTimersByTime(DK_NUDGE_MS * 2);
    expect(emit).not.toHaveBeenCalled();
  });
  it('stimmt die Lage beim Ablauf nicht mehr, kommt nichts', () => {
    dkNudge(true, () => false);
    vi.advanceTimersByTime(DK_NUDGE_MS);
    expect(emit).not.toHaveBeenCalled();
    expect(dkNudgeLit()).toBe(false);
  });
});
