/*
 * Schocken: Spiellogik ohne DOM, Netz und KI. Lädt nach wie Pasch, das Stück src/ui/schocken/index.ts trägt `scLogic`
 * ein. Unit-Tests rufen selbst registerLogic('schocken', scLogic) auf.
 *
 * VERTRAG (Typen in src/game/types.ts: ScRules, ScState, ScCup, ScLift, Aktionen sc*, Logeinträge sc*. Zahlen in
 * constants.ts unter SC_*. Ablehnungen sc.* in reject.ts)
 *
 * Gespielt wird mit drei Würfeln und 13 Deckeln um zwei Hälften. Wer in einer Hälfte alle Deckel hat, verliert sie.
 * Verlieren zwei Verschiedene, spielen nur sie das Finale. Wer beide verliert oder das Finale, verliert die Partie.
 *
 * Zustand `st.sc`, alles offen. Wer dran ist, sagt `st.turn`. Phasen: 'play', zwischen den Hälften 'end' (Bereit), dann
 *   'over'. Zwischen den Runden gibt es keine Phase: Nach dem Lüften ist der Stand sofort in der nächsten Runde, die
 *   Pause macht die Anzeige. Niemand scheidet aus der Partie aus, wer geht, spielt als KI weiter.
 *
 * Verdeckter Wurf: Der letzte erlaubte Wurf liegt unter dem Becher. Im Stand steht dann nur, dass geworfen wurde, die
 *   Augen sind 0 und fallen erst beim Lüften, in einem Schritt mit Deckeln, Zählern und Plätzen. Vorher gibt es sie
 *   nirgends, auch nicht beim Gastgeber, im Verlauf oder in einem Stand für die Übergabe.
 *
 * begin: Plätze wie bei Pasch, dann Anwürfeln in einem Schritt: alle werfen, der niedrigste Wurf beginnt, bei
 *   Gleichstand stechen die Gleichen (scopen je Runde).
 *
 * Ein Zug: höchstens SC_ROLLS Würfe, nach der ersten Person höchstens so viele, wie sie gebraucht hat (`max`).
 *   scthrow  wirft alles, was nicht rausgelegt ist. Was rausgelegt ist, liegt ab jetzt fest (`fix`). Der letzte erlaubte
 *            Wurf beendet den Zug.
 *   schold   Würfel rauslegen oder zurücknehmen, bis zum nächsten Wurf
 *   scturn   Zwei Sechsen aus dem letzten Wurf: eine wird zur festen Eins, die andere geht zurück, danach muss
 *            weitergeworfen werden. Eine dritte Sechs bleibt liegen. Mit rules.sc.three werden aus dreien zwei Einsen.
 *   scstand  stehen lassen. Bei der ersten Person setzt das die Vorgabe
 *   „Aus einem Wurf“ (`one`): Beim letzten Wurf lag nichts fest.
 *
 * Lüften, sobald alle fertig sind: Der niedrigste Wurf bekommt so viele Deckel, wie der höchste wert ist (scValue), erst
 *   aus der Mitte (höchstens den Rest), danach vom höchsten Wurf. Schock aus: alle Deckel, auch die verteilten. Gleiche
 *   Würfe: weniger Versuche sind mehr, dann der frühere. Ist die Mitte leer, spielt nur weiter, wer Deckel hat. Die
 *   nächste Runde beginnt, wer Deckel bekam, die nächste Hälfte, wer die letzte verlor.
 *
 * Partieende in fester Reihenfolge wie dkEnd: Plätze, setReign, Zähler, scend, settleDuel, offerRematch. Letzte Person
 *   ist, wer verloren hat, davor steht, wer die andere Hälfte verlor. Alle übrigen nach kassierten Deckeln (`got`, zählt
 *   jeden Deckel, auch wieder abgegebene), dann höchsten Würfen (`top`), dann bestem Wurf (`best`). Erst danach teilen
 *   sie sich einen Platz. Bei geteiltem ersten Platz bleibt die Krone, wo sie ist, außer bei der Person, die verliert.
 *
 * auto(): ganzer Zug für Uhr, Offline und abgelehnte KI-Züge: werfen und stehen lassen, sobald es geht.
 * pts (Abbruch): weniger verlorene Hälften, dann weniger kassierte Deckel.
 */
