import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove, goStake } from '../../src/game/actions';
import { canDrag, dropOf, dropsFor, sameDrop, type DragKey, type DropKey } from '../../src/game/drop';
import type {
  Action,
  ActionType,
  ActResult,
  Card,
  GameKind,
  Rng,
  SchnautzResult,
  State,
  View,
} from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { APP_VERSION, cmpVersion } from '../../src/content/version';
import { GAME_SINCE, GAMES, szResult } from '../../src/game/games';
import { registerLogic, type GameLogic } from '../../src/game/lazy-games';
// Das Stück Pasch trägt Logik, KI und Oberfläche ein wie am Tisch, damit alle Unit-Tests Pasch durchspielen können
import '../../src/ui/pasch/index';
import '../../src/ui/schocken/index';
import '../../src/ui/romme/index';
import '../../src/ui/maumau/index';
import '../../src/ui/gier/index';
import '../../src/ui/glocke/index';
import '../../src/ui/raus/index';
import { glIn } from '../../src/game/glocke';
// Spicker-Tisch lädt nach wie Pasch (src/ui/cabo/index.ts), die Spiellogik steht im Einstieg
import '../../src/ui/cabo/index';
import '../../src/ui/durak/index';
import type { BuLog } from '../../src/game/bunt-typen';
import type { RejectArgs, RejectCode } from '../../src/game/reject';
import { addPlayer, newState } from '../../src/game/state';
import type { SeatResult } from '../../src/game/seats';
import { REJECT_TEXT, rejectText, type RejectCtx } from '../../src/content/texts';
import { SHOW_REJECT } from '../../src/content/texts/show';
import { TABLE } from '../../src/content/texts/table';

// Trägt sonst src/net/show.ts ein, das den ganzen Gastgeber mitbrächte
Object.assign(REJECT_TEXT, SHOW_REJECT);

/** W101: Jeder Mensch am Tisch hat ein Siegel, sonst beginnt an Tischen mit Einsatz keine Partie */
export function seal(st: State): State {
  st.players.forEach((p, i) => p.bot || (p.sl ??= String(i).repeat(32)));
  return st;
}

/**
 * Partie beginnen. W100: Mit Einsatz sind dafür erst alle da und bereit, mit Konto und Siegel. Konten, die ein Test
 * nicht selbst gesetzt hat, sind danach wieder weg, sonst stünden sie in jeder Wertung
 */
export function begin(st: State, rng?: Rng): ActResult {
  if (!st.rules.stake) return act(st, st.host, { type: 'start' }, rng);
  const lent = seal(st).players.filter((p, i) => {
    p.ready = p.online = true;
    return !p.bot && !p.acc && !!(p.acc = `eeeeeee${i}-aaaa-4bbb-8ccc-dddddddddddd`);
  });
  const err = goStake(st, rng);
  lent.forEach((p) => delete p.acc);
  return err;
}

/**
 * shortcut: Bunt hat bisher nur sein Gerüst. Mit Kern, Texten und Szene fallen diese Zeilen weg, dann zeigt der
 * Compiler jede Stelle in den Tests, die noch etwas von Bunt braucht. `leererKern`: Wählen und Einstellen geht damit
 * schon, spielen nicht
 */
export const imBau = (g: GameKind): boolean => g === 'bunt';
export const codeImBau = (e: RejectCode): boolean => e.startsWith('bu.');
export const leererKern = (): void => registerLogic('bunt', {} as GameLogic);
export type LogImBau = BuLog['k'];

/** Spiele, die sich durchspielen lassen: alle, seit Pasch Logik und KI hat (Hub-Plan Stufe 1) */
export const PLAYABLE: readonly GameKind[] = GAMES.filter((g) => !imBau(g));

/** Was es in dieser Version schon gibt, ohne Spiele im Bau */
export const LIVE: readonly GameKind[] = GAMES.filter((g) => cmpVersion(GAME_SINCE[g], APP_VERSION) <= 0);

