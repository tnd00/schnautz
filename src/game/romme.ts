/*
 * Rommé: Spiellogik ohne DOM, Netz und KI. Lädt nach wie Pasch und Schocken, das Stück src/ui/romme/index.ts trägt
 * `roLogic` ein.
 *
 * VERTRAG (Typen in romme-typen.ts: RoRules, RoFig, RoState, RoView, Aktionen ro*, Logeinträge ro*, Gründe ro.*)
 *
 * Zwei Decks und sechs Joker (110 Karten), je 13 auf die Hand, eine offen auf die Ablage. Wer am Ende die wenigsten
 * Punkte auf der Hand hat, gewinnt. Phasen: 'play', zwischen den Runden 'end' (Bereit), dann 'over'. Niemand scheidet
 * aus, wer geht, spielt als KI weiter.
 *
 * Geheim: Stapel, fremde Hände, der Grundstand des Zugs (`base`) und seine Schritte (`ops`) stehen in keiner Ansicht
 * (`roView`). Im Verlauf steht nie, was jemand vom Stapel zieht oder als Strafkarte bekommt. Nach der Runde liegen alle
 * Hände offen.
 *
 * Ein Zug: rodraw, dann beliebig viele Schritte (rolay, roadd, roswap), dann rodrop. Die Uhr gilt für den ganzen Zug
 * (`t`).
 *   Vorläufig: Bis zum Ablegen gilt nichts. `base` ist der Stand direkt nach dem Ziehen, `ops` sind die Schritte. roback
 *   streicht Schritte und spielt die übrigen von `base` neu ab, was dann nicht mehr geht, fällt mit weg. So ist jede
 *   Figur auf dem Tisch immer gültig, und Anlegen ohne eigene 30 Punkte kann nie übrig bleiben.
 *   Beim Ablegen geprüft: Die neuen eigenen Figuren reichen zum ersten Auslegen (außer man macht damit aus, Hand-Rommé)
 *   und für jeden getauschten Joker liegt wieder einer. Eine Karte bleibt immer auf der Hand, ausgemacht wird mit dem
 *   Ablegen.
 *   Erst rodrop zählt für Verlauf und Momente, die vorläufigen Einträge sind nur für Klang und Flug.
 *
 * Joker: in jeder Figur in der Unterzahl und nie nebeneinander, in einem Satz also höchstens einer. Er zählt wie die
 *   Karte, für die er steht. Ablegen darf man ihn nur als letzte Karte oder wenn man nichts anderes ablegen darf (`roDrops`).
 *   Die erste offene Karte einer Runde ist nie ein Joker.
 *
 * Ablage: Die eben genommene Karte geht nicht im selben Zug zurück, außer es ist die letzte. Ihr Zwilling aus dem
 *   anderen Deck darf weg.
 *
 * Klopfen (`klopfen`): Solange die Person am Zug nicht gezogen hat, meldet man sich für die oberste Karte der Ablage an
 *   (`knock`). Nimmt sie die Karte selbst, ist das Klopfen weg. Zieht sie vom Stapel, geht die Karte an die klopfende
 *   Person, dazu eine Strafkarte. Zuerst gewinnt, im selben Moment (KNOCK_TIE_MS), wer früher an der Reihe wäre.
 *
 * Stapel leer: Beim Ziehen wird die Ablage bis auf die oberste Karte neu gemischt, einmal je Runde. Wäre jemand dran und
 *   es gibt weder Stapel noch etwas zu mischen, endet die Runde. Wer dran ist, kann also immer vom Stapel ziehen.
 *
 * Rundenende: roout (falls jemand ausmacht), roscore. Partieende danach wie scEnd: Plätze, setReign, Zähler, roend,
 *   settleDuel, offerRematch. Gleiche Punkte teilen sich den Platz. Bei geteiltem ersten Platz bleibt die Krone, wo sie
 *   ist, bei geteiltem letzten trägt niemand den Titel.
 *
 * auto(): Ersatzzug für Uhr, Offline und abgelehnte KI-Züge: vom Stapel ziehen, die teuerste Karte ablegen. Was schon
 *   liegt und gilt, bleibt. Zurück geht nur, was sich beim Ablegen auch nicht halten ließe.
 * pts (Abbruch): weniger Punkte, dann weniger Karten. Geht auch auf einer Ansicht.
 */
