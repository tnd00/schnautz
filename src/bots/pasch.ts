/*
 * KI für Pasch (Plan Hub, Stufe 1). Entscheidet nur aus der Ansicht `v`, bei Pasch liegt ohnehin alles offen. Das
 * Stück src/ui/pasch/index.ts trägt botPasch in src/bots/lazy.ts ein. Unit-Tests und Simulation laden das Stück über
 * tests/unit/helpers.ts.
 *
 * VERTRAG (Regeln, Aktionen und Hilfen stehen oben in src/game/pasch.ts):
 *   botPasch(v, rng, lvl): Action | null
 *   - null, wenn v.pa fehlt, v.phase nicht 'play' ist oder v.players[v.turn]?.id !== v.me. Bereitmelden nach der
 *     Partie macht botDecide (src/bots/index.ts) selbst.
 *   - v.pa.roll === 0: { type: 'paroll' }.
 *   - Sonst { type: 'pascore', f } oder, solange v.pa.roll < paRollsOf (mit Guthaben mehr als PA_ROLLS),
 *     { type: 'paroll', keep } mit genau den Indizes, die sie halten will (keep ersetzt das Halten in einem Schritt,
 *     pahold schickt die KI nie). keep darf nicht alle fünf Würfel enthalten (pa.allHeld), dann lieber eintragen.
 *   - Nur erlaubte Felder (paWhyNot null). Die KI rechnet Punkte und Joker selbst nach dem Vertrag in
 *     src/game/pasch.ts, weil sie dieselbe Frage für alle 252 Würfe stellt. tests/unit/bot-pasch.test.ts gleicht das
 *     mit paWhyNot ab, sobald die Logik steht.
 *   - Stufen aus BOT_CFG (src/bots/config.ts): `mistake` ist die Wahrscheinlichkeit für einen schwächeren Zug.
 *     'strong' weicht nur auf fast gleich gute Züge aus. 'normal' hält wie 'strong', trägt aber in NORMAL_GREEDY der
 *     Züge die meisten Punkte jetzt ein, ohne an Bonus und spätere Felder zu denken. 'weak' schaut nur einen Wurf
 *     voraus, trägt auch mal zu früh ein und hält ungünstig. Am Tisch spielt 'normal'. Zufall nur über botRand(rng).
 *     Kalibrierung mit npm run sim (tests/sim/bots.sim.ts): strong schlägt normal in rund 60 Prozent der Partien zu
 *     zweit, normal schlägt weak in über 80, strong schlägt weak in fast 90.
 *   - Zusatzregeln (2.33): „Würfe aufsparen“ rechnet mit allen Würfen, die noch da sind, und zieht von jedem weiteren
 *     ab, was er gespart in einem späteren Zug wert ist (savePrice), im letzten eigenen Zug nichts. „Serviert“ zählt
 *     beim Eintragen nach dem ersten Wurf mit. „Wenigste Punkte gewinnen“ hat eigene Durchschnittswerte (LOW_CHANCE):
 *     Fast jedes Feld lässt sich mit 0 füllen, nur die Chance nie, also wartet sie auf eine kleine Summe.
 *   - Wirft nie, auch nicht bei krummer Ansicht (dann null, die Uhr spielt den Zug).
 *
 * Bewertung: Ein Feld zählt seine Punkte minus PAR (was das Feld im Schnitt später brächte), dazu die Chance auf den
 *   Bonus oben mal PA_BONUS und der Zusatzbonus. Halten rechnet den Erwartungswert über die restlichen Würfe exakt über
 *   alle 462 Würfelmengen (wenige tausend Schritte, das Ergebnis je Block bleibt im Zwischenspeicher).
 */
import {
  DEFAULT_RULES,
  PA_BONUS,
  PA_BONUS_AT,
  PA_DICE,
  PA_EXTRA,
  PA_EXTRA_BIG,
  PA_FIELDS,
  PA_FIXED,
  PA_LOWER,
  PA_SERVED,
  PA_SHORT,
  PA_UPPER,
} from '../game/constants';
import { paRollsOf } from '../game/clock';
import { PA_SERVE, paWhyNot } from '../game/pasch';
import type { Action, PaCard, PaField, PaRules, Rng, View } from '../game/types';
import { BOT_CFG, type BotLevel, botRand } from './config';

/** Durchschnittspunkte je Feld bei guter Spielweise (Kniffel-Statistik). Maßstab, was ein freies Feld noch wert ist */
const PAR: Readonly<Record<PaField, number>> = {
  n1: 2.1,
  n2: 5.3,
  n3: 8.6,
  n4: 12.2,
  n5: 15.7,
  n6: 19.2,
  k3: 21.7,
  k4: 13.1,
  full: 22.6,
  small: 29.5,
  large: 32.7,
  pasch: 16.9,
  chance: 22,
};

