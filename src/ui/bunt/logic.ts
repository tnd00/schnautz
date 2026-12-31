/*
 * Bunt am Tisch, ohne DOM: die gewählte Karte (nur an diesem Gerät), welcher Zug aus einem Tipp wird und was gerade
 * gilt. Web-Tisch und Szene der App (src/native/tisch/bunt.ts) lesen beide von hier. Gründe kommen aus buWhyNot, dem
 * auch der Gastgeber folgt.
 */
import { buCanDraw, buFits, buMust, buPlayable, buRules, buToOne, buWhyNot } from '../../game/bunt';
import { buKind } from '../../game/bunt-karten';
import { buTurns } from '../../game/constants';
import type { BuAction, BuColor } from '../../game/bunt-typen';
import { rj, type Reject } from '../../game/reject';
import type { Card, View } from '../../game/types';
import { buColor, buValue } from '../../content/texts/bunt-namen';
import { BU_LINE } from '../../content/texts/bunt-say';
import { App } from '../app';
import { nameOf, turnId } from '../helpers';

export const BU = { sel: null as Card | null };
export const buReset = (): void => void (BU.sel = null);

const ART = { zahl: 0, aus: 10, dreh: 11, zieh: 12, alles: 13, wahl: 0 } as const;
/** Farbe, dann Zahlen, Zeichen und +2. Schwarze Karten hinten, sie passen fast immer und bleiben so an ihrem Platz */
export function sortHand(cards: readonly Card[]): Card[] {
  const at = (c: Card): number => {
    const { f, art, pts, pen } = buKind(c);
    return f ? f * 100 + ART[art] + (art === 'zahl' ? pts : 0) : 900 + pen;
  };
  return [...cards].sort((a, b) => at(a) - at(b) || (a < b ? -1 : 1));
}

export function handOf(v: View): Card[] {
  const h = v.bu?.P[App.me];
  return Array.isArray(h) ? sortHand(h) : [];
}

export const myTurn = (v: View): boolean => v.phase === 'play' && turnId(v) === App.me;
export const plays = (v: View, id: string): boolean => Object.hasOwn(v.bu?.sum ?? {}, id);
/** Bis das Schlusslicht feststeht, verrät nichts Punkte oder fremde Karten */
export const late = (v: View): boolean => v.phase === 'over' && !!App.zerHide;
export const handCount = (v: View, id: string): number => {
  const h = v.bu?.P[id];
  return Array.isArray(h) ? h.length : (h ?? 0);
};
/** Offene Hand einer anderen Person nach der Runde */
export function shownHand(v: View, id: string): Card[] | null {
  const h = v.bu?.P[id];
  return id !== App.me && v.phase !== 'play' && !late(v) && Array.isArray(h) && h.length ? sortHand(h) : null;
}

/** Warum diese Handkarte gerade nicht geht */
export const cardWhy = (v: View, card: Card): Reject | null => buWhyNot(v, App.me, { type: 'buplay', card });

/** Suche ich gerade aus, mit wem ich die Hand tausche? */
export const seating = (v: View): boolean => myTurn(v) && !!v.bu?.seat;
/** Wähle ich gerade etwas aus, das nicht auf der Hand liegt? Dann sind die Karten weder blass noch wählbar */
export const choosing = (v: View): boolean => myTurn(v) && !!(v.bu?.pick || v.bu?.seat);

/** Die gewählte Karte, solange sie geht. Nach dem Ziehen ist es von selbst die gezogene */
export function picked(v: View): Card | null {
  if (!myTurn(v) || !v.bu || choosing(v)) return (BU.sel = null);
  if (typeof v.bu.drew === 'string') return v.bu.drew;
  if (BU.sel && (!handOf(v).includes(BU.sel) || cardWhy(v, BU.sel))) BU.sel = null;
  return BU.sel;
}

/** Ein Zug mit dem Grund, falls er gerade nicht geht */
export interface Move {
  a: BuAction;
  no: Reject | null;
}
const move = (v: View, a: BuAction): Move => ({ a, no: buWhyNot(v, App.me, a) });

/** Die gewählte Karte legen. Ohne Wahl zählt die letzte Karte, geht gar keine, sagt es ihr Grund */
export function playMove(v: View): Move {
  const hand = handOf(v);
  const card = picked(v) ?? (hand.length === 1 ? hand[0] : '');
  const m = move(v, { type: 'buplay', card });
  if (card || m.no?.e !== 'any.cardGone' || !v.bu) return m;
  const R = buRules(v);
  const can = buPlayable(v.bu, R, hand).length > 0;
  return { a: m.a, no: can || !hand.length ? rj('any.pickCard') : buFits(v.bu, R, hand[0]) };
}
export const drawMove = (v: View): Move => move(v, { type: 'budraw' });
export const keepMove = (v: View): Move => move(v, { type: 'bukeep' });
export const callMove = (v: View): Move => move(v, { type: 'buruf' });
export const wishMove = (v: View, f: BuColor): Move => move(v, { type: 'buwish', f });
export const catchMove = (v: View, p: string): Move => move(v, { type: 'bucatch', p });
/** Lässt sich diese Person gerade erwischen? */
export const catching = (v: View, id: string): boolean =>
  v.phase === 'play' && id !== App.me && plays(v, App.me) && !!v.bu?.eins?.includes(id);
