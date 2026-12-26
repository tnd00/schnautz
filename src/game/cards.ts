import { DK_DECKS, DK_FULL_DECK, DK_HAND, DK_RANKS, RANKS, SH_ORD, SH_RANKS, SUIT_ORD, SUITS } from './constants';
import type { Card, Rank, Rng, Suit } from './types';

/** Karten aus dem zweiten Deck tragen hinten `:2`, damit jede Karte eindeutig bleibt. */
export const DECK2 = ':2';
export const suitOf = (c: Card): Suit => c[0] as Suit;
export const rankOf = (c: Card): Rank => (c.endsWith(DECK2) ? c.slice(1, -DECK2.length) : c.slice(1));

/** Zufallszahl in [0, 1). Mit `rng` reproduzierbar (Tests), sonst kryptografisch. */
export function rnd(rng?: Rng): number {
  if (rng) return rng();
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  }
  return Math.random();
}

/** Mischt das Array an Ort und Stelle (Fisher-Yates) und gibt es zurück. */
export function shuffle<T>(a: T[], rng?: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd(rng) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const buildDeck = (ranks: readonly Rank[]): Card[] => SUITS.flatMap((s) => ranks.map((r) => s + r));

export const newDeck = (rng?: Rng): Card[] => shuffle(buildDeck(RANKS), rng);
/** Shithead-Stapel aus einem oder mehreren Decks, gut gemischt. */
export function shDeck(rng?: Rng, decks = 1): Card[] {
  const one = buildDeck(SH_RANKS);
  const all = [...one];
  for (let d = 2; d <= decks; d++) all.push(...one.map((c) => (d === 2 ? c + DECK2 : `${c}:${d}`)));
  return shuffle(all, rng);
}

/** Sortiert Shithead-Karten nach Wert, bei gleichem Wert nach Farbe. */
export function shSort(a: Card[]): Card[] {
  return a.sort((x, y) => SH_ORD[rankOf(x)] - SH_ORD[rankOf(y)] || SUIT_ORD[suitOf(x)] - SUIT_ORD[suitOf(y)]);
}

/** Kartenzahl bei Durak: die gewählte (`deck`), reicht sie nicht für alle, die nächstgrößere. Ohne Wahl 36 oder 52 */
export const dkSize = (players: number, deck = 0): number =>
  deck
    ? (DK_DECKS.find((n) => n >= deck && n >= players * DK_HAND) ?? SH_RANKS.length * 4)
    : (players >= DK_FULL_DECK ? SH_RANKS : DK_RANKS).length * 4;

/** Durak: 36 Karten von der 6 bis zum Ass, ab sieben Leuten das volle Deck, mit Wahl auch 24 ab der 9. */
export const dkDeck = (players: number, rng?: Rng, deck = 0): Card[] =>
  shuffle(buildDeck(SH_RANKS.slice(-dkSize(players, deck) / 4)), rng);

/** Schlägt `d` die Angriffskarte `a`? Höher in derselben Farbe oder Trumpf gegen Nicht-Trumpf. */
export function dkBeats(d: Card, a: Card, trump: Suit): boolean {
  const sd = suitOf(d);
  const sa = suitOf(a);
  if (sd === sa) return SH_ORD[rankOf(d)] > SH_ORD[rankOf(a)];
  return sd === trump;
}

/** Durak-Hand: Trümpfe ans Ende, sonst nach Wert und Farbe. */
export function dkSort(a: Card[], trump: Suit): Card[] {
  const key = (c: Card) => (suitOf(c) === trump ? 100 : 0) + SH_ORD[rankOf(c)];
  return a.sort((x, y) => key(x) - key(y) || SUIT_ORD[suitOf(x)] - SUIT_ORD[suitOf(y)]);
}

/** Cabo: Ass 1, 2 bis 10 nach Augen, Bube 11, Dame 12, schwarzer König 13, roter König 0. */
export function cbVal(c: Card): number {
  const r = rankOf(c);
  if (r === 'A') return 1;
  if (r === 'B') return 11;
  if (r === 'D') return 12;
  if (r === 'K') return suitOf(c) === 'H' || suitOf(c) === 'D' ? 0 : 13;
  return Number(r);
}
