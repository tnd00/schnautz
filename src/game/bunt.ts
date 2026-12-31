/*
 * Bunt: Spiellogik ohne DOM, Netz und KI. Lädt nach, das Stück src/ui/bunt/index.ts trägt `buLogic` ein. Vertrag und
 * Typen stehen in bunt-typen.ts, die Karten in bunt-karten.ts. R1 bis R21 meinen den Plan vom 29.12.2026 im Swift-Repo,
 * H1 bis H40 die Härtefälle dazu in docs/spiele dort.
 *
 * Was man vor dem Ändern wissen muss:
 *   `buFits` sagt für Kern, Ansicht, KI und Oberfläche, ob eine Karte jetzt geht, und nennt sonst den Grund.
 *   `take` ist der einzige Weg, auf dem eine Hand wächst. Danach sind Ruf und Frist dieser Person weg.
 *   `settle` läuft nach jeder Aktion, auch nach einer Strafe: Die kann den Stapel leeren, während jemand anderes am Zug
 *   ist. Wer dann weder legen noch ziehen kann, ist von selbst fertig, sonst stünde der Tisch (H24).
 *   `t` zählt bei jedem neuen Zug, nie bei Wunsch, Tausch, Ruf oder Strafe.
 *
 * auto(): Ersatzzug für Uhr und Offline. Beendet den Zug und legt nie etwas (R14), außer um Coins (`buMust`).
 * pts (Abbruch): weniger Punkte der fertigen Runden, dann weniger Karten. Geht auch auf einer Ansicht.
 */
import { BU_COLORS, buCards, buKind, buRest } from './bunt-karten';
import type { BuAction, BuColor, BuRules, BuState, BuView } from './bunt-typen';
import { rnd, shuffle } from './cards';
import { BU_FORGOT, BU_HAND, buTurns, DEFAULT_RULES, MAX_SEATS, MIN_SEATS } from './constants';
import { buCoins } from './evening';
import { reignOf, setReign } from './games';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj, type Reject, type RejectArgs, type RejectCode } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, Card, LogEntry, Phase, Rng, State, Table } from './types';

/** So viele Karten der Ablage sind zu sehen */
const PILE_SHOW = 3;
/** Handkarten in der Spielshow (R17) */
const SHOW_HAND = 5;

/**
 * R20, nur um Coins: Wer legen kann, muss legen, und die gezogene Karte liegt sofort, wenn sie passt. Eine offene
 * Ziehpflicht darf man weiter nehmen. Die Uhr spielt genauso. Vorläufig (a0, 29.12.2026), hier lässt es sich abschalten
 */
const COINS_MUST = true;
export const buMust = (t: Pick<Table, 'rules'>): boolean => COINS_MUST && !!t.rules.stake;

/** Um Coins gelten feste Regeln, auch wenn ein Gastgeber andere in seinen Stand schreibt (wie raRules) */
export const buRules = (t: Pick<Table, 'rules'>): BuRules =>
  t.rules.stake ? buCoins(t.rules.bu) : (t.rules.bu ?? DEFAULT_RULES.bu);
/** Wie `rj`, aber nur mit den Gründen dieses Spiels */
const no = (e: Extract<RejectCode, `bu.${string}`>, a?: RejectArgs): Reject => rj(e, a);

/** Notbremse: nach so vielen Zügen aller zusammen wird die Runde gezählt (R13) */
export const buMoves = (people: number, R: BuRules): number => people * buTurns(people, R.draw);

/** Punkte einer Hand (R10) */
export const buHandPts = (h: readonly Card[]): number => h.reduce((s, c) => s + buKind(c).pts, 0);

type Lage = BuState | BuView;
const size = (x: readonly Card[] | number): number => (typeof x === 'number' ? x : x.length);

/** Lässt sich eine Karte ziehen, notfalls nach dem Mischen der Ablage? */
export const buCanDraw = (S: Lage): boolean => size(S.deck) > 0 || ('piles' in S ? S.piles : S.pile.length) > 1;

