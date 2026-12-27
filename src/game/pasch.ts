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
 *   pa = { dice: fünfmal 0, held: fünfmal false, roll: 0, t: 0, r: 1, P: je Platz {}, x: {} }, mit „Würfe aufsparen“
 *   dazu sv: {}.
 *
 * move(st, pid, pi, a, rng): act() hat nur den Platz geprüft. move ruft zuerst paWhyNot (derselbe Grund wie für
 *   Knöpfe und KI), dann:
 *   paroll   Mit `keep` (nur ab dem zweiten Wurf, im ersten wird es übergangen) erst held genau auf diese Indizes
 *            setzen. Jeden nicht gehaltenen Würfel mit rnd(rng) neu werfen (Augen 1 bis 6), roll++, Log
 *            { k: 'paroll', p, d: alle fünf Würfel, r: roll, h: gehaltene Indizes } (h nur, wenn welche gehalten).
 *   pahold   held[i] umschalten. Kein Logeintrag.
 *   pascore  pts = paScore(dice, f, card, rules, roll), x = paExtra(dice, card, rules). card[f] = pts, x[pid] += x
 *            (fehlt bei 0), Log { k: 'pascore', p, f, pts, x?, srv? }. Mit „Würfe aufsparen“ wird sv[pid] zu dem, was
 *            von paRollsOf übrig ist. Dann t++, r = 1 + Math.floor(t / Zahl der Plätze), Würfel
 *            wieder fünfmal 0, held fünfmal false, roll 0, st.turn auf den nächsten Platz. Ist t gleich Plätze mal
 *            Felder dieser Partie (PA_FIELDS oder PA_SHORT), sind alle Blöcke voll: Partieende.
 *   Alles andere, auch das Schnautz-Passen ('pass' beginnt mit „pa“, deshalb nie startsWith('pa')): rj('any.unknown').
 *
 * paWhyNot(t, pid, a) in dieser Reihenfolge, ohne etwas zu ändern, auf State wie View:
 *   phaseReject(t), nicht dran: rj('any.notYourTurn'), dann je Aktion
 *   paroll   roll === paRollsOf(t, pid), also PA_ROLLS samt Guthaben: pa.noRolls (mit n, sobald es mehr als PA_ROLLS
 *            sind). keep (ab dem zweiten Wurf) kein Array aus ganzen Zahlen 0 bis 4 ohne
 *            Doppel: pa.noDie. Wären danach alle fünf gehalten: pa.allHeld.
 *   pahold   roll === 0: pa.noRoll. i keine ganze Zahl 0 bis 4: pa.noDie.
 *   pascore  roll === 0: pa.noRoll. f kein Feld dieser Partie (rules.pa.short: nur PA_SHORT): pa.noField. Schon
 *            eingetragen: pa.taken. Joker erzwingt: passendes oberes Feld frei und f ist ein anderes:
 *            rj('pa.joker', { n: Augen }). Oberes Feld f gewählt, obwohl unten noch etwas frei ist: pa.jokerLow.
 *   Sonst null. Fremde Aktionsarten: any.unknown.
 *
 * Joker („Weitere Pasche“): gilt, wenn alle fünf Würfel gleich sind, rules.pa.more an ist, die Partie nicht kurz ist
 *   und im Block schon Pasch mit mindestens PA_FIXED.pasch (50, serviert 55) steht. Dann gibt es PA_EXTRA dazu (mit
 *   rules.pa.hundred PA_EXTRA_BIG) und der Wurf zählt in jedem freien unteren Feld voll (Full House 25, kleine Straße 30,
 *   große 40, Dreier-, Viererpasch und Chance die Summe) oder im passenden oberen Feld (Augen mal 5), frei wählbar wie bei
 *   Schmidt-Kniffel. Mit rules.pa.force (Yahtzee) muss er zuerst ins passende obere Feld, ist das voll, unten hin
 *   (pa.joker, pa.jokerLow), ist unten nichts frei, 0 in ein freies oberes. Ohne diese Bedingungen zählt ein
 *   Fünferpasch wie jeder andere Wurf. Steht bei Pasch eine 0, gibt es weder Bonus noch Joker.
 *
 * Hausregeln: rules.pa.call („Mit Ansage“): Nach dem ersten Wurf darf erst weitergewürfelt werden, wenn das Feld
 *   angesagt ist (pacall, Log pacall, pa.callFirst), eingetragen wird dann nur dort (pa.called). rules.pa.order („Von
 *   oben nach unten“): Ansagen und Eintragen nur ins oberste freie Feld (pa.order). rules.pa.drop ändert die Regeln
 *   nicht, nur die Anzeige.
 *
 * Zusatzregeln (2.33):
 *   rules.pa.save („Würfe aufsparen“): Was von PA_ROLLS plus Guthaben übrig bleibt, ist das neue Guthaben des Platzes
 *     (pa.sv), ohne Obergrenze. Wie viele Würfe der Zug hat, sagt überall paRollsOf (src/game/clock.ts).
 *   rules.pa.served („Serviert“): Full House, kleine oder große Straße, Viererpasch oder Pasch im ersten Wurf geben
 *     PA_SERVED mehr, direkt im Feld (paServed, im Verlauf `srv`). Es zählt, was die Würfel wirklich zeigen: Ein
 *     weiterer Pasch bekommt als Full House oder Straße nichts dazu, als Viererpasch schon. Nicht in der kurzen Partie.
 *   rules.pa.low („Wenigste Punkte gewinnen“): Sieg, Plätze, Krone, Letzte, Revanche und die Abbruch-Wertung (pts)
 *     umgekehrt, im Stechen gewinnt die kleinste Summe. Bonus und weitere Pasche zählen wie immer, das Anwürfeln bleibt.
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
 *   roll === 0, dann das erlaubte Feld (paWhyNot null) mit den meisten Punkten (mit pa.low den wenigsten), bei
 *   Gleichstand das erste nach PA_FIELDS. Nicht dran: any.notYourTurn.
 * waiting(t): in 'play' die ID der Person am Zug, sonst [].   live(t): alle Plätze mit Block in t.pa.P.
 * nextRound: nichts (keine Rundenpause).
 *
 * Hilfen für KI, Tisch und Tests, alle rein, ohne Zufall und auf State wie View nutzbar:
 *   paScore(dice, f, card, rules, roll)  Punkte für f mit diesen Würfeln, Joker eingerechnet, ohne Zusatzbonus. `roll`
 *                                  ist der Wurf im Zug, nur im ersten gibt es etwas für „Serviert“
 *   paServed(dice, f, rules, roll) was davon auf „Serviert“ entfällt, PA_SERVED oder 0
 *   paExtra(dice, card, rules)     PA_EXTRA, wenn dieser Wurf ein weiterer Pasch nach der Joker-Bedingung ist, sonst 0
 *   paOpen(card, rules)            freie Felder dieser Partie in PA_FIELDS-Reihenfolge
 *   paUpper(card)                  Summe der oberen Felder
 *   paTotal(card, extra)           Summe aller Felder plus Bonus oben plus Zusatzbonus `extra` (pa.x[pid] ?? 0)
 *   paWhyNot(t, pid, a)            siehe oben
 *
 * Uhr pro Wurf: src/game/clock.ts nimmt pa.t und pa.roll in den Schlüssel, nach dem letzten erlaubten Wurf gibt es die
 *   halbe Zeit mehr. Nach Ablauf spielt src/net/clock.ts (playFor) den ganzen restlichen Zug mit der KI zu Ende, notfalls
 *   über auto(). Im Anwürfeln und Stechen läuft die Uhr je Wurf weiter.
 *
 * Tests: tests/unit/pasch.test.ts (alle Felder, Bonus, Joker, kurze Partie, Partieende, Ablehnungen), dazu
 *   tests/unit/view.test.ts mit dem vollsten Pasch-Tisch (8 Plätze, volle Blöcke) und PLAYABLE in
 *   tests/unit/helpers.ts mit Pasch, sobald die Tests registerLogic aufrufen.
 */