/** Wen der Knopf „Erwischen!“ meint: wer es zuletzt vergessen hat. Am Platz geht es bei allen */
export const caught = (v: View): string | undefined => v.bu?.eins?.filter((id) => catching(v, id)).at(-1);
export const swapMove = (v: View, p: string): Move => move(v, { type: 'buswap', p });

/** Knopf und Farbe. Buchstaben statt Zahlen, weil ein data-act nur aus Buchstaben besteht */
export const WISH: Readonly<Record<string, BuColor>> = { buwisha: 1, buwishb: 2, buwishc: 3, buwishd: 4 };

/** Wer sich zuletzt etwas gewünscht hat, solange der Wunsch gilt */
function wishBy(v: View): string {
  const e = v.bu?.wish ? v.log.filter((x) => x.k === 'buwish').pop() : undefined;
  return e?.k === 'buwish' ? BU_LINE.wishBy(e.p === App.me ? null : nameOf(v, e.p), buColor(e.f)) : '';
}

/** Was gerade für alle gilt: der Wunsch, sonst wer aussetzt. Klartext, Namen unmaskiert */
export function buNews(v: View): string {
  if (v.phase !== 'play' || !v.bu) return '';
  if (v.bu.wish) return wishBy(v);
  return v.bu.sat && v.bu.sat !== App.me ? BU_LINE.satBy(nameOf(v, v.bu.sat)) : '';
}

/** Hat diese Person gerade das Rufen vergessen? Bis jemand anderes etwas tut */
export function forgot(v: View, id: string): boolean {
  const e = v.log.filter((x) => x.k.startsWith('bu') && x.k !== 'bumix').pop();
  return v.phase === 'play' && e?.k === 'buforgot' && e.p === id;
}

/** Züge pro Kopf bis zur Notbremse */
export function buPerHead(v: View): number {
  const people = Object.keys(v.bu?.sum ?? {}).length;
  return buTurns(people, buRules(v).draw);
}

/** So viele Züge kommen noch, bis gezählt wird. 0, solange noch jede Person mehr als zweimal drankommt */
export function buLeft(v: View): number {
  const S = v.bu;
  if (!S || v.phase !== 'play') return 0;
  const people = Object.keys(S.sum).length;
  const left = people * buPerHead(v) - S.n;
  return left > 0 && left <= 2 * people ? left : 0;
}

/** Worauf ich gerade achten muss, leer in einem gewöhnlichen Zug. Klartext, Namen unmaskiert */
export function buHint(v: View): string {
  const S = v.bu;
  if (!S || v.phase !== 'play' || !plays(v, App.me)) return '';
  if (S.late.includes(App.me)) return BU_LINE.quick;
  if (!myTurn(v)) {
    const who = nameOf(v, turnId(v));
    if (S.pick) return BU_LINE.picks(who);
    if (S.seat) return BU_LINE.seats(who);
    return S.sat === App.me ? BU_LINE.sits : '';
  }
  const R = buRules(v);
  const hand = handOf(v);
  if (S.pick) return BU_LINE.pick;
  if (S.seat) return BU_LINE.seat;
  // Ohne passende Ziehkarte bliebe „oder leg eine drauf“ ein leeres Versprechen
  if (S.pen) return buPlayable(S, R, hand).length ? BU_LINE.pen(S.pen) : BU_LINE.penOff(S.pen);
  if (S.drew) return BU_LINE.fits;
  if (!buCanDraw(S)) return BU_LINE.empty;
  if (!buPlayable(S, R, hand).length) return '';
  if ((hand.length === 2 || buToOne(S, R, hand)) && !S.ruf.includes(App.me)) return BU_LINE.think;
  return buMust(v) ? BU_LINE.must : '';
}

/** Was gerade passt, im eigenen Zug */
export function buMatch(v: View): string {
  const S = v.bu;
  if (!S || !myTurn(v)) return '';
  const black = buPlayable(S, buRules(v), handOf(v)).some((c) => !buKind(c).f);
  if (S.wish) return BU_LINE.wish(buColor(S.wish), black);
  const top = S.pile.at(-1);
  const f = top && buKind(top).f;
  return f ? BU_LINE.match(buColor(f), buValue(top), black) : '';
}

/** Worauf ich achten muss, im gewöhnlichen Zug, was passt */
export const buNote = (v: View): string => buHint(v) || buMatch(v);