import { rnd } from './cards';
import { DEFAULT_RULES, MAX_SEATS, MIN_SEATS, SC_AUTO_ONE, SC_CAPS, SC_DICE, SC_ROLLS } from './constants';
import { reignOf, setReign } from './games';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj, type Reject } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, PaFling, Rng, ScCup, ScLift, ScRules, ScState, State, Table } from './types';

const rulesOf = (t: Pick<Table, 'rules'>): ScRules => t.rules.sc ?? DEFAULT_RULES.sc;
const die = (rng?: Rng): number => 1 + Math.floor(rnd(rng) * 6);
const three = (rng?: Rng): number[] => Array.from({ length: SC_DICE }, () => die(rng));
const fresh = (): Pick<ScState, 'dice' | 'held' | 'fix' | 'roll'> => ({
  dice: Array<number>(SC_DICE).fill(0),
  held: Array<boolean>(SC_DICE).fill(false),
  fix: [],
  roll: 0,
});

/** So viele Hälften hat die Partie: automatisch zwei, mit vielen Leuten eine. Um Coins immer zwei (server, 26.12.2026) */
export const scHalves = (t: Pick<Table, 'rules' | 'players'>): number =>
  t.rules.stake ? 2 : rulesOf(t).halves || (t.players.length >= SC_AUTO_ONE ? 1 : 2);

/** So viele Würfe hat dieser Zug höchstens */
export const scLimit = (S: Pick<ScState, 'max'>): number => S.max || SC_ROLLS;

export type ScKind = 'aus' | 'nine' | 'jule' | 'schock' | 'general' | 'doof' | 'street' | 'plain';

/** Was ein Wurf ist: `v` zum Vergleichen (mehr ist höher), `c` Deckel, die er kostet */
export interface ScValue {
  k: ScKind;
  v: number;
  c: number;
}

export function scValue(cup: Pick<ScCup, 'd' | 'one'>, R: ScRules): ScValue {
  const [a, b, c] = [...cup.d].sort((x, y) => y - x);
  // Noch verdeckt: zählt als nichts
  if (!c) return { k: 'plain', v: 0, c: 1 };
  if (a === 1) return { k: 'aus', v: R.hand && cup.one ? 8001 : 8000, c: SC_CAPS };
  if (b === 1) return a === 2 ? { k: 'doof', v: R.doof ? 4000 : 2000, c: 2 } : { k: 'schock', v: 5000 + a, c: a };
  if (cup.one) {
    if (R.nine && a === 2 && b === 2) return { k: 'nine', v: 7000, c: 9 };
    if (R.jule && a === 4 && b === 2 && c === 1) return { k: 'jule', v: 6000, c: 7 };
    if (a === c) return { k: 'general', v: 3000 + a, c: 3 };
    if (a === b + 1 && b === c + 1) return { k: 'street', v: 1000 + a, c: 2 };
  }
  return { k: 'plain', v: a * 100 + b * 10 + c, c: 1 };
}

/** Becher vom höchsten zum niedrigsten, `ids` in der Reihenfolge des Werfens. Verdeckte stehen hinten */
export function scRank(cups: Record<string, ScCup>, ids: readonly string[], R: ScRules): string[] {
  const v = (id: string): number => scValue(cups[id], R).v;
  return [...ids].sort((x, y) => v(y) - v(x) || cups[x].n - cups[y].n || ids.indexOf(x) - ids.indexOf(y));
}

/** Wer in dieser Hälfte noch dabei ist: im Finale nur die beiden, bei leerer Mitte nur, wer Deckel hat */
export const scIn = (t: Pick<Table, 'players' | 'sc'>): string[] => {
  const S = t.sc;
  if (!S) return [];
  return t.players
    .map((p) => p.id)
    .filter((id) => id in S.P && (S.half < 3 || S.lost.includes(id)) && (S.pot > 0 || S.P[id] > 0));
};

/** Sechsen aus dem letzten Wurf, die man drehen könnte */
const sixes = (S: ScState): number[] => S.dice.flatMap((d, i) => (d === 6 && !S.fix.includes(i) ? [i] : []));