/** Warum diese Karte der Person am Zug gerade nicht geht, `null` heißt, sie passt */
export function buFits(S: Lage, R: BuRules, c: Card): Reject | null {
  if (S.pick) return no('bu.pickColor');
  if (S.seat) return no('bu.pickSeat');
  const top = S.pile.at(-1)!;
  const [a, b] = [buKind(c), buKind(top)];
  if (S.pen) {
    if (!R.stack && !R.wild) return no('bu.penOff');
    // Auf +2 geht jede Ziehkarte, auf +4 nur +4 (User, 30.12.2026)
    return a.pen && a.pen >= b.pen ? null : no(b.pen === 4 ? 'bu.penFour' : 'bu.penOnly');
  }
  if (S.drew && S.drew !== c) return no('bu.drawnOnly');
  if (!a.f) return null;
  if (S.wish) return a.f === S.wish ? null : no('bu.wish', { f: S.wish });
  // Ohne Farbe vorn bleibt die Zahl oder das Zeichen übrig
  return a.f === b.f || a.k.slice(2) === b.k.slice(2) ? null : no('bu.noMatch', { top });
}

/** Karten, die jetzt gehen */
export const buPlayable = (S: Lage, R: BuRules, hand: readonly Card[]): Card[] => hand.filter((c) => !buFits(S, R, c));

/** Bliebe nach einer Karte, die jetzt geht, durch „Alles weg“ genau eine übrig? */
export const buToOne = (S: Lage, R: BuRules, hand: readonly Card[]): boolean =>
  hand.some((c) => buKind(c).art === 'alles' && buRest(hand, c).length === 1 && !buFits(S, R, c));

/** Die Farbe, von der man am meisten hält, bei Gleichstand die erste. Schwarze Karten zählen nicht (R5) */
export function buBestColor(hand: readonly Card[]): BuColor {
  const n = (f: BuColor): number => hand.filter((c) => buKind(c).f === f).length;
  return BU_COLORS.reduce((a, b) => (n(b) > n(a) ? b : a));
}

/** Wer mitspielt, in der Reihenfolge am Tisch */
const ids = (t: Table, S: Lage): string[] => t.players.map((p) => p.id).filter((id) => id in S.sum);

/** Die Person `by` Plätze nach `pid`, in der Richtung, in die gerade gespielt wird */
export function buAfter(t: Table, S: Lage, pid: string, by = 1): string {
  const all = ids(t, S);
  const i = all.indexOf(pid) + (S.rev ? -by : by);
  return all[((i % all.length) + all.length) % all.length];
}

/** Wer die wenigsten Karten hat, bei Gleichstand die erste Person nach `pid` in Spielrichtung (R15) */
export function buFewest(t: Table, S: Lage, pid: string): string {
  const others = ids(t, S)
    .slice(1)
    .map((_, i) => buAfter(t, S, pid, i + 1));
  return others.reduce((a, b) => (size(S.P[b]) < size(S.P[a]) ? b : a));
}

/** Ab so wenigen Karten bei jemand anderem wird es eng */
const CLOSE = 2;

/** Welche von diesen Karten eine gute KI jetzt legt. So wählt um Coins auch die Uhr (R20) */
export function buChoose(t: Table, S: Lage, pid: string, can: readonly Card[]): Card {
  const hand = S.P[pid] as readonly Card[];
  const next = size(S.P[buAfter(t, S, pid)]);
  const least = size(S.P[buFewest(t, S, pid)]);
  const worth = (c: Card): number => {
    const a = buKind(c);
    const rest = buRest(hand, c);
    // Eine schwarze Karte wartet, bis es eng wird, sie passt fast immer. Sonst hohe Karten zuerst
    let w = !a.f && least > CLOSE && hand.length > 2 ? -10 : a.pts;
    // Lieber eine Farbe, von der noch mehr da ist
    w += 2 * rest.filter((x) => a.f && buKind(x).f === a.f).length;
    // „Alles weg“ lohnt sich mit jeder Karte, die mitgeht. Allein hält sie die nächste Person nicht auf
    if (a.art === 'alles') w += 12 * (hand.length - 1 - rest.length);
    else if (next <= CLOSE && a.art !== 'zahl') w += 25;
    // Tauschen lohnt sich, wenn danach weniger auf der Hand ist. Die letzte Karte tauscht nie
    if (buRules(t).swap && rest.length && a.art === 'zahl') {
      if (a.pts === 7) w += 8 * (rest.length - least);
      if (a.pts === 0) w += 8 * (rest.length - size(S.P[buAfter(t, S, pid, -1)]));
    }
    return w;
  };
  return can.reduce((a, b) => (worth(b) > worth(a) ? b : a));
}

