/*
 * Pasch ziehen (Welle 2 „Pasch zum Anfassen“): Würfel aus der Tischmitte in die Bank ziehen hält ihn, aus der Bank
 * zurück auf den Tisch gibt ihn frei. Beides ist `pahold`, derselbe Zug wie beim Antippen. Ziehbar ist ein Würfel
 * genau dann, wenn der Tipp auf ihn ginge (paWhyNot): nach einem Wurf, vor dem dritten vorbei, im eigenen Zug, nicht
 * im Stechen. Nachgeladen: Das Pasch-Stück trägt `paDrop` mit registerDrop in src/game/drop.ts ein.
 */
import { PA_DICE } from '../constants';
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { paWhyNot } from '../pasch';
import { rj } from '../reject';
import type { View } from '../types';

export type PaDragKey = Extract<DragKey, { g: 'pasch' }>;

const okDie = (i: number): boolean => Number.isInteger(i) && i >= 0 && i < PA_DICE;

/** Wohin der Würfel darf: von der Mitte in die Bank, aus der Bank zurück auf den Tisch */
const target = (src: PaDragKey): DropKey => (src.from === 'tray' ? { z: 'hold' } : { z: 'table' });

export function paCanDrag(v: View, me: string, src: PaDragKey): boolean {
  return okDie(src.i) && !!v.pa?.P[me] && !paWhyNot(v, me, { type: 'pahold', i: src.i });
}

export function paDropOf(v: View, me: string, src: PaDragKey, dst: DropKey): DropResult {
  const why = paWhyNot(v, me, { type: 'pahold', i: src.i });
  if (why) return { ok: false, r: why };
  if (!paCanDrag(v, me, src)) return { ok: false, r: rj('any.unknown') };
  if (dst.z !== target(src).z) return { ok: false, r: rj('any.noDrop') };
  return { ok: true, a: { type: 'pahold', i: src.i }, say: { k: src.from === 'tray' ? 'pa.hold' : 'pa.free' } };
}

export function paDropsFor(v: View, me: string, src: PaDragKey): DropKey[] {
  return paCanDrag(v, me, src) ? [target(src)] : [];
}

export const paDrop: DropRules<PaDragKey> = { canDrag: paCanDrag, dropOf: paDropOf, dropsFor: paDropsFor };
