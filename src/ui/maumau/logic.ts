/*
 * Mau-Mau am Tisch, ohne DOM: die gewählte Karte (nur an diesem Gerät), welcher Zug aus einem Tipp wird und was gerade
 * gilt. Web-Tisch und Szene der App (src/native/tisch/maumau.ts) lesen beide von hier. Gründe kommen aus mmWhyNot, dem
 * auch der Gastgeber folgt.
 */
import { rankOf, suitOf } from '../../game/cards';
import { SH_ORD, SUIT_ORD } from '../../game/constants';
import { mmBrake, mmCanDraw, mmFits, mmPlayable, mmRules, mmWhyNot } from '../../game/maumau';
import type { MmAction } from '../../game/maumau-typen';
import { rj, type Reject } from '../../game/reject';
import type { Card, Suit, View } from '../../game/types';
import { RANK_NAME, SUIT_NAME } from '../../content/texts/table';
import { MM_LINE } from '../../content/texts/maumau-say';
import { App } from '../app';
import { nameOf, turnId } from '../helpers';

export const MM = { sel: null as Card | null };
export const mmReset = (): void => void (MM.sel = null);

/** Farbe vor Wert, der Bube hinten: Er passt fast immer und bleibt so an seinem Platz */
export function sortHand(cards: readonly Card[]): Card[] {
  const at = (c: Card): number => (rankOf(c) === 'B' ? 100 : 0) + SUIT_ORD[suitOf(c)] * 20 + SH_ORD[rankOf(c)];
  return [...cards].sort((a, b) => at(a) - at(b));
}

export function handOf(v: View): Card[] {
  const h = v.mm?.P[App.me];
  return Array.isArray(h) ? sortHand(h) : [];
}

export const myTurn = (v: View): boolean => v.phase === 'play' && turnId(v) === App.me;
export const plays = (v: View, id: string): boolean => id in (v.mm?.sum ?? {});
/** Bis der Hamster feststeht, verrät nichts Punkte oder fremde Karten */
export const late = (v: View): boolean => v.phase === 'over' && !!App.zerHide;
export const handCount = (v: View, id: string): number => {
  const h = v.mm?.P[id];
  return Array.isArray(h) ? h.length : (h ?? 0);
};
/** Offene Hand einer anderen Person nach der Runde */
export function shownHand(v: View, id: string): Card[] | null {
  const h = v.mm?.P[id];
  return id !== App.me && v.phase !== 'play' && !late(v) && Array.isArray(h) && h.length ? sortHand(h) : null;
}

/** Warum diese Handkarte gerade nicht geht */
export const cardWhy = (v: View, card: Card): Reject | null => mmWhyNot(v, App.me, { type: 'mmplay', card });

/** Die gewählte Karte, solange sie geht. Nach dem Ziehen ist es von selbst die gezogene */
export function picked(v: View): Card | null {
  if (!myTurn(v) || !v.mm || v.mm.pick) return (MM.sel = null);
  if (typeof v.mm.drew === 'string') return v.mm.drew;
  if (MM.sel && (!handOf(v).includes(MM.sel) || cardWhy(v, MM.sel))) MM.sel = null;
  return MM.sel;
}

/** Ein Zug mit dem Grund, falls er gerade nicht geht */
export interface Move {
  a: MmAction;
  no: Reject | null;
}
const move = (v: View, a: MmAction): Move => ({ a, no: mmWhyNot(v, App.me, a) });

/** Die gewählte Karte legen. Ohne Wahl zählt die letzte Karte, geht gar keine, sagt es ihr Grund */
export function playMove(v: View): Move {
  const hand = handOf(v);
  const card = picked(v) ?? (hand.length === 1 ? hand[0] : '');
  const m = move(v, { type: 'mmplay', card });
  if (card || m.no?.e !== 'any.cardGone' || !v.mm) return m;
  const R = mmRules(v);
  const can = mmPlayable(v.mm, R, hand).length > 0;
  return { a: m.a, no: can || !hand.length ? rj('any.pickCard') : mmFits(v.mm, R, hand, hand[0]) };
}
export const drawMove = (v: View): Move => move(v, { type: 'mmdraw' });
export const keepMove = (v: View): Move => move(v, { type: 'mmkeep' });
export const sitMove = (v: View): Move => move(v, { type: 'mmsit' });
export const mauMove = (v: View): Move => move(v, { type: 'mmmau' });
export const wishMove = (v: View, s: Suit): Move => move(v, { type: 'mmwish', s });