/** Reproduzierbarer Zufall (LCG), damit fehlschlagende Partien nachspielbar sind. */
export function rngF(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function schnautzResult(st: State): SchnautzResult {
  const r = szResult(st.result);
  assert.ok(r, 'Schnautz-Ergebnis erwartet');
  return r;
}

/** Alle Shithead-Karten (52 je Deck) genau einmal im Spiel? */
export function shCardsOk(st: State): void {
  const S = st.sh;
  assert.ok(S);
  const want = 52 * (S.decks ?? 1);
  const all: Card[] = [...S.deck, ...S.pile, ...S.burned];
  Object.values(S.P).forEach((P) => all.push(...P.hand, ...P.up, ...P.down));
  assert.equal(all.length, want, `Kartenzahl ${all.length}`);
  assert.equal(new Set(all).size, want, 'doppelte Karten');
}

export const action = (a: Action): Action => a;

/** Klingelstreich: Liegt eine Fünf, gewinnt der Zufall. Das Rennen führt sonst src/net/glocke.ts */
export function glRace(st: State, rng: Rng): boolean {
  if (st.phase !== 'play' || st.gl?.five === undefined) return false;
  const da = glIn(st.gl);
  const i = Math.floor(rng() * da.length);
  const ms = 500 + Math.floor(rng() * 900);
  const tie = da.length > 1 && rng() < 0.1;
  const v = tie ? { tie: [da[i], da[(i + 1) % da.length]], ms } : { win: da[i], ms };
  return !act(st, st.host, { type: 'gljudge', v }, rng);
}

/** Alle spielen wie die KI, bis die Partie vorbei ist. `stop` bricht vorher ab. */
export function playOut(st: State, rng: Rng, stop?: (st: State) => boolean): void {
  for (let guard = 0; st.phase !== 'over' && guard < 20000; guard++) {
    if (stop?.(st)) return;
    if (st.sh?.win?.lock) act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
    if (st.dk?.end) {
      // Eigener Schritt: Damit kann die Partie zu Ende sein
      act(st, st.host, { type: 'dkunlock', id: st.dk.end.id }, rng);
      continue;
    }
    if (glRace(st, rng)) continue;
    let moved = false;
    for (const p of st.players) {
      const a = botDecide(viewFor(st, p.id), rng, 'normal');
      if (a && !act(st, p.id, a, rng)) moved = true;
      if (moved && a?.type !== 'ready') break;
    }
    if (!moved) break;
  }
}

/**
 * Text einer Ablehnung, wie ihn die Person sieht. Mit `st` werden Platz-IDs zu Namen, ohne steht die ID. `me` ist der
 * Blickwinkel (eigener Platz heißt „du“), ohne `me` sieht niemand Bestimmtes zu.
 */
export function msgOf(r: ActResult | undefined, st?: State, me = ''): string {
  if (!r) return '';
  const ctx: RejectCtx = { me, name: (id) => (st ? st.players.find((p) => p.id === id)?.name : id) };
  return rejectText(r, ctx);
}

/** Code einer Ablehnung, null bei Erfolg. */
export function codeOf(r: ActResult | undefined): RejectCode | null {
  return r ? r.e : null;
}

/** Text der Ablehnung beim Platzsuchen, null wenn es einen Platz gab. */
export function seatErr(r: SeatResult, st?: State): string | null {
  return 'err' in r ? msgOf(r.err, st) : null;
}

/** Beispielbelegung je Code, nur mit erlaubten Argumentarten (Zahlen, Platz-IDs, Karten, Spiel). */
export const REJECT_SAMPLES: Readonly<Record<RejectCode, RejectArgs | undefined>> = {
  'any.unknown': undefined,
  'any.notSeated': undefined,
  'any.noSuchSeat': undefined,
  'any.hostOnly': undefined,
  'any.lobbyOnly': undefined,
  'any.running': undefined,
  'any.notStarted': undefined,
  'any.over': undefined,
  'any.roundOver': undefined,
  'any.notYourTurn': { p: 'p1' },
  'any.cardGone': undefined,
  'any.pickCard': undefined,
  'any.sameRank': undefined,
  'any.notPlaying': undefined,
  'any.done': undefined,
  'any.ready': undefined,
  'any.allHere': { p: 'p1' },
  'any.noDrop': undefined,
  'seat.tooFew': { min: 2 },
  'seat.tooMany': { max: 8, g: 'durak' },
  'seat.full': undefined,
  'seat.fullPlaying': undefined,
  'seat.taken': undefined,
  'seat.kicked': undefined,
  'seat.slow': undefined,
  'seat.seal': undefined,
  'seat.knockNo': undefined,
  'seat.knockLate': undefined,
  'seat.knockBusy': undefined,
  'net.oldPage': { g: 'cabo' },
  'net.update': undefined,
  'net.hostOld': undefined,
  'net.loading': { g: 'pasch' },
  'open.chat': undefined,
  'open.name': undefined,
  'open.names': undefined,
  'open.private': undefined,
  'open.locked': undefined,
  'open.device': undefined,
  'open.game': { g: 'durak' },
  'open.turn': { min: 15, max: 30 },
  'open.rules': { max: 3 },
  'open.seats': { max: 6 },
  'sh.swapOver': undefined,
  'sh.swapping': undefined,
  'sh.noFour': undefined,
  'sh.winClosed': undefined,
  'sh.blindOnly': undefined,
  'sh.bombWin': undefined,
  'sh.bombLate': undefined,
  'sh.cutOff': undefined,
  'sh.winLock': undefined,
  'sh.handFirst': undefined,
  'sh.noFit': { c: 'H7', top: 'SK' },
  'sh.pileEmpty': undefined,
  'sh.blindLast': undefined,
  'sh.luckOff': undefined,
  'sh.luckEmpty': undefined,
  'dk.defending': undefined,
  'dk.notLead': { p: 'p1' },
  'dk.rankNotOnTable': undefined,
  'dk.passed': undefined,
  'dk.passedTake': undefined,
  'dk.room': { n: 2 },
  'dk.transferOff': undefined,
  'dk.notDefender': { p: 'p1' },
  'dk.transferLate': undefined,
  'dk.taking': undefined,
  'dk.tableEmpty': { p: 'p1' },
  'dk.transferRank': { c: 'S9' },
  'dk.nextShort': { p: 'p1' },
  'dk.pairGone': undefined,
  'dk.beaten': { a: 'S9' },
  'dk.noBeat': { c: 'H7', a: 'S9' },
  'dk.allBeaten': undefined,
  'dk.leadFirst': undefined,
  'dk.openCards': { p: 'p1' },
  'dk.noTarget': undefined,
  'dk.pickPair': undefined,
  'dk.oneCard': undefined,
  'dk.dropPair': undefined,
  'dk.notNear': { p: 'p1' },
  'dk.showOff': undefined,
  'dk.showNone': undefined,
  'dk.shown': undefined,
  'dk.sixOff': undefined,
  'dk.sixNone': undefined,
  'dk.sixGone': undefined,
  'dk.cheat': undefined,
  'dk.cheatOff': undefined,
  'dk.cheatStake': undefined,
  'dk.look': undefined,
  'dk.off': undefined,
  'dk.hush': undefined,
  'dk.ownCard': undefined,
  'cb.peekOver': undefined,
  'cb.pickTwo': { n: 2 },
  'cb.peeking': undefined,
  'cb.drawn': undefined,
  'cb.pileNoCards': undefined,
  'cb.pileEmpty': undefined,
  'cb.deckEmpty': undefined,
  'cb.caboLate': undefined,
  'cb.called': { p: 'p1' },
  'cb.drawFirst': undefined,
  'cb.mustSwap': undefined,
  'cb.noPeek': undefined,
  'cb.pickOwn': undefined,
  'cb.noSpy': undefined,
  'cb.pickOther': undefined,
  'cb.noBlind': undefined,
  'cb.pickPair': undefined,
  'cb.pickSwap': undefined,
  'cb.snapOff': undefined,
  'cb.snapLate': undefined,
  'cb.finishTurn': undefined,
  'cb.noKing': undefined,
  'cb.noTrade': undefined,
  'cb.kingGone': undefined,
  'cb.guardSelf': undefined,
  'cb.guarded': { p: 'p1' },
  'cb.stealOff': undefined,
  'cb.pickGive': undefined,
  'cb.amongOff': undefined,
  'pa.noRoll': undefined,
  'pa.noRolls': undefined,
  'pa.allHeld': undefined,
  'pa.taken': undefined,
  'pa.noField': undefined,
  'pa.noDie': undefined,
  'pa.joker': { n: 4 },
  'pa.jokerLow': undefined,
  'pa.stich': undefined,
  'pa.open': undefined,
  'pa.callFirst': undefined,
  'pa.called': undefined,
  'pa.five': undefined,
  'pa.callDone': undefined,
  'pa.noCall': undefined,
  'pa.order': undefined,
  'sc.noRoll': undefined,
  'sc.noDie': undefined,
  'sc.fixed': undefined,
  'sc.onesOnly': undefined,
  'sc.allHeld': undefined,
  'sc.must': undefined,
  'sc.noSixes': undefined,
  'sc.lift': undefined,
  'mm.noMatch': { top: 'HB:2' },
  'mm.wish': { s: 'H' },
  'mm.jackJack': undefined,
  'mm.sevenOnly': undefined,
  'mm.sevenJack': undefined,
  'mm.sevenOff': undefined,
  'mm.eightOnly': undefined,
  'mm.drawnOnly': undefined,
  'mm.drawn': undefined,
  'mm.noKeep': undefined,
  'mm.noSit': undefined,
  'mm.pickSuit': undefined,
  'mm.noWish': undefined,
  'mm.lastSpecial': undefined,
  'mm.mauEarly': undefined,
  'mm.mauDone': undefined,
  'mm.mauLate': undefined,
  'mm.empty': undefined,
  'bu.noMatch': { top: 'u17:0' },
  'bu.wish': { f: 2 },
  'bu.penOnly': undefined,
  'bu.penColor': { f: 2 },
  'bu.penOff': undefined,
  'bu.drawnOnly': undefined,
  'bu.drawn': undefined,
  'bu.noKeep': undefined,
  'bu.pickColor': undefined,
  'bu.noWish': undefined,
  'bu.pickSeat': undefined,
  'bu.noSwap': undefined,
  'bu.early': undefined,
  'bu.done': undefined,
  'bu.late': undefined,
  'bu.empty': undefined,
  'bu.mustPlay': undefined,
  'gi.empty': undefined,
  'gi.onlyPig': undefined,
  'gi.full': undefined,
  'gi.toast': undefined,
  'gi.serving': undefined,
  'gi.pickFirst': undefined,
  'gi.noPick': undefined,
  'gi.notIn': { p: 'b' },
  'gi.hasPig': { p: 'b' },
  'gi.selfPig': undefined,
  'gi.stale': undefined,
  'gl.out': undefined,
  'gl.stale': undefined,
  'gl.wait': undefined,
  'gl.late': { p: 'b', n: 240 },
  'gl.none': undefined,
  'gl.again': undefined,
  'ra.open': undefined,
  'ra.roll': undefined,
  'ra.pick': undefined,
  'ra.six': undefined,
  'ra.gate': undefined,
  'ra.enter': undefined,
  'ra.clear': undefined,
  'ra.own': undefined,
  'ra.far': undefined,
  'ra.jump': undefined,
  'ra.zwang': { p: 'b' },
  'ra.fig': undefined,
  'ra.stale': undefined,
  'ro.drawFirst': undefined,
  'ro.drawn': undefined,
  'ro.pileEmpty': undefined,
  'ro.pileLocked': undefined,
  'ro.noMeld': undefined,
  'ro.tooShort': undefined,
  'ro.sameSuit': undefined,
  'ro.setFull': undefined,
  'ro.aceMid': undefined,
  'ro.jokers': undefined,
  'ro.jokerPair': undefined,
  'ro.points': { n: 7 },
  'ro.pure': undefined,
  'ro.addLate': undefined,
  'ro.noFit': undefined,
  'ro.jokerCard': undefined,
  'ro.jokerSet': undefined,
  'ro.jokerBack': undefined,
  'ro.keepOne': undefined,
  'ro.jokerDrop': undefined,
  'ro.sameCard': undefined,
  'ro.fixed': undefined,
  'ro.knockOff': undefined,
  'ro.knockLate': undefined,
  'ro.knockTurn': undefined,
  'ro.knockOwn': undefined,
  'sz.chosen': undefined,
  'sz.dealerOnly': { p: 'p1' },
  'sz.choosing': { p: 'p1' },
  'sz.knocked': { p: 'p1' },
  'sz.knockEarly': undefined,
  'sz.noPass': undefined,
  'bet.closed': undefined,
  'bet.notDone': undefined,
  'bet.twice': { on: 'p1' },
  'bet.targetDone': { p: 'p1' },
  'host.self': undefined,
  'host.bot': undefined,
  'host.offline': undefined,
  'host.unknown': undefined,
  'vote.fixed': { g: 'durak' },
  'heart.self': undefined,
  'heart.bot': undefined,
  'heart.unknown': undefined,
  'show.game': undefined,
  'show.few': undefined,
  'show.spun': undefined,
  'show.early': undefined,
  'show.private': undefined,
  'show.least': undefined,
  'show.length': undefined,
  'chat.word': undefined,
  'stake.fixed': undefined,
  'stake.pot': undefined,
  'stake.noAcc': undefined,
  'stake.wait': undefined,
  'stake.app': undefined,
  'stake.soon': undefined,
  'stake.low': undefined,
  'stake.locked': undefined,
  'stake.refund': undefined,
  'stake.dir': undefined,
  'stake.proof': undefined,
  'stake.table': undefined,
  'stake.unpaid': undefined,
  'acc.taken': undefined,
  'acc.locked': undefined,
};

/*
 * Kleiner HTML-Baum und CSS-Selektoren ohne DOM, für die Bausteine am Tisch (tests/unit/table.test.ts, hooks.test.ts).
 * Kann Tags, #id, .klasse, [attr], [attr=wert], [attr~=wert], :not(einfach), Nachfahre, > und Kommalisten. Gedacht für
 * eigenes, wohlgeformtes HTML aus den Bausteinen, kein allgemeiner Parser.
 */
export interface El {
  tag: string;
  attrs: Record<string, string>;
  kids: El[];
  parent: El | null;
}

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr']);

export function parseHTML(html: string): El {
  const root: El = { tag: '#root', attrs: {}, kids: [], parent: null };
  let cur = root;
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>/g)) {
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let up: El | null = cur;
      while (up && up !== root && up.tag !== tag) up = up.parent;
      if (up && up !== root) cur = up.parent ?? root;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) attrs[a[1]] = a[2] ?? '';
    const el: El = { tag, attrs, kids: [], parent: cur };
    cur.kids.push(el);
    if (!m[4] && !VOID_TAGS.has(tag)) cur = el;
  }
  return root;
}

