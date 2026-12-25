/* Schnautz (Schwimmen, 31) mit 32 Karten. */
import { newDeck, rankOf, rnd, shuffle, suitOf } from './cards';
import { MIN_SEATS, RANK_VAL, SUITS } from './constants';
import { phaseReject, rj, type Reject } from './reject';
import { activeList, addLog, countGame, nextActive, pIdx, prevActive, startSeats, statsOf } from './state';
import type {
  ActResult,
  Card,
  HandValue,
  LifeChange,
  Player,
  Rng,
  Rules,
  SchnautzReason,
  State,
  Suit,
  Table,
} from './types';
import { offerRematch, settleDuel } from './rematch';
import { setReign, szResult } from './games';

/** Wert einer Hand: Summe der stärksten Farbe, drei Gleiche 30,5, drei Asse (Feuer) 33. */
export function handValue(cards: readonly Card[] | number | undefined, rules?: Pick<Rules, 'feuer'>): HandValue {
  if (!Array.isArray(cards) || cards.length !== 3) return { v: 0, kind: 'none', suit: null };
  const r0 = rankOf(cards[0]);
  if (cards.every((c) => rankOf(c) === r0)) {
    if (r0 === 'A' && rules?.feuer) return { v: 33, kind: 'feuer', suit: null };
    return { v: 30.5, kind: 'drei', suit: null };
  }
  let best = 0;
  let suit: Suit | null = null;
  SUITS.forEach((s) => {
    const sum = cards.filter((c) => suitOf(c) === s).reduce((acc, c) => acc + RANK_VAL[rankOf(c)], 0);
    if (sum > best) {
      best = sum;
      suit = s;
    }
  });
  return { v: best, kind: best === 31 ? 'schnautz' : 'normal', suit };
}

/** Züge am Schnautz-Tisch */
export type SzMove = 'keep' | 'take' | 'swap' | 'swapAll' | 'pass' | 'knock';

/**
 * Warum dieser Zug gerade nicht geht, mit demselben Code und denselben Argumenten wie `schnautzMove` in
 * src/game/actions.ts, in derselben Reihenfolge geprüft. `null` heißt: Der Zug ginge. Ohne DOM und auch auf der View.
 */
export function szWhyNot(t: Table, pid: string, move: SzMove): Reject | null {
  const pi = pIdx(t, pid);
  if (pi < 0) return rj('any.notSeated');
  if (move === 'keep' || move === 'take') {
    if (t.phase !== 'choose') return phaseReject(t) ?? rj('sz.chosen');
    return pi === t.dealer ? null : rj('sz.dealerOnly', { p: t.players[t.dealer]?.id ?? '' });
  }
  if (t.phase !== 'play') return phaseReject(t) ?? rj('any.unknown');
  if (pi !== t.turn) {
    const now = t.players[t.turn]?.id;
    return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  }
  if (move !== 'knock') return null;
  if (t.knocker) return rj('sz.knocked', { p: t.knocker });
  if (!t.rules.knockFirst && t.turns < activeList(t).length) return rj('sz.knockEarly');
  return null;
}

export function startGame(st: State, rng?: Rng, keepOffline = false): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  st.players = keep;
  st.players.forEach((p) => {
    p.lives = st.rules.lives;
    p.out = false;
    p.ready = false;
    delete p.outRound;
    delete p.szLost;
    delete p.sz31;
    delete p.szFire;
  });
  st.games++;
  st.round = 0;
  st.winner = null;
  st.result = null;
  st.dealer = Math.floor(rnd(rng) * st.players.length);
  addLog(st, { k: 'game', g: st.games });
  startRound(st, rng, true);
  return null;
}

/** Wer zuletzt verloren hat, fängt an. Ist er inzwischen raus, fängt der Nächste nach ihm an. */
function loserSeat(st: State): number {
  const i = pIdx(st, st.loser);
  if (i < 0) return -1;
  return st.players[i].out ? nextActive(st, i) : i;
}