import { CB_CLOCK } from './cabo';
import { rankOf, rnd, shDeck, shuffle, suitOf } from './cards';
import { MIN_SEATS, SUIT_ORD } from './constants';
import { reignOf, setReign } from './games';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj, type Reject, type RejectArgs, type RejectCode } from './reject';
import { offerRematch, settleDuel } from './rematch';
import type { RoAction, RoCode, RoFig, RoLog, RoOp, RoResult, RoRules, RoState, RoView } from './romme-typen';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, Card, GameKind, LogInput, Phase, Rank, Rng, Rules, State, Table } from './types';

/*
 * ANSCHLUSS: Bis types.ts, constants.ts und reject.ts Rommé kennen, stehen alle Umwege nur hier.
 * shortcut: Casts statt echter Typen, beim Einhängen durch st.ro, DEFAULT_RULES.ro, 'romme' und RejectCode ersetzen
 */
const GAME = 'romme' as string as GameKind;
export const RO_RULES: Readonly<RoRules> = {
  rounds: 1,
  first40: false,
  klopfen: false,
  late: false,
  around: false,
  pure: false,
};
export const RO_ROUNDS: readonly number[] = [1, 3, 5];
export const RO_SEATS = 6;
export const RO_HAND = 13;
export const RO_JOKERS = 6;
export const roRules = (t: Pick<Table, 'rules'>): RoRules => (t.rules as Rules & { ro?: RoRules }).ro ?? RO_RULES;
export const roOf = <T extends State | Table>(t: T): RoState | null => (t as { ro?: RoState | null }).ro ?? null;
const setRo = (st: State, S: RoState): void => void ((st as { ro?: RoState | null }).ro = S);
const no = (e: RoCode, a?: RejectArgs): Reject => rj(e as string as RejectCode, a);
const log = (st: State, e: RoLog): void => addLog(st, e as unknown as LogInput);

/** Vorläufige Einträge, davon bleiben höchstens SOFT_MAX im Verlauf. Hin- und Herlegen verdrängt sonst alles andere */
const SOFT: readonly string[] = ['rolay', 'roadd', 'roswap', 'roback'];
const SOFT_MAX = 12;
/** So nah beieinander gilt Klopfen als gleichzeitig */
const KNOCK_TIE_MS = 250;
/** Wann geklopft wurde, nur beim Gastgeber */
const KNOCK_AT = new WeakMap<RoState, number>();
/** So viele Karten der Ablage sind zu sehen */
const PILE_SHOW = 3;

export const isJoker = (c: Card): boolean => c[0] === 'X';

/** Werte ab der Stelle 1. Nach dem König (13) kommt an Stelle 14 wieder das Ass */
const SEQ: readonly Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];
export const roRankAt = (at: number): Rank => SEQ[(at - 1) % SEQ.length];
/** Augen einer Stelle in der Reihe: Das Ass zählt vor der 2 nur 1 */
const atPts = (at: number): number => (at === 1 ? 1 : rankPts(roRankAt(at)));
const rankPts = (r: Rank): number => (r === 'A' ? 11 : Math.min(10, SEQ.indexOf(r) + 1));

/** Punkte einer Karte auf der Hand */
export const roPts = (c: Card): number => (isJoker(c) ? 20 : rankPts(rankOf(c)));
export const roHandPts = (h: readonly Card[]): number => h.reduce((s, c) => s + roPts(c), 0);

/** So viele Punkte braucht das erste Auslegen */
export const roNeed = (R: Pick<RoRules, 'first40'>): number => (R.first40 ? 40 : 30);

/** Augen einer Figur, Joker zählen wie die ersetzte Karte */
export function roFigPts(f: Pick<RoFig, 'k' | 'c' | 'at'>): number {
  if (f.k === 'run') return f.c.reduce((s, _, i) => s + atPts(f.at! + i), 0);
  const real = f.c.find((c) => !isJoker(c));
  return real ? f.c.length * rankPts(rankOf(real)) : 0;
}

/** Eine Figur, die noch auf der Hand liegt, `v` sind ihre Augen */
export type RoWay = Pick<RoFig, 'k' | 'c' | 'at'> & { v: number };
type Ways = { ways: RoWay[]; why: Reject };

const way = (f: Pick<RoFig, 'k' | 'c' | 'at'>): RoWay => ({ ...f, v: roFigPts(f) });
const minority = (c: readonly Card[]): boolean => c.filter(isJoker).length * 2 < c.length;

