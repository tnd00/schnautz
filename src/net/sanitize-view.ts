/*
 * W55: Eine Ansicht vom Gastgeber kommt ungeprüft aus dem Netz, und viele ihrer Werte landen als HTML am Tisch. Der
 * Gast bereinigt sie deshalb vor dem Zeichnen (neben sanitizeRules in guest.ts): Zahlen werden Zahlen, Karten müssen
 * CARD_RE erfüllen, Kennungen ID_RE, `game` isGame, Aufzählungen ihre erlaubten Werte, Namen werden gekürzt und von
 * Steuer- und Spitzklammerzeichen befreit, der Verlauf ebenso. Passt eine Karte, Kennung, Aufzählung oder das Spiel
 * nicht oder ist eine Liste zu lang, gilt die ganze Ansicht nicht (ein echter Gastgeber schickt so etwas nie). Den
 * ganzen Stand bei einer Gastgeber-Übergabe prüft sanitizeState genauso (handover.ts). Die Stellen im HTML sichern sich
 * zusätzlich selbst (num, esc, CSS.escape).
 */
import { LOG } from '../content/texts/log';
import {
  CHAT_MAX,
  BU_CARD,
  COUNT_MAX,
  EMOTES_ALL,
  MAX_SEATS,
  MIN_SEATS,
  PA_FIELDS,
  RA_FIGS,
  RO_ROUNDS,
  SC_CAPS,
  SC_DICE,
  SC_ROLLS,
  SOUNDS_ALL,
  SUITS,
  TOSS_ALL,
} from '../game/constants';
import { isGame } from '../game/games';
import { LINE_ID, PHRASE_ID } from '../game/chat-ids';
import { cosmFix } from '../game/cosmetics';
import { cut } from '../game/names-filter';
import { isAcc, MAX_SEATS_ALL, sanitizeRules } from '../game/state';
import type { GiLog } from '../game/gier-typen';
import type { GlLog } from '../game/glocke-typen';
import type { BuLog } from '../game/bunt-typen';
import type { MmLog } from '../game/maumau-typen';
import type { RaLog } from '../game/raus-typen';
import type { RoLog } from '../game/romme-typen';
import type { HostWhy, Player, State, View } from '../game/types';
import { CARD_RE, JOKER_RE } from '../ui/cards';
import { num } from '../ui/dom';
import { cleanName } from './ids';

/** Platz- und Spielerkennungen: `h-…`, `p-…`, `b-…` aus genId, in Tests auch kurz */
export const ID_RE = /^[\w-]{1,40}$/;
/** W101: Siegel am Platz (src/net/siegel.ts) */
export const SEAL_RE = /^[0-9a-f]{32}$/;

type O = Record<string, unknown>;
const BAD = new Error('W55');
const bad = (): never => {
  throw BAD;
};
const isObj = (x: unknown): x is O => !!x && typeof x === 'object' && !Array.isArray(x);
const obj = (x: unknown): O => (isObj(x) ? x : bad());
/**
 * So lang ist höchstens eine Liste und so groß eine Kartenzahl. Echte Tische bleiben darunter (Verlauf im Stand 150,
 * der Stapel bei Zieh Vier mit „Wild“ 231). Verdeckte Karten zeichnet der Tisch einzeln: Eine Milliarde davon ließe den Tab des Gasts abstürzen,
 * nach der Rückkehr an den Tisch gleich wieder
 */
const MANY = 240;
const arr = (x: unknown): unknown[] => (Array.isArray(x) && x.length <= MANY ? x : bad());
/** Längster Countdown in ms. Das Ergebnisblatt probiert beim Einpassen jede Sekunde davon durch (fitWait) */
const NEXT_MAX_MS = 600_000;
const clamp = (x: unknown, max: number): number => Math.min(max, Math.max(0, num(x)));
const count = (x: unknown): number => clamp(x, COUNT_MAX);

const id = (x: unknown): string => (typeof x === 'string' && ID_RE.test(x) ? x : bad());
/** Kennung, die auch fehlen, leer oder null sein darf */
const idOpt = <T>(x: T): T | string => (x == null || x === '' ? x : id(x));
const ids = (x: unknown): string[] => arr(x).map(id);
const card = (x: unknown): string => (typeof x === 'string' && CARD_RE.test(x) ? x : bad());
/** Optionale Karte an Ort und Stelle */
const cardIn = (o: O, k: string): void => {
  if (o[k] != null) o[k] = card(o[k]);
};
const cards = (x: unknown): string[] => arr(x).map(card);
/** Rommé: auch Joker */
const roCard = (x: unknown): string => (typeof x === 'string' && JOKER_RE.test(x) ? x : card(x));
const roCards = (x: unknown): string[] => arr(x).map(roCard);
/** Eigene Karten als Liste, fremde nur als Anzahl */
const cardsOrN = (x: unknown): string[] | number => (Array.isArray(x) ? cards(x) : Math.trunc(clamp(x, MANY)));
const nums = (x: unknown): number[] => arr(x).map(num);
/** Wert aus einer festen Liste, sonst gilt die Ansicht nicht */
const oneOf = (x: unknown, ok: readonly unknown[]): unknown => (ok.includes(x) ? x : bad());
/** Optionaler Wert aus einer festen Liste an Ort und Stelle */
const oneOfIn = (o: O, k: string, ok: readonly unknown[]): void => {
  if (o[k] != null) oneOf(o[k], ok);
};
/** Rang wie in einer Karte (Shithead-Fenster) */
const rank = (x: unknown): string => (typeof x === 'string' && CARD_RE.test(`C${x}`) ? x : bad());

/** W37 Fall 12, W97: Platz einer Wertung: Kennung, Platz, Bits und Konto */
const rankSeat = (x: unknown): unknown[] => {
  const [i, place, f, a] = arr(x);
  if (typeof a === 'string' && isAcc(a)) return [id(i), num(place), num(f), a];
  return f == null ? [id(i), num(place)] : [id(i), num(place), num(f)];
};

