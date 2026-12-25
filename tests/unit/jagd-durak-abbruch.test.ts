/*
 * Durak um Coins: Wer im selben Angriff fertig wird, teilt sich den Platz (finish in src/game/durak.ts). Bricht der
 * Gastgeber danach ab oder stürzt er ab, muss die Abbruch-Wertung dasselbe sagen, sonst bekommt einer von beiden mehr
 * Coins, nur weil er weiter vorn sitzt. Gastgeber und Nachfolger müssen außerdem dieselbe Wertung schreiben.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { newEvening } from '../../src/game/evening';
import { lobbyFromView } from '../../src/game/flow';
import { addPlayer, newState } from '../../src/game/state';
import type { AbortSeat, LogEntry, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { begin, playOut, rngF, seal } from './helpers';

/** Zwei Gäste mit demselben Platz, während die Partie noch läuft */
const pairOf = (st: State): string[] => {
  const done = st.players.filter((p) => st.phase === 'play' && p.id !== st.host && st.dk?.finished.includes(p.id));
  const twin = done.find((p) => done.some((x) => x !== p && x.place === p.place));
  return done.filter((p) => p.place === twin?.place).map((p) => p.id);
};

/** Vier Leute um Coins, gespielt, bis zwei Gäste im selben Angriff fertig wurden */
function twins(): { st: State; pair: string[] } {
  for (let seed = 1; seed <= 300; seed++) {
    const rng = rngF(seed);
    const st = newState('p0', 'P0');
    for (let i = 1; i < 4; i++) addPlayer(st, `p${i}`, `P${i}`);
    st.evening = newEvening(5000);
    Object.assign(seal(st).rules, { open: true, stake: 100 });
    st.game = 'durak';
    expect(begin(st, rng)).toBeNull();
    playOut(st, rng, (s) => pairOf(s).length > 1);
    if (pairOf(st).length > 1) return { st, pair: pairOf(st) };
  }
  throw new Error('In keiner Partie wurden zwei Gäste zusammen fertig');
}

const rankOfAbort = (st: State): AbortSeat[] =>
  ([...st.log].reverse().find((e) => e.k === 'abort') as Extract<LogEntry, { k: 'abort' }>).rk!;

it('Abbruch-Wertung: zusammen fertig heißt derselbe Platz, beim Gastgeber wie beim Nachfolger', () => {
  const { st, pair } = twins();
  // Der Nachfolger kennt nur seine letzte Ansicht, durch Draht und Prüfung gegangen
  const v = JSON.parse(JSON.stringify(viewFor(st, pair[0]))) as View;
  expect(sanitizeView(v)).toBe(true);
  const next = rankOfAbort(lobbyFromView(v, pair[0]));
  expect(act(st, 'p0', { type: 'tolobby' })).toBeNull();
  const rk = rankOfAbort(st);
  expect(new Set(pair.map((id) => rk.find(([x]) => x === id)![1])).size, JSON.stringify(rk)).toBe(1);
  expect(next).toEqual(rk);
});
