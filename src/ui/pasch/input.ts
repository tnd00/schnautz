/*
 * Pasch bedienen (Hub Stufe 3): Würfel antippen hält oder gibt frei (pahold), ein Tipp, Enter oder Leertaste auf den
 * Becher wirft die übrigen geradeaus (paroll mit den gehaltenen als `keep`, Gesten am Becher in ./throw.ts), ein Feld
 * antippen trägt ein (pascore), „Block“ klappt den Block nur auf diesem Gerät auf und zu. Was gerade nicht geht,
 * wackelt und nennt den Grund aus paWhyNot, ohne einen Zug als Probe zu schicken.
 */
import type { Action, PaField, View } from '../../game/types';
import { PA_FIELDS } from '../../game/constants';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import { barGuard } from '../table/bar';
import { unlockAudio } from '../sound';
import { TAP_FLING } from './dice3d';
import { diceRects, flipDice } from './fx';
import { isHeld, PA, paWhy } from './table';
import { cupAte, resetThrow, throwDice } from './throw';

/** Nur neu zeichnen, ohne dass etwas erneut hereinfliegt */
function redraw(): void {
  App.anim = {};
  render();
}

/** Geht der Zug nicht, wackelt, was unter `sels` steht, und der Grund steht am Tisch. */
function explain(v: View, a: Action, sels: string[]): boolean {
  const no = paWhy(v, a);
  if (!no) return false;
  noteTap(a.type, sels);
  showReject(no, a.type);
  return true;
}

function send(a: Action): void {
  unlockAudio();
  App.busy = true;
  doAct(a);
}

/** Würfel halten oder freigeben: sofort umsetzen, der Gastgeber bekommt den Tipp hinterher */
function tapDie(v: View, i: number): void {
  const a: Action = { type: 'pahold', i };
  if (explain(v, a, [`#center .pdie[data-i="${i}"]`])) return;
  unlockAudio();
  const before = diceRects();
  PA.pend.set(i, !isHeld(v, i));
  redraw();
  flipDice(before);
  doAct(a);
}

function score(v: View, f: PaField): void {
  const a: Action = { type: 'pascore', f };
  if (explain(v, a, [`#me [data-act="pafield"][data-f="${f}"]`])) return;
  // Wie ein Menü: nach dem Eintragen klappt der Block von selbst zu
  PA.open = false;
  send(a);
}

/** Tipp auf ein `[data-act]` am Pasch-Tisch (GameUI.tap). true: erledigt. */
export function paTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v || v.game !== 'pasch' || !v.pa) return false;
  switch (act) {
    case 'padie':
      if (!App.busy) tapDie(v, Number(t.dataset.i));
      return true;
    case 'paroll':
      // Ein Klick direkt nach einer Geste am Becher hat schon geworfen
      if (!cupAte() && !App.busy && !barGuard(act)) throwDice(v, TAP_FLING);
      return true;
    case 'pafield': {
      const f = PA_FIELDS.find((x) => x === t.dataset.f);
      if (f && !App.busy) score(v, f);
      return true;
    }
    case 'pablock':
      if (barGuard(act)) return true;
      PA.open = !PA.open;
      redraw();
      return true;
    default:
      return false;
  }
}

/** Vor dem Zeichnen einer neuen Ansicht: bestätigte Tipps auf Würfel vergessen, neuer Wurf oder Zug vergisst alle */
export function paSync(prev: View | null, v: View): void {
  const P = v.pa;
  const Q = prev?.pa;
  const moved = !P || !Q || prev?.games !== v.games || P.t !== Q.t || P.roll !== Q.roll;
  if (moved) PA.pend.clear();
  else for (const [i, h] of PA.pend) if (!!P.held[i] === h) PA.pend.delete(i);
  // Ein neuer Wurf muss erst landen (./fx.ts settle), nach Laden oder Neuverbinden (prev fehlt) liegt er schon
  if (moved) PA.land = !!P && !!Q && prev?.games === v.games && P.roll > 0 && !P.s;
  if (v.phase !== 'play') PA.open = false;
}

/** Tisch verlassen, neuer Tisch oder Zeremonie vorbei */
export function paReset(): void {
  PA.open = false;
  PA.pend.clear();
  PA.land = false;
  resetThrow();
}