interface Comp {
  tag?: string;
  ids: string[];
  cls: string[];
  attrs: { k: string; op: '' | '=' | '~='; v: string }[];
  not: Comp[];
}

/** Teilt an Zeichen auf oberster Ebene, also nicht in [] oder () */
function splitTop(s: string, at: (ch: string) => boolean): string[] {
  const out: string[] = [];
  let depth = 0;
  let buf = '';
  for (const ch of s) {
    if (ch === '[' || ch === '(') depth++;
    if (ch === ']' || ch === ')') depth--;
    if (!depth && at(ch)) {
      out.push(buf);
      buf = '';
    } else buf += ch;
  }
  out.push(buf);
  return out;
}

function parseComp(s: string): Comp {
  const c: Comp = { ids: [], cls: [], attrs: [], not: [] };
  const re = /^([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w:-]+)(?:(~?=)"?([^"\]]*)"?)?\]|:not\(([^)]*)\)/g;
  for (const m of s.matchAll(re)) {
    if (m[1]) c.tag = m[1].toLowerCase();
    else if (m[2]) c.ids.push(m[2]);
    else if (m[3]) c.cls.push(m[3]);
    else if (m[4]) c.attrs.push({ k: m[4], op: (m[5] ?? '') as '' | '=' | '~=', v: m[6] ?? '' });
    else if (m[7]) c.not.push(parseComp(m[7]));
  }
  return c;
}

