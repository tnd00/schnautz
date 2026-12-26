/*
 * Schocken ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach): Würfel aus der Schale rauslegen
 * oder zurücknehmen, wie bei Pasch. Regeln in src/game/drop/schocken.ts. Vertrag mit ./table.ts nur über data-Attribute:
 * Würfel `data-drag="tray|bank"` mit `data-i`, Bank `data-drop="hold"`, Schale `data-tray`. Importiert nichts aus dem
 * Stück, sonst käme es mit dem Motor zu jedem Kartenspiel mit.
 */
import type { DragKey, DropKey } from '../../game/drop';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { noteTap } from '../feedback';
import { unlockAudio } from '../sound';
import type { DragAdapter } from '../table/drag';

const ZONE = { hold: '#center .scbank[data-drop="hold"]', table: '#center .sctray[data-tray]' } as const;

function source(el: HTMLElement): { key: DragKey; els: HTMLElement[] } | null {
  const from = el.dataset.drag;
  const i = Number(el.dataset.i);
  if ((from !== 'tray' && from !== 'bank') || !Number.isInteger(i) || !el.closest('#center')) return null;
  if (el.getAttribute('aria-disabled') === 'true') return null;
  return { key: { g: 'schocken', from, i }, els: [el] };
}

const zone = (dst: DropKey): HTMLElement | null =>
  dst.z === 'hold' || dst.z === 'table' ? document.querySelector<HTMLElement>(ZONE[dst.z]) : null;

function commit(_v: View, a: Action): void {
  if (a.type !== 'schold') return;
  unlockAudio();
  noteTap(a.type, [`#center [data-drag][data-i="${a.i}"]`]);
  doAct(a);
}

export const adapter: DragAdapter = { source, zone, commit };
