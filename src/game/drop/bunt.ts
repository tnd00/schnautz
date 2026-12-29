/*
 * Bunt ziehen: eine Handkarte auf die Ablage, der Stapel auf die Hand. Jeder Abwurf ist derselbe Zug wie der Tipp und
 * geht genau dann, wenn er ginge (buWhyNot). Nachgeladen: Das Stück Bunt trägt `buDrop` mit registerDrop ein.
 */
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { buWhyNot } from '../bunt';
import type { BuAction } from '../bunt-typen';
import { rj } from '../reject';
import type { View } from '../types';

export type BuDragKey = Extract<DragKey, { g: 'bunt' }>;

export function buDropOf(v: View, me: string, src: BuDragKey, dst: DropKey): DropResult {
  const a: BuAction | null =
    src.from === 'hand'
      ? dst.z === 'pile'
        ? { type: 'buplay', card: src.card }
        : null
      : dst.z === 'hand' && !dst.i
        ? { type: 'budraw' }
        : null;
  if (!a) return { ok: false, r: rj('any.noDrop') };
  const r = buWhyNot(v, me, a);
  return r ? { ok: false, r } : { ok: true, a, say: { k: src.from === 'hand' ? 'bu.play' : 'bu.draw' } };
}

const goal = (src: BuDragKey): DropKey => (src.from === 'hand' ? { z: 'pile' } : { z: 'hand', i: 0 });

export const buDrop: DropRules<BuDragKey> = {
  canDrag: (v, me, src) => buDropOf(v, me, src, goal(src)).ok,
  dropOf: buDropOf,
  dropsFor: (v, me, src) => (buDropOf(v, me, src, goal(src)).ok ? [goal(src)] : []),
};