/**
 * Alle Reihen aus `cards`, mit `f` um diese Reihe herum. Die beste zuerst, bei gleichen Augen die weiter unten. Die
 * Reihe `f` bleibt, wie sie liegt, neue Karten kommen nur an ihre Enden. Mit `only` zählt nur diese Stelle der ersten Karte.
 */
function runs(cards: readonly Card[], R: Pick<RoRules, 'around'>, f?: Pick<RoFig, 'c' | 'at'>, only?: number): Ways {
  const real = cards.filter((c) => !isJoker(c));
  const wild = cards.filter(isJoker);
  const all = [...real, ...(f?.c ?? []).filter((c) => !isJoker(c))];
  if (all.some((c) => suitOf(c) !== suitOf(all[0]))) return { ways: [], why: no(f ? 'ro.noFit' : 'ro.noMeld') };
  const len = cards.length + (f?.c.length ?? 0);
  const ways: RoWay[] = [];
  let pair = false;
  let few = false;
  const starts = f
    ? Array.from({ length: cards.length + 1 }, (_, lo) => f.at! - lo)
    : Array.from({ length: SEQ.length }, (_, i) => i + 1).filter((s) => only === undefined || s === only);
  for (const s of len > SEQ.length ? [] : starts) {
    if (s < 1 && !R.around) continue;
    const at = s < 1 ? s + SEQ.length : s;
    // Das Ass nach dem König liegt an Stelle 14, dahinter kommt ohne `around` nichts
    if (!R.around && at + len - 1 > SEQ.length + 1) continue;
    const lo = f ? f.at! - s : 0;
    const left = [...real];
    const jok = [...wild];
    const c = Array.from({ length: len }, (_, i): Card | undefined => {
      if (f && i >= lo && i < lo + f.c.length) return f.c[i - lo];
      const j = left.findIndex((x) => rankOf(x) === roRankAt(at + i));
      return j < 0 ? jok.shift() : left.splice(j, 1)[0];
    }).filter((x) => x !== undefined);
    if (left.length || c.length < len) continue;
    if (!minority(c)) few = true;
    else if (c.some((x, i) => i > 0 && isJoker(x) && isJoker(c[i - 1]))) pair = true;
    else ways.push(way({ k: 'run', c, at }));
  }
  ways.sort((a, b) => b.v - a.v);
  const mid = (): boolean => !f && !R.around && runs(cards, { around: true }, f, only).ways.length > 0;
  const why = few ? 'ro.jokers' : pair ? 'ro.jokerPair' : mid() ? 'ro.aceMid' : f ? 'ro.noFit' : 'ro.noMeld';
  return { ways, why: no(why) };
}

/**
 * Welche Figuren diese Karten zusammen ergeben, die mit den meisten Augen zuerst. Mehrere gibt es nur mit Joker am Rand
 * (5, 6 und Joker), mit `at` nur diese eine. Ohne Ergebnis sagt `why`, woran es liegt.
 */
export function roWays(cards: readonly Card[], R: Pick<RoRules, 'around'>, at?: number): Ways {
  const none = (e: RoCode): Ways => ({ ways: [], why: no(e) });
  if (cards.length < 3) return none('ro.tooShort');
  if (!minority(cards)) return none('ro.jokers');
  const real = cards.filter((c) => !isJoker(c));
  if (real.some((c) => rankOf(c) !== rankOf(real[0]))) return runs(cards, R, undefined, at);
  if (cards.length > 4) return none('ro.setFull');
  if (new Set(real.map(suitOf)).size < real.length) return none('ro.sameSuit');
  return { ways: [way({ k: 'set', c: setSort(cards) })], why: no('ro.noMeld') };
}

/** Satz: Farben in fester Reihenfolge, der Joker hinten */
const setSort = (c: readonly Card[]): Card[] => {
  const key = (x: Card): number => (isJoker(x) ? 9 : SUIT_ORD[suitOf(x)]);
  return [...c].sort((a, b) => key(a) - key(b));
};

