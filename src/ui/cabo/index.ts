/*
 * Stück Spicker-Tisch (Platz im Einstiegsstück, Dezember 2026): lädt nach wie Pasch (src/ui/game-ui.ts) und trägt
 * Oberfläche und KI (src/bots/cabo.ts, seit 2.30) ein. Spiellogik (src/game/cabo.ts) und Ansicht bleiben im Einstieg. Der
 * Tisch steht in ../render/cabo.ts, Eingabe in ./input.ts, Flüge in ./flights.ts, Effekte in ./effects.ts, das Kino in
 * ./kino.ts (lädt wie bisher erst am ersten Spicker-Tisch). Das Tisch-CSS kommt seit 2.41 mit diesem Stück, was auch
 * andere Spiele brauchen, steht in src/styles/shared.css.
 */
import '../../styles/cabo.css';
import '../../styles/table/sticker-cabo.css';
import { botCabo } from '../../bots/cabo';
import { registerBot } from '../../bots/lazy';
import { CAR } from '../carousel';
import { planOf } from '../ceremony-plan';
import { registerUI } from '../game-ui';
import { cbSpec, type CbBtn } from '../render/cabo';
import { caboEffect } from './effects';
import { cbFlights, cbSnap } from './flights';
import { cbButton, cbSyncReveal, cbSyncSelection, cbTapAway, cbTapMine, cbTapOpp, resetCaboUI } from './input';

/** Tipps am Spicker-Tisch, wie bisher in src/ui/events.ts onAction */
function cbTap(a: string, t: HTMLElement, viaCar: boolean): boolean {
  switch (a) {
    case 'cbm':
      cbTapMine(Number(t.dataset.sid));
      return true;
    case 'cbo':
      // Im Karussell kam der Tipp schon über initCarousel, der Klick danach zählt nicht doppelt
      if (!viaCar && Date.now() - CAR.tapAt < 400 && t.closest('.opps.car')) return true;
      cbTapOpp(t.dataset.o ?? '', Number(t.dataset.sid));
      return true;
    case 'cbdeck':
    case 'cbpile':
    case 'cbdiscard':
      // In der Tischmitte gibt es keinen Knopf, der wechseln könnte, deshalb ohne Sperre
      cbButton(a, t.tagName === 'BUTTON');
      return true;
    case 'cbcabo':
    case 'cbswap':
    case 'cbskip':
    case 'cbblind':
    case 'cbking':
    case 'cbtrade':
    case 'cbsnapmode':
      cbButton(a as CbBtn);
      return true;
    default:
      return false;
  }
}

registerUI('cabo', {
  spec: cbSpec,
  effect: caboEffect,
  // Das Drehbuch der Zeremonie bleibt im Einstieg (src/ui/ceremony-plan.ts), es lädt nichts
  plan: planOf('cabo'),
  tap: cbTap,
  away: cbTapAway,
  sync(prev, v, fresh) {
    cbSyncSelection(prev, v);
    cbSyncReveal(prev, v, fresh);
  },
  snap: cbSnap,
  flights: (prev, v, snap, fresh) => cbFlights(prev, v, snap as NonNullable<ReturnType<typeof cbSnap>>, fresh),
  reset: resetCaboUI,
});
registerBot('cabo', botCabo);
