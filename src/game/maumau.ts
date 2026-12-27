/*
 * Mau-Mau: Spiellogik ohne DOM, Netz und KI. Lädt nach wie Rommé, das Stück src/ui/maumau/index.ts trägt `mmLogic` ein.
 * Vertrag und Typen stehen in maumau-typen.ts, die Nummern (R, O, MM) meinen docs/plans/2026-12-27-mau-mau.md im
 * Swift-Repo.
 *
 * Was man vor dem Ändern wissen muss:
 *   `mmFits` sagt für Kern, Ansicht, KI und Oberfläche, ob eine Karte jetzt geht, und nennt sonst den Grund.
 *   `take` ist der einzige Weg auf eine Hand. Wächst sie, sind Ruf und Frist weg (O3, O4).
 *   `settle` läuft nach jeder Aktion, auch nach einer Strafe: Die kann den Stapel leeren, während jemand anderes am Zug
 *   ist. Wer dann weder legen noch ziehen kann, ist von selbst fertig, sonst stünde der Tisch.
 *   Vergessen ist „Mau“ nur, solange die eigene Frist offen ist (MM1, MM2).
 *   `t` zählt bei jedem neuen Zug und nach dem Ass, nie beim Farbwunsch, Ziehen, Rufen oder bei einer Strafe (MM5).
 *
 * auto(): Ersatzzug für Uhr und Offline. Legt nie etwas und beendet den Zug (R12).
 * pts (Abbruch): weniger Punkte der fertigen Runden, dann weniger Karten (MM4). Geht auch auf einer Ansicht.
 */
import { DECK2, newDeck, rankOf, rnd, shuffle, suitOf } from './cards';
import { DEFAULT_RULES, MAX_SEATS, MIN_SEATS, SUITS } from './constants';
import { reignOf, setReign } from './games';
import type { GameLogic } from './lazy-games';
import type { MmAction, MmCode, MmRules, MmState, MmView } from './maumau-typen';
import { phaseReject, rj, type Reject, type RejectArgs } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, Card, Phase, Rng, State, Suit, Table } from './types';

export const MM_HAND = 5;
/** So lange darf man nach der vorletzten Karte noch „Mau“ rufen. Gemessen wird in src/net/mau.ts */
export const MAU_MS = 4000;
/** Strafkarten für ein vergessenes „Mau“ */
export const MM_FORGOT = 2;
/** Ab so vielen Leuten zwei Blätter */
const TWO_DECKS = 5;
/** So viele Karten der Ablage sind zu sehen */
const PILE_SHOW = 3;

export const mmRules = (t: Pick<Table, 'rules'>): MmRules => t.rules.mm ?? DEFAULT_RULES.mm;
/** Wie `rj`, aber nur mit den Gründen dieses Spiels */
const no = (e: MmCode, a?: RejectArgs): Reject => rj(e, a);

/** Notbremse: so viele Züge je Person, dann wird gezählt (R11) */
export const mmBrake = (people: number): number => (people === 2 ? 45 : 30);

/** Punkte einer Karte auf der Hand (R9) */
export function mmPts(c: Card): number {
  const r = rankOf(c);
  return r === 'B' ? 20 : r === 'A' ? 11 : Number(r) || 10;
}
export const mmHandPts = (h: readonly Card[]): number => h.reduce((s, c) => s + mmPts(c), 0);

const special = (c: Card): boolean => ['7', '8', 'B'].includes(rankOf(c));

type Lage = MmState | MmView;
const size = (x: readonly Card[] | number): number => (typeof x === 'number' ? x : x.length);

/** Lässt sich eine Karte ziehen, notfalls nach dem Mischen der Ablage? */
export const mmCanDraw = (S: Lage): boolean => size(S.deck) > 0 || ('piles' in S ? S.piles : S.pile.length) > 1;

/** Warum diese Karte der Person am Zug gerade nicht geht, `null` heißt, sie passt */
export function mmFits(S: Lage, R: MmRules, hand: readonly Card[], c: Card): Reject | null {
  if (S.pick) return no('mm.pickSuit');
  const top = S.pile.at(-1)!;
  const r = rankOf(c);
  if (S.pen) {
    if (!R.stack) return no('mm.sevenOff');
    if (r !== '7') return no(r === 'B' ? 'mm.sevenJack' : 'mm.sevenOnly');
  } else if (S.skip) {
    if (r !== '8') return no('mm.eightOnly');
  } else if (S.drew && S.drew !== c) return no('mm.drawnOnly');
  else if (r === 'B') {
    if (rankOf(top) === 'B' && !R.jack) return no('mm.jackJack');
  } else if (S.wish) {
    if (suitOf(c) !== S.wish) return no('mm.wish', { s: S.wish });
  } else if (suitOf(c) !== suitOf(top) && r !== rankOf(top)) return no('mm.noMatch', { top });
  return R.noend && hand.length === 1 && special(c) ? no('mm.lastSpecial') : null;
}

