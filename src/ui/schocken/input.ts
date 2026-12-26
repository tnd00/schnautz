/*
 * Schocken bedienen: Würfel antippen legt ihn raus oder nimmt ihn zurück (schold), der Becher wirft (scthrow mit allem,
 * was draußen liegt, Gesten in ../pasch/cup.ts), dazu Stehen lassen und Sechsen drehen. Was gerade nicht geht, wackelt
 * und nennt den Grund aus ./logic.ts, ohne einen Zug als Probe zu schicken.
 */
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { cupAte, registerCup, throwCup } from '../pasch/cup';
import { TAP_FLING } from '../pasch/dice3d';
import { render } from '../render/index';
import { barGuard } from '../table/bar';
import { sfx, unlockAudio } from '../sound';
import { isOut, SC, scWhy, shakeLock, throwAct } from './logic';

/** Geht der Zug nicht, wackelt, was unter `sels` steht, und der Grund steht am Tisch */
function explain(v: View, a: Action, sels: string[]): boolean {
  const no = scWhy(v, a);
  if (!no) return false;
  noteTap(a.type, sels);
  showReject(no, a.type);
  return true;
}

/** Würfel rauslegen oder zurücknehmen: sofort umsetzen, der Gastgeber bekommt den Tipp hinterher */
export function scDie(v: View, i: number): void {
  const a: Action = { type: 'schold', i };
  if (explain(v, a, [`#center .pdie[data-i="${i}"]`])) return;
  unlockAudio();
  SC.pend.set(i, !isOut(v, i));
  sfx('diceplace', 0.9);
  App.anim = {};
  render();
  doAct(a);
}

/** Stehen lassen oder Sechsen drehen */
export function scDo(v: View, type: 'scstand' | 'scturn'): void {
  if (explain(v, { type }, [`#me [data-act="${type}"]`])) return;
  unlockAudio();
  App.busy = true;
  doAct({ type });
}

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function scTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v || v.game !== 'schocken' || !v.sc) return false;
  switch (act) {
    case 'scdie':
      if (!App.busy) scDie(v, Number(t.dataset.i));
      return true;
    case 'scthrow':
      // Ein Klick direkt nach einer Geste am Becher hat schon geworfen
      if (!cupAte() && !App.busy && !barGuard(act)) throwCup(v, TAP_FLING);
      return true;
    case 'scstand':
    case 'scturn':
      if (!App.busy && !barGuard(act)) scDo(v, act);
      return true;
    default:
      return false;
  }
}

registerCup('schocken', {
  act: throwAct,
  why: scWhy,
  lock: shakeLock,
  rattle: (v) => (!v.sc?.shk && !scWhy(v, { type: 'scshake' }) ? { type: 'scshake' } : null),
  // Der Wurf fliegt erst mit der Antwort (./fx.ts), bis dahin sperrt App.busy
  flying: () => SC.land || !!SC.show,
  landing: () => SC.land,
  key: (v) => `${v.sc?.t}:${v.sc?.roll}`,
  launch: () => undefined,
});