import { rnd } from './cards';
import { paRollsOf } from './clock';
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
  PA_SERVED,
  PA_SHORT,
  PA_UPPER,
} from './constants';
import { setReign } from './games';
import { P250 } from './momente';
import type { GameLogic } from './lazy-games';
import { phaseReject, rj, type Reject } from './reject';
import { offerRematch, settleDuel } from './rematch';
import { addLog, countGame, pIdx, startSeats, statsOf } from './state';
import type { Action, ActResult, PaCard, PaField, PaFling, PaRules, PaState, Rng, State, Table } from './types';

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
  r.more && !r.short && isPasch(dice) && (card.pasch ?? 0) >= (PA_FIXED.pasch ?? 0);

/** Joker-Pflicht: Ein weiterer Pasch muss zuerst in sein oberes Feld. Ansagen geht nur, was man auch eintragen dürfte */
function jokerWhyNot(dice: readonly number[], card: PaCard, f: PaField, r: PaRules): Reject | null {
  if (!r.force || !joker(dice, card, r)) return null;
  const up = `n${dice[0]}` as PaField;
  if (!has(card, up)) return f === up ? null : rj('pa.joker', { n: dice[0] });
  return PA_UPPER.includes(f) && PA_LOWER.some((x) => !has(card, x)) ? rj('pa.jokerLow') : null;
}