function matchComp(el: El, c: Comp): boolean {
  const cls = (el.attrs.class ?? '').split(/\s+/);
  if (c.tag && el.tag !== c.tag) return false;
  if (c.ids.some((id) => el.attrs.id !== id)) return false;
  if (c.cls.some((x) => !cls.includes(x))) return false;
  for (const a of c.attrs) {
    const v = el.attrs[a.k];
    if (v == null) return false;
    if (a.op === '=' && v !== a.v) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.v)) return false;
  }
  return !c.not.some((n) => matchComp(el, n));
}

type Step = { c: Comp; comb: ' ' | '>' };

/** Passt el auf die Kette bis Index i, rückwärts gelesen */
function matchChain(el: El, steps: Step[], i: number): boolean {
  if (!matchComp(el, steps[i].c)) return false;
  if (i === 0) return true;
  const comb = steps[i].comb;
  for (let p = el.parent; p && p.tag !== '#root'; p = p.parent) {
    if (matchChain(p, steps, i - 1)) return true;
    if (comb === '>') return false;
  }
  return false;
}

function parseSel(sel: string): Step[] {
  const steps: Step[] = [];
  let comb: ' ' | '>' = ' ';
  for (const part of splitTop(sel.replace(/\s*>\s*/g, ' > ').trim(), (ch) => ch === ' ')) {
    if (!part) continue;
    if (part === '>') comb = '>';
    else {
      steps.push({ c: parseComp(part), comb });
      comb = ' ';
    }
  }
  return steps;
}

