/*
 * Gier ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach): der Stapel auf die eigene Reihe,
 * die Sonderkarte auf eine Person. Regeln in src/game/drop/gier.ts.
 */
import type { DropKey } from '../../game/drop';
import type { GiAction } from '../../game/gier-typen';
import type { Action, View } from '../../game/types';
import { panelFor } from '../feedback';
import type { DragAdapter } from '../table/drag';
import { giSend } from './input';

const zone = (dst: DropKey): HTMLElement | null =>
  dst.z === 'hand'
    ? document.querySelector<HTMLElement>('#me .gimine')
    : dst.z === 'seat'
      ? (panelFor(dst.id) as HTMLElement | null)
      : null;

export const adapter: DragAdapter = {
  source: (el) => ({ key: { g: 'gier', from: el.dataset.drag === 'deck' ? 'deck' : 'card' }, els: [el] }),
  zone,
  commit: (_v: View, a: Action) => giSend(a as GiAction),
};