/** Zeigen die Würfel wirklich, was `f` verlangt? Ein Joker zählt hier nicht */
function fits(dice: readonly number[], f: PaField): boolean {
  const c = counts(dice);
  switch (f) {
    case 'k3':
      return Math.max(...c) >= 3;
    case 'k4':
      return Math.max(...c) >= 4;
    case 'full':
      return c.includes(3) && c.includes(2);
    case 'small':
      return run(dice) >= 4;
    case 'large':
      return run(dice) >= 5;
    case 'pasch':
      return isPasch(dice);
    default:
      return true;
  }
}

/** Felder, die im ersten Wurf mit „Serviert“ mehr geben */
export const PA_SERVE: readonly PaField[] = ['k4', 'full', 'small', 'large', 'pasch'];

/** „Serviert“: so viel mehr gibt `f` mit diesem Wurf, 0 ohne die Regel, nach dem ersten Wurf oder wenn er nicht passt */
export const paServed = (dice: readonly number[], f: PaField, rules: PaRules, roll: number): number =>
  rules.served && !rules.short && roll === 1 && PA_SERVE.includes(f) && fits(dice, f) ? PA_SERVED : 0;

export function paScore(dice: readonly number[], f: PaField, card: PaCard, rules: PaRules, roll = 0): number {
  return plain(dice, f, card, rules) + paServed(dice, f, rules, roll);
}

