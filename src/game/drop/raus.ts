/*
 * Rausschmiss ziehen: eine Figur auf das Feld, auf dem ihr Zug endet. Jeder Abwurf ist derselbe Zug wie der Tipp und geht
 * genau dann, wenn er ginge (raWhyNot). Orte sind gedreht: `ring:0` ist das Tor von `me`, wer zuschaut, sieht das Brett
 * wie die erste Person. Nachgeladen: Das Stück Rausschmiss trägt `raDrop` mit registerDrop ein.
 */
import type { DragKey, DropKey, DropResult, DropRules } from '../drop';
import { raFeld, raMoves, raOf, raRules, raWhyNot } from '../raus';
import type { RaMove, RaState } from '../raus-typen';
import { rj } from '../reject';
import type { View } from '../types';

export type RaDragKey = Extract<DragKey, { g: 'raus' }>;

/** Feld im Ring, vom Tor von `me` aus gezählt */
export function raGedreht(S: RaState, me: string, feld: number): number {
  const ring = S.ids.length * S.L;
  return (feld - Math.max(0, S.ids.indexOf(me)) * S.L + ring) % ring;
}
/** Wo Figur `i` von `id` steht, wenn sie `x` Schritte hat: `ring:12`, `p2:ziel:0` oder `p2:warte:1` */
export function raOrt(S: RaState, me: string, id: string, i: number, x: number): string {
  if (x < 0) return `${id}:warte:${i}`;
  return x >= S.W ? `${id}:ziel:${x - S.W}` : `ring:${raGedreht(S, me, raFeld(S, id, x))}`;
}
/** Der Zug von Figur `i` mit dem Wurf, der daliegt. Mit einer Sechs ist jede wartende recht, raMoves nennt nur die erste */
export function raZug(v: View, me: string, i: number): RaMove | null {
  const S = raOf(v);
  if (!S || raWhyNot(v, me, { type: 'ramove', i })) return null;
  const m = raMoves(S, raRules(v), me, S.d).find((z) => z.i === i || (z.v < 0 && S.P[me][i] < 0));
  return m ? { ...m, i } : null;
}

function dropOf(v: View, me: string, src: RaDragKey, dst: DropKey): DropResult {
  const S = raOf(v);
  if (!S || dst.z !== 'ort') return { ok: false, r: rj('any.noDrop') };
  const a = { type: 'ramove', i: src.i, t: S.t } as const;
  const r = raWhyNot(v, me, a);
  if (r) return { ok: false, r };
  const m = raZug(v, me, src.i);
  if (!m || raOrt(S, me, me, m.i, m.z) !== dst.id) return { ok: false, r: rj('any.noDrop') };
  return { ok: true, a, say: { k: m.to ? 'ra.raus' : 'ra.move' } };
}
const dropsFor = (v: View, me: string, src: RaDragKey): DropKey[] => {
  const m = raZug(v, me, src.i);
  return m ? [{ z: 'ort', id: raOrt(raOf(v)!, me, me, m.i, m.z) }] : [];
};

export const raDrop: DropRules<RaDragKey> = {
  canDrag: (v, me, src) => dropsFor(v, me, src).length > 0,
  dropOf,
  dropsFor,
};