/** Knopf und Farbe, kleingeschrieben wie jedes data-act */
export const WISH: Readonly<Record<string, Suit>> = { mmwishc: 'C', mmwishs: 'S', mmwishh: 'H', mmwishd: 'D' };

/** Wer sich zuletzt etwas gewünscht hat, solange der Wunsch gilt */
function wishBy(v: View): string {
  const e = v.mm?.wish ? v.log.filter((x) => x.k === 'mmwish').pop() : undefined;
  return e?.k === 'mmwish' ? MM_LINE.wishBy(e.p === App.me ? null : nameOf(v, e.p), SUIT_NAME[e.s]) : '';
}

/** Was gerade für alle gilt: der Wunsch, sonst wer aussetzt. Klartext, Namen unmaskiert */
export function mmNews(v: View): string {
  if (v.phase !== 'play' || !v.mm) return '';
  if (v.mm.wish) return wishBy(v);
  return v.mm.sat && v.mm.sat !== App.me ? MM_LINE.satBy(nameOf(v, v.mm.sat)) : '';
}

/** Hat diese Person gerade „Mau“ vergessen? Bis jemand anderes etwas tut */
export function forgot(v: View, id: string): boolean {
  const e = v.log.filter((x) => x.k.startsWith('mm') && x.k !== 'mmmix').pop();
  return v.phase === 'play' && e?.k === 'mmforgot' && e.p === id;
}

/** Züge pro Kopf bis zur Notbremse */
export function mmPerHead(v: View): number {
  const people = Object.keys(v.mm?.sum ?? {}).length;
  return mmBrake(people);
}

/** So viele Züge kommen noch, bis gezählt wird. 0, solange noch jede Person mehr als zweimal drankommt */
export function mmLeft(v: View): number {
  const S = v.mm;
  if (!S || v.phase !== 'play') return 0;
  const people = Object.keys(S.sum).length;
  const left = people * mmPerHead(v) - S.n;
  return left > 0 && left <= 2 * people ? left : 0;
}

/** Worauf ich gerade achten muss, leer in einem gewöhnlichen Zug. Klartext, Namen unmaskiert */
export function mmHint(v: View): string {
  const S = v.mm;
  if (!S || v.phase !== 'play' || !plays(v, App.me)) return '';
  if (S.late.includes(App.me)) return MM_LINE.quick;
  if (!myTurn(v)) return S.pick ? MM_LINE.picks(nameOf(v, turnId(v))) : S.sat === App.me ? MM_LINE.sits : '';
  const R = mmRules(v);
  const hand = handOf(v);
  if (S.pick) return MM_LINE.pick;
  if (S.pen) return R.stack ? MM_LINE.seven(S.pen) : MM_LINE.sevenOff;
  if (S.skip) return MM_LINE.eight;
  if (S.drew) return MM_LINE.fits;
  if (!mmCanDraw(S)) return MM_LINE.empty;
  if (hand.length === 2 && !S.mau.includes(App.me) && mmPlayable(S, R, hand).length) return MM_LINE.think;
  if (S.more) return MM_LINE.ace;
  // Nur mit „Bube auf Bube“: Sonst liegt unter jedem Wunsch einer, auf den keiner darf
  const jack = S.wish && hand.some((c) => rankOf(c) === 'B' && !mmFits(S, R, hand, c));
  return jack ? MM_LINE.wishJack : '';
}

/** Dasselbe, im gewöhnlichen Zug mit dem, was passt */
export function mmNote(v: View): string {
  const S = v.mm;
  const hint = mmHint(v);
  if (hint || !S || !myTurn(v)) return hint;
  if (S.wish) return MM_LINE.wish(SUIT_NAME[S.wish]);
  const top = S.pile.at(-1)!;
  const suit = SUIT_NAME[suitOf(top)];
  return rankOf(top) === 'B' && !mmRules(v).jack ? MM_LINE.suit(suit) : MM_LINE.match(suit, RANK_NAME[rankOf(top)]);
}