/** Karten, die jetzt gehen */
export const mmPlayable = (S: Lage, R: MmRules, hand: readonly Card[]): Card[] =>
  hand.filter((c) => !mmFits(S, R, hand, c));

/** Die Farbe, von der man am meisten hält, bei Gleichstand die erste nach Kreuz, Pik, Herz, Karo (B9) */
export function mmBestSuit(hand: readonly Card[]): Suit {
  const n = (s: Suit): number => hand.filter((c) => suitOf(c) === s).length;
  return SUITS.reduce((a, b) => (n(b) > n(a) ? b : a));
}

/**
 * Warum diese Aktion gerade nicht geht, `null` heißt, sie ginge. Geht auch auf der eigenen Ansicht, mit demselben
 * Ergebnis wie beim Gastgeber.
 */
export function mmWhyNot(t: Table, pid: string, action: Action): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  const S = t.mm;
  const hand = S?.P[pid];
  if (!S || !Array.isArray(hand)) return rj('any.unknown');
  const a = action as MmAction;
  if (a.type === 'mmlate') {
    return pid === t.host && S.late.includes(a.p) ? null : rj('any.hostOnly');
  }
  const now = t.players[t.turn]?.id;
  if (a.type === 'mmmau') {
    if (S.mau.includes(pid)) return no('mm.mauDone');
    // Vor dem Legen mit zwei Karten, beim Farbwunsch schon mit einer, danach in der Frist
    const early = now === pid && (hand.length === 2 || (hand.length === 1 && S.pick));
    if (early || S.late.includes(pid)) return null;
    return no(now === pid || hand.length === 2 ? 'mm.mauEarly' : 'mm.mauLate');
  }
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  switch (a.type) {
    case 'mmplay':
      return !S.pick && !hand.includes(a.card) ? rj('any.cardGone') : mmFits(S, mmRules(t), hand, a.card);
    case 'mmwish':
      if (!S.pick) return no('mm.noWish');
      return SUITS.includes(a.s) ? null : rj('any.unknown');
    case 'mmdraw':
      if (S.pick) return no('mm.pickSuit');
      // Die Ziehpflicht nimmt man immer an, auch wenn es nichts mehr zu ziehen gibt (S5)
      if (S.pen) return null;
      if (S.skip) return no('mm.eightOnly');
      if (S.drew) return no('mm.drawn');
      return mmCanDraw(S) ? null : no('mm.empty');
    case 'mmkeep':
      return S.drew ? null : rj('any.unknown');
    case 'mmsit':
      return S.skip ? null : rj('any.unknown');
    default:
      return rj('any.unknown');
  }
}

/** Alle Karten: 32, ab fünf Leuten zwei Blätter */
export function mmDeck(people: number, rng?: Rng): Card[] {
  const one = newDeck(rng);
  return people < TWO_DECKS ? one : shuffle([...one, ...one.map((c) => c + DECK2)], rng);
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.maumau) return rj('seat.tooMany', { max: MAX_SEATS.maumau, g: 'maumau' });
  st.players = keep;
  st.players.forEach((p) => {
    p.out = false;
    p.ready = false;
    p.place = 0;
  });
  st.games++;
  st.round = 0;
  st.winner = null;
  st.result = null;
  st.last = null;
  addLog(st, { k: 'game', g: st.games, game: 'maumau' });
  const ids = keep.map((p) => p.id);
  const S: MmState = {
    deck: [],
    pile: [],
    P: {},
    r: 0,
    t: 0,
    n: 0,
    stuck: 0,
    start: '',
    pen: 0,
    mau: [],
    late: [],
    sum: Object.fromEntries(ids.map((id) => [id, 0])),
  };
  st.mm = S;
  deal(st, S, ids[Math.floor(rnd(rng) * ids.length)], rng);
  return null;
}

/** Alles, was nur bis zum nächsten Zug oder bis zum Ende der Runde gilt */
function clear(S: MmState): void {
  delete S.skip;
  delete S.pick;
  delete S.more;
  delete S.drew;
}

