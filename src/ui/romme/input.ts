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
import { type Move, reorder, RO, toggle } from './logic';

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
