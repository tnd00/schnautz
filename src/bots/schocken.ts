/*
 * KI für Schocken. Sieht nur die Ansicht (alles offen, verdeckte Würfel sind 0). Sie rechnet jeden Zug ganz durch: Für
 * jede Wahl (stehen lassen, drehen, welche Würfel raus) den Erwartungswert über alle Würfe, die noch kommen können.
 *
 * Was ein fertiger Becher wert ist (`worth`): vor allem nicht der niedrigste zu sein, gewichtet mit den Deckeln, die der
 * höchste dann bringt. Ist die Mitte leer, zählt auch der höchste, denn er gibt eigene Deckel ab. Offene Becher vergleicht
 * sie genau, für verdeckte und kommende nimmt sie die Verteilung einer Person, die so hoch wie möglich wirft (`field`).
 * Die erste Person entscheidet mit jedem weiteren Wurf auch, wie viele die anderen bekommen.
 *
 * Stufen wie überall: weak und normal greifen manchmal daneben (BOT_CFG.mistake), strong nie.
 */
import { DEFAULT_RULES, SC_CAPS, SC_DICE } from '../game/constants';
import { scLimit, scValue, scWhyNot } from '../game/schocken';
import type { Action, Rng, ScRules, View } from '../game/types';
import { BOT_CFG, type BotLevel, botRand } from './config';

/** Alle Würfe mit k Würfeln, sortiert, mit ihrer Wahrscheinlichkeit */
const ROLLS: { d: number[]; p: number }[][] = [];
function rolls(k: number): { d: number[]; p: number }[] {
  if (ROLLS[k]) return ROLLS[k];
  const m = new Map<string, number>();
  for (let i = 0; i < 6 ** k; i++) {
    const d = Array.from({ length: k }, (_, j) => 1 + (Math.floor(i / 6 ** j) % 6)).sort();
    m.set(d.join(''), (m.get(d.join('')) ?? 0) + 1 / 6 ** k);
  }
  return (ROLLS[k] = [...m].map(([s, p]) => ({ d: [...s].map(Number), p })));
}

/** Was nach einem Wurf fest liegen kann: jede Auswahl der freien Würfel (nie alle) und gedrehte Sechsen */
function keeps(fix: readonly number[], free: readonly number[], R: ScRules): number[][] {
  const out = new Map<string, number[]>();
  const add = (base: readonly number[], rest: readonly number[]): void => {
    for (let b = 0; b < 1 << rest.length; b++) {
      const h = rest.filter((_, i) => b & (1 << i));
      if (base.length + h.length === SC_DICE || (R.ones && h.some((d) => d !== 1))) continue;
      const s = [...base, ...h].sort();
      out.set(s.join(''), s);
    }
  };
  add(fix, free);
  const six = free.filter((d) => d === 6).length;
  if (six >= 2) {
    const n = R.three && six === 3 ? 2 : 1;
    const rest = [...free];
    for (let i = 0; i <= n; i++) rest.splice(rest.indexOf(6), 1);
    add([...fix, ...Array<number>(n).fill(1)], rest);
  }
  return [...out.values()];
}

/** Verteilung der Ergebnisse: Wert (scValue.v), Deckel und Wahrscheinlichkeit, aufsteigend nach Wert */
interface Spread {
  v: number;
  c: number;
  p: number;
}
const FIELD = new Map<string, Spread[]>();

/** Womit eine Person mit `n` Würfen am Ende dasteht, wenn sie immer so hoch wie möglich will */
export function field(R: ScRules, n: number): Spread[] {
  const key = `${+R.jule}${+R.doof}${+R.ones}${+R.nine}${+R.three}${+R.hand}${n}`;
  const hit = FIELD.get(key);
  if (hit) return hit;
  // Maßstab ist ein einzelner Wurf: Wie oft liegt er darunter?
  const once = rolls(SC_DICE).map(({ d, p }) => ({ v: scValue({ d, one: true }, R).v, p }));
  const good = (v: number): number => once.reduce((s, x) => s + (x.v < v ? x.p : x.v === v ? x.p / 2 : 0), 0);
  type Node = { e: number; m: Map<number, { c: number; p: number }> };
  const leaf = (d: number[], one: boolean): Node => {
    const x = scValue({ d, ...(one ? { one: true as const } : {}) }, R);
    return { e: good(x.v), m: new Map([[x.v, { c: x.c, p: 1 }]]) };
  };
  const memo = new Map<string, Node>();
  const toss = (fix: number[], left: number): Node => {
    const k = `${fix.join('')}|${left}`;
    const was = memo.get(k);
    if (was) return was;
    const out: Node = { e: 0, m: new Map() };
    for (const { d, p } of rolls(SC_DICE - fix.length)) {
      let best = leaf([...fix, ...d], !fix.length);
      if (left)
        for (const h of keeps(fix, d, R)) {
          const x = toss(h, left - 1);
          if (x.e > best.e) best = x;
        }
      out.e += p * best.e;
      for (const [v, x] of best.m) out.m.set(v, { c: x.c, p: (out.m.get(v)?.p ?? 0) + p * x.p });
    }
    memo.set(k, out);
    return out;
  };
  const list = [...toss([], n - 1).m].map(([v, x]) => ({ v, ...x })).sort((a, b) => a.v - b.v);
  FIELD.set(key, list);
  return list;
}