/**
 * „Wenigste Punkte gewinnen“: So viel kostet die Chance am Ende im Schnitt, wenn neben ihr noch so viele andere Felder
 * frei sind (genau gerechnet über alle Blöcke). Jedes andere Feld kostet bei guter Spielweise fast nichts.
 */
const LOW_CHANCE: readonly number[] = [11.7, 10.6, 9.8, 9.3, 8.9, 8.6, 8.4, 8.2, 8, 7.8, 7.7, 7.6, 7.5];

/** Ausweichen auf das zweitbeste Feld nur, wenn es höchstens so viel schlechter ist */
const MARGIN: Readonly<Record<BotLevel, number>> = { weak: 12, normal: 3, strong: 1 };
/** Normal greift bei einem Fehler zu den meisten Punkten jetzt, wenn das Feld höchstens so viel schlechter ist */
const GREEDY_MARGIN = 30;
/** So oft greift normal beim Eintragen zu (Kalibrierung mit npm run sim, strong soll normal klar schlagen) */
const NORMAL_GREEDY = 0.4;

// ---- Würfelmengen: jede Menge aus 0 bis 5 Würfeln als Zählvektor, dicht durchnummeriert (462 Stück) ----

interface Tables {
  /** Code (Zählungen zur Basis 6) zu dichter Nummer */
  idx: Int16Array;
  cnt: number[][];
  sum: number[];
  /** Nummern der Mengen mit fünf Würfeln */
  five: number[];
  /** Je Menge, die man hält: erreichbare Fünfermengen und ihre Wahrscheinlichkeit */
  to: number[][];
  p: number[][];
  /** Je Fünfermenge: alle echten Teilmengen (was man halten und neu werfen kann) */
  subs: number[][];
}

const code = (c: readonly number[]): number => c.reduce((s, x, i) => s + x * 6 ** i, 0);
const fact = (n: number): number => (n < 2 ? 1 : n * fact(n - 1));

let T: Tables | null = null;
function tables(): Tables {
  if (T) return T;
  const cnt: number[][] = [];
  const grow = (c: number[], face: number, left: number): void => {
    if (face === 6) return void cnt.push(c.slice());
    for (let k = 0; k <= left; k++) {
      c[face] = k;
      grow(c, face + 1, left - k);
    }
    c[face] = 0;
  };
  grow([0, 0, 0, 0, 0, 0], 0, PA_DICE);
  const idx = new Int16Array(6 ** 6).fill(-1);
  cnt.forEach((c, i) => (idx[code(c)] = i));
  const size = cnt.map((c) => c.reduce((a, b) => a + b, 0));
  const sum = cnt.map((c) => c.reduce((a, b, i) => a + b * (i + 1), 0));
  const five = cnt.map((_, i) => i).filter((i) => size[i] === PA_DICE);
  const to: number[][] = [];
  const p: number[][] = [];
  cnt.forEach((k, i) => {
    to[i] = [];
    p[i] = [];
    const r = PA_DICE - size[i];
    cnt.forEach((o, j) => {
      if (size[j] !== r) return;
      to[i].push(idx[code(k.map((x, f) => x + o[f]))]);
      p[i].push(fact(r) / o.reduce((a, x) => a * fact(x), 1) / 6 ** r);
    });
  });
  const subs: number[][] = [];
  five.forEach((i) => {
    const out: number[] = [];
    const walk = (c: number[], face: number): void => {
      if (face === 6) {
        if (c.some((x, f) => x < cnt[i][f])) out.push(idx[code(c)]);
        return;
      }
      for (let k = 0; k <= cnt[i][face]; k++) {
        c[face] = k;
        walk(c, face + 1);
      }
    };
    walk([0, 0, 0, 0, 0, 0], 0);
    subs[i] = out;
  });
  T = { idx, cnt, sum, five, to, p, subs };
  return T;
}

// ---- Punkte nach dem Vertrag in src/game/pasch.ts ----

interface Ctx {
  card: PaCard;
  open: PaField[];
  /** Felder, die jetzt eingetragen werden dürfen (Von oben nach unten, Ansage), sonst alle offenen */
  allow: PaField[];
  joker: boolean;
  /** Joker-Pflicht (Yahtzee) statt freier Wahl (Schmidt) */
  force: boolean;
  /** Zusatzpunkte eines weiteren Paschs */
  extra: number;
  /** „Serviert“ gilt in dieser Partie */
  served: boolean;
  /** „Wenigste Punkte gewinnen“: Punkte schaden */
  low: boolean;
  /** Was ein freies Feld im Schnitt noch bringt (mit `low`: noch kostet) */
  par: (f: PaField) => number;
  upper: number;
  pNow: number;
}