/**
 * Warum diese Aktion gerade nicht geht, `null` heißt, sie ginge. Geht auch auf der eigenen Ansicht, mit demselben
 * Ergebnis wie beim Gastgeber.
 */
export function buWhyNot(t: Table, pid: string, action: Action): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  const S = t.bu;
  const hand = S?.P[pid];
  if (!S || !Array.isArray(hand)) return rj('any.unknown');
  const a = action as BuAction;
  if (a.type === 'bulate') return pid === t.host && buOpen(S, buRules(t)).includes(a.p) ? null : rj('any.hostOnly');
  if (a.type === 'bucatch') {
    if (a.p === pid || !S.eins?.includes(a.p)) return no('bu.noCatch');
    return S.late.includes(a.p) ? null : no('bu.called', { p: a.p });
  }
  const now = t.players[t.turn]?.id;
  if (a.type === 'buruf') {
    if (S.ruf.includes(pid)) return no('bu.done');
    if (now === pid && S.seat) return no('bu.pickSeat');
    // Vor dem Legen mit zwei Karten oder wenn „Alles weg“ genau eine übrig ließe, beim Farbwunsch schon mit einer,
    // danach in der Frist
    const early = now === pid && (hand.length === 2 || (hand.length === 1 && S.pick) || buToOne(S, buRules(t), hand));
    if (early || S.late.includes(pid)) return null;
    return no(now === pid || hand.length === 2 ? 'bu.early' : 'bu.late');
  }
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  switch (a.type) {
    case 'buplay':
      return !S.pick && !S.seat && !hand.includes(a.card) ? rj('any.cardGone') : buFits(S, buRules(t), a.card);
    case 'buwish':
      if (!S.pick) return no('bu.noWish');
      return BU_COLORS.includes(a.f) ? null : rj('any.unknown');
    case 'buswap':
      if (!S.seat) return no('bu.noSwap');
      return a.p !== pid && Object.hasOwn(S.sum, a.p) ? null : rj('any.unknown');
    case 'budraw':
      if (S.pick) return no('bu.pickColor');
      if (S.seat) return no('bu.pickSeat');
      // Die Ziehpflicht nimmt man immer an, auch wenn es nichts mehr zu ziehen gibt
      if (S.pen) return null;
      if (S.drew) return no('bu.drawn');
      if (buMust(t) && buPlayable(S, buRules(t), hand).length) return no('bu.mustPlay');
      return buCanDraw(S) ? null : no('bu.empty');
    case 'bukeep':
      return S.drew ? null : no('bu.noKeep');
    default:
      return rj('any.unknown');
  }
}

/** Plätze, bei denen die Zeit beim Gastgeber läuft */
export const buOpen = (S: Lage, R: BuRules): string[] => (R.catch ? [...(S.neu ?? []), ...(S.eins ?? [])] : S.late);

/** Die Startkarte aus dem Stapel nehmen: die oberste Zahl, der Rest behält seine Reihenfolge (R2) */
export function buStart(deck: Card[]): Card {
  const top = deck.filter((c) => buKind(c).art === 'zahl').at(-1)!;
  return deck.splice(deck.indexOf(top), 1)[0];
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.bunt) return rj('seat.tooMany', { max: MAX_SEATS.bunt, g: 'bunt' });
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
  addLog(st, { k: 'game', g: st.games, game: 'bunt' });
  const all = keep.map((p) => p.id);
  const S: BuState = {
    deck: [],
    pile: [],
    P: {},
    r: 0,
    t: 0,
    n: 0,
    stuck: 0,
    start: '',
    pen: 0,
    ruf: [],
    late: [],
    sum: Object.fromEntries(all.map((id) => [id, 0])),
  };
  st.bu = S;
  deal(st, S, all[Math.floor(rnd(rng) * all.length)], rng);
  return null;
}

