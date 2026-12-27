/*
 * Mau-Mau ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach). Regeln in
 * src/game/drop/maumau.ts, Vertrag mit ./table.ts nur über data-Attribute.
 */
import type { DragKey, DropKey } from '../../game/drop';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap } from '../feedback';
import { unlockAudio } from '../sound';
import type { DragAdapter } from '../table/drag';

function source(el: HTMLElement): { key: DragKey; els: HTMLElement[] } | null {
  if (el.closest('#center')) return { key: { g: 'maumau', from: 'deck' }, els: [el] };
  const card = (el.dataset.fk ?? '').replace(/^hand:/, '');
  return card && el.closest('#me') ? { key: { g: 'maumau', from: 'hand', card }, els: [el] } : null;
}

const zone = (dst: DropKey): HTMLElement | null =>
  dst.z === 'pile'
    ? document.querySelector<HTMLElement>('#center .mmpile')
    : dst.z === 'hand'
      ? document.querySelector<HTMLElement>('#me .shrow')
      : null;

function commit(_v: View, a: Action): void {
  if (a.type !== 'mmplay' && a.type !== 'mmdraw') return;
  unlockAudio();
  noteTap(a.type, a.type === 'mmplay' ? [`#me .card[data-fk="hand:${CSS.escape(a.card)}"]`] : []);
  App.busy = true;
  doAct(a);
}

export const adapter: DragAdapter = { source, zone, commit };
