/*
 * Gier ziehen: der Stapel auf die eigene Reihe, die Sonderkarte auf eine Person. Jeder Abwurf ist derselbe Zug wie der
 * Tipp und geht genau dann, wenn er ginge (giWhyNot). Nachgeladen: Das Stück Gier trägt `giDrop` mit registerDrop ein.
 */
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { giOf, giWhyNot } from '../gier';
import type { GiAction } from '../gier-typen';
import { rj } from '../reject';
import type { View } from '../types';

export type GiDragKey = Extract<DragKey, { g: 'gier' }>;

export function giDropOf(v: View, me: string, src: GiDragKey, dst: DropKey): DropResult {
  const t = giOf(v)?.t;
  const a: GiAction | null =
    src.from === 'deck'
      ? dst.z === 'hand' && !dst.i
        ? { type: 'gidraw', t }
        : null
      : dst.z === 'seat'
        ? { type: 'gipick', to: dst.id, t }
        : null;
  if (!a) return { ok: false, r: rj('any.noDrop') };
  const r = giWhyNot(v, me, a);
  return r ? { ok: false, r } : { ok: true, a, say: { k: src.from === 'deck' ? 'gi.take' : 'gi.give' } };
}

const goals = (v: View, src: GiDragKey): DropKey[] =>
  src.from === 'deck' ? [{ z: 'hand', i: 0 }] : v.players.map((p) => ({ z: 'seat', id: p.id }));
const dropsFor = (v: View, me: string, src: GiDragKey): DropKey[] =>
  goals(v, src).filter((dst) => giDropOf(v, me, src, dst).ok);

export const giDrop: DropRules<GiDragKey> = {
  canDrag: (v, me, src) => dropsFor(v, me, src).length > 0,
  dropOf: giDropOf,
  dropsFor,
};