/** Alles, was nur bis zum nächsten Zug oder bis zum Ende der Runde gilt */
function clear(S: BuState): void {
  delete S.pick;
  delete S.seat;
  delete S.drew;
}

function deal(st: State, S: BuState, start: string, rng?: Rng): void {
  const wild = buRules(st).wild;
  const deck = shuffle(buCards(wild), rng);
  const each = st.evening?.show?.next === 'bunt' ? SHOW_HAND : BU_HAND;
  // Mit „Wild“ hat jede Person mindestens eine „Alles weg“, die übrigen Karten sind Zufall
  const sure = wild ? deck.filter((c) => buKind(c).art === 'alles').slice(0, Object.keys(S.sum).length) : [];
  for (const c of sure) deck.splice(deck.indexOf(c), 1);
  S.P = Object.fromEntries(
    Object.keys(S.sum).map((id, i) => [id, [...sure.slice(i, i + 1), ...deck.splice(wild ? 1 - each : -each)]]),
  );
  S.pile = [buStart(deck)];
  clear(S);
  Object.assign(S, { deck, n: 0, stuck: 0, pen: 0, ruf: [], late: [], neu: [], eins: [], start });
  delete S.rev;
  delete S.wish;
  delete S.sat;
  delete S.res;
  S.r++;
  S.t++;
  st.phase = 'play';
  st.turn = pIdx(st, start);
  addLog(st, { k: 'budeal', r: S.r, start, top: S.pile[0] });
}

function nextRound(st: State, rng?: Rng): void {
  const S = st.bu;
  if (!S || st.phase !== 'end') return;
  st.players.forEach((p) => (p.ready = false));
  const all = ids(st, S);
  deal(st, S, all[(all.indexOf(S.start) + 1) % all.length], rng);
}

/** Ruf und Frist dieser Leute sind weg: Die Hand ist gewachsen oder eine andere */
function calm(S: BuState, who: readonly string[]): void {
  S.ruf = S.ruf.filter((id) => !who.includes(id));
  S.late = S.late.filter((id) => !who.includes(id));
  S.neu = S.neu?.filter((id) => !who.includes(id));
  S.eins = S.eins?.filter((id) => !who.includes(id));
}

/** Bis zu `n` Karten auf die Hand. Ist der Stapel leer, wird zwischendurch gemischt. Ergibt, wie viele es waren */
function take(st: State, S: BuState, pid: string, n: number, rng?: Rng): number {
  let got = 0;
  for (; got < n && buCanDraw(S); got++) {
    if (!S.deck.length) {
      S.deck = shuffle(S.pile.splice(0, S.pile.length - 1), rng);
      addLog(st, { k: 'bumix', cnt: S.deck.length });
    }
    S.P[pid].push(S.deck.pop()!);
  }
  if (got) {
    calm(S, [pid]);
    S.stuck = 0;
  }
  return got;
}

/** Vergessen: Die Frist ist damit vorbei, auch wenn es keine Karte mehr gibt. `by` hat es gemerkt */
function forgot(st: State, S: BuState, pid: string, rng?: Rng, by?: string): void {
  calm(S, [pid]);
  addLog(st, { k: 'buforgot', p: pid, cnt: take(st, S, pid, BU_FORGOT, rng), ...(by ? { by } : {}) });
}

/** Die Zeit von `pid` ist um: Strafe, oder mit „Erwischen“ erst der Knopf für die anderen und dann gar nichts mehr */
function lapse(st: State, S: BuState, pid: string, rng?: Rng): void {
  if (!buRules(st).catch) return forgot(st, S, pid, rng);
  const first = S.neu?.includes(pid);
  S.neu = S.neu?.filter((id) => id !== pid);
  if (first) S.eins = [...(S.eins ?? []), pid];
  else {
    S.eins = S.eins?.filter((id) => id !== pid);
    S.late = S.late.filter((id) => id !== pid);
  }
}

/** `pid` zieht die ganze Ziehpflicht */
function pay(st: State, S: BuState, pid: string, rng?: Rng): void {
  const cnt = take(st, S, pid, S.pen, rng);
  S.pen = 0;
  addLog(st, { k: 'budraw', p: pid, cnt, must: true });
}

