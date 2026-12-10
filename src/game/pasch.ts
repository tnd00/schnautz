/*
 * Pasch (Plan Hub, Stufe 1): Spiellogik ohne DOM, Netz und KI. Das Stück src/ui/pasch/index.ts trägt `paLogic` in
 * src/game/lazy-games.ts ein. Unit-Tests und Simulation importieren diese Datei direkt und rufen selbst
 * registerLogic('pasch', paLogic) auf, dort gibt es kein Nachladen.
 *
 * VERTRAG (Typen in src/game/types.ts: PaField, PaRules, PaCard, PaState, Aktionen pa*, Logeinträge pa*. Zahlen in
 * src/game/constants.ts unter PA_*. Ablehnungen pa.* in src/game/reject.ts mit Texten in src/content/texts/reject.ts)
 *
 * Zustand `st.pa`, alles offen, viewFor gibt ihn unverändert weiter. Wer dran ist, sagt `st.turn` (Index in
 * st.players). Pasch kennt nur die Phasen 'play' und 'over', eine Rundenpause ('end') gibt es nicht. `st.round` bleibt
 * 0, die Runde steht in `pa.r`. `st.last` bleibt null, die Oberfläche liest die Logeinträge. Niemand scheidet aus, wer
 * geht, spielt als KI weiter (toBot), die Zahl der Plätze bleibt also die ganze Partie gleich.
 *
 * begin(st, rng, keepOffline) wie cbStart: Plätze aus startSeats(st, keepOffline). Weniger als MIN_SEATS:
 *   rj('seat.tooFew', { min: MIN_SEATS }), mehr als MAX_SEATS.pasch: rj('seat.tooMany', { max, g: 'pasch' }).
 *   Jeder Platz out=false, ready=false, place=0. st.games++, st.round=0, winner, result und last auf null, Log
 *   { k: 'game', g: st.games, game: 'pasch' }. Dann phase 'play', st.turn zufällig über rnd(rng), und
 *   pa = { dice: fünfmal 0, held: fünfmal false, roll: 0, t: 0, r: 1, P: je Platz {}, x: {} }.
 *
 * move(st, pid, pi, a, rng): act() hat nur den Platz geprüft. move ruft zuerst paWhyNot (derselbe Grund wie für
 *   Knöpfe und KI), dann:
 *   paroll   Mit `keep` (nur ab dem zweiten Wurf, im ersten wird es übergangen) erst held genau auf diese Indizes
 *            setzen. Jeden nicht gehaltenen Würfel mit rnd(rng) neu werfen (Augen 1 bis 6), roll++, Log
 *            { k: 'paroll', p, d: alle fünf Würfel, r: roll, h: gehaltene Indizes } (h nur, wenn welche gehalten).
 *   pahold   held[i] umschalten. Kein Logeintrag.
 *   pascore  pts = paScore(dice, f, card, rules), x = paExtra(dice, card, rules). card[f] = pts, x[pid] += x (fehlt
 *            bei 0), Log { k: 'pascore', p, f, pts, x? }. Dann t++, r = 1 + Math.floor(t / Zahl der Plätze), Würfel
 *            wieder fünfmal 0, held fünfmal false, roll 0, st.turn auf den nächsten Platz. Ist t gleich Plätze mal
 *            Felder dieser Partie (PA_FIELDS oder PA_SHORT), sind alle Blöcke voll: Partieende.
 *   Alles andere, auch das Schnautz-Passen ('pass' beginnt mit „pa“, deshalb nie startsWith('pa')): rj('any.unknown').
 *
 * paWhyNot(t, pid, a) in dieser Reihenfolge, ohne etwas zu ändern, auf State wie View:
 *   phaseReject(t), nicht dran: rj('any.notYourTurn'), dann je Aktion
 *   paroll   roll === PA_ROLLS: pa.noRolls. keep (ab dem zweiten Wurf) kein Array aus ganzen Zahlen 0 bis 4 ohne
 *            Doppel: pa.noDie. Wären danach alle fünf gehalten: pa.allHeld.
 *   pahold   roll === 0: pa.noRoll. i keine ganze Zahl 0 bis 4: pa.noDie.
 *   pascore  roll === 0: pa.noRoll. f kein Feld dieser Partie (rules.pa.short: nur PA_SHORT): pa.noField. Schon
 *            eingetragen: pa.taken. Joker erzwingt: passendes oberes Feld frei und f ist ein anderes:
 *            rj('pa.joker', { n: Augen }). Oberes Feld f gewählt, obwohl unten noch etwas frei ist: pa.jokerLow.
 *   Sonst null. Fremde Aktionsarten: any.unknown.
 *
 * Joker („Weitere Pasche“): gilt, wenn alle fünf Würfel gleich sind, rules.pa.more an ist, die Partie nicht kurz ist
 *   und im Block schon Pasch mit PA_FIXED.pasch (50) steht. Dann gibt es PA_EXTRA dazu (mit rules.pa.hundred
 *   PA_EXTRA_BIG) und der Wurf zählt in jedem freien unteren Feld voll (Full House 25, kleine Straße 30, große 40,
 *   Dreier-, Viererpasch und Chance die Summe) oder im passenden oberen Feld (Augen mal 5), frei wählbar wie bei
 *   Schmidt-Kniffel. Mit rules.pa.force (Yahtzee) muss er zuerst ins passende obere Feld, ist das voll, unten hin
 *   (pa.joker, pa.jokerLow), ist unten nichts frei, 0 in ein freies oberes. Ohne diese Bedingungen zählt ein
 *   Fünferpasch wie jeder andere Wurf. Steht bei Pasch eine 0, gibt es weder Bonus noch Joker.
 *
 * Hausregeln: rules.pa.call („Mit Ansage“): Nach dem ersten Wurf darf erst weitergewürfelt werden, wenn das Feld
 *   angesagt ist (pacall, Log pacall, pa.callFirst), eingetragen wird dann nur dort (pa.called). rules.pa.order („Von
 *   oben nach unten“): Ansagen und Eintragen nur ins oberste freie Feld (pa.order). rules.pa.drop ändert die Regeln
 *   nicht, nur die Anzeige.
 *
 * Anwürfeln (wie bei Kniffel): begin setzt pa.s mit k 'open', alle werfen einmal (paroll mit o), die höchste Summe
 *   beginnt (Log paopen mit first), bei Gleichstand werfen die Besten nochmal (paopen ohne first). Danach t = 0.
 *
 * Felder: n1 bis n6 die Summe dieser Augen, k3 und k4 die Summe aller Augen bei mindestens drei oder vier gleichen,
 *   full PA_FIXED.full bei drei plus zwei gleichen (zwei verschiedene Werte), small bei vier in Folge, large bei fünf
 *   in Folge, pasch bei fünf gleichen, chance immer die Summe. Passt der Wurf nicht, gibt das Feld 0 (Streichen).
 *   Bonus oben: PA_BONUS, wenn paUpper(card) mindestens PA_BONUS_AT ist (auch in der kurzen Partie).
 *
 * Partieende in der festen Reihenfolge wie cbEnd: phase 'over', turn -1, Sieger mit den meisten Punkten (paTotal,
 *   bei Gleichstand vorn entscheidet das Stechen: Logeinträge `pastich` vor `paend`),
 *   place je Platz (1 plus Zahl der Besseren, wer das Stechen verliert, wird Zweiter), setReign(st, 'pasch', winner) nur mit Sieger
 *   (Krone, keine Schande), wins++ beim Sieger, countGame(st, 'pasch', winner), statsOf(p, 'pasch').places, Log
 *   { k: 'paend', p: winner, again? } (again: der bisherige Kronenträger gewinnt wieder), settleDuel(st), mit Sieger
 *   offerRematch(st, Plätze mit den wenigsten Punkten). Tipps gibt es bei Pasch nicht.
 *
 * auto(st, pid, rng) für abgelaufene Uhr, Offline und abgelehnte KI-Züge: beendet den ganzen Zug. Würfelt, falls
 *   roll === 0, dann das erlaubte Feld (paWhyNot null) mit den meisten Punkten, bei Gleichstand das erste nach
 *   PA_FIELDS. Nicht dran: any.notYourTurn.
 * waiting(t): in 'play' die ID der Person am Zug, sonst [].   live(t): alle Plätze mit Block in t.pa.P.
 * duel(st, by, vs): mehr Punkte (paTotal) gewinnt, gleich ist 'tie'.   nextRound: nichts (keine Rundenpause).
 *
 * Hilfen für KI, Tisch und Tests, alle rein, ohne Zufall und auf State wie View nutzbar:
 *   paScore(dice, f, card, rules)  Punkte für f mit diesen Würfeln, Joker eingerechnet, ohne Zusatzbonus
 *   paExtra(dice, card, rules)     PA_EXTRA, wenn dieser Wurf ein weiterer Pasch nach der Joker-Bedingung ist, sonst 0
 *   paOpen(card, rules)            freie Felder dieser Partie in PA_FIELDS-Reihenfolge
 *   paUpper(card)                  Summe der oberen Felder
 *   paTotal(card, extra)           Summe aller Felder plus Bonus oben plus Zusatzbonus `extra` (pa.x[pid] ?? 0)
 *   paWhyNot(t, pid, a)            siehe oben
 *
 * Uhr pro Wurf: src/game/clock.ts nimmt pa.t und pa.roll in den Schlüssel, nach dem letzten Wurf gibt es die halbe
 *   Zeit mehr. Nach Ablauf spielt src/net/clock.ts (playFor) den ganzen restlichen Zug mit der KI zu Ende, notfalls
 *   über auto(). Im Anwürfeln und Stechen läuft die Uhr je Wurf weiter.
 *
 * Tests: tests/unit/pasch.test.ts (alle Felder, Bonus, Joker, kurze Partie, Partieende, Ablehnungen), dazu
 *   tests/unit/view.test.ts mit dem vollsten Pasch-Tisch (8 Plätze, volle Blöcke) und PLAYABLE in
 *   tests/unit/helpers.ts mit Pasch, sobald die Tests registerLogic aufrufen.
 */
