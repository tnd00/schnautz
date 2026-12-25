/*
 * Durak um Coins: Wer im selben Angriff fertig wird, teilt sich den Platz (finish in src/game/durak.ts). Bricht der
 * Gastgeber danach ab, muss die Abbruch-Wertung dasselbe sagen, sonst bekommt einer von beiden mehr Coins, nur weil
 * er weiter vorn sitzt.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { newEvening } from '../../src/game/evening';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, State } from '../../src/game/types';
import { begin, playOut, rngF, seal } from './helpers';

/** Zwei Gäste mit demselben Platz, während die Partie noch läuft */
const pairOf = (st: State): string[] => {
  const done = st.players.filter((p) => st.phase === 'play' && p.id !== st.host && st.dk?.finished.includes(p.id));
  const twin = done.find((p) => done.some((x) => x !== p && x.place === p.place));
  return done.filter((p) => p.place === twin?.place).map((p) => p.id);
};

it('Abbruch-Wertung: zusammen fertig heißt derselbe Platz', () => {
  let tried = 0;
  for (let seed = 1; seed <= 200 && !tried; seed++) {
    const rng = rngF(seed);
    const st = newState('p0', 'P0');
    for (let i = 1; i < 6; i++) addPlayer(st, `p${i}`, `P${i}`);
    st.evening = newEvening(5000);
    Object.assign(seal(st).rules, { open: true, stake: 100 });
    st.game = 'durak';
    expect(begin(st, rng)).toBeNull();
    playOut(st, rng, (s) => pairOf(s).length > 1);
    const pair = pairOf(st);
    if (pair.length < 2) continue;
    tried++;
    const place = st.players.find((p) => p.id === pair[0])!.place;
    expect(act(st, 'p0', { type: 'tolobby' }, rng)).toBeNull();
    const e = st.log.findLast((x) => x.k === 'abort') as Extract<LogEntry, { k: 'abort' }>;
    const got = pair.map((id) => e.rk!.find(([x]) => x === id)![1]);
    expect(new Set(got).size, `Seed ${seed}, Platz ${place}: ${JSON.stringify(e.rk)}`).toBe(1);
  }
  expect(tried).toBe(1);
});
