/*
 * KI für Rommé. Sieht nur die Ansicht ihres Platzes. Jeder Aufruf gibt einen Schritt zurück, gemerkt wird nichts: Der
 * nächste Aufruf rechnet mit dem neuen Tisch weiter und findet den Rest seines alten Plans wieder.
 *
 * `best` sucht die Figuren, die zusammen am meisten von der Hand bringen, über alle Aufteilungen. Vor dem ersten
 * Auslegen zählen die Augen der Figuren, danach die Handpunkte. Gezogen wird von der Ablage nur, was eine Figur bringt,
 * sonst nähme eine KI der anderen ewig Karten weg und der Stapel ginge nie zu Ende.
 *
 * Stufen: weak und normal übersehen manchmal etwas (BOT_CFG.mistake), strong nie. Einen angefangenen Zug bringt jede
 * Stufe zu Ende, sonst läge ein halbes erstes Auslegen da.
 */
import { rankOf, suitOf } from '../game/cards';
import {
  isJoker,
  roDrops,
  roFit,
  roHandPts,
  roNeed,
  roOf,
  roOpened,
  roPts,
  roRankAt,
  roRules,
  roStep,
  roSwapAt,
  roWays,
  roWhyNot,
  type RoLage,
} from '../game/romme';
import type { RoAction, RoOp, RoRules } from '../game/romme-typen';
import type { Action, Card, Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, botRand } from './config';

/** Eine Figur aus der Hand: Karten, Handpunkte und Augen */
interface Meld {
  c: Card[];
  hand: number;
  v: number;
}

/** Karte ohne Deck: Zwei gleiche Karten sind für den Plan dieselbe, alle Joker auch */
const kind = (c: Card): string => (isJoker(c) ? 'X' : suitOf(c) + rankOf(c));

/** So viele Resthände prüft `best` höchstens, sonst rechnet eine Hand mit 28 Karten eine Sekunde */
const SEARCH_MAX = 1500;

/** Alle Figuren, die mit dieser Karte möglich sind, je Kartenmuster einmal */
function meldsWith(first: Card, hand: readonly Card[], R: RoRules): Card[][] {
  const by = new Map<string, Card>();
  const jokers = hand.filter(isJoker);
  for (const c of hand) if (!isJoker(c)) by.set(kind(c), c);
  by.set(kind(first), first);
  const suit = suitOf(first);
  const out: Card[][] = [];
  // Sätze: jede Auswahl der anderen Farben, mit höchstens einem Joker
  const same = [...by.values()].filter((c) => c !== first && rankOf(c) === rankOf(first));
  for (let b = 1; b < 1 << same.length; b++) {
    const set = [first, ...same.filter((_, i) => b & (1 << i))];
    if (set.length > 2) out.push(set);
    if (set.length < 4 && jokers.length) out.push([...set, jokers[0]]);
  }
  // Reihen: von jeder Stelle aus weiter, solange Karte oder Joker da ist
  const grow = (at: number, c: Card[], j: number): void => {
    if (c.length > 2 && c.includes(first) && j * 2 < c.length) out.push(c);
    if (c.length > 12 || (!R.around && at > 14)) return;
    const real = by.get(suit + roRankAt(at));
    if (real && !c.includes(real)) grow(at + 1, [...c, real], j);
    const last = c.at(-1);
    if (j < jokers.length && !(last && isJoker(last))) grow(at + 1, [...c, jokers[j]], j + 1);
  };
  for (let at = 1; at < 14; at++) grow(at, [], 0);
  return out;
}

/**
 * Die beste Aufteilung der Hand in Figuren, eine Karte bleibt immer übrig. `use` sagt, was zählt. Exakt, solange
 * SEARCH_MAX reicht. Nur mit Klopfen werden Hände so groß, dass danach bloß noch eine gute gefunden wird.
 */
