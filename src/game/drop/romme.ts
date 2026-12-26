/*
 * Rommé ziehen: Handkarten auslegen, anlegen, gegen einen Joker tauschen oder ablegen, Vorläufiges zurück auf die Hand
 * und von Stapel oder Ablage auf die Hand ziehen. Jeder Abwurf ist derselbe Zug wie der Tipp und geht genau dann, wenn er
 * ginge (roWhyNot). Nachgeladen: Das Stück Rommé trägt `roDrop` mit registerDrop in src/game/drop.ts ein.
 */
import type { DragKey, DropKey, DropResult, DropRules, DropSayCode } from '../drop';
import { rj } from '../reject';
import { isJoker, roFit, roRules, roSwapAt, roWhyNot } from '../romme';
import type { RoAction, RoFig } from '../romme-typen';
import type { Card, View } from '../types';

export type RoDragKey = Extract<DragKey, { g: 'romme' }>;

const handOf = (v: View, me: string): Card[] => {
  const h = v.ro?.P[me];
  return Array.isArray(h) ? h : [];
};
const myTurn = (v: View, me: string): boolean => v.players[v.turn]?.id === me;

/** Zug zu einem Paar aus Quelle und Ziel, null ohne einen. Ob er geht, sagt erst roWhyNot */
function actOf(v: View, me: string, src: RoDragKey, dst: DropKey): { a: RoAction; k: DropSayCode } | null {
  if (src.from === 'deck' || src.from === 'pile') {
    if (dst.z !== 'hand' || dst.i) return null;
    if (src.from === 'pile' && !myTurn(v, me))
      return { a: { type: 'roknock', card: v.ro?.pile.at(-1) ?? '' }, k: 'ro.knock' };
    return { a: { type: 'rodraw', from: src.from }, k: src.from === 'deck' ? 'ro.draw' : 'ro.take' };
  }
  if (src.from === 'fig')
    return dst.z === 'hand' && !dst.i ? { a: { type: 'roback', card: src.c }, k: 'ro.back' } : null;
  const one = src.cards.length === 1 ? src.cards[0] : null;
  switch (dst.z) {
    case 'table':
      return { a: { type: 'rolay', cards: src.cards }, k: 'ro.lay' };
    case 'fig':
      return {
        a: { type: 'roadd', f: dst.i, cards: src.cards, ...(dst.lo ? { lo: true as const } : {}) },
        k: 'ro.add',
      };
    case 'joker': {
      const f = v.ro?.figs.find((x) => x.c.includes(`X${dst.i}`));
      return one && f ? { a: { type: 'roswap', f: f.id, card: one }, k: 'ro.swap' } : null;
    }
    case 'pile':
      return one ? { a: { type: 'rodrop', card: one }, k: handOf(v, me).length === 1 ? 'ro.last' : 'ro.drop' } : null;
    default:
      return null;
  }
}

export function roDropOf(v: View, me: string, src: RoDragKey, dst: DropKey): DropResult {
  const x = actOf(v, me, src, dst);
  if (!x) return { ok: false, r: rj('any.noDrop') };
  const r = roWhyNot(v, me, x.a);
  // Zwei Joker in einer Figur: Der Kern tauscht den, dessen Karte es ist, abgelegt ist sie vielleicht auf dem anderen
  if (!r && x.a.type === 'roswap' && dst.z === 'joker') {
    const { f: id, card } = x.a;
    const f = v.ro?.figs.find((y) => y.id === id);
    if (!f || !swaps(v, me, card, f, `X${dst.i}`)) return { ok: false, r: { e: 'ro.jokerCard' } };
  }
  // Der Kern nähme bei einer Reihe auch das andere Ende, wer die Karte dort hinlegt, meint aber dieses
  const f = !r && src.from === 'hand' && dst.z === 'fig' ? v.ro?.figs.find((y) => y.id === dst.i) : undefined;
  if (f && src.from === 'hand' && dst.z === 'fig' && roEnd(f, src.cards, v, !!dst.lo) !== (dst.lo ? 'lo' : 'hi'))
    return { ok: false, r: rj('any.noDrop') };
  return r ? { ok: false, r } : { ok: true, a: x.a, say: { k: x.k } };
}

/** An welchem Ende einer Reihe die Karten landen, bei `lo` zuerst unten versucht. null: Es geht dort nicht */
export function roEnd(f: RoFig, cards: readonly Card[], v: View, lo: boolean): 'lo' | 'hi' | null {
  const w = roFit(f, cards, roRules(v), lo);
  return 'e' in w ? null : f.k === 'run' && w.c[0] !== f.c[0] ? 'lo' : 'hi';
}

export function roDropsFor(v: View, me: string, src: RoDragKey): DropKey[] {
  const S = v.ro;
  if (!S) return [];
  const ok = (dst: DropKey): boolean => roDropOf(v, me, src, dst).ok;
  if (src.from !== 'hand') return ok({ z: 'hand', i: 0 }) ? [{ z: 'hand', i: 0 }] : [];
  const out: DropKey[] = [];
  if (ok({ z: 'table' })) out.push({ z: 'table' });
  for (const f of S.figs) {
    // Erst die billige Frage, ob es passt: Zu sechst liegen über dreißig Figuren
    const hi = roEnd(f, src.cards, v, false);
    const lo = f.k === 'run' ? roEnd(f, src.cards, v, true) : null;
    if (hi === 'hi' && ok({ z: 'fig', i: f.id })) out.push({ z: 'fig', i: f.id });
    if (lo === 'lo' && ok({ z: 'fig', i: f.id, lo: true })) out.push({ z: 'fig', i: f.id, lo: true });
    if (src.cards.length === 1 && !isJoker(src.cards[0]))
      for (const c of f.c.filter(isJoker))
        if (swaps(v, me, src.cards[0], f, c)) out.push({ z: 'joker', i: Number(c[1]) });
  }
  if (ok({ z: 'pile' })) out.push({ z: 'pile' });
  return out;
}

/** Ersetzt diese Karte genau diesen Joker? */
export function swaps(v: View, me: string, card: Card, f: RoFig, joker: Card): boolean {
  const at = roSwapAt(f, card);
  return typeof at === 'number' && f.c[at] === joker && !roWhyNot(v, me, { type: 'roswap', f: f.id, card });
}

/** Quelle anfassen: eigene Handkarten immer, auch wenn gerade nichts geht, sagt das Ziel den Grund */
export function roCanDrag(v: View, me: string, src: RoDragKey): boolean {
  if (src.from === 'hand') return src.cards.length > 0 && src.cards.every((c) => handOf(v, me).includes(c));
  return roDropOf(v, me, src, { z: 'hand', i: 0 }).ok;
}

export const roDrop: DropRules<RoDragKey> = { canDrag: roCanDrag, dropOf: roDropOf, dropsFor: roDropsFor };
