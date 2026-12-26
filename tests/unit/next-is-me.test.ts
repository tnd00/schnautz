/* Kachel „Du“ im Gegner-Karussell (2.13): Wann bin ich als Nächstes dran? */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { nextIsMe } from '../../src/ui/helpers';
import { rngF } from './helpers';

afterEach(() => (App.me = ''));

function table(game: GameKind): State {
  const rng = rngF(3);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 5 } }, rng);
  for (let i = 1; i < 5; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.phase = 'play';
  return st;
}
/** Sicht von `me`, während der Platz `turn` dran ist */
const at = (st: State, me: string, turn: number): boolean => {
  st.turn = turn;
  App.me = me;
  return nextIsMe(viewFor(st, me));
};

describe('nextIsMe', () => {
  it('ist wahr, wenn die Person vor mir dran ist, sonst falsch', () => {
    const st = table('cabo');
    expect(at(st, 'p2', 1)).toBe(true);
    expect(at(st, 'p2', 0)).toBe(false);
    expect(at(st, 'p2', 2)).toBe(false);
    expect(at(st, 'h', 4)).toBe(true);
  });

  it('überspringt, wer raus oder bei Shithead fertig ist', () => {
    const st = table('shithead');
    st.sh!.finished.push('p2');
    expect(at(st, 'p3', 1)).toBe(true);
    const sz = table('schnautz');
    sz.players[2].out = true;
    expect(at(sz, 'p3', 1)).toBe(true);
  });

  it('geht es bei Shithead andersherum, kommt der Platz davor', () => {
    const st = table('shithead');
    st.sh!.rev = true;
    expect(at(st, 'p2', 3)).toBe(true);
    expect(at(st, 'p2', 1)).toBe(false);
    expect(at(st, 'p4', 0)).toBe(true);
  });

  it('wer gerufen oder geklopft hat, kommt nicht mehr dran', () => {
    const st = table('cabo');
    st.cb!.cabo = 'p2';
    expect(at(st, 'p2', 1)).toBe(false);
    const sz = table('schnautz');
    sz.knocker = 'p2';
    expect(at(sz, 'p2', 1)).toBe(false);
  });

  it('bei Durak nie, dort gibt es keine feste Reihe', () => {
    const st = table('durak');
    expect(at(st, 'p2', 1)).toBe(false);
  });
});