function best(hand: readonly Card[], R: RoRules, use: 'v' | 'hand'): { sum: number; melds: Meld[] } {
  type Best = { sum: number; melds: Meld[] };
  const memo = new Map<string, Best | null>();
  let seen = 0;
  const go = (rest: readonly Card[], spare: boolean): Best | null => {
    const first = rest.find((c) => !isJoker(c));
    if (!first) return spare || rest.length ? { sum: 0, melds: [] } : null;
    const key = `${rest.map(kind).join('')}${spare}`;
    const old = memo.get(key);
    if (old !== undefined) return old;
    // Mit jeder Figur, in der diese Karte steckt, dann ohne sie
    let top: Best | null = null;
    for (const c of ++seen > SEARCH_MAX ? [] : meldsWith(first, rest, R)) {
      const w = roWays(c, R).ways[0];
      if (!w) continue;
      const m: Meld = { c, v: w.v, hand: roHandPts(c) };
      const sub = go(
        rest.filter((x) => !c.includes(x)),
        spare,
      );
      if (sub && (!top || sub.sum + m[use] > top.sum)) top = { sum: sub.sum + m[use], melds: [m, ...sub.melds] };
    }
    const sub = go(
      rest.filter((c) => c !== first),
      true,
    );
    if (sub && (!top || sub.sum > top.sum)) top = sub;
    memo.set(key, top);
    return top;
  };
  const sorted = [...hand].sort((a, b) => (kind(a) < kind(b) ? -1 : kind(a) > kind(b) ? 1 : 0));
  return go(sorted, false) ?? { sum: 0, melds: [] };
}

const lay = (c: Card[]): RoAction => ({ type: 'rolay', cards: c });

/**
 * Die nächste Figur zum ersten Auslegen, nur wenn die Punkte mit ihr und allem danach auch zusammenkommen. Schritt für
 * Schritt wie in den nächsten Aufrufen, sonst nähme die KI bei einer großen Hand ewig zurück, was sie eben gelegt hat
 */
function opening(L: RoLage, me: string, R: RoRules): RoAction | null {
  const T = { ...L, figs: [...L.figs] };
  let one: RoAction | null = null;
  while (!roOpened(T, me, R)) {
    // `pure`: Joker dürfen erst mit, wenn die Punkte ohne sie reichen
    const m = best(R.pure ? T.hand.filter((c) => !isJoker(c)) : T.hand, R, 'v').melds[0];
    if (!m || roStep(T, me, R, { k: 'lay', f: 0, c: m.c })) return null;
    one ??= lay(m.c);
  }
  return one;
}

/** Den Joker, der wieder auf den Tisch muss, unterbringen: in einer Figur aus der Hand oder an einer auf dem Tisch */
function placeOwed(L: RoLage, R: RoRules): RoAction | null {
  const j = L.hand.find(isJoker)!;
  const m = best(L.hand, R, 'hand').melds.find((x) => x.c.some(isJoker));
  if (m) return lay(m.c);
  const f = L.hand.length > 1 && L.figs.find((x) => !('e' in roFit(x, [j], R)));
  return f ? { type: 'roadd', f: f.id, cards: [j] } : null;
}

/** Eine echte Karte gegen einen Joker, der danach wieder einen Platz findet */
function swap(L: RoLage, me: string, R: RoRules): RoAction | null {
  for (const f of L.figs)
    for (const c of L.hand) {
      if (typeof roSwapAt(f, c) !== 'number') continue;
      const op: RoOp = { k: 'swap', f: f.id, c };
      const next = { ...L, figs: [...L.figs] };
      if (!roStep(next, me, R, op) && placeOwed(next, R)) return { type: 'roswap', f: f.id, card: c };
    }
  return null;
}

/** Was nach dem Auslegen noch auf den Tisch kann, Joker zuletzt */
function more(L: RoLage, me: string, R: RoRules): RoAction | null {
  const m = best(L.hand, R, 'hand').melds[0];
  if (m) return lay(m.c);
  if (L.hand.length < 2) return null;
  const add = (cs: Card[]): RoAction | null => {
    for (const c of cs) {
      const f = L.figs.find((x) => !('e' in roFit(x, [c], R)));
      if (f) return { type: 'roadd', f: f.id, cards: [c] };
    }
    return null;
  };
  return add(L.hand.filter((c) => !isJoker(c))) ?? swap(L, me, R) ?? add(L.hand.filter(isJoker));
}