export function startRound(st: State, rng: Rng | undefined, first: boolean): void {
  st.round++;
  const start = loserSeat(st);
  // Gegeben wird vom Platz davor, damit der letzte Verlierer den ersten Zug hat
  if (start >= 0) st.dealer = prevActive(st, start);
  else if (!first || st.players[st.dealer].out) st.dealer = nextActive(st, st.dealer);
  st.deck = newDeck(rng);
  st.discard = [];
  st.hands = {};
  st.middle = [];
  st.spare = null;
  st.knocker = null;
  st.afterKnock = 0;
  st.passes = 0;
  st.turns = 0;
  st.last = null;
  st.result = null;
  st.players.forEach((p) => {
    p.ready = false;
  });
  activeList(st).forEach((p) => {
    st.hands[p.id] = st.deck.splice(0, 3);
  });
  const starter = st.players[nextActive(st, st.dealer)] as Player | undefined;
  addLog(st, { k: 'round', r: st.round, p: st.players[st.dealer].id, start: starter?.id });
  if (st.rules.dealerChoice) {
    st.spare = st.deck.splice(0, 3);
    st.phase = 'choose';
    st.turn = st.dealer;
  } else {
    st.middle = st.deck.splice(0, 3);
    st.phase = 'play';
    st.turn = nextActive(st, st.dealer);
    checkInstant(st);
  }
}

/** Beendet die Runde sofort, wenn jemand schon beim Austeilen Feuer oder 31 hat. */
export function checkInstant(st: State): boolean {
  let feuer: string | null = null;
  let s31: string | null = null;
  activeList(st).forEach((p) => {
    const hv = handValue(st.hands[p.id], st.rules);
    if (hv.kind === 'feuer' && !feuer) feuer = p.id;
    else if (hv.v === 31 && !s31) s31 = p.id;
  });
  if (feuer) {
    finishRound(st, 'feuer', feuer);
    return true;
  }
  if (s31) {
    finishRound(st, 'schnautz', s31);
    return true;
  }
  return false;
}

/** Alle haben geschoben: Die Mitte wird abgelegt und drei neue Karten kommen. */
export function renewMiddle(st: State, rng?: Rng): void {
  const oldMid = st.middle.slice();
  st.discard.push(...st.middle);
  st.middle = [];
  if (st.deck.length < 3) st.deck.push(...shuffle(st.discard.splice(0), rng));
  st.middle = st.deck.splice(0, 3);
  st.passes = 0;
  addLog(st, { k: 'renew' });
  st.last = { k: 'renew', n: st.n, old: oldMid };
}

export function endTurn(st: State, pid: string): ActResult {
  st.turns++;
  const hv = handValue(st.hands[pid], st.rules);
  if (hv.kind === 'feuer') {
    finishRound(st, 'feuer', pid);
    return null;
  }
  if (hv.v === 31) {
    finishRound(st, 'schnautz', pid);
    return null;
  }
  if (st.knocker && pid !== st.knocker) {
    st.afterKnock--;
    if (st.afterKnock <= 0) {
      finishRound(st, 'knock', st.knocker);
      return null;
    }
  }
  st.turn = nextActive(st, st.turn);
  return null;
}