import { rnd } from './cards';
import {
  DEFAULT_RULES,
  MAX_SEATS,
  MIN_SEATS,
  PA_BONUS,
  PA_BONUS_AT,
  PA_DICE,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIELDS,
  PA_FIXED,
  PA_LOWER,
  PA_ROLLS,
  PA_SHORT,
  PA_UPPER,
} from './constants';
import { setReign } from './games';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj, type Reject } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, PaCard, PaField, PaFling, PaRules, PaState, Player, Rng, State, Table } from './types';

const rulesOf = (t: Pick<Table, 'rules'>): PaRules => t.rules.pa ?? DEFAULT_RULES.pa;
const fieldsOf = (r: PaRules): readonly PaField[] => (r.short ? PA_SHORT : PA_FIELDS);
const has = (card: PaCard, f: PaField): boolean => card[f] !== undefined;
const fresh = (): Pick<PaState, 'dice' | 'held' | 'roll'> => ({
  dice: Array<number>(PA_DICE).fill(0),
  held: Array<boolean>(PA_DICE).fill(false),
  roll: 0,
});

const sum = (dice: readonly number[]): number => dice.reduce((a, b) => a + b, 0);
/** Wie oft jede Augenzahl liegt, Index 1 bis 6 */
function counts(dice: readonly number[]): number[] {
  const c = Array<number>(7).fill(0);
  dice.forEach((d) => d >= 1 && d <= 6 && c[d]++);
  return c;
}
/** Längste Folge verschiedener Augen hintereinander */
function run(dice: readonly number[]): number {
  const c = counts(dice);
  let best = 0;
  for (let i = 1, n = 0; i <= 6; i++) best = Math.max(best, (n = c[i] ? n + 1 : 0));
  return best;
}
const isPasch = (dice: readonly number[]): boolean =>
  dice.length === PA_DICE && dice[0] >= 1 && dice.every((d) => d === dice[0]);