/** Darf Würfel `i` rausgelegt werden? */
function holdWhyNot(S: ScState, i: unknown, R: ScRules): Reject | null {
  if (!Number.isInteger(i) || !S.dice[i as number]) return rj('sc.noDie');
  if (S.fix.includes(i as number)) return rj('sc.fixed');
  return R.ones && S.dice[i as number] !== 1 ? rj('sc.onesOnly') : null;
}

export function scWhyNot(t: Table, pid: string, a: Action): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  const S = t.sc;
  if (!S) return rj('any.unknown');
  const now = t.players[t.turn]?.id;
  if (now !== pid) return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  const R = rulesOf(t);
  const none = S.roll === 0 ? rj('sc.noRoll') : null;
  switch (a.type) {
    case 'scshake':
    case 'scthrow': {
      if (none) return null;
      let held = S.held;
      if (a.type === 'scthrow' && a.keep !== undefined) {
        const keep: unknown = a.keep;
        if (!Array.isArray(keep) || new Set(keep).size !== keep.length) return rj('sc.noDie');
        for (const i of keep) {
          const why = S.fix.includes(i as number) ? null : holdWhyNot(S, i, R);
          if (why) return why;
        }
        held = S.held.map((_, i) => keep.includes(i) || S.fix.includes(i));
      }
      return held.every(Boolean) ? rj('sc.allHeld') : null;
    }
    case 'schold':
      // Auch zurücknehmen nur mit einer echten Stelle: `i` kommt ungeprüft vom Gast
      if (none || ![0, 1, 2].includes(a.i)) return none ?? rj('sc.noDie');
      return S.held[a.i] && !S.fix.includes(a.i) ? null : holdWhyNot(S, a.i, R);
    case 'scstand':
      return none ?? (S.must ? rj('sc.must') : null);
    case 'scturn':
      return none ?? (S.must ? rj('sc.must') : sixes(S).length < 2 ? rj('sc.noSixes') : null);
    default:
      return rj('any.unknown');
  }
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.schocken) return rj('seat.tooMany', { max: MAX_SEATS.schocken, g: 'schocken' });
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
  addLog(st, { k: 'game', g: st.games, game: 'schocken' });
  st.phase = 'play';
  const zero = (): Record<string, number> => Object.fromEntries(keep.map((p) => [p.id, 0]));
  const S: ScState = {
    ...fresh(),
    half: 1,
    r: 1,
    t: 0,
    pot: SC_CAPS,
    P: zero(),
    order: [],
    max: 0,
    cups: {},
    lost: [],
    had: [],
    got: zero(),
    top: zero(),
    best: zero(),
  };
  st.sc = S;
  startRound(st, S, open(st, rng));
  return null;
}

/** Anwürfeln: Der niedrigste Wurf beginnt, Gleiche stechen. Nach 20 Runden (nur mit festem Zufall) beginnt die erste Person */
function open(st: State, rng?: Rng): string {
  const R = rulesOf(st);
  let ids = st.players.map((p) => p.id);
  for (let k = 0; ; k++) {
    const w = Object.fromEntries(ids.map((id) => [id, three(rng)]));
    const v = (id: string): number => scValue({ d: w[id], one: true }, R).v;
    const low = Math.min(...ids.map(v));
    ids = ids.filter((id) => v(id) === low);
    const first = ids.length === 1 || k >= 20 ? ids[0] : undefined;
    addLog(st, { k: 'scopen', w, ...(first ? { first } : {}) });
    if (first) return first;
  }
}

function startRound(st: State, S: ScState, first: string): void {
  const ids = scIn(st);
  const i = Math.max(0, ids.indexOf(first));
  S.order = [...ids.slice(i), ...ids.slice(0, i)];
  S.cups = {};
  S.max = 0;
  Object.assign(S, fresh());
  st.turn = pIdx(st, S.order[0]);
}

