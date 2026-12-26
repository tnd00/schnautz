/* Gemeinsames für die Tests der Spielshow: eine Partie beenden, ohne sie zu spielen. */
import { countMomente } from '../../src/game/momente';
import { countGame } from '../../src/game/state';
import type { State } from '../../src/game/types';

/** Partie beenden: `platz` je Platz-ID (gleiche Zahl heißt Gleichstand, fehlt eine, Letzter), Momente je Platz-ID */
export function ende(st: State, platz: Record<string, number>, mo: Record<string, Record<string, number>> = {}): void {
  const n = st.players.length;
  for (const p of st.players) {
    p.place = platz[p.id] ?? n;
    p.out = st.game === 'schnautz' && p.place > 1;
    if (p.out) p.outRound = 100 - p.place;
  }
  st.winner = st.players.find((p) => p.place === 1)?.id ?? null;
  st.phase = 'over';
  countGame(st, st.game, st.winner, []);
  if (st.mo) {
    st.mo.n = mo;
    st.n = Math.max(st.n, st.mo.at + 1);
    countMomente(st, null);
  }
}