/** Datensatz mit Kennungen als Schlüssel, jeder Wert durch `f` */
function rec<T>(x: unknown, f: (v: unknown) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(obj(x))) out[id(k)] = f(v);
  return out;
}

/** Diese Felder, wo vorhanden, als Zahl */
function numsIn(o: O, keys: readonly string[]): void {
  for (const k of keys) if (o[k] != null) o[k] = num(o[k]);
}

/** Erlaubte Werte der Aufzählungen (src/game/types.ts) */
/** Rommé: Die Sätze dazu laden nach (texts/romme.ts), eine Ansicht kann vorher kommen */
export const RO_KINDS: readonly RoLog['k'][] = [
  ...(['rodeal', 'rodraw', 'rolay', 'roadd', 'roswap', 'roback', 'rodrop'] as const),
  ...(['roknock', 'rotake', 'romix', 'roout', 'roscore', 'roend'] as const),
];
/** Mau-Mau: ebenso (texts/maumau.ts) */
export const MM_KINDS: readonly MmLog['k'][] = [
  ...(['mmdeal', 'mmplay', 'mmwish', 'mmdraw', 'mmsit', 'mmpass', 'mmmix'] as const),
  ...(['mmmau', 'mmforgot', 'mmout', 'mmstop', 'mmscore', 'mmend'] as const),
];
/** Gier: ebenso (texts/gier.ts) */
export const GI_KINDS: readonly GiLog['k'][] = [
  ...(['giround', 'gicard', 'gibust', 'gisave', 'gigive', 'gilost'] as const),
  ...(['gistop', 'giall', 'gimix', 'gidry', 'giscore', 'giend'] as const),
];
/** Klingelstreich: ebenso (texts/glocke.ts) */
export const GL_KINDS: readonly GlLog['k'][] = [
  'glcard',
  'glwin',
  'gltie',
  'glfalse',
  'glout',
  'glre',
  'gllast',
  'glstop',
  'glend',
];
/** Rausschmiss: ebenso (texts/raus.ts) */
export const RA_KINDS: readonly RaLog['k'][] = ['raopen', 'raroll', 'rashake', 'ramove', 'rastop', 'raend'];
/** Bunt: ebenso */
export const BU_KINDS: readonly BuLog['k'][] = [
  ...(['budeal', 'buplay', 'buwish', 'budraw', 'busit', 'bupass', 'bumix', 'buruf'] as const),
  ...(['buforgot', 'buswap', 'bugive', 'buout', 'bustop', 'buscore', 'buend'] as const),
];
const KINDS = [...Object.keys(LOG), ...RO_KINDS, ...MM_KINDS, ...GI_KINDS, ...GL_KINDS, ...RA_KINDS, ...BU_KINDS];
const REASONS = ['feuer', 'schnautz', 'knock', 'shithead', 'durak', 'cabo'];
const HAND_KINDS = ['none', 'feuer', 'drei', 'schnautz', 'normal'];
const LIFE_TO = ['out', 'swim', 'life'];
const SOURCES = ['hand', 'up', 'down', 'deck'];
const POWERS = ['peek', 'spy', 'swap', 'king'];
const FROM = ['deck', 'pile'];
const FIGS = ['set', 'run'];
const STOPS = ['brake', 'stuck'];
const SEAT = ['in', 'done', 'bust'];
// Ein fehlender Grund verwirft die Ansicht bei jedem Gast, deshalb hängt die Liste am Typ
const WHY = Object.keys({ hand: 1, leave: 1, lost: 1, slow: 1, unpaid: 1 } satisfies Record<HostWhy, 1>);
const RES = ['won', 'lost', 'tie'];

const PLAYER_NUMS = [
  'lives',
  'wins',
  'offSince',
  'place',
  'outRound',
  'szLost',
  'sz31',
  'szFire',
  'shc',
  'dkc',
  'cbp',
  'afk',
  'since',
  'rejoin',
] as const;
const BET = (x: unknown) => {
  const b = obj(x);
  return { ...b, on: id(b.on), q: num(b.q), n: num(b.n) };
};
const BET_RES = (x: unknown) => {
  const b = obj(x);
  return { ...b, p: id(b.p), on: id(b.on), q: num(b.q), ok: !!b.ok };
};
const CHANGE = (x: unknown) => {
  const c = obj(x);
  return { ...c, n: num(c.n), to: oneOf(c.to, LIFE_TO) };
};
const KNOW = (x: unknown) => ({ c: card(obj(x).c), t: num(obj(x).t) });
const REVEAL = (x: unknown) => {
  const r = obj(x);
  return {
    id: num(r.id),
    t: num(r.t),
    items: arr(r.items).map((i) => ({ owner: id(obj(i).owner), slot: num(obj(i).slot), c: card(obj(i).c) })),
  };
};

function player(x: unknown): void {
  const p = obj(x);
  p.id = id(p.id);
  p.name = cleanName(p.name);
  // Die App liest beides als Wahrheitswert, ein anderer Typ verwürfe ihre ganze Lobby
  for (const k of ['online', 'ready']) if (k in p) p[k] = !!p[k];
  numsIn(p, PLAYER_NUMS);
  if (p.dh != null && !(typeof p.dh === 'string' && ID_RE.test(p.dh))) delete p.dh;
  if (p.sl != null && !(typeof p.sl === 'string' && SEAL_RE.test(p.sl))) delete p.sl;
  if (p.acc != null && !(typeof p.acc === 'string' && /^[0-9a-f-]{36}$/.test(p.acc))) delete p.acc;
  // W70: Der Merker für Fremde aus der Liste ist nur wahr oder fehlt
  if (p.stranger !== true) delete p.stranger;
  if (p.late !== true) delete p.late;
  if (p.joined !== true) delete p.joined;
  // Kosmetik nur in der kurzen Form aus dem Katalog (Avatar, Design, Listen), Fremdes fällt weg
  if ('cosm' in p) cosmFix(p as unknown as Player);
  if (p.stats != null) {
    const out: O = {};
    for (const [g, s] of Object.entries(obj(p.stats))) {
      if (!isGame(g) || !isObj(s)) continue;
      out[g] = Object.fromEntries(Object.entries(s).map(([k, n]) => [k, num(n)]));
    }
    p.stats = out;
  }
}