/** Wie Figur `f` mit diesen Karten aussähe, mit `lo` zuerst am unteren Ende */
export function roFit(f: RoFig, cards: readonly Card[], R: Pick<RoRules, 'around'>, lo = false): RoWay | Reject {
  if (!cards.length) return rj('any.pickCard');
  if (f.k === 'run') {
    const { ways, why } = runs(cards, R, f);
    // Unten angelegt heißt: Die alte erste Karte ist nicht mehr die erste
    return (lo && ways.find((w) => w.c[0] !== f.c[0])) || (ways[0] ?? why);
  }
  if (f.c.length + cards.length > 4) return no('ro.setFull');
  const all = [...f.c, ...cards];
  const real = all.filter((c) => !isJoker(c));
  if (real.some((c) => rankOf(c) !== rankOf(real[0]))) return no('ro.noFit');
  if (new Set(real.map(suitOf)).size < real.length) return no('ro.sameSuit');
  return minority(all) ? way({ k: 'set', c: setSort(all) }) : no('ro.jokers');
}

/** An welcher Stelle der Figur ein Joker liegt, den `card` ersetzt, oder warum das nicht geht */
export function roSwapAt(f: RoFig, card: Card): number | Reject {
  const real = f.c.filter((c) => !isJoker(c));
  if (isJoker(card) || real.length === f.c.length) return no('ro.jokerCard');
  if (f.k === 'run') {
    const i = f.c.findIndex((c, k) => isJoker(c) && rankOf(card) === roRankAt(f.at! + k));
    return i >= 0 && suitOf(card) === suitOf(real[0]) ? i : no('ro.jokerCard');
  }
  if (rankOf(card) !== rankOf(real[0]) || real.some((c) => suitOf(c) === suitOf(card))) return no('ro.jokerCard');
  return f.c.length === 4 ? f.c.findIndex(isJoker) : no('ro.jokerSet');
}

/** Was sich in einem Zug ändert. Auch die Oberfläche und die KI rechnen damit, auf einer Kopie aus ihrer Ansicht */
export type RoLage = Pick<RoState, 'figs' | 'pts' | 'owe' | 'open'> & { hand: Card[] };

/** Ist die Figur in diesem Zug entstanden? */
export const roNew = (f: RoFig): boolean => f.neu?.length === f.c.length;
export const roOpened = (L: Pick<RoState, 'open' | 'pts'>, me: string, R: RoRules): boolean =>
  L.open.includes(me) || L.pts >= roNeed(R);

/** Einen Schritt prüfen und ausführen. Abgelehnt ändert er nichts */
export function roStep(L: RoLage, me: string, R: RoRules, op: RoOp): Reject | null {
  const cards = op.k === 'swap' ? [op.c] : op.c;
  if (!cards.length) return rj('any.pickCard');
  if (new Set(cards).size < cards.length || cards.some((c) => !L.hand.includes(c))) return rj('any.cardGone');
  const take = (): void => {
    L.hand = L.hand.filter((c) => !cards.includes(c));
    L.owe -= cards.filter(isJoker).length;
    L.pts = L.figs.filter(roNew).reduce((s, f) => s + roFigPts(f), 0);
  };
  const pure = R.pure && cards.some(isJoker) && !roOpened(L, me, R);
  if (op.k === 'lay') {
    const { ways, why } = roWays(cards, R, op.at);
    if (!ways.length) return why;
    if (pure) return no('ro.pure');
    if (cards.length >= L.hand.length) return no('ro.keepOne');
    const { k, c, at } = ways[0];
    L.figs.push({ id: op.f, by: me, k, c, ...(at ? { at } : {}), neu: [...c] });
    take();
    return null;
  }
  const i = L.figs.findIndex((f) => f.id === op.f);
  const f = L.figs[i];
  if (!f) return rj('any.noDrop');
  // An die eigene neue Figur darf man vorher schon, sie zählt erst mit allen Karten zusammen
  if (!roOpened(L, me, R) && !roNew(f)) return no('ro.addLate');
  if (op.k === 'swap') {
    const at = roSwapAt(f, op.c);
    if (typeof at !== 'number') return at;
    const j = f.c[at];
    const c = f.c.map((x, k) => (k === at ? op.c : x));
    L.figs[i] = { ...f, c: f.k === 'set' ? setSort(c) : c, neu: [...(f.neu ?? []).filter((x) => x !== j), op.c] };
    take();
    L.hand.push(j);
    L.owe++;
    return null;
  }
  const to = roFit(f, cards, R, op.lo);
  if ('e' in to) return to;
  if (pure) return no('ro.pure');
  if (cards.length >= L.hand.length) return no('ro.keepOne');
  L.figs[i] = { ...f, c: to.c, ...(to.at ? { at: to.at } : {}), neu: [...(f.neu ?? []), ...cards] };
  take();
  return null;
}

