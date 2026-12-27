/*
 * Rommé am Tisch, ohne DOM: Ordnung und Auswahl der eigenen Hand (nur an diesem Gerät, der Gastgeber erfährt nichts
 * davon) und welcher Zug aus einem Tipp wird. Web-Tisch und Szene der App (src/native/tisch/romme.ts) lesen beide von
 * hier. Gründe kommen aus roWhyNot, dem auch der Gastgeber folgt.
 */
import { rankOf, suitOf } from '../../game/cards';
import { SH_ORD, SUIT_ORD, SUITS } from '../../game/constants';
import { swaps } from '../../game/drop/romme';
import { rj, type Reject } from '../../game/reject';
import { isJoker, roRankAt, roWhyNot } from '../../game/romme';
import type { RoAction, RoFig } from '../../game/romme-typen';
import type { Card, View } from '../../game/types';
import { RO_UI } from '../../content/texts/romme-say';
import { App } from '../app';
import { cardName } from '../cards';
import { num } from '../dom';
import { turnId } from '../helpers';

type Order = 'run' | 'set';
export const RO = { key: '', by: 'run' as Order, list: [] as Card[], sel: [] as Card[] };

export function roReset(): void {
  Object.assign(RO, { key: '', by: 'run', list: [], sel: [] });
}

/** Nach Reihen: Farbe vor Wert. Nach Sätzen: Wert vor Farbe. Joker immer hinten */
export function sortHand(cards: readonly Card[], by: Order): Card[] {
  const rank = (c: Card): number => SH_ORD[rankOf(c)];
  const suit = (c: Card): number => SUIT_ORD[suitOf(c)];
  const real = cards.filter((c) => !isJoker(c));
  real.sort((a, b) => (by === 'run' ? suit(a) - suit(b) || rank(a) - rank(b) : rank(a) - rank(b) || suit(a) - suit(b)));
  return [...real, ...cards.filter(isJoker)];
}

/**
 * Meine Hand in meiner Ordnung. Neue Karten kommen ans Ende, Zurückgenommene an ihren alten Platz. Neu geordnet wird nur
 * auf Wunsch und mit jeder neuen Runde
 */
export function handOf(v: View): Card[] {
  const hand = v.ro?.P[App.me];
  if (!Array.isArray(hand)) return [];
  const key = [App.code, v.games, v.ro!.r, App.me].join('|');
  if (key !== RO.key) {
    RO.key = key;
    RO.sel = [];
    RO.list = sortHand(hand, RO.by);
  }
  // Liegt nichts Vorläufiges mehr, ist weg, was nicht auf der Hand ist, und kommt später wie jede neue Karte ans Ende
  if (!v.ro!.drew || turnId(v) !== App.me) RO.list = RO.list.filter((c) => hand.includes(c));
  for (const c of hand) if (!RO.list.includes(c)) RO.list.push(c);
  return RO.list.filter((c) => hand.includes(c));
}

/** Gewählte Karten, soweit noch auf der Hand */
export function picked(v: View): Card[] {
  const hand = handOf(v);
  RO.sel = RO.sel.filter((c) => hand.includes(c));
  return RO.sel;
}

export const otherOrder = (): Order => (RO.by === 'run' ? 'set' : 'run');
export function reorder(v: View): void {
  const hand = handOf(v);
  RO.by = otherOrder();
  RO.list = sortHand(hand, RO.by);
}

/** Bis der Packesel feststeht, verrät nichts Punkte oder fremde Karten */
export const late = (v: View): boolean => v.phase === 'over' && !!App.zerHide;
export const plays = (v: View, id: string): boolean => id in (v.ro?.sum ?? {});
export const handCount = (v: View, id: string): number => {
  const h = v.ro?.P[id];
  return Array.isArray(h) ? h.length : (h ?? 0);
};
/** Eselsbollen an einem Platz, bis zur Enthüllung bei allen keine */
export const bollen = (v: View, id: string): number => (late(v) ? 0 : num(v.ro?.bollen?.[id]));
/** Offene Hand einer anderen Person nach der Runde */
export function shownHand(v: View, id: string): Card[] | null {
  const h = v.ro?.P[id];
  return id !== App.me && v.phase !== 'play' && !late(v) && Array.isArray(h) && h.length ? sortHand(h, 'run') : null;
}