/**
 * Unbekannte Emotes, Klänge und Würfe fallen aus dem Verlauf, statt die Ansicht zu verwerfen: Ein Gastgeber mit neuerer
 * Version kennt mehr davon. Die Brücke gibt sie ungeprüft an die App weiter, die sie sonst als Text zeigen würde
 */
const known = (x: unknown): boolean => {
  const e = obj(x);
  const one = (ok: readonly unknown[], v: unknown): boolean => ok.includes(v);
  if (e.k === 'emote') return one(EMOTES_ALL, e.e);
  if (e.k === 'sound') return one(SOUNDS_ALL, e.s);
  return e.k !== 'toss' || one(TOSS_ALL, e.item);
};

/** Ein Eintrag im Verlauf. Gleiche Schlüssel bedeuten überall dasselbe, außer den Fällen im switch */
function logEntry(x: unknown): void {
  const e = obj(x);
  const k = oneOf(e.k, KINDS);
  e.n = count(e.n);
  for (const f of ['p', 'to', 'by', 'start', 'first', 'att', 'def', 'caller', 'kami', 'on'])
    // Rommé: `first` sind dort die Augen beim ersten Auslegen
    if (f in e && !(f === 'first' && k === 'rodrop')) e[f] = idOpt(e[f]);
  for (const f of ['name', 'fn', 'tn', 'onName']) if (e[f] != null) e[f] = cleanName(e[f]);
  numsIn(e, ['r', 'g', 'cnt', 'place', 'q', 'id', 'oid', 'slots', 'at', 'x', 'six']);
  // Rommé, Mau-Mau, Gier und Bunt: Punkte je Platz statt einer Zahl
  if (k !== 'roscore' && k !== 'mmscore' && k !== 'giscore' && k !== 'buscore') numsIn(e, ['pts']);
  for (const f of ['card', 'a', 'trump']) cardIn(e, f);
  if (e.cards != null) e.cards = cards(e.cards);
  for (const f of ['h', 'ids']) if (e[f] != null) e[f] = f === 'ids' && k === 'scnew' ? ids(e[f]) : nums(e[f]);
  if (e.down != null) e.down = ids(e.down);
  if (e.names != null) e.names = rec(e.names, cleanName);
  if (e.scores != null) e.scores = rec(e.scores, num);
  if (e.changes != null) e.changes = rec(e.changes, CHANGE);
  if (e.hits != null) e.hits = rec(e.hits, (h) => ({ ...obj(h), q: num(obj(h).q), name: cleanName(obj(h).name) }));
  if (e.fl != null) e.fl = { a: num(obj(e.fl).a), v: num(obj(e.fl).v) };
  if (e.game != null && !isGame(e.game)) bad();
  oneOfIn(e, 'src', SOURCES);
  oneOfIn(e, 'reason', REASONS);
  oneOfIn(e, 'why', WHY);
  oneOfIn(e, 'res', RES);
  // Rommé: `f` ist dort die Nummer der Figur, bei Bunt die gewünschte Farbe (unten)
  if (k === 'rolay' || k === 'roadd' || k === 'roswap') e.f = num(e.f);
  else if (k !== 'buwish') oneOfIn(e, 'f', PA_FIELDS);
  oneOfIn(e, 'power', POWERS);
  if (e.text != null) e.text = String(e.text);
  switch (k) {
    case 'chat':
      // Englisch am Tisch: Kennungen von Kurz- und KI-Sprüchen, sonst fallen sie weg (der Text bleibt)
      if ('ph' in e && !(typeof e.ph === 'string' && PHRASE_ID.test(e.ph))) delete e.ph;
      if ('line' in e && !(typeof e.line === 'string' && LINE_ID.test(e.line))) delete e.line;
      e.text = cut(String(e.text ?? ''), CHAT_MAX);
      break;
    case 'takeover':
      e.from = cleanName(e.from);
      break;
    case 'host':
      e.from = id(e.from);
      break;
    case 'cbdraw':
      oneOf(e.from, FROM);
      cardIn(e, 'c');
      break;
    case 'kick':
      e.out = cleanName(e.out);
      if (e.slow !== true && e.slow !== 'table') delete e.slow;
      break;
    case 'tobot':
      if (e.pay !== true) delete e.pay;
      break;
    case 'cbpeek':
    case 'cbspy':
    case 'cbking':
    case 'cbblind':
      numsIn(e, ['at', 'oat']);
      if (e.from != null) e.from = id(e.from);
      break;
    case 'cbdeal':
      if (e.five != null) e.five = id(e.five);
      break;
    case 'cbswap':
      numsIn(e, ['at']);
      e.out = cards(e.out);
      break;
    case 'swap':
      e.take = card(e.take);
      e.give = card(e.give);
      break;
    case 'cbsnap':
      numsIn(e, ['give']);
      e.c = card(e.c);
      break;
    case 'cbdiscard':
      e.c = card(e.c);
      break;
    case 'rematch':
    case 'rematchend':
      e.c = num(e.c);
      break;
    case 'dkdefend':
      e.d = card(e.d);
      break;
    case 'dktransfer':
      cardIn(e, 'show');
      break;
    case 'dkcatch':
      e.c = card(e.c);
      e.ok = e.ok === true;
      cardIn(e, 'back');
      break;
    case 'dksix':
      e.give = card(e.give);
      e.got = card(e.got);
      break;
    case 'paroll':
      e.d = nums(e.d);
      break;
    case 'pascore':
      if (e.srv !== true) delete e.srv;
      break;
    case 'abort':
      // W37 Fall 12: Abbruch-Wertung mit Einsatz, je Platz Kennung, Platz und Bits
      numsIn(e, ['m']);
      if (e.rk != null) e.rk = arr(e.rk).map(rankSeat);
      break;
    case 'paopen':
    case 'pastich':
      e.d = rec(e.d, nums);
      break;
    case 'scopen':
      e.w = rec(e.w, scDice);
      break;
    case 'scthrow':
      numsIn(e, ['c']);
      if (e.d != null) e.d = scDice(e.d);
      if (e.u !== true) delete e.u;
      break;
    case 'scturn':
      numsIn(e, ['c']);
      break;
    case 'scstand':
      if (e.max !== true) delete e.max;
      break;
    case 'sclift':
      scLift(e);
      break;
    case 'schalf':
      numsIn(e, ['half']);
      e.z = ids(e.z);
      break;
    case 'scnew':
      numsIn(e, ['half']);
      break;
    case 'scend':
    case 'roend':
    case 'mmend':
    case 'giend':
    case 'glend':
    case 'buend':
      if (e.w != null) e.w = id(e.w);
      break;
    case 'rodeal':
      e.top = roCard(e.top);
      break;
    case 'rodraw':
      oneOf(e.from, FROM);
      if (e.c != null) e.c = roCard(e.c);
      break;
    case 'rolay':
    case 'roadd':
    case 'roback':
      e.c = roCards(e.c);
      break;
    case 'roswap':
      e.c = roCard(e.c);
      e.j = roCard(e.j);
      break;
    case 'rodrop':
      e.c = roCard(e.c);
      if (e.lay != null) e.lay = arr(e.lay).map((f) => ({ k: oneOf(obj(f).k, FIGS), c: roCards(obj(f).c) }));
      for (const f of ['add', 'swap']) if (e[f] != null) e[f] = roCards(e[f]);
      numsIn(e, ['first', 'o']);
      break;
    case 'roknock':
    case 'rotake':
      e.c = roCard(e.c);
      if (e.pen !== true) delete e.pen;
      break;
    case 'roout':
      if (e.hand !== true) delete e.hand;
      break;
    case 'buforgot':
      if (e.by != null) e.by = id(e.by);
      break;
    case 'giscore':
    case 'roscore':
    case 'mmscore':
    case 'buscore':
      if (e.all != null) e.all = id(e.all);
      e.pts = rec(e.pts, num);
      e.sum = rec(e.sum, num);
      break;
    case 'raopen':
      e.w = rec(e.w, num);
      if (e.first != null) e.first = id(e.first);
      break;
    case 'raroll':
      numsIn(e, ['left']);
      onlyTrue(e, ['o', 'neu', 'no']);
      break;
    case 'ramove':
      numsIn(e, ['i', 'v', 'z', 'home', 'j', 'at', 'rest', 'tor', 'cnt']);
      onlyTrue(e, ['auto', 'rache']);
      if (e.to != null) e.to = id(e.to);
      break;
    case 'raend':
      if (e.last != null) e.last = id(e.last);
      break;
    case 'glcard':
      e.c = glCard(e.c);
      numsIn(e, ['t']);
      break;
    case 'glwin':
      numsIn(e, ['cnt', 'ms', 'lead', 'pot']);
      if (e.bare !== true) delete e.bare;
      break;
    case 'gltie':
      e.ps = ids(e.ps);
      numsIn(e, ['cnt', 'ms']);
      break;
    case 'glstop':
      numsIn(e, ['cnt']);
      break;
    case 'glfalse':
      e.who = ids(e.who);
      numsIn(e, ['cnt']);
      break;
    case 'gicard':
    case 'gibust':
    case 'gisave':
    case 'gigive':
    case 'gilost':
      e.c = giCard(e.c);
      if ('pig' in e) e.pig = giCard(e.pig);
      for (const f of ['deal', 'only', 'vor']) if (e[f] !== true) delete e[f];
      break;
    case 'giall':
      if (e.end !== true) delete e.end;
      break;
    case 'mmdeal':
      e.top = card(e.top);
      break;
    case 'mmplay':
      e.c = card(e.c);
      numsIn(e, ['pen']);
      for (const f of ['rev', 'last']) if (e[f] !== true) delete e[f];
      break;
    case 'mmwish':
      oneOf(e.s, SUITS);
      if (e.auto !== true) delete e.auto;
      break;
    case 'mmdraw':
      if (e.must !== true) delete e.must;
      break;
    case 'mmout':
      if (e.jack !== true) delete e.jack;
      break;
    case 'budeal':
      e.top = buCard(e.top);
      break;
    case 'buplay':
      e.c = buCard(e.c);
      numsIn(e, ['pen', 'off']);
      onlyTrue(e, ['rev', 'last', 'auto']);
      break;
    case 'buwish':
      e.f = im(e.f, 1, 4);
      onlyTrue(e, ['auto']);
      break;
    case 'budraw':
      onlyTrue(e, ['must']);
      break;
    case 'buswap':
      onlyTrue(e, ['auto']);
      break;
    case 'buout':
      onlyTrue(e, ['four']);
      break;
    case 'bustop':
    case 'mmstop':
      oneOf(e.how, STOPS);
      break;
  }
}