function move(st: State, pid: string, _pi: number, a: Action, rng?: Rng): ActResult {
  const why = scWhyNot(st, pid, a);
  if (why) return why;
  const S = st.sc as ScState;
  switch (a.type) {
    case 'scthrow':
      toss(st, S, pid, a, rng);
      return null;
    case 'scshake':
      // Einmal je Wurf hörbar, wie bei Pasch
      if (!S.shk) {
        S.shk = true;
        addLog(st, { k: 'scshake', p: pid });
      }
      return null;
    case 'schold':
      S.held[a.i] = !S.held[a.i];
      return null;
    case 'scturn': {
      const six = sixes(S);
      const c = rulesOf(st).three && six.length === 3 ? 2 : 1;
      for (const i of six.slice(0, c)) {
        S.dice[i] = 1;
        S.held[i] = true;
        S.fix.push(i);
      }
      S.dice[six[c]] = 0;
      S.held[six[c]] = false;
      S.must = true;
      addLog(st, { k: 'scturn', p: pid, c });
      return null;
    }
    case 'scstand': {
      const max = !S.max;
      if (max) S.max = S.roll;
      addLog(st, { k: 'scstand', p: pid, r: S.roll, ...(max ? { max } : {}) });
      endTurn(st, S, pid, rng);
      return null;
    }
    default:
      return rj('any.unknown');
  }
}

function toss(st: State, S: ScState, pid: string, a: Extract<Action, { type: 'scthrow' }>, rng?: Rng): void {
  if (S.roll > 0 && a.keep) S.held = S.held.map((_, i) => a.keep!.includes(i) || S.fix.includes(i));
  delete S.lift;
  delete S.must;
  delete S.shk;
  S.fix = S.held.flatMap((x, i) => (x ? [i] : []));
  S.roll++;
  // Der letzte erlaubte Wurf bleibt unter dem Becher, seine Augen gibt es noch nicht
  const hidden = S.roll >= scLimit(S);
  S.dice = S.dice.map((d, i) => (S.held[i] ? d : hidden ? 0 : die(rng)));
  const fl = flingOf(a.fl);
  addLog(st, {
    k: 'scthrow',
    p: pid,
    r: S.roll,
    c: SC_DICE - S.fix.length,
    ...(hidden ? { u: true as const } : { d: [...S.dice] }),
    ...(S.fix.length ? { h: [...S.fix] } : {}),
    ...(fl ? { fl } : {}),
  });
  if (!hidden) return;
  S.max ||= S.roll;
  endTurn(st, S, pid, rng);
}

/** Richtung und Schwung einer Geste, gerundet und begrenzt wie bei Pasch */
function flingOf(x: unknown): PaFling | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const { a, v } = x as Record<string, unknown>;
  if (typeof a !== 'number' || typeof v !== 'number' || !Number.isFinite(a) || !Number.isFinite(v)) return undefined;
  return { a: Math.max(-180, Math.min(180, Math.round(a))), v: Math.max(0, Math.min(100, Math.round(v))) };
}

function endTurn(st: State, S: ScState, pid: string, rng?: Rng): void {
  S.cups[pid] = { d: [...S.dice], n: S.roll, ...(S.fix.length ? {} : { one: true as const }) };
  S.t++;
  Object.assign(S, fresh());
  delete S.shk;
  const next = S.order.find((id) => !S.cups[id]);
  if (next) st.turn = pIdx(st, next);
  else lift(st, S, rng);
}

/** Alle Becher hoch. Ein Schritt: verdeckte Würfel fallen, Deckel wandern, Zähler stehen */
function lift(st: State, S: ScState, rng?: Rng): void {
  const R = rulesOf(st);
  for (const id of S.order) S.cups[id].d = S.cups[id].d.map((d) => d || die(rng));
  const rank = scRank(S.cups, S.order, R);
  const hi = rank[0];
  const lo = rank[rank.length - 1];
  const { k: kind, c } = scValue(S.cups[hi], R);
  const L: ScLift = { half: S.half, r: S.r, m: S.max, w: S.cups, hi, lo, c: 0 };
  if (kind === 'aus') {
    L.c = SC_CAPS - S.P[lo];
    L.all = true;
    for (const id of Object.keys(S.P)) S.P[id] = 0;
    S.P[lo] = SC_CAPS;
    S.pot = 0;
  } else {
    L.c = Math.min(c, S.pot || S.P[hi]);
    if (S.pot) S.pot -= L.c;
    else {
      S.P[hi] -= L.c;
      L.from = hi;
    }
    S.P[lo] += L.c;
  }
  S.got[lo] += L.c;
  S.top[hi]++;
  for (const id of S.order) S.best[id] = Math.max(S.best[id], scValue(S.cups[id], R).v);
  if (!S.had.includes(lo)) S.had.push(lo);
  S.lift = L;
  addLog(st, { k: 'sclift', ...structuredClone(L) });
  if (S.P[lo] === SC_CAPS) return endHalf(st, S, lo);
  S.r++;
  startRound(st, S, lo);
}

