/*
 * Rausschmiss ziehen, Adapter für den Motor (src/ui/table/drag-motor.ts, lädt mit ihm nach): eine eigene Figur auf das
 * Feld, auf dem ihr Zug endet. Regeln in src/game/drop/raus.ts.
 */
import type { DropKey } from '../../game/drop';
import type { RaAction } from '../../game/raus-typen';
import type { Action, View } from '../../game/types';
import type { DragAdapter } from '../table/drag';
import { raSend } from './input';

const zone = (dst: DropKey): HTMLElement | null =>
  dst.z === 'ort'
    ? document.querySelector<HTMLElement>(`#center [data-drop="ort"][data-o="${CSS.escape(dst.id)}"]`)
    : null;

export const adapter: DragAdapter = {
  source: (el) => (el.dataset.i ? { key: { g: 'raus', i: Number(el.dataset.i) }, els: [el] } : null),
  zone,
  commit: (_v: View, a: Action) => raSend(a as RaAction),
};