/** Zug vorbei, `to` ist dran */
function turn(st: State, S: BuState, to: string): void {
  clear(S);
  // Ein Ruf für „Alles weg“ verfällt mit dem Zug, auch wenn niemand etwas gelegt hat
  S.ruf = S.ruf.filter((id) => S.P[id].length <= 2);
  S.t++;
  S.n++;
  st.turn = pIdx(st, to);
  if (S.n >= buMoves(ids(st, S).length, buRules(st))) stop(st, S, 'brake');
}

/** Die Frist beginnt mit der vorletzten Karte, bei Farbwahl und +4 nach dem Wunsch (R8) */
function open(st: State, S: BuState, pid: string): void {
  if (S.P[pid].length !== 1) return;
  if (!S.ruf.includes(pid)) S.late.push(pid);
  if (buRules(st).catch) S.neu = [...(S.neu ?? []), pid];
}

function move(st: State, pid: string, _pi: number, action: Action, rng?: Rng): ActResult {
  const S = st.bu;
  const why = buWhyNot(st, pid, action);
  if (why || !S) return why ?? rj('any.unknown');
  const a = action as BuAction;
  if (a.type === 'buruf') {
    S.ruf.push(pid);
    S.late = S.late.filter((id) => id !== pid);
    addLog(st, { k: 'buruf', p: pid });
    return null;
  }
  if (a.type === 'bulate') lapse(st, S, a.p, rng);
  else if (a.type === 'bucatch') forgot(st, S, a.p, rng, pid);
  else {
    // Bis die nächste Person etwas getan hat, steht am Platz „setzt aus“
    delete S.sat;
    step(st, S, pid, a, rng);
  }
  settle(st, S);
  return null;
}

function step(st: State, S: BuState, pid: string, a: BuAction, rng?: Rng): void {
  switch (a.type) {
    case 'buplay':
      return play(st, S, pid, a.card, rng);
    case 'buwish':
      return wish(st, S, pid, a.f);
    case 'buswap':
      return swap(st, S, pid, a.p);
    case 'budraw':
      if (!S.pen) return draw(st, S, pid, rng);
      pay(st, S, pid, rng);
      return turn(st, S, buAfter(st, S, pid));
    case 'bukeep':
      return turn(st, S, buAfter(st, S, pid));
  }
}

/** Eine Karte vom Stapel, mit `draw` so lange, bis eine passt (R16). Passt sie, darf man sie legen, um Coins liegt sie */
function draw(st: State, S: BuState, pid: string, rng?: Rng, timeUp = false): void {
  const R = buRules(st);
  const hand = S.P[pid];
  let cnt = 0;
  do cnt += take(st, S, pid, 1, rng);
  while (R.draw && buFits(S, R, hand.at(-1)!) && buCanDraw(S));
  addLog(st, { k: 'budraw', p: pid, cnt });
  const c = hand.at(-1)!;
  if (buFits(S, R, c)) turn(st, S, buAfter(st, S, pid));
  else if (buMust(st)) play(st, S, pid, c, rng, timeUp);
  else S.drew = c;
}

function wish(st: State, S: BuState, pid: string, f: BuColor, timeUp = false): void {
  S.wish = f;
  addLog(st, { k: 'buwish', p: pid, f, ...(timeUp ? { auto: true as const } : {}) });
  open(st, S, pid);
  turn(st, S, buAfter(st, S, pid));
}

/** Nach einer 7: Hände tauschen (R15) */
function swap(st: State, S: BuState, pid: string, to: string, timeUp = false): void {
  [S.P[pid], S.P[to]] = [S.P[to], S.P[pid]];
  calm(S, [pid, to]);
  addLog(st, { k: 'buswap', p: pid, to, ...(timeUp ? { auto: true as const } : {}) });
  turn(st, S, buAfter(st, S, pid));
}

/** Nach einer 0: Alle geben ihre Hand in Spielrichtung weiter (R15) */
function give(st: State, S: BuState, pid: string): void {
  const all = ids(st, S);
  S.P = Object.fromEntries(all.map((id) => [buAfter(st, S, id), S.P[id]]));
  calm(S, all);
  addLog(st, { k: 'bugive', p: pid });
}