const strs = (x: unknown): Card[] => (Array.isArray(x) && x.every((c) => typeof c === 'string') ? (x as Card[]) : []);

/** Aktion als Schritt, null bei allen anderen. Eine neue Figur bekommt die nächste Nummer */
function opOf(S: Pick<RoState, 'fid'>, a: RoAction): RoOp | null {
  if (a.type === 'rolay')
    return { k: 'lay', f: S.fid + 1, c: strs(a.cards), ...(Number.isInteger(a.at) ? { at: a.at } : {}) };
  if (a.type === 'roadd')
    return { k: 'add', f: a.f, c: strs(a.cards), ...(a.lo === true ? { lo: true as const } : {}) };
  return a.type === 'roswap' ? { k: 'swap', f: a.f, c: String(a.card) } : null;
}

/** Karten, die man gerade ablegen dürfte, wenn sonst nichts dagegen spricht */
export function roDrops(hand: readonly Card[], drew: RoState['drew']): Card[] {
  if (hand.length === 1) return [...hand];
  const real = hand.filter((c) => !isJoker(c));
  const free = real.filter((c) => c !== drew?.c);
  return free.length ? free : hand.filter(isJoker);
}

/**
 * Warum diese Aktion gerade nicht geht, `null` heißt, sie ginge. Geht auch auf der eigenen Ansicht, mit demselben
 * Ergebnis wie beim Gastgeber.
 */
export function roWhyNot(t: Table, pid: string, action: Action | RoAction): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  // In der Ansicht sind Stapel und fremde Hände Zahlen, gebraucht wird davon nur die eigene Hand
  const S = roOf(t) as unknown as (Omit<RoState, 'P'> & Pick<RoView, 'P'>) | null;
  const hand = S?.P[pid];
  if (!S || !Array.isArray(hand)) return rj('any.unknown');
  const a = action as RoAction;
  const R = roRules(t);
  const now = t.players[t.turn]?.id;
  const locked = R.late && !S.open.includes(pid);
  if (a.type === 'roknock') {
    if (!R.klopfen) return no('ro.knockOff');
    if (now === pid) return no('ro.knockTurn');
    if (S.drew || S.knock || !S.pile.length || S.pile.at(-1) !== a.card) return no('ro.knockLate');
    if (S.top === pid) return no('ro.knockOwn');
    return locked ? no('ro.pileLocked') : null;
  }
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  if (a.type === 'rodraw') {
    if (S.drew) return no('ro.drawn');
    if (a.from === 'deck') return null;
    if (a.from !== 'pile') return rj('any.unknown');
    return !S.pile.length ? no('ro.pileEmpty') : locked ? no('ro.pileLocked') : null;
  }
  const op = opOf(S, a);
  if (!op && a.type !== 'roback' && a.type !== 'rodrop') return rj('any.unknown');
  if (!S.drew) return no('ro.drawFirst');
  if (op) return roStep({ ...S, figs: [...S.figs], hand }, pid, R, op);
  if (a.type === 'roback') {
    const neu = S.figs.filter((f) => a.f === undefined || f.id === a.f).flatMap((f) => f.neu ?? []);
    return (a.card === undefined ? neu.length : neu.includes(a.card)) ? null : no('ro.fixed');
  }
  if (a.type !== 'rodrop') return rj('any.unknown');
  if (!hand.includes(a.card)) return rj('any.cardGone');
  // Die letzte Karte macht aus: Der getauschte Joker ist damit auch weg, und bei Hand-Rommé gilt die Grenze nicht
  if (hand.length > 1) {
    if (S.owe > 0) return no('ro.jokerBack');
    if (S.figs.some((f) => f.neu) && !roOpened(S, pid, R)) return no('ro.points', { n: roNeed(R) - S.pts });
  }
  if (roDrops(hand, S.drew).includes(a.card)) return null;
  return no(isJoker(a.card) ? 'ro.jokerDrop' : 'ro.sameCard');
}