function result(x: unknown): void {
  const r = obj(x);
  oneOf(r.reason, REASONS);
  if (r.names != null) r.names = rec(r.names, cleanName);
  if (r.hands != null) r.hands = rec(r.hands, cards);
  if (r.ranking != null) r.ranking = ids(r.ranking);
  if (r.bets != null) r.bets = arr(r.bets).map(BET_RES);
  for (const k of ['by', 'knocker', 'shithead', 'durak', 'caller', 'kami', 'winner']) r[k] = idOpt(r[k]);
  if (r.losers != null) r.losers = ids(r.losers);
  if (r.resets != null) r.resets = ids(r.resets);
  if (r.vals != null)
    r.vals = rec(r.vals, (x) => {
      const h = obj(x);
      return {
        ...h,
        v: num(h.v),
        kind: oneOf(h.kind, HAND_KINDS),
        suit: typeof h.suit === 'string' && /^[CSHD]$/.test(h.suit) ? h.suit : null,
      };
    });
  if (r.changes != null) r.changes = rec(r.changes, CHANGE);
  for (const k of ['sums', 'scores', 'totals']) if (r[k] != null) r[k] = rec(r[k], num);
  numsIn(r, ['round']);
}

function sh(x: unknown): void {
  const s = obj(x);
  s.pile = cards(s.pile);
  // Im Stand Karten, in der Ansicht nur Anzahlen
  s.deck = cardsOrN(s.deck);
  s.burned = cardsOrN(s.burned);
  numsIn(s, ['decks']);
  s.P = rec(s.P, (v) => {
    const P = obj(v);
    return { ...P, hand: cardsOrN(P.hand), up: cards(P.up), down: cardsOrN(P.down) };
  });
  s.finished = ids(s.finished);
  s.shithead = idOpt(s.shithead);
  if (s.win != null) {
    const w = obj(s.win);
    s.win = { ...w, r: rank(w.r), by: ids(w.by), id: num(w.id), lock: !!w.lock };
    numsIn(s.win as O, ['until', 'left', 'at']);
  }
  if (s.bets != null) s.bets = rec(s.bets, BET);
  if (s.bombs != null) s.bombs = rec(s.bombs, num);
  if (s.rev !== true) delete s.rev;
}