const face = (f: PaField): number => PA_UPPER.indexOf(f) + 1;

/** Wahrscheinlichkeit für den Bonus oben, grob geschätzt über eine Normalverteilung der offenen oberen Felder */
function bonusChance(upper: number, open: readonly PaField[], par: Ctx['par']): number {
  if (upper >= PA_BONUS_AT) return 1;
  const up = open.filter((f) => face(f) > 0);
  if (upper + up.reduce((s, f) => s + 5 * face(f), 0) < PA_BONUS_AT) return 0;
  const rest = up.reduce((s, f) => s + par(f), 0);
  const sd = Math.sqrt(up.reduce((s, f) => s + face(f) ** 2, 0));
  return 1 / (1 + Math.exp(-(upper + rest - PA_BONUS_AT) / sd));
}

function context(card: PaCard, rules: PaRules, only?: PaField): Ctx {
  const open = (rules.short ? PA_SHORT : PA_FIELDS).filter((f) => card[f] === undefined);
  const upper = PA_UPPER.reduce((s, f) => s + (card[f] ?? 0), 0);
  const joker = rules.more && !rules.short && (card.pasch ?? 0) >= (PA_FIXED.pasch ?? 0);
  const allow = only ? [only] : rules.order ? open.slice(0, 1) : open;
  const extra = rules.hundred ? PA_EXTRA_BIG : PA_EXTRA;
  const low = !!rules.low;
  // Chance jetzt oder später: Bis dahin ist mindestens ein anderes Feld weniger frei
  const chance = LOW_CHANCE[Math.max(0, open.length - 2)];
  const par = low ? (f: PaField): number => (f === 'chance' ? chance : 0) : (f: PaField): number => PAR[f];
  return {
    card,
    open,
    allow,
    joker,
    force: !!rules.force,
    extra,
    served: !!rules.served && !rules.short,
    low,
    par,
    upper,
    pNow: bonusChance(upper, open, par),
  };
}

const run = (c: readonly number[], from: number, len: number): boolean => c.slice(from, from + len).every((x) => x > 0);

function raw(f: PaField, c: readonly number[], sum: number, top: number): number {
  const k = face(f);
  if (k > 0) return c[k - 1] * k;
  switch (f) {
    case 'k3':
      return top >= 3 ? sum : 0;
    case 'k4':
      return top >= 4 ? sum : 0;
    case 'full':
      return c.includes(3) && c.includes(2) ? (PA_FIXED.full ?? 0) : 0;
    case 'small':
      return run(c, 0, 4) || run(c, 1, 4) || run(c, 2, 4) ? (PA_FIXED.small ?? 0) : 0;
    case 'large':
      return run(c, 0, 5) || run(c, 1, 5) ? (PA_FIXED.large ?? 0) : 0;
    case 'pasch':
      return top === 5 ? (PA_FIXED.pasch ?? 0) : 0;
    default:
      return sum;
  }
}

interface Opt {
  f: PaField;
  pts: number;
  val: number;
}

/**
 * Erlaubte Felder für diesen Wurf mit Punkten und Bewertung, bestes zuerst (gleich gut: Blockreihenfolge). `first`: Es
 * ist der erste Wurf des Zugs, eine echte Kombination kann also serviert sein
 */
function options(x: Ctx, c: readonly number[], sum: number, first = false): Opt[] {
  const top = Math.max(...c);
  let fields = x.allow;
  let pts = (f: PaField): number => raw(f, c, sum, top);
  let extra = 0;
  if (top === 5 && x.joker) {
    extra = x.extra;
    const n = PA_UPPER[c.indexOf(5)];
    const full = (f: PaField): number =>
      PA_UPPER.includes(f)
        ? raw(f, c, sum, top)
        : f === 'k3' || f === 'k4' || f === 'chance'
          ? sum
          : (PA_FIXED[f] ?? 0);
    if (!x.force) pts = full;
    else {
      // Yahtzee-Pflicht: zuerst das passende obere Feld, sonst unten voll, sonst 0 oben
      const low = x.allow.filter((f) => PA_LOWER.includes(f));
      if (x.open.includes(n)) fields = x.allow.includes(n) ? [n] : x.allow;
      else if (low.length) {
        fields = low;
        pts = full;
      } else pts = () => 0;
    }
  }
  const out = fields.map((f) => {
    const p = pts(f) + (first && x.served && PA_SERVE.includes(f) && raw(f, c, sum, top) > 0 ? PA_SERVED : 0);
    const k = face(f);
    const bonus =
      k > 0
        ? bonusChance(
            x.upper + p,
            x.open.filter((o) => o !== f),
            x.par,
          )
        : x.pNow;
    const val = p + extra + PA_BONUS * bonus - x.par(f);
    return { f, pts: p, val: x.low ? -val : val };
  });
  return out.sort((a, b) => b.val - a.val);
}