/** Alle Karten: zwei Decks und die Joker */
export function roDeck(rng?: Rng): Card[] {
  return shuffle([...shDeck(rng, 2), ...Array.from({ length: RO_JOKERS }, (_, i) => `X${i + 1}`)], rng);
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > RO_SEATS) return rj('seat.tooMany', { max: RO_SEATS, g: GAME });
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
  addLog(st, { k: 'game', g: st.games, game: GAME });
  const ids = keep.map((p) => p.id);
  const S: RoState = {
    deck: [],
    pile: [],
    P: {},
    figs: [],
    fid: 0,
    open: [],
    r: 0,
    t: 0,
    start: '',
    ops: [],
    pts: 0,
    owe: 0,
    sum: Object.fromEntries(ids.map((id) => [id, 0])),
  };
  setRo(st, S);
  deal(st, S, ids[Math.floor(rnd(rng) * ids.length)], rng);
  return null;
}

function deal(st: State, S: RoState, start: string, rng?: Rng): void {
  const deck = roDeck(rng);
  S.P = Object.fromEntries(Object.keys(S.sum).map((id) => [id, deck.splice(-RO_HAND)]));
  // Ein Joker als erste offene Karte wäre ein Geschenk an die erste Person
  let i = deck.length - 1;
  while (isJoker(deck[i])) i--;
  S.pile = deck.splice(i, 1);
  Object.assign(S, { deck, figs: [], fid: 0, open: [], start });
  S.r++;
  S.t++;
  clearTurn(S);
  delete S.mixed;
  delete S.top;
  delete S.res;
  st.phase = 'play';
  st.turn = pIdx(st, start);
  log(st, { k: 'rodeal', r: S.r, start, top: S.pile[0] });
}

function clearTurn(S: RoState): void {
  Object.assign(S, { ops: [], pts: 0, owe: 0 });
  delete S.drew;
  delete S.base;
  delete S.knock;
}

function nextRound(st: State, rng?: Rng): void {
  const S = roOf(st);
  if (!S || st.phase !== 'end') return;
  st.players.forEach((p) => (p.ready = false));
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  deal(st, S, ids[(ids.indexOf(S.start) + 1) % ids.length], rng);
}

const canMix = (S: RoState): boolean => !S.mixed && S.pile.length > 1;

/** Gibt es eine Karte vom Stapel? Ist er leer, wird dafür die Ablage gemischt, die oberste Karte bleibt liegen */
function refill(st: State, S: RoState, rng?: Rng): boolean {
  if (S.deck.length) return true;
  if (!canMix(S)) return false;
  S.deck = shuffle(S.pile.splice(0, S.pile.length - 1), rng);
  S.mixed = true;
  log(st, { k: 'romix', cnt: S.deck.length });
  return true;
}

function soft(st: State, e: RoLog): void {
  const old = st.log.filter((x) => SOFT.includes(x.k));
  for (const x of old.slice(0, Math.max(0, old.length - SOFT_MAX + 1))) st.log.splice(st.log.indexOf(x), 1);
  log(st, e);
}

/** Im selben Moment geklopft: Wer früher an der Reihe wäre, geht vor */
function tie(st: State, S: RoState, pid: string): boolean {
  const now = CB_CLOCK.now?.();
  if (!S.knock || now === undefined || now - (KNOCK_AT.get(S) ?? 0) > KNOCK_TIE_MS) return false;
  const n = st.players.length;
  const wait = (id: string): number => (pIdx(st, id) - st.turn + n) % n;
  return wait(pid) < wait(S.knock);
}

