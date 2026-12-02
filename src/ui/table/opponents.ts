/*
 * Baustein Gegner (Plan 2.8 Abschnitt 8): alle Kacheln in Sitzordnung, das Karussell setzt sie danach an ihren Platz.
 * Am Ende steht die eigene Kachel „Du“, sie zeigt sich nur im Karussell (fit.css), zwischen dem letzten und dem ersten
 * Gegner, also genau an meinem Platz in der Runde.
 */
import { TABLE } from '../../content/texts/table';
import type { View } from '../../game/types';
import { App } from '../app';
import { myMoveNow, seatOrder } from '../helpers';
import { seatHTML } from './seat';
import type { NewTable } from './spec';

/** Bin ich nach der Person am Zug dran? Wer raus ist, wird übersprungen. Durak hat keine feste Reihe */
function nextIsMe(v: View): boolean {
  if (v.game === 'durak' || v.phase !== 'play' || v.turn < 0) return false;
  const n = v.players.length;
  for (let k = 1; k < n; k++) {
    const p = v.players[(v.turn + k) % n];
    if (!p.out) return p.id === App.me;
  }
  return false;
}

function meTileHTML(v: View): string {
  const st = myMoveNow(v) ? 'turn' : nextIsMe(v) ? 'next' : '';
  const T = TABLE.meTile;
  return (
    `<div class="oppme" data-st="${st}" aria-hidden="true"><b>${T.me}</b>` +
    `${st ? `<span>${T[st]}</span>` : ''}</div>`
  );
}

export function opponentsHTML(v: View, spec: NewTable): string {
  return (
    seatOrder(v)
      .map((p) => spec.seat(v, p))
      .map((m) => (m ? seatHTML(m) : ''))
      .join('') + meTileHTML(v)
  );
}