function deal(st: State, S: MmState, start: string, rng?: Rng): void {
  const R = mmRules(st);
  const deck = mmDeck(ids(st, S).length, rng);
  S.P = Object.fromEntries(Object.keys(S.sum).map((id) => [id, deck.splice(-MM_HAND)]));
  const wirkt = (c: Card): boolean => special(c) || (R.nine && rankOf(c) === '9') || (R.ace && rankOf(c) === 'A');
  // O2: suchen statt zurückstecken. Gibt es keine gewöhnliche Karte, liegt die oberste ohne Wirkung
  const top = deck.filter((c) => !wirkt(c)).at(-1) ?? deck.at(-1)!;
  S.pile = deck.splice(deck.indexOf(top), 1);
  clear(S);
  Object.assign(S, { deck, n: 0, stuck: 0, pen: 0, mau: [], late: [], start });
  delete S.rev;
  delete S.wish;
  delete S.sat;
  delete S.res;
  S.r++;
  S.t++;
  st.phase = 'play';
  st.turn = pIdx(st, start);
  addLog(st, { k: 'mmdeal', r: S.r, start, top: S.pile[0] });
}

function nextRound(st: State, rng?: Rng): void {
  const S = st.mm;
  if (!S || st.phase !== 'end') return;
  st.players.forEach((p) => (p.ready = false));
  const all = ids(st, S);
  deal(st, S, all[(all.indexOf(S.start) + 1) % all.length], rng);
}

/** Wer mitspielt, in der Reihenfolge am Tisch */
const ids = (st: State, S: MmState): string[] => st.players.map((p) => p.id).filter((id) => id in S.sum);

/** Die Person `by` Plätze nach `pid`, in der Richtung, in die gerade gespielt wird */
function after(st: State, S: MmState, pid: string, by = 1): string {
  const all = ids(st, S);
  const i = all.indexOf(pid) + (S.rev ? -by : by);
  return all[((i % all.length) + all.length) % all.length];
}

/** Bis zu `n` Karten auf die Hand. Ist der Stapel leer, wird zwischendurch gemischt. Ergibt, wie viele es waren */
function take(st: State, S: MmState, pid: string, n: number, rng?: Rng): number {
  let got = 0;
  for (; got < n && mmCanDraw(S); got++) {
    if (!S.deck.length) {
      S.deck = shuffle(S.pile.splice(0, S.pile.length - 1), rng);
      addLog(st, { k: 'mmmix', cnt: S.deck.length });
    }
    S.P[pid].push(S.deck.pop()!);
  }
  if (got) {
    S.mau = S.mau.filter((id) => id !== pid);
    S.late = S.late.filter((id) => id !== pid);
    S.stuck = 0;
  }
  return got;
}

/** Vergessen: Die Frist ist damit vorbei, auch wenn es keine Karte mehr gibt (S7) */
function forgot(st: State, S: MmState, pid: string, rng?: Rng): void {
  S.late = S.late.filter((id) => id !== pid);
  addLog(st, { k: 'mmforgot', p: pid, cnt: take(st, S, pid, MM_FORGOT, rng) });
}

/** Zug vorbei, `to` ist dran */
function turn(st: State, S: MmState, to: string): void {
  clear(S);
  S.t++;
  S.n++;
  st.turn = pIdx(st, to);
  if (S.n >= mmBrake(ids(st, S).length) * ids(st, S).length) stop(st, S, 'brake');
}

/** Die Frist beginnt mit der vorletzten Karte, beim Buben nach dem Wunsch (O5) */
function open(S: MmState, pid: string): void {
  if (S.P[pid].length === 1 && !S.mau.includes(pid)) S.late.push(pid);
}

function move(st: State, pid: string, _pi: number, action: Action, rng?: Rng): ActResult {
  const S = st.mm;
  const why = mmWhyNot(st, pid, action);
  if (why || !S) return why ?? rj('any.unknown');
  const a = action as MmAction;
  if (a.type === 'mmmau') {
    S.mau.push(pid);
    S.late = S.late.filter((id) => id !== pid);
    addLog(st, { k: 'mmmau', p: pid });
    return null;
  }
  if (a.type === 'mmlate') forgot(st, S, a.p, rng);
  else {
    // Bis die nächste Person etwas getan hat, steht am Platz „setzt aus“
    delete S.sat;
    step(st, S, pid, a, rng);
  }
  settle(st, S);
  return null;
}

