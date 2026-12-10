/* W37: Der Schlüssel der laufenden Partie (Brücke `match`) ist derselbe, den `result` am Ende meldet */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { newEvening } from '../../src/game/evening';
import { matchOf, resultOf } from '../../src/game/result';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { PLAYABLE, playOut, rngF } from './helpers';

describe('W37 matchOf', () => {
  it.each(PLAYABLE)('%s: während der Partie gleich wie result am Ende, auch für Gäste', (game) => {
    const rng = rngF(7);
    const st: State = newState('p0', 'P0');
    for (let i = 1; i < 3; i++) addPlayer(st, `p${i}`, `P${i}`);
    st.evening = { ...newEvening(5000), games: 2 };
    if (game !== 'schnautz') expect(act(st, 'p0', { type: 'game', game }, rng)).toBeNull();
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const during = [matchOf(viewFor(st, 'p0'), 'ABCDE'), matchOf(viewFor(st, 'p1'), 'ABCDE')];
    playOut(st, rng, () => false);
    expect(st.phase).toBe('over');
    const r = resultOf(viewFor(st, 'p1'), 'ABCDE')!;
    expect(during).toEqual([
      { table: 'ABCDE-5000', n: 3 },
      { table: 'ABCDE-5000', n: 3 },
    ]);
    expect({ table: r.table, n: r.n }).toEqual(during[0]);
  });
});
