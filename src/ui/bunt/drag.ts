/*
 * Bunt ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach). Regeln in
 * src/game/drop/bunt.ts, Vertrag mit ./table.ts nur über data-Attribute.
 */
import type { DragKey, DropKey } from '../../game/drop';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap } from '../feedback';
import { unlockAudio } from '../sound';
import type { DragAdapter } from '../table/drag';

function source(el: HTMLElement): { key: DragKey; els: HTMLElement[] } | null {
  if (el.closest('#center')) return { key: { g: 'bunt', from: 'deck' }, els: [el] };
  const card = (el.dataset.fk ?? '').replace(/^hand:/, '');
  return card && el.closest('#me') ? { key: { g: 'bunt', from: 'hand', card }, els: [el] } : null;
}

const zone = (dst: DropKey): HTMLElement | null =>
  dst.z === 'pile'
    ? document.querySelector<HTMLElement>('#center .bupile')
    : dst.z === 'hand'
      ? document.querySelector<HTMLElement>('#me .shrow')
      : null;

function commit(_v: View, a: Action): void {
  if (a.type !== 'buplay' && a.type !== 'budraw') return;
  unlockAudio();
  noteTap(a.type, a.type === 'buplay' ? [`#me .card[data-fk="hand:${CSS.escape(a.card)}"]`] : []);
  App.busy = true;
  doAct(a);
}

export const adapter: DragAdapter = { source, zone, commit };