function play(st: State, S: BuState, pid: string, c: Card, rng?: Rng, timeUp = false): void {
  const R = buRules(st);
  const { art, pen, pts } = buKind(c);
  const two = ids(st, S).length === 2;
  const rest = buRest(S.P[pid], c);
  const off = S.P[pid].filter((x) => x !== c && !rest.includes(x));
  S.P[pid] = rest;
  // Was mitgeht, liegt ohne Wirkung unter „Alles weg“
  S.pile.push(...off, c);
  // Wer für „Alles weg“ gerufen und dann etwas anderes gelegt hat, muss später noch einmal rufen
  if (rest.length > 1) calm(S, [pid]);
  S.stuck = 0;
  clear(S);
  delete S.wish;
  const empty = !S.P[pid].length;
  // Mit offener Frist ist die letzte Karte keine: Erst kommt die Strafe, dann wirkt sie wie jede andere (R8)
  const last = empty && !S.late.includes(pid);
  S.pen += pen;
  const turns = art === 'dreh' && !two && !last;
  if (turns && S.rev) delete S.rev;
  else if (turns) S.rev = true;
  addLog(st, {
    k: 'buplay',
    p: pid,
    c,
    ...(off.length ? { off: off.length } : {}),
    ...(pen ? { pen: S.pen } : {}),
    ...(turns ? { rev: true as const } : {}),
    ...(last ? { last: true as const } : {}),
    ...(timeUp ? { auto: true as const } : {}),
  });
  if (last) {
    // R9: Die nächste Person zieht noch, stapeln kann sie nicht mehr
    if (S.pen) pay(st, S, buAfter(st, S, pid), rng);
    addLog(st, { k: 'buout', p: pid, ...(pen === 4 ? { four: true as const } : {}) });
    return endRound(st, S, pid);
  }
  if (empty) forgot(st, S, pid, rng);
  if (art === 'wahl') {
    S.pick = true;
    return;
  }
  // Bei einer Zahl sind die Punkte ihr Wert
  if (R.swap && art === 'zahl' && pts === 7) {
    S.seat = true;
    if (two) swap(st, S, pid, buAfter(st, S, pid));
    return;
  }
  if (R.swap && art === 'zahl' && pts === 0) give(st, S, pid);
  else open(st, S, pid);
  if (art === 'aus') {
    const p = buAfter(st, S, pid);
    addLog(st, { k: 'busit', p });
    S.sat = p;
    return turn(st, S, buAfter(st, S, pid, 2));
  }
  turn(st, S, art === 'dreh' && two ? pid : buAfter(st, S, pid));
}

/** Wer am Zug ist und gar nichts tun kann, ist fertig. Geht das einmal herum, wird gezählt (R12) */
function settle(st: State, S: BuState): void {
  while (st.phase === 'play') {
    const id = st.players[st.turn].id;
    if (S.pick || S.seat || S.pen || S.drew || buCanDraw(S)) return;
    if (buPlayable(S, buRules(st), S.P[id]).length) return;
    pass(st, S, id);
  }
}

function pass(st: State, S: BuState, pid: string): void {
  addLog(st, { k: 'bupass', p: pid });
  if (++S.stuck >= ids(st, S).length) stop(st, S, 'stuck');
  else turn(st, S, buAfter(st, S, pid));
}

function stop(st: State, S: BuState, how: 'brake' | 'stuck'): void {
  addLog(st, { k: 'bustop', how });
  endRound(st, S, null);
}

function endRound(st: State, S: BuState, by: string | null): void {
  const pts = Object.fromEntries(Object.entries(S.P).map(([id, h]) => [id, buHandPts(h)]));
  for (const id of Object.keys(pts)) S.sum[id] += pts[id];
  S.res = { by, pts };
  addLog(st, { k: 'buscore', r: S.r, ...(by ? { by } : {}), pts, sum: { ...S.sum } });
  // Offene Fristen, Ziehpflicht und Wunsch enden mit der Runde (R13, H15)
  clear(S);
  delete S.wish;
  delete S.sat;
  Object.assign(S, { pen: 0, ruf: [], late: [], neu: [], eins: [] });
  st.turn = -1;
  st.players.forEach((p) => (p.ready = false));
  if (S.r < buRules(st).rounds) st.phase = 'end';
  else buEnd(st, S);
}