/** Alle Elemente im Baum, auf die der Selektor passt */
export function qsa(root: El, sel: string): El[] {
  const chains = splitTop(sel, (ch) => ch === ',').map(parseSel);
  const out: El[] = [];
  const walk = (el: El): void => {
    for (const k of el.kids) {
      if (chains.some((ch) => matchChain(k, ch, ch.length - 1))) out.push(k);
      walk(k);
    }
  };
  walk(root);
  return out;
}

/*
 * Ziehen (Runde 5 von 2.8, ziehen.md 7): gemeinsame Prüfungen für tests/unit/drop-<spiel>.test.ts. Jedes Spiel baut
 * seine Spielstände (dropStates plus eigene Grenzfälle) und Quellen und ruft dropProblems, leer heißt alles gut:
 *
 *   const TAP: TapWays = { cbsnap: ['cbsnapmode', 'cbm'], cbswap: ['cbm', 'cbswap'] };
 *   const cases = dropStates('cabo', 3, { rules: { cb: { snap: true } } }).map(({ st, me }) => ({
 *     st, me, srcs: cbSources(viewFor(st, me)),
 *   }));
 *   it('Ziehen hält die gemeinsamen Regeln', () => expect(dropProblems(cases, TAP)).toEqual([]));
 *
 * Die vier Prüfungen gibt es auch einzeln (dropSetProblems, dropHostProblems, dropSecretProblems, dropTapProblems).
 */

