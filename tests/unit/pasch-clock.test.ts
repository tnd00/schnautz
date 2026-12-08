/*
 * Pasch-Uhr beim Gastgeber (Hub-Plan Stufe 1): Läuft die Uhr ab, spielt die KI den ganzen Zug zu Ende (drei Würfe
 * und Eintragen), danach ist die nächste Person dran und ihre Uhr läuft neu.
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { addPlayer, newState } from '../../src/game/state';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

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
});