// ---- Erwartungswerte je Block (Zwischenspeicher) ----

interface Plan {
  /** Bewertung beim Eintragen, je Fünfermenge */
  v0: Float64Array;
  /** Erwartung beim Halten dieser Menge mit noch einem Wurf (e[0]), zweien (e[1]) und so weiter */
  e: Float64Array[];
}

const PLANS = new Map<string, Plan>();
/** So viele Würfe schaut die KI höchstens voraus (mit Guthaben sind es sonst bis zu 27) */
const LOOK = 9;

function expect(t: Tables, v: Float64Array): Float64Array {
  const e = new Float64Array(t.cnt.length);
  for (let i = 0; i < e.length; i++) {
    let s = 0;
    const to = t.to[i];
    const p = t.p[i];
    for (let j = 0; j < to.length; j++) s += p[j] * v[to[j]];
    e[i] = s;
  }
  return e;
}

/** `price`: was ein gesparter Wurf später bringt, er geht von jedem weiteren Wurf ab (0 ohne „Würfe aufsparen“) */
function plan(x: Ctx, key: string, left: number, price: number): Plan {
  const t = tables();
  let p = PLANS.get(key);
  if (!p) {
    const v0 = new Float64Array(t.cnt.length);
    t.five.forEach((i) => (v0[i] = options(x, t.cnt[i], t.sum[i])[0]?.val ?? 0));
    if (PLANS.size >= 32) PLANS.clear();
    PLANS.set(key, (p = { v0, e: [expect(t, v0)] }));
  }
  const { v0, e } = p;
  while (e.length < left) {
    const last = e[e.length - 1];
    const v = new Float64Array(t.cnt.length);
    t.five.forEach((i) => (v[i] = t.subs[i].reduce((m, k) => Math.max(m, last[k] - price), v0[i])));
    e.push(expect(t, v));
  }
  return p;
}

// ---- Entscheidung ----

/**
 * Index in einer nach Güte sortierten Liste: meist 0. Bei einem Fehler nimmt normal die meisten Punkte jetzt (wie ein
 * Mensch, der an Bonus und spätere Felder nicht denkt, mit „Wenigste Punkte gewinnen“ die wenigsten), die anderen
 * Stufen den zweiten, wenn er nah genug liegt.
 */
function pickIdx(opts: readonly Opt[], rng: Rng | undefined, lvl: BotLevel, low: boolean): number {
  if (opts.length < 2 || botRand(rng) >= (lvl === 'normal' ? NORMAL_GREEDY : BOT_CFG[lvl].mistake)) return 0;
  if (lvl === 'normal') {
    let i = 0;
    opts.forEach((o, j) => {
      if ((low ? o.pts < opts[i].pts : o.pts > opts[i].pts) && opts[0].val - o.val <= GREEDY_MARGIN) i = j;
    });
    return i;
  }
  return opts[0].val - opts[1].val <= MARGIN[lvl] ? 1 : 0;
}

/**
 * Rangfolge der Felder für die Vorschläge am Tisch (Wunsch des Users 9.12.2026): nicht die meisten Punkte zuerst,
 * sondern was am wenigsten verschenkt. Bewertung wie die starke KI ohne Fehler, also Punkte gegen den Durchschnitt des
 * Feldes bei guter Spielweise (PAR) plus Bonus-Chance oben. Nur Felder, die diese Regeln jetzt erlauben. `roll` ist der
 * Wurf im Zug (Serviert).
 */
export function paRank(
  card: PaCard,
  rules: Partial<PaRules> | undefined,
  dice: readonly number[],
  only?: PaField,
  roll = 0,
): PaField[] {
  if (!okDice(dice)) return [];
  const c = [0, 0, 0, 0, 0, 0];
  dice.forEach((n) => c[n - 1]++);
  const x = context(card, { ...DEFAULT_RULES.pa, ...rules }, only);
  return options(
    x,
    c,
    dice.reduce((a, b) => a + b, 0),
    roll === 1,
  ).map((o) => o.f);
}