/** Wie gut eine lose Karte zu den anderen passt: Nachbarn in der Farbe und gleiche Werte */
function hope(c: Card, hand: readonly Card[]): number {
  const at = (x: Card): number[] => {
    const i = 'A 2 3 4 5 6 7 8 9 10 B D K'.split(' ').indexOf(rankOf(x)) + 1;
    return i === 1 ? [1, 14] : [i];
  };
  return hand.reduce((s, x) => {
    if (isJoker(x) || kind(x) === kind(c)) return s;
    if (rankOf(x) === rankOf(c)) return s + 5;
    if (suitOf(x) !== suitOf(c)) return s;
    const d = Math.min(...at(x).flatMap((a) => at(c).map((b) => Math.abs(a - b))));
    return s + (d === 1 ? 5 : d === 2 ? 3 : 0);
  }, 0);
}

/** Ablegen: teure Karten, die in keiner Figur stecken. Vor dem ersten Auslegen zählt auch, was noch werden kann */
function drop(L: RoLage, me: string, R: RoRules, drops: Card[], sloppy: boolean, rng?: Rng): RoAction {
  if (sloppy) return { type: 'rodrop', card: drops[Math.floor(botRand(rng) * drops.length)] };
  const open = L.open.includes(me);
  const kept = best(L.hand, R, open ? 'hand' : 'v').melds.flatMap((m) => m.c);
  const val = (c: Card): number =>
    (kept.includes(c) ? -100 : 0) + roPts(c) - (isJoker(c) ? 0 : hope(c, L.hand)) * (open ? 0.5 : 1);
  return { type: 'rodrop', card: drops.reduce((a, c) => (val(c) > val(a) ? c : a)) };
}

/** Lohnt sich diese offene Karte? Nur wenn sie eine Figur macht, die mehr bringt als sich selbst, plus `cost` */
function wants(c: Card, L: RoLage, me: string, R: RoRules, cost: number): boolean {
  if (isJoker(c)) return true;
  const plus = [...L.hand, c];
  if (best(plus, R, 'hand').sum > best(L.hand, R, 'hand').sum + roPts(c) + cost) return true;
  return !L.open.includes(me) && best(plus, R, 'v').sum >= roNeed(R) && best(L.hand, R, 'v').sum < roNeed(R);
}

function decide(v: View, rng: Rng | undefined, lvl: BotLevel): RoAction | null {
  const S = roOf(v);
  const hand = S?.P[v.me];
  if (!S || v.phase !== 'play' || !Array.isArray(hand)) return null;
  const R = roRules(v);
  const L: RoLage = { hand, figs: S.figs, pts: S.pts, owe: S.owe, open: S.open };
  const slip = botRand(rng) < BOT_CFG[lvl].mistake;
  const top = S.pile.at(-1);
  if (v.players[v.turn]?.id !== v.me) {
    // Klopfen kostet eine Strafkarte, im Schnitt gut 7 Punkte
    if (!top || roWhyNot(v, v.me, { type: 'roknock', card: top })) return null;
    return !slip && wants(top, L, v.me, R, 8) ? { type: 'roknock', card: top } : null;
  }
  if (!S.drew) {
    const pile = !!top && !slip && !roWhyNot(v, v.me, { type: 'rodraw', from: 'pile' }) && wants(top, L, v.me, R, 0);
    return { type: 'rodraw', from: pile ? 'pile' : 'deck' };
  }
  if (L.owe > 0) return placeOwed(L, R) ?? { type: 'roback' };
  const neu = L.figs.some((f) => f.neu);
  if (roOpened(L, v.me, R)) {
    const a = slip ? null : more(L, v.me, R);
    if (a) return a;
  } else if (neu || !slip) {
    const a = opening(L, v.me, R);
    if (a) return a;
    if (neu) return { type: 'roback' };
  }
  return drop(L, v.me, R, roDrops(hand, S.drew), slip && !!BOT_CFG[lvl].sloppy, rng);
}

export const botRomme = (v: View, rng?: Rng, lvl: BotLevel = 'normal'): Action | null =>
  decide(v, rng, lvl) as unknown as Action | null;