/** Weiterer Pasch nach „Weitere Pasche“: zählt als Joker und gibt PA_EXTRA */
const joker = (dice: readonly number[], card: PaCard, r: PaRules): boolean =>
  r.more && !r.short && isPasch(dice) && card.pasch === PA_FIXED.pasch;

export function paScore(dice: readonly number[], f: PaField, card: PaCard, rules: PaRules): number {
  const c = counts(dice);
  const s = sum(dice);
  const J = joker(dice, card, rules);
  const most = Math.max(...c);
  switch (f) {
    case 'n1':
    case 'n2':
    case 'n3':
    case 'n4':
    case 'n5':
    case 'n6': {
      const k = Number(f[1]);
      return c[k] * k;
    }
    case 'k3':
      return most >= 3 ? s : 0;
    case 'k4':
      return most >= 4 ? s : 0;
    case 'full':
      return J || (c.includes(3) && c.includes(2)) ? (PA_FIXED.full ?? 0) : 0;
    case 'small':
      return J || run(dice) >= 4 ? (PA_FIXED.small ?? 0) : 0;
    case 'large':
      return J || run(dice) >= 5 ? (PA_FIXED.large ?? 0) : 0;
    case 'pasch':
      return isPasch(dice) ? (PA_FIXED.pasch ?? 0) : 0;
    case 'chance':
      return s;
  }
}