function endHalf(st: State, S: ScState, lo: string): void {
  const all = S.half < 3 ? Object.keys(S.P) : S.lost;
  addLog(st, { k: 'schalf', p: lo, half: S.half, z: all.filter((id) => !S.had.includes(id)) });
  if (S.half < 3) S.lost.push(lo);
  if (S.half === 3 || scHalves(st) === 1 || (S.half === 2 && S.lost[0] === lo)) return scEnd(st, S, lo);
  st.phase = 'end';
  st.turn = -1;
  st.players.forEach((p) => (p.ready = false));
}

function nextRound(st: State): void {
  const S = st.sc;
  if (!S || st.phase !== 'end') return;
  const first = S.lost[S.lost.length - 1];
  S.half++;
  S.r = 1;
  S.pot = SC_CAPS;
  S.had = [];
  delete S.lift;
  for (const id of Object.keys(S.P)) S.P[id] = 0;
  st.phase = 'play';
  st.players.forEach((p) => (p.ready = false));
  startRound(st, S, first);
  addLog(st, { k: 'scnew', p: first, half: S.half, ids: [...S.order] });
}

function scEnd(st: State, S: ScState, loser: string): void {
  st.phase = 'over';
  st.turn = -1;
  const ids = st.players.map((p) => p.id).filter((id) => id in S.P);
  const second = S.lost.find((id) => id !== loser);
  const rest = ids.filter((id) => id !== loser && id !== second);
  const better = (x: string, y: string): boolean =>
    (S.got[y] - S.got[x] || S.top[x] - S.top[y] || S.best[x] - S.best[y]) > 0;
  const place = (id: string): number =>
    id === loser ? ids.length : id === second ? rest.length + 1 : 1 + rest.filter((x) => better(x, id)).length;
  const first = ids.filter((id) => place(id) === 1);
  const winner = first.length === 1 ? first[0] : null;
  const old = reignOf(st)?.win ?? null;
  st.winner = winner;
  for (const p of st.players) {
    if (!(p.id in S.P)) continue;
    p.place = place(p.id);
    if (p.id === winner) p.wins = (p.wins || 0) + 1;
  }
  setReign(st, 'schocken', winner ?? (old === loser ? null : old), loser);
  countGame(st, 'schocken', winner, [loser]);
  for (const p of st.players) {
    if (!p.place || p.late) continue;
    const ps = statsOf(p, 'schocken');
    ps.places = (ps.places ?? 0) + p.place;
    if (p.id === loser) ps.lost = (ps.lost ?? 0) + 1;
  }
  st.players.forEach((p) => (p.ready = false));
  addLog(st, {
    k: 'scend',
    p: loser,
    ...(winner ? { w: winner, ...(old === winner ? { again: true as const } : {}) } : {}),
  });
  settleDuel(st);
  offerRematch(st, [loser]);
}

function auto(st: State, pid: string, rng?: Rng): ActResult {
  const S = st.sc;
  if (!S || st.players[st.turn]?.id !== pid) return rj('any.notYourTurn');
  const t = S.t;
  while (st.phase === 'play' && S.t === t) {
    const why = move(st, pid, 0, { type: S.roll && !S.must ? 'scstand' : 'scthrow' }, rng);
    if (why) return why;
  }
  return null;
}

export const scLogic: GameLogic = {
  begin,
  nextRound,
  move,
  auto,
  waiting: (t) => (t.phase === 'play' && t.sc && t.players[t.turn] ? [t.players[t.turn].id] : []),
  // Wer in dieser Hälfte raus ist, spielt die nächste wieder mit. Im Finale sind es nur noch zwei
  live: (t) => t.players.filter((p) => !!t.sc && p.id in t.sc.P && (t.sc.half < 3 || t.sc.lost.includes(p.id))),
  resetRules: () => ({ sc: { ...DEFAULT_RULES.sc } }),
  pts: (t, id) => (t.sc && id in t.sc.P ? -(1000 * t.sc.lost.filter((x) => x === id).length + (t.sc.got[id] ?? 0)) : 0),
};
