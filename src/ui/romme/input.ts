/*
 * Rommé bedienen: Karten wählen und ordnen bleibt an diesem Gerät, alles andere wird ein Zug aus ./logic.ts. Was gerade
 * nicht geht, wackelt und nennt den Grund, ohne einen Zug als Probe zu schicken.
 */
import type { RoAction } from '../../game/romme-typen';
import type { Card, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import { sfx, unlockAudio } from '../sound';
import { barGuard } from '../table/bar';
import {
  backMove,
  deckMove,
  dropMove,
  figMove,
  handOf,
  knockMove,
  layMove,
  type Move,
  pileMove,
  reorder,
  RO,
  tileMove,
  toggle,
} from './logic';

/** Zug an den Gastgeber. Die Auswahl bleibt stehen, bis die Karten wirklich weg sind */
export function roSend(a: RoAction): void {
  unlockAudio();
  // Ein zweiter Tipp auf die Ablage legte sonst die eine gewählte Karte gleich ab und beendete den Zug
  if (a.type === 'rodraw' && RO.sel.length === 1) RO.sel = [];
  App.busy = true;
  doAct(a);
}

/** Zug schicken oder seinen Grund zeigen, `sels` wackelt dabei */
export function roGo(m: Move | null, sels: string[] = []): void {
  if (!m) return;
  if (!m.no) return roSend(m.a);
  noteTap(m.a.type, sels);
  showReject(m.no, m.a.type);
}

export function roPick(v: View, c: Card): boolean {
  if (!toggle(v, c)) return false;
  sfx('card', 0.5);
  App.anim = {};
  render();
  return true;
}

export function roSort(v: View): void {
  reorder(v);
  sfx('deal', 0.5);
  App.anim = {};
  render();
}

const BAR: Readonly<Record<string, (v: View) => Move>> = {
  roback: backMove,
  rolay: layMove,
  rodrop: dropMove,
  roknock: knockMove,
};

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function roTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v?.ro || v.game !== 'romme' || !act.startsWith('ro')) return false;
  const code = (t.dataset.fk ?? '').replace(/^\w+:/, '');
  if (act === 'rocard') {
    if (handOf(v).includes(code)) roPick(v, code);
    return true;
  }
  if (act === 'rosort') {
    roSort(v);
    return true;
  }
  // Der letzte Zug ist noch unterwegs, oder die Knöpfe haben gerade gewechselt
  if (App.busy) return true;
  if (Object.hasOwn(BAR, act)) {
    // Klopfen steht bei der Ablage, nicht in der Leiste
    if (act === 'roknock' || !barGuard(act)) roGo(BAR[act](v), [`#table [data-act="${act}"]`]);
    return true;
  }
  if (act === 'rodeck') roGo(deckMove(v), ['#center .deck']);
  else if (act === 'ropile') roGo(pileMove(v), ['#center .ropile']);
  else if (act === 'rofig') roGo(figMove(v, Number(t.dataset.f)), [`#center .rofig[data-f="${Number(t.dataset.f)}"]`]);
  else if (act === 'rotile') {
    const f = v.ro.figs.find((x) => x.id === Number(t.dataset.i));
    if (f?.c.includes(code)) roGo(tileMove(v, f, code), [`#center .rofig[data-f="${f.id}"]`]);
  } else return false;
  return true;
}

/** Tipp daneben: Auswahl loslassen */
export function roAway(): void {
  if (!RO.sel.length) return;
  RO.sel = [];
  App.anim = {};
  render();
}