export const paExtra = (dice: readonly number[], card: PaCard, rules: PaRules): number =>
  joker(dice, card, rules) ? (rules.hundred ? PA_EXTRA_BIG : PA_EXTRA) : 0;

export const paOpen = (card: PaCard, rules: PaRules): PaField[] => fieldsOf(rules).filter((f) => !has(card, f));

export const paUpper = (card: PaCard): number => PA_UPPER.reduce((a, f) => a + (card[f] ?? 0), 0);

export function paTotal(card: PaCard, extra = 0): number {
  const all = PA_FIELDS.reduce((a, f) => a + (card[f] ?? 0), 0);
  return all + (paUpper(card) >= PA_BONUS_AT ? PA_BONUS : 0) + extra;
}

const okKeep = (k: unknown): k is number[] =>
  Array.isArray(k) && k.every((i) => Number.isInteger(i) && i >= 0 && i < PA_DICE) && new Set(k).size === k.length;

/** Darf `f` überhaupt in diesen Block (Feld der Partie, frei, Reihenfolge)? Gilt fürs Ansagen und Eintragen */
function fieldWhyNot(card: PaCard | undefined, f: PaField, r: PaRules): Reject | null {
  if (!card) return rj('any.unknown');
  if (!fieldsOf(r).includes(f)) return rj('pa.noField');
  if (has(card, f)) return rj('pa.taken');
  if (r.order && paOpen(card, r)[0] !== f) return rj('pa.order');
  return null;
}

export function paWhyNot(t: Table, pid: string, a: Action): Reject | null {
  const ph = phaseReject(t);
  if (ph) return ph;
  const P = t.pa;
  if (!P) return rj('any.unknown');
  if (t.players[t.turn]?.id !== pid) return rj('any.notYourTurn');
  // Stechen: nur ein Wurf mit allen fünf, halten und eintragen gibt es nicht
  if (P.s) return a.type === 'paroll' || a.type === 'pashake' ? null : rj(P.s.k === 'open' ? 'pa.open' : 'pa.stich');
  const R = rulesOf(t);
  switch (a.type) {
    case 'pashake':
      if (P.roll >= PA_ROLLS) return rj('pa.noRolls');
      return P.roll > 0 && P.held.every(Boolean) ? rj('pa.allHeld') : null;
    case 'paroll': {
      if (P.roll >= PA_ROLLS) return rj('pa.noRolls');
      if (P.roll === 0) return null;
      if (R.call && !P.c) return rj('pa.callFirst');
      if (a.keep !== undefined && !okKeep(a.keep)) return rj('pa.noDie');
      const keep = a.keep;
      const held = keep ? P.held.map((_, i) => keep.includes(i)) : P.held;
      return held.every(Boolean) ? rj('pa.allHeld') : null;
    }
    case 'pahold':
      if (P.roll === 0) return rj('pa.noRoll');
      // Nach dem dritten Wurf gibt es nichts mehr zu halten, nur noch einzutragen
      if (P.roll >= PA_ROLLS) return rj('pa.noRolls');
      return Number.isInteger(a.i) && a.i >= 0 && a.i < PA_DICE ? null : rj('pa.noDie');
    case 'pacall': {
      if (!R.call) return rj('pa.noCall');
      if (P.roll === 0) return rj('pa.noRoll');
      if (P.c) return rj('pa.callDone');
      if (P.roll >= PA_ROLLS) return rj('pa.noRolls');
      return fieldWhyNot(P.P[pid], a.f, R);
    }
    case 'pascore': {
      if (P.roll === 0) return rj('pa.noRoll');
      const card = P.P[pid];
      const r = R;
      const why = fieldWhyNot(card, a.f, r);
      if (why) return why;
      if (P.c && a.f !== P.c) return rj('pa.called');
      // Angesagt ist angesagt: Mit Ansage geht das angesagte Feld der Joker-Pflicht vor, sonst gäbe es kein Feld mehr
      if (r.force && !P.c && joker(P.dice, card, r)) {
        const up = `n${P.dice[0]}` as PaField;
        if (!has(card, up)) return a.f === up ? null : rj('pa.joker', { n: P.dice[0] });
        if (PA_UPPER.includes(a.f) && PA_LOWER.some((f) => !has(card, f))) return rj('pa.jokerLow');
      }
      return null;
    }
    default:
      return rj('any.unknown');
  }
}

function begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  const keep = startSeats(st, keepOffline);
  if (keep.length < MIN_SEATS) return rj('seat.tooFew', { min: MIN_SEATS });
  if (keep.length > MAX_SEATS.pasch) return rj('seat.tooMany', { max: MAX_SEATS.pasch, g: 'pasch' });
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
  addLog(st, { k: 'game', g: st.games, game: 'pasch' });
  st.phase = 'play';
  const ids = st.players.map((p) => p.id);
  st.pa = { ...fresh(), t: 0, r: 1, P: Object.fromEntries(ids.map((id) => [id, {}])), x: {} };
  // Anwürfeln wie bei Kniffel: alle werfen einmal, die höchste Summe beginnt. Wer zuerst wirft, ist gleich
  const from = Math.floor(rnd(rng) * ids.length);
  const order = [...ids.slice(from), ...ids.slice(0, from)];
  st.pa.s = { top: order, ids: order, d: {}, k: 'open' };
  st.turn = pIdx(st, order[0]);
  return null;
}

function move(st: State, pid: string, _pi: number, a: Action, rng?: Rng): ActResult {
  const why = paWhyNot(st, pid, a);
  if (why) return why;
  const P = st.pa as PaState;
  switch (a.type) {
    case 'paroll': {
      const fl = flingOf(a.fl);
      delete P.shk;
      if (P.s) {
        stichRoll(st, P, pid, fl, rng);
        return null;
      }
      const keep = a.keep;
      if (P.roll > 0 && keep) P.held = P.held.map((_, i) => keep.includes(i));
      P.dice = P.dice.map((d, i) => (P.held[i] ? d : 1 + Math.floor(rnd(rng) * 6)));
      P.roll++;
      const h = P.held.flatMap((x, i) => (x ? [i] : []));
      addLog(st, { k: 'paroll', p: pid, d: [...P.dice], r: P.roll, ...(h.length ? { h } : {}), ...(fl ? { fl } : {}) });
      return null;
    }
    case 'pacall':
      P.c = a.f;
      addLog(st, { k: 'pacall', p: pid, f: a.f });
      return null;
    case 'pashake':
      // Einmal je Wurf hörbar, jedes weitere Schütteln bis zum Wurf bleibt still
      if (!P.shk) {
        P.shk = true;
        addLog(st, { k: 'pashake', p: pid });
      }
      return null;
    case 'pahold':
      P.held[a.i] = !P.held[a.i];
      return null;
    case 'pascore':
      score(st, P, pid, a.f);
      return null;
    default:
      return rj('any.unknown');
  }
}

function score(st: State, P: PaState, pid: string, f: PaField): void {
  const r = rulesOf(st);
  const card = P.P[pid];
  const pts = paScore(P.dice, f, card, r);
  // Vor dem Eintragen rechnen: Wer gerade Pasch einträgt, bekommt dafür noch keinen Zusatzbonus
  const x = paExtra(P.dice, card, r);
  card[f] = pts;
  if (x) P.x[pid] = (P.x[pid] ?? 0) + x;
  addLog(st, { k: 'pascore', p: pid, f, pts, ...(x ? { x } : {}) });
  Object.assign(P, fresh());
  delete P.shk;
  delete P.c;
  P.t++;
  const n = st.players.length;
  P.r = Math.min(fieldsOf(r).length, 1 + Math.floor(P.t / n));
  if (!Object.values(P.P).every((c) => !paOpen(c, r).length)) {
    st.turn = (st.turn + 1) % n;
    return;
  }
  const top = topOf(st, P);
  if (top.length > 1) {
    P.s = { top, ids: top, d: {} };
    st.turn = pIdx(st, top[0]);
  } else paEnd(st, P);
}