function dk(x: unknown): void {
  const d = obj(x);
  d.trump = card(d.trump);
  d.deck = cardsOrN(d.deck);
  d.P = rec(d.P, cardsOrN);
  arr(d.table).forEach((t) => {
    const p = obj(t);
    p.a = card(p.a);
    p.by = id(p.by);
    cardIn(p, 'd');
  });
  d.att = idOpt(d.att);
  d.def = idOpt(d.def);
  d.take = !!d.take;
  d.done = ids(d.done);
  d.finished = ids(d.finished);
  d.durak = idOpt(d.durak);
  cardIn(d, 'shown');
  if (d.fake != null) d.fake = cards(d.fake);
  if (d.end != null) d.end = { id: num(obj(d.end).id) };
  if (d.off != null) d.off = ids(d.off);
  if (d.hush != null) d.hush = ids(d.hush);
  numsIn(d, ['limit', 'bout', 'discard', 'size']);
  if (d.bets != null) d.bets = rec(d.bets, BET);
}

/** `whole`: Stand des Gastgebers, dort stehen Wissen und Einblendung je Person */
function cb(x: unknown, whole: boolean): void {
  const c = obj(x);
  c.pile = cards(c.pile);
  c.deck = cardsOrN(c.deck);
  c.P = rec(c.P, (row) =>
    arr(row).map((v) => {
      const s = obj(v);
      s.id = num(s.id);
      cardIn(s, 'c');
      return s;
    }),
  );
  // Zwei Decks haben 104 Karten. Beim Blindtausch wächst die Szene mit dem Quadrat der Karten vor den Leuten
  if (Object.values(c.P as Record<string, unknown[]>).reduce((n, row) => n + row.length, 0) > MANY) bad();
  if (c.hold != null) {
    const h = obj(c.hold);
    h.by = id(h.by);
    oneOf(h.from, FROM);
    cardIn(h, 'c');
  }
  if (c.power != null) {
    const p = obj(c.power);
    p.by = id(p.by);
    oneOf(p.kind, POWERS);
    p.c = card(p.c);
    if (p.look != null) {
      const l = obj(p.look);
      Object.assign(l, { id: num(l.id), to: id(l.to), oid: num(l.oid) });
    }
  }
  c.cabo = idOpt(c.cabo);
  c.start = idOpt(c.start);
  if (c.five != null) c.five = id(c.five);
  c.left = ids(c.left);
  c.resets = ids(c.resets);
  numsIn(c, ['sid', 't', 'rid', 'decks']);
  // Im Stand stehen beide immer da, viewFor liest sie ohne nachzusehen
  if (whole) {
    c.know = rec(c.know, (k) => rec(k, KNOW));
    c.reveal = rec(c.reveal, REVEAL);
    return;
  }
  if (c.know != null) c.know = rec(c.know, KNOW);
  if (c.reveal != null) c.reveal = REVEAL(c.reveal);
}

function pa(x: unknown): void {
  const p = obj(x);
  p.dice = nums(p.dice);
  p.held = arr(p.held).map(Boolean);
  numsIn(p, ['roll', 't', 'r']);
  p.P = rec(p.P, (b) => Object.fromEntries(Object.entries(obj(b)).map(([f, n]) => [f, num(n)])));
  p.x = rec(p.x, num);
  if (p.sv != null) p.sv = rec(p.sv, count);
  if (p.s != null) {
    const s = obj(p.s);
    if (s.k != null) oneOf(s.k, ['open']);
    p.s = {
      ...s,
      top: ids(s.top),
      ids: ids(s.ids),
      d: rec(s.d, nums),
      ...(s.o != null ? { o: rec(s.o, num) } : {}),
    };
  }
  if (p.c != null && !PA_FIELDS.includes(p.c as never)) delete p.c;
}