function plain(dice: readonly number[], f: PaField, card: PaCard, rules: PaRules): number {
  const s = sum(dice);
  const ok = fits(dice, f);
  const J = joker(dice, card, rules);
  switch (f) {
    case 'n1':
    case 'n2':
    case 'n3':
    case 'n4':
    case 'n5':
    case 'n6': {
      const k = Number(f[1]);
      return counts(dice)[k] * k;
    }
    case 'k3':
    case 'k4':
      return ok ? s : 0;
    case 'full':
    case 'small':
    case 'large':
      return J || ok ? (PA_FIXED[f] ?? 0) : 0;
    case 'pasch':
      return ok ? (PA_FIXED.pasch ?? 0) : 0;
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
  const max = paRollsOf(t, pid);
  const noRolls = P.roll >= max ? rj('pa.noRolls', max > PA_ROLLS ? { n: max } : undefined) : null;
  switch (a.type) {
    case 'pashake':
      if (noRolls) return noRolls;
      return P.roll > 0 && P.held.every(Boolean) ? rj('pa.allHeld') : null;
    case 'paroll': {
      if (noRolls) return noRolls;
      if (P.roll === 0) return null;
      if (R.call && !P.c) return rj('pa.callFirst');
      if (a.keep !== undefined && !okKeep(a.keep)) return rj('pa.noDie');
      const keep = a.keep;
      const held = keep ? P.held.map((_, i) => keep.includes(i)) : P.held;
      return held.every(Boolean) ? rj('pa.allHeld') : null;
    }
    case 'pahold':
      if (P.roll === 0) return rj('pa.noRoll');
      // Nach dem letzten Wurf gibt es nichts mehr zu halten, nur noch einzutragen
      if (noRolls) return noRolls;
      return Number.isInteger(a.i) && a.i >= 0 && a.i < PA_DICE ? null : rj('pa.noDie');
    case 'pacall': {
      if (!R.call) return rj('pa.noCall');
      if (P.roll === 0) return rj('pa.noRoll');
      if (P.c) return rj('pa.callDone');
      if (noRolls) return noRolls;
      return fieldWhyNot(P.P[pid], a.f, R) ?? jokerWhyNot(P.dice, P.P[pid], a.f, R);
    }
    case 'pascore': {
      if (P.roll === 0) return rj('pa.noRoll');
      const why = fieldWhyNot(P.P[pid], a.f, R);
      if (why) return why;
      // Angesagt ist angesagt: Fällt der Pasch erst danach, geht das Feld der Joker-Pflicht vor, sonst gäbe es keins mehr
      if (P.c) return a.f === P.c ? null : rj('pa.called');
      return jokerWhyNot(P.dice, P.P[pid], a.f, R);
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
  st.pa = {
    ...fresh(),
    t: 0,
    r: 1,
    P: Object.fromEntries(ids.map((id) => [id, {}])),
    x: {},
    ...(rulesOf(st).save ? { sv: {} } : {}),
  };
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
  const pts = paScore(P.dice, f, card, r, P.roll);
  const srv = paServed(P.dice, f, r, P.roll) > 0;
  // Vor dem Eintragen rechnen: Wer gerade Pasch einträgt, bekommt dafür noch keinen Zusatzbonus
  const x = paExtra(P.dice, card, r);
  card[f] = pts;
  if (x) P.x[pid] = (P.x[pid] ?? 0) + x;
  addLog(st, { k: 'pascore', p: pid, f, pts, ...(x ? { x } : {}), ...(srv ? { srv } : {}) });
  if (r.save) P.sv = { ...P.sv, [pid]: paRollsOf(st, pid) - P.roll };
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

/** Stand eines Platzes zum Vergleichen, mehr ist besser: mit „Wenigste Punkte gewinnen“ negativ */
const rankPts = (t: Table, id: string): number =>
  t.pa?.P[id] ? (rulesOf(t).low ? -1 : 1) * paTotal(t.pa.P[id], t.pa.x[id] ?? 0) : 0;

/** Wer vorn liegt, in Sitzreihenfolge */
function topOf(st: State, P: PaState): string[] {
  const ids = st.players.map((p) => p.id).filter((id) => P.P[id]);
  const best = Math.max(...ids.map((id) => rankPts(st, id)));
  return ids.filter((id) => rankPts(st, id) === best);
}

/**
 * Stechen (Entscheidung des Users 8.12.2026, jede Person würfelt selbst): Wurf von `pid` mit allen fünf Würfeln, Log
 * paroll mit `s`. Haben alle dieser Runde geworfen, fasst `pastich` die Runde zusammen. Die höchste Summe gewinnt (mit
 * „Wenigste Punkte gewinnen“ die kleinste), sonst stechen die Besten noch einmal.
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
  const sumOf = (id: string): number => (rulesOf(st).low && !open ? -1 : 1) * sum(S.d[id]);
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

/** Partie vorbei: Wer vorn liegt (rankPts), gewinnt und bekommt die Krone, bei Gleichstand vorn `won` aus dem Stechen. */
function paEnd(st: State, P: PaState, won?: string): void {
  st.phase = 'over';
  st.turn = -1;
  const ids = st.players.map((p) => p.id).filter((id) => P.P[id]);
  const tot = (id: string): number => rankPts(st, id);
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
  // Mit „Würfe aufsparen“ wären 250 Punkte geschenkt, mit „Wenigste Punkte gewinnen“ sind sie ein Unglück (a0, 26.12.2026)
  const R = rulesOf(st);
  if (st.mo && !R.save && !R.low)
    for (const id of ids) if (tot(id) > 250) for (const M of [st.mo, st.mo.k]) if (M) M.m[P250 + id] = '1';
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

/** Ersatzzug: würfelt, falls noch nicht geschehen, und trägt das erlaubte Feld ein, das am meisten bringt. */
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
  let bestPts = -Infinity;
  const R = rulesOf(st);
  for (const f of fieldsOf(R)) {
    if (paWhyNot(st, pid, { type: 'pascore', f })) continue;
    const pts = (R.low ? -1 : 1) * paScore(P.dice, f, card, R, P.roll);
    if (pts > bestPts) [best, bestPts] = [f, pts];
  }
  return best ? move(st, pid, pi, { type: 'pascore', f: best }, rng) : rj('any.unknown');
}

const waiting = (t: Table): string[] => {
  const id = t.phase === 'play' && t.pa ? t.players[t.turn]?.id : undefined;
  return id ? [id] : [];
};

export const paLogic: GameLogic = {
  begin,
  nextRound: () => {},
  move,
  auto,
  waiting,
  live: (t) => (t.pa ? t.players.filter((p) => t.pa?.P[p.id]) : []),
  resetRules: () => ({ pa: { ...DEFAULT_RULES.pa } }),
  pts: rankPts,
};
