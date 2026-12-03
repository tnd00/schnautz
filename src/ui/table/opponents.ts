/*
 * Baustein Gegner (Plan 2.8 Abschnitt 8): alle Kacheln in Sitzordnung, das Karussell setzt sie danach an ihren Platz.
 * Am Ende steht die eigene Kachel „Du“, sie zeigt sich nur im Karussell (fit.css), zwischen dem letzten und dem ersten
 * Gegner, also genau an meinem Platz in der Runde. Nur während gespielt wird und ich nicht dran bin (User 03.12.2026):
 * Bin ich dran oder wird am Ende gezählt, braucht sie niemand.
 */
import { TABLE } from '../../content/texts/table';
import type { View } from '../../game/types';
import { myMoveNow, nextIsMe, seatOrder } from '../helpers';
import { seatHTML } from './seat';
import type { NewTable } from './spec';

function meTileHTML(v: View): string {
  if (v.phase !== 'play' || myMoveNow(v)) return '';
  const st = nextIsMe(v) ? 'next' : '';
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