export const roWhy = (v: View, a: RoAction): Reject | null => roWhyNot(v, App.me, a);

/** Die Karte, für die ein Joker in einer Figur steht. In einem Satz die erste Farbe, die dort noch fehlt */
export function standsFor(c: Card, f: RoFig): Card | null {
  const real = f.c.filter((x) => !isJoker(x));
  if (!real.length) return null;
  if (f.k === 'run') return suitOf(real[0]) + roRankAt(f.at! + f.c.indexOf(c));
  const s = SUITS.find((x) => !real.some((y) => suitOf(y) === x));
  return s ? s + rankOf(real[0]) : null;
}

/** Name einer Karte, in einer Figur auch, wofür ein Joker steht */
export function roName(c: Card, f?: RoFig): string {
  if (!isJoker(c)) return cardName(c);
  const x = f ? standsFor(c, f) : null;
  return x ? RO_UI.jokerAs(cardName(x)) : RO_UI.joker;
}

/** Ein Zug mit dem Grund, falls er gerade nicht geht */
export interface Move {
  a: RoAction;
  no: Reject | null;
}
const move = (v: View, a: RoAction): Move => ({ a, no: roWhy(v, a) });

/** Dran und gezogen? Erst danach zählt, was gewählt ist. `ro.fixed` heißt nur, dass nichts zum Zurücknehmen liegt */
function early(v: View): Reject | null {
  const r = roWhy(v, { type: 'roback' });
  return r?.e === 'ro.fixed' ? null : r;
}

export function layMove(v: View): Move {
  const a: RoAction = { type: 'rolay', cards: [...picked(v)] };
  return { a, no: early(v) ?? roWhy(v, a) };
}

/** Ablegen braucht genau eine Karte, die letzte wählt sich selbst */
export function dropMove(v: View): Move {
  const hand = handOf(v);
  const sel = hand.length === 1 ? hand : picked(v);
  const a: RoAction = { type: 'rodrop', card: sel[0] ?? '' };
  return { a, no: early(v) ?? (sel.length === 1 ? roWhy(v, a) : rj('any.pickCard')) };
}

export const backMove = (v: View): Move => move(v, { type: 'roback' });
export const knockMove = (v: View): Move => move(v, { type: 'roknock', card: v.ro?.pile.at(-1) ?? '' });
export const deckMove = (v: View): Move => move(v, { type: 'rodraw', from: 'deck' });
/** Tipp auf die Ablage: nehmen, nach dem Ziehen ablegen, außer der Reihe klopfen */
export function pileMove(v: View): Move {
  if (turnId(v) !== App.me && v.rules.ro.klopfen) return knockMove(v);
  return v.ro?.drew && turnId(v) === App.me ? dropMove(v) : move(v, { type: 'rodraw', from: 'pile' });
}

/** Tipp auf eine Figur: mit Auswahl anlegen, sonst Vorläufiges zurücknehmen. null: Hier gibt es nichts zu tippen */
export function figMove(v: View, id: number): Move | null {
  const f = v.ro?.figs.find((x) => x.id === id);
  if (!f || v.phase !== 'play' || turnId(v) !== App.me) return null;
  const sel = picked(v);
  if (!sel.length) return f.neu?.length ? move(v, { type: 'roback', f: id }) : null;
  const add = move(v, { type: 'roadd', f: id, cards: [...sel] });
  if (!add.no || sel.length > 1) return add;
  const swap = move(v, { type: 'roswap', f: id, card: sel[0] });
  return swap.no ? add : swap;
}

/** Tipp auf eine Karte in einer Figur, wenn er etwas anderes heißt als der auf die Figur */
export function tileMove(v: View, f: RoFig, c: Card): Move | null {
  if (v.phase !== 'play' || turnId(v) !== App.me) return null;
  const sel = picked(v);
  if (sel.length === 1 && isJoker(c) && swaps(v, App.me, sel[0], f, c))
    return move(v, { type: 'roswap', f: f.id, card: sel[0] });
  return !sel.length && f.neu?.includes(c) ? move(v, { type: 'roback', card: c }) : null;
}

/** Karte wählen oder loslassen, auch außer der Reihe zum Planen */
export function toggle(v: View, c: Card): boolean {
  if (!handOf(v).includes(c)) return false;
  RO.sel = RO.sel.includes(c) ? RO.sel.filter((x) => x !== c) : [...picked(v), c];
  return true;
}