export function botSchocken(v: View, rng: Rng | undefined, lvl: BotLevel): Action | null {
  const S = v.sc;
  if (!S || v.phase !== 'play' || v.players[v.turn]?.id !== v.me) return null;
  if (S.roll === 0 || S.dice.length !== SC_DICE) return { type: 'scthrow' };
  const R: ScRules = { ...DEFAULT_RULES.sc, ...v.rules.sc };
  const limit = scLimit(S);
  const mine = S.P[v.me] ?? 0;
  const others = S.order.filter((id) => id !== v.me);
  const cups = others.flatMap((id) => (S.cups[id] && !S.cups[id].d.includes(0) ? [S.cups[id]] : []));
  const seen = cups.map((c) => ({ ...scValue(c, R), n: c.n }));
  const hidden = others.length - seen.length;
  // Je mehr Deckel schon hier liegen, desto teurer ist jeder weitere
  const heavy = 1 + mine / SC_CAPS;

  /** Wert eines fertigen Bechers nach `n` Würfen */
  const worth = (dice: readonly number[], one: boolean, n: number): number => {
    const x = scValue({ d: [...dice], ...(one ? { one: true as const } : {}) }, R);
    const F = hidden ? field(R, S.max || n) : [];
    let below = 0;
    let same = 0;
    for (const f of F) {
      if (f.v < x.v) below += f.p;
      else if (f.v === x.v) same += f.p;
    }
    const under = seen.filter((s) => s.v < x.v || (s.v === x.v && s.n > n)).length;
    const pLow = under ? 0 : (1 - below - same / 2) ** hidden;
    const pTop = under < seen.length ? 0 : (below + same / 2) ** hidden;
    // Deckel, die der höchste andere Becher bringt
    const top = seen.reduce((a, s) => (s.v > a.v ? s : a), { v: -1, c: 1 });
    let was = 0;
    let sum = 0;
    let c = hidden ? 0 : top.c;
    for (const f of F) {
      sum += f.p;
      const q = sum ** hidden;
      c += (q - was) * (f.v > top.v ? f.c : top.c);
      was = q;
    }
    const pay = Math.min(c, S.pot || 3);
    const give = S.pot ? 0.15 * Math.min(x.c, S.pot) : Math.min(x.c, mine) * heavy;
    return pTop * give - pLow * pay * heavy;
  };

  const memo = new Map<string, number>();
  /** Erwartung, wenn mit `fix` weitergeworfen wird und das dann der `n`-te Wurf ist */
  const toss = (fix: number[], n: number): number => {
    const k = `${fix.join('')}|${n}`;
    const hit = memo.get(k);
    if (hit !== undefined) return hit;
    let e = 0;
    for (const { d, p } of rolls(SC_DICE - fix.length)) {
      let best = worth([...fix, ...d], !fix.length, n);
      if (n < limit) for (const h of keeps(fix, d, R)) best = Math.max(best, toss(h, n + 1));
      e += p * best;
    }
    memo.set(k, e);
    return e;
  };

  const fixed = S.fix.map((i) => S.dice[i]);
  const free = S.dice.flatMap((d, i) => (d && !S.fix.includes(i) ? [i] : []));
  const wahl: { a: Action; e: number }[] = [];
  if (!S.must) wahl.push({ a: { type: 'scstand' }, e: worth(S.dice, !S.fix.length, S.roll) });
  for (let b = 0; b < 1 << free.length; b++) {
    const keep = free.filter((_, i) => b & (1 << i));
    const a: Action = { type: 'scthrow', keep };
    if (!scWhyNot(v, v.me, a)) wahl.push({ a, e: toss([...fixed, ...keep.map((i) => S.dice[i])].sort(), S.roll + 1) });
  }
  if (!scWhyNot(v, v.me, { type: 'scturn' })) {
    const six = free.filter((i) => S.dice[i] === 6).length;
    const n = R.three && six === 3 ? 2 : 1;
    const ones = [...fixed, ...Array<number>(n).fill(1)].sort();
    const rest = free.map((i) => S.dice[i]);
    for (let i = 0; i <= n; i++) rest.splice(rest.indexOf(6), 1);
    // Den dritten Würfel legt sie erst im nächsten Schritt raus, hier zählt die bessere Wahl
    const more = rest.length && !R.ones ? toss([...ones, ...rest].sort(), S.roll + 1) : -Infinity;
    wahl.push({ a: { type: 'scturn' }, e: Math.max(toss(ones, S.roll + 1), more) });
  }
  wahl.sort((x, y) => y.e - x.e);
  // Ein Fehler ist die zweitbeste Wahl, nie irgendeine
  const i = wahl.length > 1 && botRand(rng) < BOT_CFG[lvl].mistake ? 1 : 0;
  return wahl[i].a;
}