const okDice = (d: unknown): d is number[] =>
  Array.isArray(d) && d.length === PA_DICE && d.every((n) => Number.isInteger(n) && n >= 1 && n <= 6);

/**
 * „Würfe aufsparen“: Wert eines gesparten Wurfs. Im letzten eigenen Zug 0, davor umso weniger, je mehr Würfe schon auf
 * die übrigen Züge warten. Zahlen aus einer Eichung mit 1200 Blöcken je Wert: strong kommt damit auf 272 statt 240
 * Punkte, mit „Wenigste Punkte gewinnen“ auf 5,9 statt 7,5.
 */
function savePrice(x: Ctx, spare: number): number {
  const later = x.open.length - 1;
  const [most, fade] = x.low ? [0.6, 0.5] : [12, 1.5];
  return later ? most / (1 + (fade * spare) / later) : 0;
}

export function botPasch(v: View, rng: Rng | undefined, lvl: BotLevel): Action | null {
  const A = v.pa;
  if (!A || v.phase !== 'play' || v.players[v.turn]?.id !== v.me) return null;
  if (A.roll === 0 || A.s) return { type: 'paroll' };
  const max = paRollsOf(v, v.me);
  if (!okDice(A.dice) || !(A.roll > 0 && A.roll <= max)) return null;
  const card = A.P?.[v.me] ?? {};
  const rules = { ...DEFAULT_RULES.pa, ...v.rules.pa };
  const x = context(card, rules, A.c);
  const t = tables();
  const c = [0, 0, 0, 0, 0, 0];
  A.dice.forEach((n) => c[n - 1]++);
  const me = t.idx[code(c)];
  const opts = options(x, c, t.sum[me], A.roll === 1);
  if (!opts.length) return null;

  // Mehr als LOOK Würfe voraus ändert nichts mehr an der Entscheidung
  const left = Math.min(LOOK, max - A.roll);
  if (left > 0) {
    const price = rules.save ? savePrice(x, max - A.roll) : 0;
    // „Serviert“ fehlt im Schlüssel, weil es nur den Wurf betrifft, der schon liegt
    const key = (o?: PaField): string =>
      `${+rules.more}${+rules.short}${+rules.force}${+rules.order}${+rules.hundred}${+rules.low}p${price}${o ?? ''}${JSON.stringify(card)}`;
    // weak schaut nur einen Wurf voraus
    const look = lvl === 'weak' ? 1 : left;
    // Mit Ansage: vor dem Weiterwürfeln das Feld ansagen, das mit Weiterwürfeln am meisten verspricht
    if (rules.call && !A.c) {
      let bestF: PaField | null = null;
      let bestV = -Infinity;
      for (const f of x.allow) {
        if (paWhyNot(v, v.me, { type: 'pacall', f })) continue;
        const xf = context(card, rules, f);
        const Pf = plan(xf, key(f), look, price);
        const ef = Pf.e[look - 1];
        const vf = t.subs[me].reduce((m, k) => Math.max(m, ef[k] - price), Pf.v0[me]);
        if (vf > bestV) [bestF, bestV] = [f, vf];
      }
      const stopNow = opts[0]?.val ?? -Infinity;
      if (bestF && bestV > stopNow) return { type: 'pacall', f: bestF };
      return { type: 'pascore', f: opts[pickIdx(opts, rng, lvl, x.low)].f };
    }
    const e = plan(x, key(A.c), look, price).e[look - 1];
    const keeps = t.subs[me].map((k) => ({ k, val: e[k] - price })).sort((a, b) => b.val - a.val);
    const stop = opts[0].val;
    const best = keeps[0];
    let keep: number | null = best && best.val > stop ? best.k : null;
    if (botRand(rng) < BOT_CFG[lvl].mistake) {
      if (lvl === 'weak') {
        // zu früh eintragen oder ungünstig halten
        if (botRand(rng) < 0.3) keep = null;
        else keep = keeps[1 + Math.floor(botRand(rng) * Math.min(3, keeps.length - 1))]?.k ?? keep;
      } else if (keep != null && keeps[1] && best.val - keeps[1].val <= MARGIN[lvl]) keep = keeps[1].k;
    }
    if (keep != null) {
      const need = t.cnt[keep].slice();
      const ids: number[] = [];
      A.dice.forEach((n, i) => {
        if (need[n - 1] > 0) {
          need[n - 1]--;
          ids.push(i);
        }
      });
      return { type: 'paroll', keep: ids };
    }
  }
  return {
    type: 'pascore',
    f: opts[pickIdx(opts, rng, lvl, x.low)].f,
  };
}