/** Richtung und Schwung einer Geste, gerundet und begrenzt. Alles andere zählt als Wurf ohne Geste. */
function flingOf(x: unknown): PaFling | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const { a, v } = x as Record<string, unknown>;
  if (typeof a !== 'number' || typeof v !== 'number' || !Number.isFinite(a) || !Number.isFinite(v)) return undefined;
  return { a: Math.max(-180, Math.min(180, Math.round(a))), v: Math.max(0, Math.min(100, Math.round(v))) };
}

/** Wer vorn liegt, in Sitzreihenfolge */
function topOf(st: State, P: PaState): string[] {
  const ids = st.players.map((p) => p.id).filter((id) => P.P[id]);
  const tot = (id: string): number => paTotal(P.P[id], P.x[id] ?? 0);
  const high = Math.max(...ids.map(tot));
  return ids.filter((id) => tot(id) === high);
}

/**
 * Stechen (Entscheidung des Users 8.12.2026, jede Person würfelt selbst): Wurf von `pid` mit allen fünf Würfeln, Log
 * paroll mit `s`. Haben alle dieser Runde geworfen, fasst `pastich` die Runde zusammen. Die höchste Summe gewinnt,
 * sonst stechen die Besten noch einmal.
 */
function stichRoll(st: State, P: PaState, pid: string, fl: PaFling | undefined, rng?: Rng): void {
  const S = P.s!;
  P.dice = P.dice.map(() => 1 + Math.floor(rnd(rng) * 6));
  P.held = P.held.map(() => false);
  S.d[pid] = [...P.dice];
  const open = S.k === 'open';
  addLog(st, {
    k: 'paroll',
    p: pid,
    d: [...P.dice],
    r: 1,
    ...(open ? { o: true as const } : { s: true as const }),
    ...(fl ? { fl } : {}),
  });
  P.t++;
  const next = S.ids.find((id) => !S.d[id]);
  if (next) {
    st.turn = pIdx(st, next);
    return;
  }
  const sumOf = (id: string): number => sum(S.d[id]);
  const best = Math.max(...S.ids.map(sumOf));
  const left = S.ids.filter((id) => sumOf(id) === best);
  if (open) {
    addLog(st, { k: 'paopen', d: S.d, ...(left.length === 1 ? { first: left[0] } : {}) });
    if (left.length > 1) {
      P.s = { top: S.top, ids: left, d: {}, k: 'open' };
      st.turn = pIdx(st, left[0]);
      return;
    }
    delete P.s;
    Object.assign(P, fresh());
    P.t = 0;
    st.turn = pIdx(st, left[0]);
    return;
  }
  addLog(st, { k: 'pastich', d: S.d });
  const o = { ...S.o };
  const n = 1 + Math.max(0, ...Object.values(o));
  S.ids.filter((id) => !left.includes(id)).forEach((id) => (o[id] = n));
  if (left.length > 1) {
    P.s = { top: S.top, ids: left, d: {}, o };
    st.turn = pIdx(st, left[0]);
  } else {
    S.o = o;
    paEnd(st, P, left[0]);
  }
}

