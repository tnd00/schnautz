/*
 * Stück Durak-Tisch (Platz im Einstiegsstück, 2.35): lädt nach wie der von Spicker (../cabo/index.ts) und trägt
 * Oberfläche und KI ein. Spiellogik (src/game/durak.ts) und Ansicht bleiben im Einstieg. Der Tisch steht in
 * ../render/durak.ts. Das Tisch-CSS kommt seit 2.41 mit diesem Stück, was auch andere Spiele brauchen, steht in
 * src/styles/shared.css.
 */
import '../../styles/durak.css';
import '../../styles/table/sticker-durak.css';
import { botDurak } from '../../bots/durak';
import { registerBot } from '../../bots/lazy';
import { planOf } from '../ceremony-plan';
import { registerUI } from '../game-ui';
import { dkSpec, type DkBtn } from '../render/durak';
import { durakEffect } from './effects';
import { dkFlights, dkSnap } from './flights';
import { dkButton, dkSyncSelection, dkTapCatch, dkTapHand, dkTapTable } from './input';

/** Tipps am Durak-Tisch, wie bisher in src/ui/events.ts onAction */
function dkTap(a: string, t: HTMLElement): boolean {
  switch (a) {
    case 'dkh':
      dkTapHand(Number(t.dataset.i));
      return true;
    case 'dkt':
      dkTapTable(Number(t.dataset.i));
      return true;
    case 'dkcatch':
      dkTapCatch(Number(t.dataset.i));
      return true;
    case 'dkgo':
    case 'dkbeat':
    case 'dktransfer':
    case 'dkshow':
    case 'dksix':
    case 'dktake':
    case 'dkpass':
      dkButton(a satisfies DkBtn);
      return true;
    default:
      return false;
  }
}

registerUI('durak', {
  spec: dkSpec,
  effect: durakEffect,
  // Das Drehbuch der Zeremonie bleibt im Einstieg (src/ui/ceremony-plan.ts), es lädt nichts
  plan: planOf('durak'),
  tap: dkTap,
  sync: dkSyncSelection,
  snap: dkSnap,
  flights: (prev, v, snap, fresh) => dkFlights(prev, v, snap as ReturnType<typeof dkSnap>, fresh),
});
registerBot('durak', botDurak);