function buEnd(st: State, S: BuState): void {
  st.phase = 'over';
  // R10, R11: Bei einer einzigen Runde trennt gleiche Punkte die Zahl der Karten, bei mehreren zählt nur die Summe
  const one = buRules(st).rounds === 1;
  const key = (id: string): number => 1000 * S.sum[id] + (one ? S.P[id].length : 0);
  const seats = ids(st, S);
  const all = seats.map(key);
  const with_ = (n: number): string[] => seats.filter((id) => key(id) === n);
  const best = with_(Math.min(...all));
  // Haben alle gleich viel, ist niemand vorn und niemand hinten
  const last = best.length === seats.length ? [] : with_(Math.max(...all));
  const winner = best.length === 1 ? best[0] : null;
  const loser = last.length === 1 ? last[0] : null;
  const old = reignOf(st, 'bunt')?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.sum)) continue;
    p.place = 1 + all.filter((n) => n < key(p.id)).length;
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'bunt', winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, 'bunt', winner, loser ? [loser] : []);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, 'bunt');
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  addLog(st, {
    k: 'buend',
    ...(loser ? { p: loser } : {}),
    ...(winner ? { w: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = st.bu;
  if (!S || st.phase !== 'play' || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  delete S.sat;
  const free = !S.pick && !S.seat && !S.pen && !S.drew;
  const can = free && buMust(st) ? buPlayable(S, buRules(st), S.P[pid]) : [];
  if (can.length) play(st, S, pid, buChoose(st, S, pid, can), rng, true);
  else if (free && buCanDraw(S)) draw(st, S, pid, rng, true);
  // Legen ginge vielleicht noch, aber nicht von selbst: Der Zug verfällt
  else if (free) pass(st, S, pid);
  else if (S.seat) swap(st, S, pid, buFewest(st, S, pid), true);
  else if (S.pen && !S.pick) {
    pay(st, S, pid, rng);
    turn(st, S, buAfter(st, S, pid));
  }
  // Offen ist jetzt höchstens noch der Wunsch oder die gezogene Karte, die bleibt auf der Hand
  if (S.pick) wish(st, S, pid, buBestColor(S.P[pid]), true);
  else if (S.drew) turn(st, S, buAfter(st, S, pid));
  settle(st, S);
  return null;
}

/** Was Platz `pid` sehen darf, die gezogene Karte nur, wer sie hält. `S` ist schon eine Kopie (viewFor) */
/** `log` sagt, wie viele Karten unter „Alles weg“ mitgingen. Alle haben sie gesehen, der Tisch lässt sie fliegen */
export function buView(S: BuState, pid: string, phase: Phase, log: readonly LogEntry[] = []): BuView {
  const { deck, pile, P, drew, ...rest } = S;
  const all = phase === 'end' || phase === 'over';
  const e = log.filter((x) => x.k === 'buplay').at(-1);
  const off = e?.k === 'buplay' && e.c === pile.at(-1) ? (e.off ?? 0) : 0;
  return {
    ...rest,
    ...(drew ? { drew: P[pid]?.includes(drew) ? drew : (true as const) } : {}),
    deck: deck.length,
    pile: pile.slice(-Math.max(PILE_SHOW, off + 1)),
    piles: pile.length,
    P: Object.fromEntries(Object.entries(P).map(([p, h]) => [p, all || p === pid ? h : h.length])),
  };
}

export const buLogic: GameLogic = {
  begin,
  nextRound,
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && t.bu && t.players[t.turn] ? [t.players[t.turn].id] : []),
  live: (t) => t.players.filter((p) => p.id in (t.bu?.sum ?? {})),
  view: (st, pid) => (st.bu ? { bu: buView(st.bu, pid, st.phase, st.log) } : {}),
  pts: (t, pid) => {
    const S = t.bu;
    if (!S || !(pid in S.sum)) return 0;
    // Am Rundenende stecken die Karten schon in den Punkten
    return -(1000 * S.sum[pid] + (t.phase === 'end' ? 0 : size(S.P[pid])));
  },
};