/** Ein Spielstand: voller Zustand beim Gastgeber, Blickwinkel `me` und die Quellen, die dort geprüft werden */
export interface DropCase {
  st: State;
  me: string;
  srcs: readonly DragKey[];
}

/**
 * Tipp-Weg je Aktion: die `data-act`-Namen, über die man denselben Zug mit Tippen und Knöpfen macht (WCAG 2.5.7),
 * in der Reihenfolge der Tipps. Jeder Name muss als `case` in onAction (src/ui/events.ts) stehen.
 */
export type TapWays = Partial<Record<ActionType, readonly string[]>>;

/** Höchstens so viele Funde je Prüfung, damit ein Fehler den Bericht nicht flutet */
const MAX_FINDINGS = 20;

const DROP_ZS_PLAIN = ['pile', 'table', 'transfer', 'hold'] as const;
const DROP_ZS_INDEX = ['up', 'hand', 'pair', 'mid', 'fig', 'joker'] as const;

/** Jedes denkbare Ziel zu einer Ansicht: alle Arten, Indizes 0 bis 9, Cabo-Plätze aller Leute mit IDs 0 bis 9 */
export function dropCandidates(v: View): DropKey[] {
  const ten = [...Array(10).keys()];
  return [
    ...DROP_ZS_PLAIN.map((z) => ({ z })),
    ...DROP_ZS_INDEX.flatMap((z) => ten.map((i) => ({ z, i }))),
    ...ten.map((i) => ({ z: 'fig' as const, i, lo: true as const })),
    ...v.players.flatMap((p) => ten.map((id) => ({ z: 'slot' as const, owner: p.id, id }))),
    ...v.players.map((p) => ({ z: 'seat' as const, id: p.id })),
    // Rausschmiss: der größte Ring hat 48 Felder, dazu bis zu vier im Ziel jeder Person
    ...(v.game === 'raus' ? [...Array(48).keys()].map((i) => ({ z: 'ort' as const, id: `ring:${i}` })) : []),
    ...(v.game === 'raus'
      ? v.players.flatMap((p) => ten.slice(0, 4).map((i) => ({ z: 'ort' as const, id: `${p.id}:ziel:${i}` })))
      : []),
  ];
}

/** Zufällige Spielstände einer Partie mit festem Zufall: alle `every` Schritte ein Stand je Platz */
export function dropStates(
  game: GameKind,
  seed: number,
  o: { players?: number; every?: number; max?: number; rules?: Extract<Action, { type: 'rules' }>['rules'] } = {},
): { st: State; me: string }[] {
  const rng = rngF(seed);
  const st = newState('h', 'Hanna');
  assert.equal(act(st, 'h', { type: 'game', game }, rng), null);
  assert.equal(act(st, 'h', { type: 'rules', rules: { turnSecs: 0, ...o.rules } }, rng), null);
  for (let i = 1; i < (o.players ?? 3); i++) assert.equal(addPlayer(st, `p${i}`, `Gast ${i}`), null);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  const out: { st: State; me: string }[] = [];
  const every = o.every ?? 5;
  const max = o.max ?? 90;
  for (let step = 0; st.phase !== 'over' && out.length < max && step < 5000; step++) {
    if (step % every === 0) for (const p of st.players) out.push({ st: structuredClone(st), me: p.id });
    if (st.sh?.win?.lock) act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
    if (st.dk?.end) {
      // Eigener Schritt: Damit kann die Partie zu Ende sein
      act(st, st.host, { type: 'dkunlock', id: st.dk.end.id }, rng);
      continue;
    }
    let moved = false;
    for (const p of st.players) {
      const a = botDecide(viewFor(st, p.id), rng, 'normal');
      if (a && !act(st, p.id, a, rng)) {
        moved = true;
        if (a.type !== 'ready') break;
      }
    }
    if (!moved) fallbackMove(st, st.players[st.turn]?.id ?? 'h', rng);
  }
  return out.slice(0, max);
}

const where = (c: DropCase, src: DragKey, dst?: DropKey): string =>
  `${c.st.phase} ${c.me} ${JSON.stringify(src)}${dst ? ` -> ${JSON.stringify(dst)}` : ''}`;