/** Schocken: genau drei Würfel (0 heißt noch verdeckt) und nie mehr Deckel, als es gibt, die Anzeige zeichnet sie einzeln */
const scDice = (x: unknown): number[] => (arr(x).length === SC_DICE ? arr(x).map((d) => clamp(d, 6)) : bad());
const scCaps = (x: unknown): number => clamp(x, SC_CAPS);
const scCup = (x: unknown): O => {
  const c = obj(x);
  return { d: scDice(c.d), n: clamp(c.n, SC_ROLLS), ...(c.one === true ? { one: true } : {}) };
};
function scLift(l: O): void {
  numsIn(l, ['half', 'r', 'm']);
  l.c = scCaps(l.c);
  l.w = rec(l.w, scCup);
  l.hi = id(l.hi);
  l.lo = id(l.lo);
  l.from = idOpt(l.from);
  if (l.from == null) delete l.from;
  if (l.all !== true) delete l.all;
}

function sc(x: unknown): void {
  const s = obj(x);
  numsIn(s, ['half', 'r', 't']);
  s.pot = scCaps(s.pot);
  for (const k of ['max', 'roll']) s[k] = clamp(s[k], SC_ROLLS);
  s.dice = scDice(s.dice);
  s.held = arr(s.held).length === SC_DICE ? arr(s.held).map(Boolean) : bad();
  s.fix = arr(s.fix)
    .slice(0, SC_DICE)
    .map((i) => clamp(i, SC_DICE - 1));
  for (const k of ['order', 'lost', 'had']) s[k] = ids(s[k]);
  s.P = rec(s.P, scCaps);
  for (const k of ['got', 'top', 'best']) s[k] = rec(s[k], num);
  s.cups = rec(s.cups, scCup);
  for (const k of ['must', 'shk']) if (s[k] !== true) delete s[k];
  if (s.lift != null) scLift(obj(s.lift));
}

const roFig = (x: unknown): O => {
  const f = obj(x);
  const out: O = { id: num(f.id), by: id(f.by), k: oneOf(f.k, FIGS), c: roCards(f.c) };
  if (f.at != null) out.at = num(f.at);
  if (f.neu != null) out.neu = roCards(f.neu);
  return out;
};
const roOp = (x: unknown): O => {
  const o = obj(x);
  const f = num(o.f);
  if (o.k === 'swap') return { k: 'swap', f, c: roCard(o.c) };
  if (o.k === 'lay') return { k: 'lay', f, c: roCards(o.c), ...(o.at != null ? { at: num(o.at) } : {}) };
  return { k: oneOf(o.k, ['add']), f, c: roCards(o.c), ...(o.lo === true ? { lo: true } : {}) };
};
/** Rommé. `whole`: Stand des Gastgebers mit Stapel, allen Händen und dem laufenden Zug, davon steht in keiner Ansicht etwas */
function ro(x: unknown, whole: boolean): void {
  const s = obj(x);
  s.pile = roCards(s.pile);
  s.figs = arr(s.figs).map(roFig);
  numsIn(s, ['fid', 'r', 't', 'pts', 'owe']);
  s.open = ids(s.open);
  s.sum = rec(s.sum, num);
  if (s.bollen != null) s.bollen = rec(s.bollen, (n) => Math.trunc(clamp(n, Math.max(...RO_ROUNDS))));
  for (const k of ['start', 'top', 'knock']) if (s[k] != null) s[k] = idOpt(s[k]);
  if (s.mixed !== true) delete s.mixed;
  if (s.drew != null) {
    const d = obj(s.drew);
    s.drew = { from: oneOf(d.from, FROM), ...(d.c != null ? { c: roCard(d.c) } : {}) };
  }
  if (s.res != null) {
    const r = obj(s.res);
    s.res = { by: r.by == null ? null : id(r.by), ...(r.hand === true ? { hand: true } : {}), pts: rec(r.pts, num) };
  }
  if (whole) {
    s.deck = roCards(s.deck);
    s.P = rec(s.P, roCards);
    s.ops = arr(s.ops).map(roOp);
    if (s.base != null) s.base = { hand: roCards(obj(s.base).hand), figs: arr(obj(s.base).figs).map(roFig) };
    return;
  }
  s.deck = Array.isArray(s.deck) ? bad() : cardsOrN(s.deck);
  s.piles = cardsOrN(num(s.piles));
  s.P = rec(s.P, (h) => (Array.isArray(h) ? roCards(h) : cardsOrN(h)));
  delete s.base;
  delete s.ops;
}

/** Mau-Mau. `whole`: Stand des Gastgebers mit Stapel, allen Händen und der eben gezogenen Karte */
function mm(x: unknown, whole: boolean): void {
  const s = obj(x);
  s.pile = cards(s.pile);
  numsIn(s, ['r', 't', 'n', 'stuck', 'pen']);
  s.start = id(s.start);
  for (const k of ['rev', 'skip', 'pick', 'more']) if (s[k] !== true) delete s[k];
  oneOfIn(s, 'wish', SUITS);
  if (s.sat != null) s.sat = id(s.sat);
  s.mau = ids(s.mau);
  s.late = ids(s.late);
  s.sum = rec(s.sum, num);
  if (s.res != null) {
    const r = obj(s.res);
    s.res = { by: r.by == null ? null : id(r.by), pts: rec(r.pts, num) };
  }
  if (whole) {
    s.deck = cards(s.deck);
    s.P = rec(s.P, cards);
    cardIn(s, 'drew');
    return;
  }
  s.deck = Array.isArray(s.deck) ? bad() : cardsOrN(s.deck);
  s.piles = cardsOrN(num(s.piles));
  s.P = rec(s.P, cardsOrN);
  if (s.drew !== true) cardIn(s, 'drew');
}

