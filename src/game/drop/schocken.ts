/*
 * Schocken ziehen: Würfel aus der Schale rauslegen oder einen rausgelegten zurücknehmen. Beides ist `schold`, derselbe
 * Zug wie beim Antippen, und geht genau dann, wenn der Tipp ginge (scWhyNot). Nachgeladen: Das Stück Schocken trägt
 * `scDrop` mit registerDrop in src/game/drop.ts ein.
 */
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { rj } from '../reject';
import { scWhyNot } from '../schocken';
import type { View } from '../types';

export type ScDragKey = Extract<DragKey, { g: 'schocken' }>;

const target = (src: ScDragKey): DropKey => (src.from === 'tray' ? { z: 'hold' } : { z: 'table' });

/** Liegt der Würfel dort, wo er herkommen soll, und ginge der Tipp? */
export const scCanDrag = (v: View, me: string, src: ScDragKey): boolean =>
  !!v.sc && !!v.sc.held[src.i] === (src.from === 'bank') && !scWhyNot(v, me, { type: 'schold', i: src.i });

export function scDropOf(v: View, me: string, src: ScDragKey, dst: DropKey): DropResult {
  const why = scWhyNot(v, me, { type: 'schold', i: src.i });
  if (why) return { ok: false, r: why };
  if (!scCanDrag(v, me, src)) return { ok: false, r: rj('any.unknown') };
  if (dst.z !== target(src).z) return { ok: false, r: rj('any.noDrop') };
  return { ok: true, a: { type: 'schold', i: src.i }, say: { k: src.from === 'tray' ? 'sc.out' : 'sc.back' } };
}

export const scDropsFor = (v: View, me: string, src: ScDragKey): DropKey[] =>
  scCanDrag(v, me, src) ? [target(src)] : [];

export const scDrop: DropRules<ScDragKey> = { canDrag: scCanDrag, dropOf: scDropOf, dropsFor: scDropsFor };