/** Alle Abwürfe eines Falls auf alle denkbaren Ziele */
function eachDrop(c: DropCase, fn: (src: DragKey, dst: DropKey, v: View) => void): void {
  const v = viewFor(c.st, c.me);
  const all = dropCandidates(v);
  for (const src of c.srcs) for (const dst of all) fn(src, dst, v);
}

/** 1. dropsFor ist genau die Menge der Ziele, für die dropOf ok liefert. Ohne canDrag kein Ziel. Nichts doppelt. */
export function dropSetProblems(cases: readonly DropCase[]): string[] {
  const out = new Set<string>();
  for (const c of cases) {
    const v = viewFor(c.st, c.me);
    const all = dropCandidates(v);
    for (const src of c.srcs) {
      const listed = dropsFor(v, c.me, src);
      const okAll = all.filter((d) => dropOf(v, c.me, src, d).ok);
      for (const d of listed) {
        if (!dropOf(v, c.me, src, d).ok) out.add(`${where(c, src, d)}: leuchtet, dropOf lehnt ab`);
        if (listed.filter((l) => sameDrop(l, d)).length > 1) out.add(`${where(c, src, d)}: doppelt in dropsFor`);
      }
      for (const d of okAll)
        if (!listed.some((l) => sameDrop(l, d))) out.add(`${where(c, src, d)}: dropOf ok, fehlt in dropsFor`);
      if (!canDrag(v, c.me, src) && okAll.length) out.add(`${where(c, src)}: nicht ziehbar, hat aber Ziele`);
    }
  }
  return [...out].slice(0, MAX_FINDINGS);
}

/** 2. Der Gastgeber ist die Wahrheit: Jeder gültige Abwurf geht dort durch (act auf einer Kopie liefert null). */
export function dropHostProblems(cases: readonly DropCase[]): string[] {
  const out = new Set<string>();
  for (const c of cases)
    eachDrop(c, (src, dst, v) => {
      const r = dropOf(v, c.me, src, dst);
      if (!r.ok) return;
      const e = act(structuredClone(c.st), c.me, r.a, rngF(1));
      if (e) out.add(`${where(c, src, dst)}: ${JSON.stringify(r.a)} lehnt der Gastgeber ab (${e.e})`);
    });
  return [...out].slice(0, MAX_FINDINGS);
}

/** Kartencode wie H7, S10 oder CA, auch aus Deck 2 */
const CARD_ARG = /^[CSHD](?:[2-9]|10|[BDKA])(?::2)?$/;

/** Alle Karten, die irgendwo in der Ansicht stehen, also alles, was `me` sehen darf */
export function cardsSeen(v: View): Set<string> {
  const out = new Set<string>();
  JSON.stringify(v, (_k, x: unknown) => {
    if (typeof x === 'string' && CARD_ARG.test(x)) out.add(x);
    return x;
  });
  return out;
}

/** Was Argumente verraten: Karten, die `me` nicht sieht, und Platz-IDs, die nicht am Tisch sitzen */
export function argLeaks(a: RejectArgs | undefined, v: View): string[] {
  const seen = cardsSeen(v);
  const ids = new Set(v.players.map((p) => p.id));
  const out: string[] = [];
  for (const [k, x] of Object.entries(a ?? {})) {
    if (typeof x !== 'string') continue;
    if (CARD_ARG.test(x) && !seen.has(x)) out.push(`${k}=${x} ist eine verdeckte Karte`);
    if ((k === 'p' || k === 'on') && !CARD_ARG.test(x) && !ids.has(x)) out.push(`${k}=${x} sitzt nicht am Tisch`);
  }
  return out;
}

/** 3. Geheimnis: Gründe und Etiketten nennen nur Karten, die `me` in der Ansicht hat, und nur Plätze am Tisch. */
export function dropSecretProblems(cases: readonly DropCase[]): string[] {
  const out = new Set<string>();
  for (const c of cases)
    eachDrop(c, (src, dst, v) => {
      const r = dropOf(v, c.me, src, dst);
      for (const leak of argLeaks(r.ok ? r.say.a : r.r.a, v))
        out.add(`${where(c, src, dst)}: ${r.ok ? r.say.k : r.r.e} ${leak}`);
    });
  return [...out].slice(0, MAX_FINDINGS);
}

let tapNames: Set<string> | null = null;

/** Alle `data-act`-Namen, die onAction in src/ui/events.ts kennt, dazu die Tipps der Stücke Spicker und Durak (GameUI.tap) */
export function tapActs(): Set<string> {
  const src = ['../../src/ui/events.ts', '../../src/ui/cabo/index.ts', '../../src/ui/durak/index.ts']
    .map((f) => readFileSync(new URL(f, import.meta.url), 'utf8'))
    .join('\n');
  tapNames ??= new Set([...src.matchAll(/case '([\w-]+)':/g)].map((m) => m[1]));
  return tapNames;
}