/** Partie vorbei: die meisten Punkte gewinnen und bekommen die Krone, bei Gleichstand vorn `won` aus dem Stechen. */
function paEnd(st: State, P: PaState, won?: string): void {
  st.phase = 'over';
  st.turn = -1;
  const ids = st.players.map((p) => p.id).filter((id) => P.P[id]);
  const tot = (id: string): number => paTotal(P.P[id], P.x[id] ?? 0);
  const top = P.s?.top ?? topOf(st, P);
  const winner = won ?? top[0] ?? null;
  const again = !!winner && st.reigns?.pasch?.win === winner;
  st.winner = winner;
  ids.forEach((id) => {
    const p = st.players[pIdx(st, id)];
    if (!p) return;
    p.place = 1 + ids.filter((x) => tot(x) > tot(id)).length;
    // Im Stechen zählt, wer länger durchhielt: der Sieger und alle, die später ausschieden, stehen davor
    const o = P.s?.o ?? {};
    if (top.length > 1 && top.includes(id) && id !== winner)
      p.place += top.filter((x) => x === winner || (o[x] ?? 0) > (o[id] ?? 0)).length;
  });
  if (winner) setReign(st, 'pasch', winner);
  if (winner) {
    const wp = st.players[pIdx(st, winner)];
    if (wp) wp.wins = (wp.wins || 0) + 1;
  }
  // W33: Letzte nach Platz der Endwertung, Gleiche alle. Teilen sich alle Platz 1, ist keiner Letzter
  const worst = Math.max(...ids.map((id) => st.players[pIdx(st, id)]?.place ?? 0));
  countGame(st, 'pasch', winner, worst > 1 ? ids.filter((id) => st.players[pIdx(st, id)]?.place === worst) : []);
  st.players.forEach((p) => {
    if (!p.place) return;
    const ps = statsOf(p, 'pasch');
    ps.places = (ps.places ?? 0) + p.place;
  });
  addLog(st, { k: 'paend', p: winner ?? undefined, ...(again ? { again: true } : {}) });
  settleDuel(st);
  const low = Math.min(...ids.map(tot));
  if (winner)
    offerRematch(
      st,
      ids.filter((id) => tot(id) === low),
    );
}

/** Ersatzzug: würfelt, falls noch nicht geschehen, und trägt das erlaubte Feld mit den meisten Punkten ein. */
function auto(st: State, pid: string, rng?: Rng): ActResult {
  const P = st.pa;
  if (!P) return rj('any.unknown');
  const why = phaseReject(st) ?? (st.players[st.turn]?.id === pid ? null : rj('any.notYourTurn'));
  if (why) return why;
  const pi = pIdx(st, pid);
  if (P.roll === 0 || P.s) {
    // Anwürfeln und Stechen: Der eine Wurf ist der ganze Zug, auch wenn danach dieselbe Person beginnt
    const once = !!P.s;
    const err = move(st, pid, pi, { type: 'paroll' }, rng);
    if (err || once || st.phase !== 'play' || st.players[st.turn]?.id !== pid) return err;
  }
  if (P.c && !paWhyNot(st, pid, { type: 'pascore', f: P.c }))
    return move(st, pid, pi, { type: 'pascore', f: P.c }, rng);
  const card = P.P[pid];
  let best: PaField | null = null;
  let bestPts = -1;
  for (const f of fieldsOf(rulesOf(st))) {
    if (paWhyNot(st, pid, { type: 'pascore', f })) continue;
    const pts = paScore(P.dice, f, card, rulesOf(st));
    if (pts > bestPts) [best, bestPts] = [f, pts];
  }
  return best ? move(st, pid, pi, { type: 'pascore', f: best }, rng) : rj('any.unknown');
}

const waiting = (t: Table): string[] => {
  const id = t.phase === 'play' && t.pa ? t.players[t.turn]?.id : undefined;
  return id ? [id] : [];
};

function duel(st: State, by: Player, vs: Player): 'won' | 'lost' | 'tie' {
  const P = st.pa;
  if (!P?.P[by.id] || !P.P[vs.id]) return 'tie';
  const b = paTotal(P.P[by.id], P.x[by.id] ?? 0);
  const v = paTotal(P.P[vs.id], P.x[vs.id] ?? 0);
  return b > v ? 'won' : b < v ? 'lost' : 'tie';
}

export const paLogic: GameLogic = {
  begin,
  nextRound: () => {},
  move,
  auto,
  waiting,
  live: (t) => (t.pa ? t.players.filter((p) => t.pa?.P[p.id]) : []),
  resetRules: () => ({ pa: { ...DEFAULT_RULES.pa } }),
  duel,
  pts: (t, id) => (t.pa?.P[id] ? paTotal(t.pa.P[id], t.pa.x[id] ?? 0) : 0),
};
