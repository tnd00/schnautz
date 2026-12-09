/*
 * Pasch ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach): Würfel mit dem Finger von der
 * Tischmitte in die Bank legen hält ihn, zurück auf den Tisch gibt ihn frei. Regeln in src/game/drop/pasch.ts.
 *
 * Vertrag mit dem Tisch (src/ui/pasch/table.ts), nur über data-Attribute in #center, damit die Würfel ihre Klassen
 * ändern dürfen:
 *   Würfel in der Mitte  data-drag="tray" data-i="<Index in pa.dice>"
 *   Würfel in der Bank   data-drag="bank" data-i="<Index>"
 *   Fläche der Bank      data-drop="hold"
 *   Fläche der Mitte     data-tray (bewusst kein data-drop)
 * Die Mitte ist kein festes Ziel: Ein Würfel, der dort nur ein Stück wandert und losgelassen wird, landet in der
 * Bank, wie man am echten Tisch einen Würfel zur Seite schiebt (der Motor nimmt bei einem einzigen Ziel die ganze
 * Tischmitte an). Ein gehaltener Würfel, der in der Bank bleibt, nennt dagegen seinen Grund.
 * Gesperrte Würfel (aria-disabled) sind keine Quelle. Abgeschickt wird `pahold` wie beim Antippen. Dieser Adapter
 * importiert nichts aus dem Pasch-Stück, sonst käme es mit dem Motor zu jedem Kartenspiel mit.
 */
import type { DragKey, DropKey } from '../../game/drop';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { noteTap } from '../feedback';
import { unlockAudio } from '../sound';
import type { DragAdapter } from '../table/drag';

const ZONE = { hold: '#center [data-drop="hold"]', table: '#center [data-tray]' } as const;

function source(el: HTMLElement): { key: DragKey; els: HTMLElement[] } | null {
  const from = el.dataset.drag;
  const i = Number(el.dataset.i);
  if ((from !== 'tray' && from !== 'bank') || !Number.isInteger(i) || !el.closest('#center')) return null;
  if (el.getAttribute('aria-disabled') === 'true') return null;
  return { key: { g: 'pasch', from, i }, els: [el] };
}

function zone(dst: DropKey): HTMLElement | null {
  if (dst.z !== 'hold' && dst.z !== 'table') return null;
  return document.querySelector<HTMLElement>(ZONE[dst.z]);
}

function commit(_v: View, a: Action): void {
  if (a.type !== 'pahold') return;
  unlockAudio();
  // Lehnt der Gastgeber ab, wackelt der Würfel wie beim Antippen
  noteTap(a.type, [`#center [data-drag][data-i="${a.i}"]`]);
  doAct(a);
}

export const adapter: DragAdapter = { source, zone, commit };