function step(st: State, S: MmState, pid: string, a: MmAction, rng?: Rng): void {
  switch (a.type) {
    case 'mmplay':
      play(st, S, pid, a.card, rng);
      return;
    case 'mmwish':
      wish(st, S, pid, a.s);
      return;
    case 'mmdraw': {
      if (S.pen) {
        const cnt = take(st, S, pid, S.pen, rng);
        S.pen = 0;
        addLog(st, { k: 'mmdraw', p: pid, cnt, must: true });
        turn(st, S, after(st, S, pid));
      } else drawOne(st, S, pid, rng);
      return;
    }
    case 'mmkeep':
      turn(st, S, after(st, S, pid));
      return;
    case 'mmsit':
      addLog(st, { k: 'mmsit', p: pid });
      S.sat = pid;
      turn(st, S, after(st, S, pid));
      return;
  }
}

/** Eine Karte vom Stapel. Passt sie, darf man sie legen, sonst ist der Zug vorbei */
function drawOne(st: State, S: MmState, pid: string, rng?: Rng): void {
  const R = mmRules(st);
  take(st, S, pid, 1, rng);
  addLog(st, { k: 'mmdraw', p: pid, cnt: 1 });
  const c = S.P[pid].at(-1)!;
  if (!R.noplay && !mmFits(S, R, S.P[pid], c)) S.drew = c;
  else turn(st, S, after(st, S, pid));
}

function wish(st: State, S: MmState, pid: string, s: Suit, timeUp = false): void {
  S.wish = s;
  addLog(st, { k: 'mmwish', p: pid, s, ...(timeUp ? { auto: true as const } : {}) });
  open(S, pid);
  turn(st, S, after(st, S, pid));
}

function play(st: State, S: MmState, pid: string, c: Card, rng?: Rng): void {
  const R = mmRules(st);
  const r = rankOf(c);
  const people = ids(st, S).length;
  S.P[pid] = S.P[pid].filter((x) => x !== c);
  S.pile.push(c);
  S.stuck = 0;
  clear(S);
  delete S.wish;
  const late = S.late.includes(pid);
  // Das Ass als letzte Karte zieht noch eine nach. Gibt es keine mehr, ist man doch fertig (O9)
  const goOn = late || (R.ace && r === 'A' && mmCanDraw(S));
  if (!S.P[pid].length && !goOn) {
    addLog(st, { k: 'mmplay', p: pid, c, last: true });
    addLog(st, { k: 'mmout', p: pid, ...(r === 'B' ? { jack: true as const } : {}) });
    return endRound(st, S, pid);
  }
  if (r === '7') S.pen += 2;
  const turns = R.nine && r === '9' && people > 2;
  if (turns && S.rev) delete S.rev;
  else if (turns) S.rev = true;
  addLog(st, {
    k: 'mmplay',
    p: pid,
    c,
    ...(r === '7' ? { pen: S.pen } : {}),
    ...(turns ? { rev: true as const } : {}),
  });
  // O1: Erst die Strafe, dann wirkt die Karte wie jede andere
  if (!S.P[pid].length && late) forgot(st, S, pid, rng);
  if (r === 'B') {
    S.pick = true;
    return;
  }
  open(S, pid);
  if (R.ace && r === 'A') {
    S.more = true;
    S.t++;
    if (!S.P[pid].length) drawOne(st, S, pid, rng);
    return;
  }
  if (r === '8' && !R.eight) {
    const p = after(st, S, pid);
    addLog(st, { k: 'mmsit', p });
    S.sat = p;
    return turn(st, S, after(st, S, pid, 2));
  }
  turn(st, S, after(st, S, pid));
  if (r === '8' && st.phase === 'play') S.skip = true;
}

/** Wer am Zug ist und gar nichts tun kann, ist fertig. Geht das einmal herum, wird gezählt (R10) */
function settle(st: State, S: MmState): void {
  while (st.phase === 'play') {
    const id = st.players[st.turn].id;
    if (S.pick || S.pen || S.skip || S.drew || mmCanDraw(S)) return;
    if (mmPlayable(S, mmRules(st), S.P[id]).length) return;
    pass(st, S, id);
  }
}

function pass(st: State, S: MmState, pid: string): void {
  addLog(st, { k: 'mmpass', p: pid });
  if (++S.stuck >= ids(st, S).length) stop(st, S, 'stuck');
  else turn(st, S, after(st, S, pid));
}