export function finishRound(st: State, reason: SchnautzReason, by: string | null): void {
  const active = activeList(st);
  const vals: Record<string, HandValue> = {};
  active.forEach((p) => {
    vals[p.id] = handValue(st.hands[p.id], st.rules);
  });
  let losers: string[];
  if (reason === 'feuer') {
    losers = active.filter((p) => vals[p.id].kind !== 'feuer').map((p) => p.id);
  } else {
    const min = Math.min(...active.map((p) => vals[p.id].v));
    losers = active.filter((p) => vals[p.id].v === min).map((p) => p.id);
    if (losers.length === active.length) losers = [];
  }
  const changes: Record<string, LifeChange> = {};
  losers.forEach((id) => {
    const p = st.players[pIdx(st, id)];
    const n = reason !== 'feuer' && st.rules.knockDouble && id === st.knocker ? 2 : 1;
    // Gezählt werden nur echte Leben, der Untergang selbst kostet keins
    let lost = 0;
    for (let i = 0; i < n && !p.out; i++) {
      if (p.lives > 0) {
        p.lives--;
        lost++;
      } else p.out = true;
    }
    p.szLost = (p.szLost ?? 0) + lost;
    if (p.out) p.outRound = st.round;
    changes[id] = { n, to: p.out ? 'out' : p.lives === 0 ? 'swim' : 'life' };
    const ps = statsOf(p, 'schnautz');
    // Bestenliste: echte Leben plus der Untergang, auch wenn der Klopfer doppelt zahlen müsste
    ps.coasters = (ps.coasters ?? 0) + lost + (p.out ? 1 : 0);
  });
  // Die nächste Runde fängt an, wer verloren hat. Bei mehreren der Erste nach dem Geber, der noch mitspielt
  const n = st.players.length;
  const ord = (id: string) => (pIdx(st, id) - st.dealer - 1 + n * 2) % n;
  const order = losers.slice().sort((a, b) => ord(a) - ord(b));
  st.loser = order.find((id) => !st.players[pIdx(st, id)].out) ?? order[0] ?? null;
  // Beim Austeilen können es mehrere sein, dann zählt es für alle
  active.forEach((p) => {
    if (vals[p.id].kind !== reason) return;
    const ps = statsOf(p, 'schnautz');
    ps.hot = (ps.hot ?? 0) + 1;
    if (reason === 'feuer') p.szFire = (p.szFire ?? 0) + 1;
    else p.sz31 = (p.sz31 ?? 0) + 1;
  });
  const hands: Record<string, Card[]> = {};
  active.forEach((p) => {
    hands[p.id] = st.hands[p.id].slice();
  });
  st.result = { reason, by, knocker: st.knocker, hands, vals, losers, changes, round: st.round };
  const names = Object.fromEntries(st.players.map((p) => [p.id, p.name]));
  addLog(st, { k: 'result', reason, by, changes, tie: losers.length === 0, names });
  st.turn = -1;
  st.players.forEach((p) => {
    p.ready = false;
  });
  const alive = activeList(st);
  if (alive.length <= 1) {
    declareWinner(st, alive[0] ?? null);
  } else st.phase = 'end';
}

/**
 * Schnautz ist vorbei: Wer übrig bleibt, gewinnt die Partie. Feste Reihenfolge wie `shEnd`: countGame, setReign,
 * `szend` (Sieger und wer zuletzt unterging), settleDuel mit `rematchend`, offerRematch.
 */
export function declareWinner(st: State, winner: { id: string; wins: number } | null): void {
  st.phase = 'over';
  st.turn = -1;
  st.winner = winner ? winner.id : null;
  if (winner) winner.wins = (winner.wins || 0) + 1;
  // W33: Letzte sind, wer als Erster alle Leben verlor, bei mehreren in derselben Runde alle
  const outs = st.players.filter((p) => p.out && p.outRound != null);
  const first = Math.min(...outs.map((p) => p.outRound ?? Infinity));
  countGame(
    st,
    'schnautz',
    st.winner,
    outs.filter((p) => p.outRound === first).map((p) => p.id),
  );
  st.players.forEach((p) => {
    p.ready = false;
  });
  setReign(st, 'schnautz', st.winner);
  const down = st.players.filter((p) => p.out && p.outRound === st.round).map((p) => p.id);
  addLog(st, st.winner ? { k: 'szend', p: st.winner, down } : { k: 'szend', down });
  settleDuel(st);
  // Revanche fordern darf, wer in der letzten Runde rausgeflogen ist
  const res = szResult(st.result);
  offerRematch(st, res ? Object.keys(res.changes).filter((id) => res.changes[id].to === 'out') : []);
}