function move(st: State, pid: string, _pi: number, action: Action, rng?: Rng): ActResult {
  const a = action as unknown as RoAction;
  const S = roOf(st);
  const why = roWhyNot(
    S && a.type === 'roknock' && tie(st, S, pid) ? ({ ...st, ro: { ...S, knock: undefined } } as State) : st,
    pid,
    action,
  );
  if (why || !S) return why ?? rj('any.unknown');
  switch (a.type) {
    case 'rodraw': {
      if (a.from === 'deck') refill(st, S, rng);
      const c = (a.from === 'deck' ? S.deck : S.pile).pop()!;
      const open = a.from === 'pile' ? { c } : {};
      S.P[pid].push(c);
      S.drew = { from: a.from, ...open };
      S.base = { hand: [...S.P[pid]], figs: structuredClone(S.figs) };
      log(st, { k: 'rodraw', p: pid, from: a.from, ...open });
      if (a.from === 'pile') delete S.top;
      else if (S.knock) take(st, S, S.knock, rng);
      delete S.knock;
      return null;
    }
    case 'roknock':
      S.knock = pid;
      KNOCK_AT.set(S, CB_CLOCK.now?.() ?? 0);
      log(st, { k: 'roknock', p: pid, c: a.card });
      return null;
    case 'roback': {
      const was = S.P[pid];
      const hit = (o: RoOp): boolean =>
        a.card !== undefined
          ? o.k === 'swap'
            ? o.c === a.card
            : o.c.includes(a.card)
          : a.f === undefined || o.f === a.f;
      replay(
        S,
        pid,
        roRules(st),
        S.ops.filter((o) => !hit(o)),
      );
      soft(st, { k: 'roback', p: pid, c: S.P[pid].filter((c) => !was.includes(c)) });
      return null;
    }
    case 'rodrop':
      drop(st, S, pid, a.card);
      return null;
    default: {
      const op = opOf(S, a)!;
      const j = op.k === 'swap' ? S.figs.find((f) => f.id === op.f)!.c.filter(isJoker) : [];
      if (op.k === 'lay') S.fid++;
      run(S, pid, roRules(st), op);
      S.ops.push(op);
      if (op.k === 'swap') soft(st, { k: 'roswap', p: pid, f: op.f, c: op.c, j: j.find((x) => S.P[pid].includes(x))! });
      else soft(st, { k: op.k === 'lay' ? 'rolay' : 'roadd', p: pid, f: op.f, c: op.c });
      return null;
    }
  }
}

/** Klopfen geht auf: die offene Karte und eine Strafkarte */
function take(st: State, S: RoState, pid: string, rng?: Rng): void {
  const c = S.pile.pop()!;
  delete S.top;
  S.P[pid].push(c);
  const pen = refill(st, S, rng);
  if (pen) S.P[pid].push(S.deck.pop()!);
  log(st, { k: 'rotake', p: pid, c, ...(pen ? { pen } : {}) });
}

function run(S: RoState, pid: string, R: RoRules, op: RoOp): boolean {
  const L: RoLage = { hand: S.P[pid], figs: S.figs, pts: S.pts, owe: S.owe, open: S.open };
  if (roStep(L, pid, R, op)) return false;
  S.P[pid] = L.hand;
  S.pts = L.pts;
  S.owe = L.owe;
  return true;
}

/** Vom Grundstand aus nur diese Schritte. Was allein nicht mehr geht, fällt weg */
function replay(S: RoState, pid: string, R: RoRules, ops: RoOp[]): void {
  S.P[pid] = [...S.base!.hand];
  S.figs = structuredClone(S.base!.figs);
  S.pts = 0;
  S.owe = 0;
  S.ops = ops.filter((o) => run(S, pid, R, o));
}

/** Ablegen: Ab jetzt gilt der Zug */
function drop(st: State, S: RoState, pid: string, card: Card): void {
  const first = !S.open.includes(pid);
  const hand = S.P[pid].filter((c) => c !== card);
  const old = S.figs.filter((f) => f.neu && !roNew(f));
  const swap = S.ops.flatMap((o) => (o.k === 'swap' && old.some((f) => f.id === o.f) ? [o.c] : []));
  const lay = S.figs.filter(roNew).map(({ k, c }) => ({ k, c }));
  const neu = (fs: RoFig[]): Card[] => fs.flatMap((f) => f.neu!).filter((c) => !swap.includes(c));
  const add = neu(old);
  const o = neu(old.filter((f) => f.by !== pid)).length;
  S.P[pid] = hand;
  S.pile.push(card);
  S.top = pid;
  log(st, {
    k: 'rodrop',
    p: pid,
    c: card,
    ...(lay.length ? { lay } : {}),
    ...(add.length ? { add } : {}),
    ...(swap.length ? { swap } : {}),
    ...(first && lay.length ? { first: S.pts } : {}),
    ...(o ? { o } : {}),
  });
  if (lay.length && first) S.open.push(pid);
  for (const f of S.figs) delete f.neu;
  clearTurn(S);
  if (!hand.length) {
    const all = first ? { hand: true as const } : {};
    log(st, { k: 'roout', p: pid, ...all });
    return endRound(st, S, { by: pid, ...all });
  }
  if (!S.deck.length && !canMix(S)) return endRound(st, S, { by: null });
  S.t++;
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  st.turn = pIdx(st, ids[(ids.indexOf(pid) + 1) % ids.length]);
}

