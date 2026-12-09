/*
 * Pasch-Uhr beim Gastgeber (Hub-Plan Stufe 1): Läuft die Uhr ab, spielt die KI den ganzen Zug zu Ende (drei Würfe
 * und Eintragen), danach ist die nächste Person dran und ihre Uhr läuft neu.
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { onlyBotsPlaying } from '../../src/game/games';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { botDecide } from '../../src/bots/index';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { animFloor, FAST, fastOk } from '../../src/net/pace';
import { App } from '../../src/ui/app';
import { rngF, paSkipOpen } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

describe('Pasch: Uhr pro Zug', () => {
  it('nach Ablauf spielt die KI den Zug zu Ende, auch nach dem ersten Wurf', () => {
    vi.useFakeTimers();
    try {
      resetClock();
      const rng = rngF(5);
      const st = newState('h', 'Host');
      addPlayer(st, 'p1', 'Paul');
      act(st, 'h', { type: 'game', game: 'pasch' }, rng);
      act(st, 'h', { type: 'rules', rules: { turnSecs: 20 } }, rng);
      expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
      paSkipOpen(st, rng);
      App.role = 'host';
      H.st = st;
      for (const rolled of [false, true]) {
        const id = st.players[st.turn].id;
        if (rolled) expect(act(st, id, { type: 'paroll' }, rng)).toBeNull();
        const t0 = st.pa!.t;
        hostClock(st, 0);
        expect(CLOCK.ids).toEqual([id]);
        expect(expireClock()).toBe(true);
        // Ein Feld ist eingetragen, der Zug ist vorbei und die andere Person dran
        expect(Object.keys(st.pa!.P[id])).toHaveLength(1);
        expect(st.pa!.t).toBe(t0 + 1);
        expect(st.players[st.turn].id).not.toBe(id);
        expect(clockTurn(st).ids).toEqual([st.players[st.turn].id]);
      }
    } finally {
      resetClock();
      H.st = null;
      vi.useRealTimers();
    }
  });

  it('AFK: nach drei Abläufen hintereinander ist jemand weg, die KI spielt trotzdem ganze Züge', () => {
    vi.useFakeTimers();
    try {
      resetClock();
      const rng = rngF(9);
      const st = newState('h', 'Host');
      addPlayer(st, 'p1', 'Paul');
      act(st, 'h', { type: 'game', game: 'pasch' }, rng);
      act(st, 'h', { type: 'rules', rules: { turnSecs: 20 } }, rng);
      expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
      paSkipOpen(st, rng);
      App.role = 'host';
      H.st = st;
      const p1 = st.players.find((p) => p.id === 'p1')!;
      let timeouts = 0;
      for (let i = 0; i < 6 && timeouts < 3; i++) {
        const id = st.players[st.turn].id;
        hostClock(st, 0);
        if (id === 'p1') timeouts++;
        expect(expireClock()).toBe(true);
      }
      expect(timeouts).toBe(3);
      expect(p1.away).toBe(true);
      expect(p1.bot).toBeFalsy();
      expect(st.log.some((e) => e.k === 'away' && e.p === 'p1')).toBe(true);
      expect(Object.keys(st.pa!.P.p1)).toHaveLength(3);
    } finally {
      resetClock();
      H.st = null;
      App.role = null;
      vi.useRealTimers();
    }
  });
});

describe('Pasch: Vorspulen mit nur KIs', () => {
  /** Gastgeber und drei KIs, der Gastgeber ist gegangen (sein Platz spielt als KI weiter) */
  function botsOnly(seed = 3): State {
    const rng = rngF(seed);
    const st = newState('h', 'Host');
    act(st, 'h', { type: 'rules', rules: { fill: false } }, rng);
    act(st, 'h', { type: 'game', game: 'pasch' }, rng);
    while (st.players.length < 4) expect(act(st, 'h', { type: 'addbot' }, rng)).toBeNull();
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    paSkipOpen(st, rng);
    return st;
  }

  it('erkennt reine KI-Partien und lässt sie bis zum Ende vorspulen', () => {
    const st = botsOnly();
    expect(onlyBotsPlaying(st)).toBe(false);
    st.players[0].bot = true;
    expect(onlyBotsPlaying(st)).toBe(true);
    expect(onlyBotsPlaying(viewFor(st, 'h'))).toBe(true);
    expect(fastOk(st, st.games)).toBe(true);
    // So wie botTick beim Vorspulen: jede KI entscheidet nur aus ihrer Ansicht, bis die Partie vorbei ist
    const rng = rngF(11);
    for (let i = 0; i < 2000 && st.phase === 'play'; i++) {
      expect(fastOk(st, st.games)).toBe(true);
      const id = st.players[st.turn].id;
      const a = botDecide(viewFor(st, id, true), rng, 'normal');
      expect(a).not.toBeNull();
      expect(act(st, id, a!, rng)).toBeNull();
    }
    expect(st.phase).toBe('over');
    expect(st.log.some((e) => e.k === 'paend' && e.p)).toBe(true);
    // Nach dem Ende ist Schluss mit Vorspulen
    expect(fastOk(st, st.games)).toBe(false);
  });

  it('wartet beim Vorspulen auf den Wurf, Eintragen geht schneller', () => {
    const roll: LogEntry = { n: 1, k: 'paroll', p: 'a', d: [1, 2, 3, 4, 5], r: 1 };
    const score: LogEntry = { n: 2, k: 'pascore', p: 'a', f: 'chance', pts: 15 };
    expect(animFloor('pasch', [roll], 0)).toBe(FAST.paRoll);
    expect(animFloor('pasch', [roll, score], 0)).toBe(FAST.paRoll);
    expect(animFloor('pasch', [score], 0)).toBe(FAST.paMove);
    expect(animFloor('pasch', [{ n: 3, k: 'chat', p: 'a', text: 'na' }], 0)).toBe(0);
    expect(FAST.paMove).toBeLessThan(FAST.paRoll);
  });
});
