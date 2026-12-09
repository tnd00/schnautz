/*
 * W16: Start nach Countdown. Die Uhr läuft beim Gastgeber, die Restzeit geht in der Lobby als v.next an alle, nach
 * Ablauf startet der Gastgeber wie mit „Jetzt starten“. Nach einem Start von Hand oder an einem neuen Tisch nie.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';

vi.mock('../../src/net/host', () => ({ H: { st: null, goAt: 0, showUntil: 0 }, hostCommit: vi.fn() }));

type Host = { H: { st: State | null; goAt: number }; hostCommit: ReturnType<typeof vi.fn> };
let host: Host;
let as: typeof import('../../src/net/autostart');
let nextFor: typeof import('../../src/net/autonext').nextFor;

function lobby(): State {
  const st = newState('h', 'Host');
  st.rules.fill = true;
  return st;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  host = (await import('../../src/net/host')) as unknown as Host;
  as = await import('../../src/net/autostart');
  ({ nextFor } = await import('../../src/net/autonext'));
  const { App } = await import('../../src/ui/app');
  App.role = 'host';
  App.me = 'h';
  host.H.st = lobby();
  host.H.goAt = 0;
  host.hostCommit.mockClear();
});

afterEach(() => vi.useRealTimers());

const next = (st: State): number | null | undefined => {
  const v: View = viewFor(st, 'h');
  nextFor(v);
  return v.next;
};

describe('Start nach Countdown (W16)', () => {
  it('zeigt die Restzeit in der Lobby und startet nach Ablauf', () => {
    const st = host.H.st!;
    as.autoStart(10_000);
    expect(host.hostCommit).toHaveBeenCalledTimes(1);
    expect(next(st)).toBe(10_000);
    vi.advanceTimersByTime(4_000);
    expect(next(st)).toBe(6_000);
    vi.advanceTimersByTime(6_000);
    expect(st.phase).not.toBe('lobby');
    // Mit Auffüllen sitzen beim Start mindestens zwei am Tisch
    expect(st.players.length).toBeGreaterThanOrEqual(2);
    expect(host.H.goAt).toBe(0);
    expect(next(st)).toBeNull();
  });

  it('startet nach einem Start von Hand und der Rückkehr in die Lobby nicht noch einmal', async () => {
    const st = host.H.st!;
    const { act } = await import('../../src/game/actions');
    as.autoStart(10_000);
    expect(act(st, 'h', { type: 'start' })).toBeNull();
    // Mitten in der Partie zeigt niemand einen Countdown zum Start
    expect(next(st)).toBeNull();
    expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
    expect(st.phase).toBe('lobby');
    const games = st.games;
    vi.advanceTimersByTime(10_000);
    expect(st.games).toBe(games);
    expect(st.phase).toBe('lobby');
  });

  it('startet keinen neuen Tisch', () => {
    const old = host.H.st!;
    as.autoStart(10_000);
    host.H.st = lobby();
    vi.advanceTimersByTime(10_000);
    expect(host.H.st.phase).toBe('lobby');
    expect(old.phase).toBe('lobby');
  });

  it('stopAutoStart hält die Uhr an', () => {
    const st = host.H.st!;
    as.autoStart(10_000);
    as.stopAutoStart();
    expect(next(st)).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(st.phase).toBe('lobby');
  });
});