const buCard = (x: unknown): string => (typeof x === 'string' && BU_CARD.test(x) ? x : bad());
const buCards = (x: unknown): string[] => arr(x).map(buCard);
const buCardsOrN = (x: unknown): string[] | number => (Array.isArray(x) ? buCards(x) : Math.trunc(clamp(x, MANY)));
/** Bunt: eigene Karten, sonst wie mm */
function bu(x: unknown, whole: boolean): void {
  const s = obj(x);
  s.pile = buCards(s.pile);
  numsIn(s, ['r', 't', 'n', 'stuck', 'pen']);
  s.start = id(s.start);
  onlyTrue(s, ['rev', 'pick', 'seat']);
  if (s.wish != null) s.wish = im(s.wish, 1, 4);
  if (s.sat != null) s.sat = id(s.sat);
  s.ruf = ids(s.ruf);
  s.late = ids(s.late);
  for (const k of ['neu', 'eins']) if (s[k] != null) s[k] = ids(s[k]);
  s.sum = rec(s.sum, num);
  if (s.res != null) {
    const r = obj(s.res);
    s.res = { by: r.by == null ? null : id(r.by), pts: rec(r.pts, num) };
  }
  if (whole) {
    s.deck = buCards(s.deck);
    s.P = rec(s.P, buCards);
  } else {
    s.deck = Array.isArray(s.deck) ? bad() : buCardsOrN(s.deck);
    s.piles = buCardsOrN(num(s.piles));
    s.P = rec(s.P, buCardsOrN);
  }
  if (s.drew != null && (whole || s.drew !== true)) s.drew = buCard(s.drew);
}

const GI_CARD = /^(?:z(?:\d|1[0-2])|p(?:2|4|6|8|10)|mal2|heim|drei|schwein):(?:[1-9]|1[0-2])$/;
/** Gier: eine Karte wie in gier-karten.ts (lädt nach). Eine Nummer zu viel (`z1:5`) schadet nicht, gerechnet wird mit der Art */
const giCard = (x: unknown): string => (typeof x === 'string' && GI_CARD.test(x) ? x : bad());
const giCards = (x: unknown): string[] => arr(x).map(giCard);
/** Gier: Der Stand liegt ganz offen, Ansicht und Stand sind gleich */
function gi(x: unknown): void {
  const s = obj(x);
  numsIn(s, ['r', 't']);
  s.start = id(s.start);
  s.after = id(s.after);
  s.used = giCards(s.used);
  s.deal = ids(s.deal);
  s.sum = rec(s.sum, num);
  s.P = rec(s.P, (y) => {
    const p = obj(y);
    oneOf(p.s, SEAT);
    return {
      c: giCards(p.c),
      s: p.s,
      ...(p.pig != null ? { pig: giCard(p.pig) } : {}),
      ...(p.bad != null ? { bad: giCard(p.bad) } : {}),
    };
  });
  s.todo = arr(s.todo).map((y) => {
    const d = obj(y);
    if (d.k === 'give') return { k: 'give', p: id(d.p), c: giCard(d.c) };
    return { k: oneOf(d.k, ['take']), p: id(d.p), by: id(d.by), left: num(d.left), held: giCards(d.held) };
  });
  if (s.ask != null) s.ask = { c: giCard(obj(s.ask).c), to: ids(obj(s.ask).to) };
  if (s.all != null) s.all = id(s.all);
  if (s.dran != null) s.dran = ids(s.dran);
  if (s.res != null) {
    const r = obj(s.res);
    s.res = { pts: rec(r.pts, num), ...(r.all != null ? { all: id(r.all) } : {}) };
  }
}

const GL_CARD = /^[a-d][1-5][1-4]$/;
const glCard = (x: unknown): string => (typeof x === 'string' && GL_CARD.test(x) ? x : bad());
/** Klingelstreich: Auch hier ist nichts geheim (src/game/glocke.ts) */
function gl(x: unknown): void {
  const s = obj(x);
  numsIn(s, ['t', 'ab', 'five', 'was', 'won', 'cnt', 'at']);
  s.ids = ids(s.ids);
  s.turn = id(s.turn);
  s.bad = ids(s.bad);
  s.pot = arr(s.pot).map(glCard);
  s.P = rec(s.P, (y) => {
    const p = obj(y);
    return { n: count(p.n), o: arr(p.o).map(glCard), ...(p.out != null ? { out: num(p.out) } : {}) };
  });
  if (s.over !== true) delete s.over;
}

/** Merker, die es nur als `true` gibt */
function onlyTrue(o: O, keys: readonly string[]): void {
  for (const k of keys) if (o[k] !== true) delete o[k];
}

/** Ganze Zahl von `lo` bis `hi`, sonst passt die Ansicht nicht: Aus diesen Zahlen zeichnet der Tisch seine Felder */
function im(x: unknown, lo: number, hi: number): number {
  return Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? (x as number) : bad();
}

/** Rausschmiss: Nichts ist geheim (src/game/raus.ts), die Grenzen stehen im Vertrag in raus-typen.ts */
function ra(x: unknown): void {
  const s = obj(x);
  s.ids = ids(s.ids);
  const wer = s.ids as string[];
  if (wer.length < MIN_SEATS || wer.length > MAX_SEATS.raus || new Set(wer).size !== wer.length) bad();
  s.L = im(s.L, 6, 16);
  s.W = im(s.W, 21, 40);
  const W = s.W as number;
  s.P = rec(s.P, (y) => {
    const f = arr(y);
    if (!RA_FIGS.includes(f.length)) bad();
    return f.map((z) => im(z, -1, W + f.length - 1));
  });
  const P = s.P as Record<string, number[]>;
  if (Object.keys(P).length !== wer.length || !wer.every((k) => Object.hasOwn(P, k))) bad();
  numsIn(s, ['t', 'z', 'hit']);
  s.d = im(s.d, 0, 6);
  s.left = im(s.left, 0, 3);
  onlyTrue(s, ['pick', 'mid', 'shk']);
  s.by = rec(s.by, id);
  if (s.s != null) {
    const o = obj(s.s);
    s.s = { ids: ids(o.ids), d: rec(o.d, (y) => im(y, 1, 6)) };
  }
}