/** 4. Erreichbarkeit: Jede Aktion aus dropOf hat einen Tipp-Weg aus `tap`, jeder Name darin gibt es wirklich. */
export function dropTapProblems(cases: readonly DropCase[], tap: TapWays): string[] {
  const out = new Set<string>();
  const known = tapActs();
  for (const [type, names] of Object.entries(tap))
    for (const n of names ?? []) if (!known.has(n)) out.add(`${type}: data-act „${n}“ kennt onAction nicht`);
  for (const c of cases)
    eachDrop(c, (src, dst, v) => {
      const r = dropOf(v, c.me, src, dst);
      if (r.ok && !tap[r.a.type]?.length) out.add(`${r.a.type}: kein Tipp-Weg (${where(c, src, dst)})`);
    });
  return [...out].slice(0, MAX_FINDINGS);
}

/** Alle vier gemeinsamen Prüfungen fürs Ziehen, leere Liste heißt alles gut */
export function dropProblems(cases: readonly DropCase[], tap: TapWays): string[] {
  return [
    ...dropSetProblems(cases),
    ...dropHostProblems(cases),
    ...dropSecretProblems(cases),
    ...dropTapProblems(cases, tap),
  ];
}

/** Pasch: das Anwürfeln zu Beginn durchspielen, danach ist die Person dran, die die höchste Summe warf */
export function paSkipOpen(st: State, rng?: Rng): void {
  for (let i = 0; st.pa?.s?.k === 'open' && i < 100; i++) {
    const r = act(st, st.players[st.turn].id, { type: 'paroll' }, rng);
    if (r) throw new Error(`Anwürfeln abgelehnt: ${JSON.stringify(r)}`);
  }
}

/**
 * Partieende als Szene der Tischsprache: was vor der Enthüllung schon verrät, wer gewonnen oder verloren hat (`hidden`),
 * und was danach fehlt. `late` sind die Plätze, die erst mit dem letzten Zug fertig wurden.
 */
export function endFindings(
  szene: Record<string, unknown>,
  winner: string | null | undefined,
  hidden: boolean,
  late: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const seats = szene.plaetze as { id: string; zustaende: string[]; zeichen?: string[]; etikett?: { art: string } }[];
  for (const p of seats) {
    const has = (z: string): boolean => p.zustaende.includes(z);
    if (p.etikett?.art === 'tipp') out.push(`Tipps an ${p.id} nach dem Ende`);
    if (!hidden) {
      if (has('vorn') !== (p.id === winner)) out.push(`vorn an ${p.id} passt nicht zum Sieger`);
      if (has('fertig') && has('raus')) out.push(`${p.id} ist nach der Enthüllung noch blass`);
      continue;
    }
    if (has('vorn')) out.push(`vorn an ${p.id} vor der Enthüllung`);
    if (has('fertig') && !has('raus')) out.push(`${p.id} ist vor der Enthüllung nicht mehr blass`);
    if (!late.includes(p.id)) continue;
    const said = JSON.stringify(p).toLowerCase();
    if (has('fertig') || has('raus') || p.etikett?.art === 'schlicht') out.push(`Platz von ${p.id} vor der Enthüllung`);
    if ([TABLE.crown.toLowerCase(), 'krone'].some((x) => said.includes(x)))
      out.push(`Krone an ${p.id} vor der Enthüllung`);
    if (seats.some((_, i) => said.includes(TABLE.tag.place(i + 1).toLowerCase())))
      out.push(`${p.id} liest seinen Platz vor der Enthüllung`);
  }
  return out;
}

/** Steckt in Namen und Zahlen, wenn ein Test prüft, dass nichts davon als HTML ankommt */
export const BAD = '<img src=x onerror=alert(1)>';
/** Felder, in denen immer ein Name steht */
export const NAMES = new Set(['name', 'fn', 'tn', 'onName']);

/** Rohe Namen erst nach der Regel, als kämen sie an ihr vorbei. Dazu die beiden Felder, die nur in ihrer Logart ein Name sind */
export function rawNames(x: unknown, name: string, key = ''): unknown {
  if (!x || typeof x !== 'object' || key === 'cosm') return x;
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o))
    if (NAMES.has(k) || key === 'names' || (o.k === 'takeover' && k === 'from') || (o.k === 'kick' && k === 'out'))
      o[k] = name;
    else rawNames(o[k], name, k);
  return o;
}