function endRound(st: State, S: RoState, how: Omit<RoResult, 'pts'>): void {
  const pts = Object.fromEntries(Object.entries(S.P).map(([id, h]) => [id, roHandPts(h)]));
  for (const id of Object.keys(pts)) S.sum[id] += pts[id];
  S.res = { ...how, pts };
  log(st, { k: 'roscore', r: S.r, ...(how.by ? { by: how.by } : {}), pts, sum: { ...S.sum } });
  st.turn = -1;
  st.players.forEach((p) => (p.ready = false));
  if (S.r < roRules(st).rounds) st.phase = 'end';
  else roEnd(st, S);
}

function roEnd(st: State, S: RoState): void {
  st.phase = 'over';
  const ids = st.players.map((p) => p.id).filter((id) => id in S.sum);
  const all = ids.map((id) => S.sum[id]);
  const with_ = (n: number): string[] => ids.filter((id) => S.sum[id] === n);
  const best = with_(Math.min(...all));
  // Haben alle gleich viel, ist niemand vorn und niemand hinten
  const last = best.length === ids.length ? [] : with_(Math.max(...all));
  const winner = best.length === 1 ? best[0] : null;
  const loser = last.length === 1 ? last[0] : null;
  const old = reignOf(st, GAME)?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.sum)) continue;
    p.place = 1 + all.filter((n) => n < S.sum[p.id]).length;
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, GAME, winner ?? (old && last.includes(old) ? null : old), loser);
  countGame(st, GAME, winner, loser ? [loser] : []);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, GAME);
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  const ln = loser ? st.players[pIdx(st, loser)].name : '';
  log(st, {
    k: 'roend',
    ...(winner ? { p: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
    ...(loser ? { lo: loser, ln } : {}),
  });
  settleDuel(st);
  offerRematch(st, last);
}

function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = roOf(st);
  if (!S || st.phase !== 'play' || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  const go = (a: RoAction): ActResult => move(st, pid, 0, a as unknown as Action, rng);
  // Zurück geht nur, was beim Ablegen nicht gälte: Tausche ohne Platz für den Joker, dann zu wenig fürs erste Auslegen
  while (S.owe > 0) {
    // Den Tausch, mit dem am wenigsten anderes wegfällt
    const without = S.ops.flatMap((o) => {
      if (o.k !== 'swap') return [];
      const T = { ...S, P: { ...S.P } };
      replay(
        T,
        pid,
        roRules(st),
        S.ops.filter((x) => x !== o),
      );
      return [T.ops];
    });
    replay(
      S,
      pid,
      roRules(st),
      without.reduce((a, b) => (b.length > a.length ? b : a)),
    );
  }
  if (S.ops.length && S.P[pid].length > 1 && !roOpened(S, pid, roRules(st))) go({ type: 'roback' });
  if (!S.drew) go({ type: 'rodraw', from: 'deck' });
  const card = roDrops(S.P[pid], S.drew).sort((x, y) => roPts(y) - roPts(x))[0];
  return go({ type: 'rodrop', card });
}

/** Was Platz `pid` sehen darf. `S` ist schon eine Kopie (viewFor) */
export function roView(S: RoState, pid: string, phase: Phase): RoView {
  const { deck, pile, P, ...rest } = S;
  const open = phase === 'end' || phase === 'over';
  const hide: Partial<RoState> = rest;
  delete hide.base;
  delete hide.ops;
  return {
    ...rest,
    deck: deck.length,
    pile: pile.slice(-PILE_SHOW),
    piles: pile.length,
    P: Object.fromEntries(Object.entries(P).map(([id, h]) => [id, open || id === pid ? h : h.length])),
  };
}

export const roLogic: GameLogic = {
  begin,
  nextRound,
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && roOf(t) && t.players[t.turn] ? [t.players[t.turn].id] : []),
  live: (t) => t.players.filter((p) => p.id in (roOf(t)?.sum ?? {})),
  resetRules: () => ({ ro: { ...RO_RULES } }) as Partial<Rules>,
  pts: (t, id) => {
    const S = roOf(t);
    if (!S || !(id in S.sum)) return 0;
    const h = S.P[id] as Card[] | number;
    // Am Rundenende stecken die Karten schon in den Punkten
    return -(1000 * S.sum[id] + (t.phase === 'end' ? 0 : Array.isArray(h) ? h.length : h));
  },
};