/** Was Ansicht und Stand gemeinsam haben. Wirft BAD, wenn etwas nicht passt */
function common(t: O, whole: boolean): void {
  if (!isGame(t.game)) bad();
  if (arr(t.players).length > MAX_SEATS_ALL) bad();
  (t.players as unknown[]).forEach(player);
  t.host = idOpt(t.host);
  for (const k of ['knocker', 'winner', 'loser']) t[k] = idOpt(t[k]);
  numsIn(t, ['round', 'dealer', 'turn', 'afterKnock', 'passes', 'turns', 'n', 'games', 'seq']);
  // Im Stand Karten, in der Ansicht nur Anzahlen
  for (const k of ['deck', 'discard', 'spare'])
    if (whole && k !== 'spare') t[k] = cards(t[k]);
    else if (t[k] != null) t[k] = cardsOrN(t[k]);
  t.hands = rec(t.hands, cardsOrN);
  t.middle = cards(t.middle);
  t.log = arr(t.log).filter(known);
  (t.log as unknown[]).forEach(logEntry);
  if (t.n != null) t.n = count(t.n);
  if (t.last != null) {
    const l = obj(t.last);
    oneOf(l.k, KINDS);
    l.p = idOpt(l.p);
    oneOfIn(l, 'src', SOURCES);
    numsIn(l, ['n', 'h', 'm', 'cnt']);
    for (const k of ['take', 'give']) if (l[k] != null) l[k] = Array.isArray(l[k]) ? cards(l[k]) : card(l[k]);
    for (const k of ['old', 'cards']) if (l[k] != null) l[k] = cards(l[k]);
  }
  if (t.result != null) result(t.result);
  if (t.sh != null) sh(t.sh);
  if (t.dk != null) dk(t.dk);
  if (t.cb != null) cb(t.cb, whole);
  if (t.pa != null) pa(t.pa);
  if (t.sc != null) sc(t.sc);
  if (t.ro != null) ro(t.ro, whole);
  if (t.mm != null) mm(t.mm, whole);
  if (t.gi != null) gi(t.gi);
  if (t.gl != null) gl(t.gl);
  if (t.ra != null) ra(t.ra);
  if (t.bu != null) bu(t.bu, whole);
  // W97: Wertung der letzten Partie
  if (t.prev != null) {
    const p = obj(t.prev);
    if (!isGame(p.g)) bad();
    t.prev = {
      g: p.g,
      s: num(p.s),
      m: num(p.m),
      rk: arr(p.rk).map(rankSeat),
      ...(p.b != null ? { b: rec(p.b, num) } : {}),
      ...(p.mo != null ? { mo: rec(p.mo, (x) => rec(x, num)) } : {}),
    };
  }
  // W123: nur im Stand bei der Übergabe
  if (t.mo != null) {
    const m = obj(t.mo);
    t.mo = { at: count(m.at), n: rec(m.n, (x) => rec(x, num)), ki: ids(m.ki), m: rec(m.m, idOpt) };
  }
  if (t.solo != null) t.solo = num(t.solo);
  if (t.votes != null) t.votes = rec(t.votes, (g) => (isGame(g) ? g : bad()));
  if (t.reigns != null) {
    const out: O = {};
    for (const [g, r] of Object.entries(obj(t.reigns))) {
      if (!isGame(g)) continue;
      const o = obj(r);
      out[g] = { ...o, game: g, win: idOpt(o.win), lose: idOpt(o.lose) };
    }
    t.reigns = out;
  }
  if (t.rematch != null) {
    const r = obj(t.rematch);
    t.rematch = { ...r, game: num(r.game), can: ids(r.can), by: idOpt(r.by) };
  }
  if (t.rematchDuel != null) {
    const d = obj(t.rematchDuel);
    oneOfIn(d, 'res', RES);
    t.rematchDuel = { ...d, by: id(d.by), vs: id(d.vs), game: num(d.game), n: num(d.n) };
  }
}

/** Fängt nur BAD, echte Fehler im Code fliegen weiter */
function guard(f: () => void): boolean {
  try {
    f();
    return true;
  } catch (e) {
    if (e === BAD) return false;
    throw e;
  }
}

/** Bereinigt die Ansicht an Ort und Stelle. `false` heißt: verwerfen */
export function sanitizeView(v: View): boolean {
  return guard(() => {
    const t = v as unknown as O;
    common(t, false);
    t.me = idOpt(t.me);
    if (t.next != null) t.next = clamp(t.next, NEXT_MAX_MS);
    if (t.show != null) t.show = clamp(t.show, NEXT_MAX_MS);
    if (t.clock != null) {
      const c = obj(t.clock);
      t.clock = { ...c, ids: ids(c.ids), left: num(c.left), total: num(c.total) };
    }
    if (t.call != null) {
      const c = obj(t.call);
      t.call = { ms: clamp(c.ms, NEXT_MAX_MS), wait: ids(c.wait) };
    }
    if (t.hold !== 'wait' && t.hold !== 'long') delete t.hold;
    // Nur zur Anzeige des Topfs, gesetzt haben mindestens zwei
    if (!Number.isInteger(t.stakers) || (t.stakers as number) < 2 || (t.stakers as number) > 8) delete t.stakers;
    if (t.eve != null)
      t.eve = nums(t.eve)
        .slice(0, 4)
        .map((x, i) => (i ? count(x) : x));
    // W66, W70: Der Merker ist nur wahr oder fehlt, die App liest ihn als `openLocked`
    const r = obj(t.rules);
    if ('locked' in r && (r.locked !== true || r.open !== true)) delete r.locked;
  });
}

/**
 * W55: Bereinigt den ganzen Stand, den ein Gastgeber dem Nachfolger übergibt (handover.ts), an Ort und Stelle wie eine
 * Ansicht, dazu die Regeln. Abend, Sperrliste und Ausrüstung prüft danach migrate. `false` heißt: verwerfen
 */
export function sanitizeState(st: State): boolean {
  return guard(() => {
    common(st as unknown as O, true);
    st.rules = sanitizeRules(st.rules, undefined, st.game);
    if (typeof st.paid !== 'number') delete st.paid;
  });
}
