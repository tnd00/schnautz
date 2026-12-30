/*
 * Pasch bedienen (Hub Stufe 3): Würfel antippen hält oder gibt frei (pahold), ein Tipp, Enter oder Leertaste auf den
 * Becher wirft die übrigen geradeaus (paroll mit den gehaltenen als `keep`, Gesten am Becher in ./throw.ts), ein Feld
 * antippen trägt ein (pascore), „Block“ klappt den Block nur auf diesem Gerät auf und zu. Mit Ansage heißt der Knopf
 * nach dem Wurf „Ansagen“ und öffnet den Block im Ansage-Modus (PA.call), dort sagt ein Feld an (pacall), „Lieber
 * eintragen“ schaltet zurück. Ein Feld außerhalb des Modus trägt wie immer ein. Was gerade nicht geht, wackelt und nennt den
 * Grund aus paWhyNot, ohne einen Zug als Probe zu schicken. Eingetragenes schreibt sich kurz hinein (INK).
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
import { INK, INK_MS, paCalling } from './logic';
import { isHeld, PA, paWhy } from './table';
import { cupSync } from './cup';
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
export function paDie(v: View, i: number): void {
  const a: Action = { type: 'pahold', i };
  if (explain(v, a, [`#center .pdie[data-i="${i}"]`])) return;
  unlockAudio();
  const before = diceRects();
  PA.pend.set(i, !isHeld(v, i));
  redraw();
  flipDice(before);
  doAct(a);
}

/** Feld eintragen */
export function paEnter(v: View, f: PaField): void {
  const a: Action = { type: 'pascore', f };
  if (explain(v, a, [`#me [data-act="pafield"][data-f="${f}"]`])) return;
  // Wie ein Menü: nach dem Eintragen klappt der Block von selbst zu, sobald die Zahl dasteht (paSync)
  PA.shut = PA.open;
  send(a);
}

/** Feld ansagen (Hausregel „Mit Ansage“): danach klappt der Block zu, der Becher ist wieder frei */
export function paCall(v: View, f: PaField): void {
  const a: Action = { type: 'pacall', f };
  if (explain(v, a, [`#me [data-act="pacall"][data-f="${f}"]`])) return;
  PA.open = false;
  PA.call = false;
  send(a);
}

/** Block auf- und zuklappen. Mit Ansage heißt der Knopf „Ansagen“ und öffnet den Block im Ansage-Modus */
export function paBlock(v: View): void {
  PA.open = !PA.open;
  PA.call = PA.open && paCalling(v, App.me);
  redraw();
}

/** „Lieber eintragen“: Der offene Block trägt wieder ein, statt anzusagen */
export function paCallBack(): void {
  PA.call = false;
  redraw();
}

/** Tipp auf ein `[data-act]` am Pasch-Tisch (GameUI.tap). true: erledigt. */
export function paTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v || v.game !== 'pasch' || !v.pa) return false;
  switch (act) {
    case 'padie':
      if (!App.busy) paDie(v, Number(t.dataset.i));
      return true;
    case 'paroll':
      // Ein Klick direkt nach einer Geste am Becher hat schon geworfen
      if (!cupAte() && !App.busy && !barGuard(act)) throwDice(v, TAP_FLING);
      return true;
    case 'pafield':
    case 'pacall': {
      const f = PA_FIELDS.find((x) => x === t.dataset.f);
      if (f && !App.busy) (act === 'pacall' ? paCall : paEnter)(v, f);
      return true;
    }
    case 'pablock':
      if (!barGuard(act)) paBlock(v);
      return true;
    case 'pacallmode':
      paCallBack();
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
  cupSync(v);
  if (moved) PA.pend.clear();
  if (moved) PA.call = false;
  else for (const [i, h] of PA.pend) if (!!P.held[i] === h) PA.pend.delete(i);
  // Erst was nach der Landung gehalten oder freigegeben wurde, zählt (W125), ob getippt oder gezogen
  if (moved) PA.grip = false;
  else if (!PA.land && P.held.some((h, i) => h !== Q.held[i])) PA.grip = true;
  // Ein neuer Wurf muss erst landen (./fx.ts settle), nach Laden oder Neuverbinden (prev fehlt) liegt er schon
  if (moved) PA.land = !!P && !!Q && prev?.games === v.games && P.roll > 0 && !P.s;
  if (v.phase !== 'play') PA.open = false;
  inkNew(prev, v);
}

let inkTimer = 0;

/**
 * Neu eingetragen (pascore seit der letzten Ansicht derselben Partie): Die Zahl schreibt sich hinein, im eigenen Block,
 * in den Vorschlägen und im fremden Block, bei allen am Tisch. Nach Laden (prev fehlt) wird nichts nachgeschrieben.
 * Danach klappt ein Block zu, aus dem ich eingetragen habe, und es wird einmal neu gezeichnet.
 */
function inkNew(prev: View | null, v: View): void {
  if (!prev || prev.games !== v.games) return;
  const seen = prev.log.at(-1)?.n ?? -1;
  const e = [...v.log].reverse().find((x) => x.k === 'pascore' && x.n > seen);
  if (e?.k !== 'pascore') return;
  Object.assign(INK, { p: e.p ?? '', f: e.f, at: performance.now() });
  clearTimeout(inkTimer);
  inkTimer = window.setTimeout(() => {
    if (PA.shut && e.p === App.me) PA.open = false;
    PA.shut = false;
    if (App.view?.game === 'pasch') redraw();
  }, INK_MS);
}

/** Tisch verlassen, neuer Tisch oder Zeremonie vorbei */
export function paReset(): void {
  PA.open = false;
  PA.pend.clear();
  PA.land = false;
  PA.shut = false;
  PA.call = false;
  PA.grip = false;
  PA.fit = '';
  INK.at = -Infinity;
  clearTimeout(inkTimer);
  resetThrow();
}
