/*
 * Mau-Mau ziehen: eine Handkarte auf die Ablage, der Stapel auf die Hand. Jeder Abwurf ist derselbe Zug wie der Tipp und
 * geht genau dann, wenn er ginge (mmWhyNot). Nachgeladen: Das Stück Mau-Mau trägt `mmDrop` mit registerDrop ein.
 */
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { mmWhyNot } from '../maumau';
import type { MmAction } from '../maumau-typen';
import { rj } from '../reject';
import type { View } from '../types';

export type MmDragKey = Extract<DragKey, { g: 'maumau' }>;

export function mmDropOf(v: View, me: string, src: MmDragKey, dst: DropKey): DropResult {
  const a: MmAction | null =
    src.from === 'hand'
      ? dst.z === 'pile'
        ? { type: 'mmplay', card: src.card }
        : null
      : dst.z === 'hand' && !dst.i
        ? { type: 'mmdraw' }
        : null;
  if (!a) return { ok: false, r: rj('any.noDrop') };
  const r = mmWhyNot(v, me, a);
  return r ? { ok: false, r } : { ok: true, a, say: { k: src.from === 'hand' ? 'mm.play' : 'mm.draw' } };
}

const goal = (src: MmDragKey): DropKey => (src.from === 'hand' ? { z: 'pile' } : { z: 'hand', i: 0 });

export const mmDrop: DropRules<MmDragKey> = {
  canDrag: (v, me, src) => mmDropOf(v, me, src, goal(src)).ok,
  dropOf: mmDropOf,
  dropsFor: (v, me, src) => (mmDropOf(v, me, src, goal(src)).ok ? [goal(src)] : []),
};