function stop(st: State, S: MmState, how: 'brake' | 'stuck'): void {
  addLog(st, { k: 'mmstop', how });
  endRound(st, S, null);
}

function endRound(st: State, S: MmState, by: string | null): void {
  const pts = Object.fromEntries(Object.entries(S.P).map(([id, h]) => [id, mmHandPts(h)]));
  for (const id of Object.keys(pts)) S.sum[id] += pts[id];
  S.res = { by, pts };
  addLog(st, { k: 'mmscore', r: S.r, ...(by ? { by } : {}), pts, sum: { ...S.sum } });
  // Offene Fristen, Ziehpflicht und Wunsch enden mit der Runde (MM7)
  clear(S);
  delete S.wish;
  delete S.sat;
  Object.assign(S, { pen: 0, mau: [], late: [] });
  st.turn = -1;
  st.players.forEach((p) => (p.ready = false));
  if (S.r < mmRules(st).rounds) st.phase = 'end';
  else mmEnd(st, S);
}

function mmEnd(st: State, S: MmState): void {
  st.phase = 'over';
  // R9: Bei einer einzigen Runde trennt gleiche Punkte die Zahl der Karten, bei mehreren zählt nur die Summe (E9)
  const one = mmRules(st).rounds === 1;
  const key = (id: string): number => 1000 * S.sum[id] + (one ? S.P[id].length : 0);
  const seats = ids(st, S);
  const all = seats.map(key);
  const with_ = (n: number): string[] => seats.filter((id) => key(id) === n);
  const best = with_(Math.min(...all));
  // Haben alle gleich viel, ist niemand vorn und niemand hinten
  const last = best.length === seats.length ? [] : with_(Math.max(...all));
  const winner = best.length === 1 ? best[0] : null;
  const loser = last.length === 1 ? last[0] : null;
  const old = reignOf(st, 'maumau')?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.sum)) continue;
    p.place = 1 + all.filter((n) => n < key(p.id)).length;
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'maumau', winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, 'maumau', winner, loser ? [loser] : []);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, 'maumau');
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  addLog(st, {
    k: 'mmend',
    ...(loser ? { p: loser } : {}),
    ...(winner ? { w: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = st.mm;
  if (!S || st.phase !== 'play' || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  const go = (type: 'mmdraw' | 'mmkeep' | 'mmsit'): ActResult => move(st, pid, 0, { type }, rng);
  if (S.pick) {
    delete S.sat;
    wish(st, S, pid, mmBestSuit(S.P[pid]), true);
    settle(st, S);
    return null;
  }
  if (S.pen) return go('mmdraw');
  if (S.skip) return go('mmsit');
  if (S.drew) return go('mmkeep');
  if (!mmCanDraw(S)) {
    // Legen ginge noch, aber nie von selbst: Der Zug verfällt
    delete S.sat;
    pass(st, S, pid);
    settle(st, S);
    return null;
  }
  const t = S.t;
  go('mmdraw');
  return S.drew && S.t === t ? go('mmkeep') : null;
}

/** Was Platz `pid` sehen darf, die gezogene Karte nur, wer sie hält. `S` ist schon eine Kopie (viewFor) */
export function mmView(S: MmState, pid: string, phase: Phase): MmView {
  const { deck, pile, P, drew, ...rest } = S;
  const all = phase === 'end' || phase === 'over';
  return {
    ...rest,
    ...(drew ? { drew: P[pid]?.includes(drew) ? drew : (true as const) } : {}),
    deck: deck.length,
    pile: pile.slice(-PILE_SHOW),
    piles: pile.length,
    P: Object.fromEntries(Object.entries(P).map(([p, h]) => [p, all || p === pid ? h : h.length])),
  };
}

export const mmLogic: GameLogic = {
  begin,
  nextRound,
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && t.mm && t.players[t.turn] ? [t.players[t.turn].id] : []),
  live: (t) => t.players.filter((p) => p.id in (t.mm?.sum ?? {})),
  resetRules: () => ({ mm: { ...DEFAULT_RULES.mm } }),
  view: (st, pid) => (st.mm ? { mm: mmView(st.mm, pid, st.phase) } : {}),
  pts: (t, pid) => {
    const S = t.mm;
    if (!S || !(pid in S.sum)) return 0;
    // Am Rundenende stecken die Karten schon in den Punkten
    return -(1000 * S.sum[pid] + (t.phase === 'end' ? 0 : size(S.P[pid])));
  },
};
