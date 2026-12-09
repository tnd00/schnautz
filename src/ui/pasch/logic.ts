/*
 * Pasch am Tisch, reine Hilfen ohne DOM (Hub Stufe 3): welche Felder groß als Vorschlag stehen, Stand des Blocks und
 * das Stechen aus dem Verlauf. Getestet in tests/unit/pasch-ui.test.ts.
 */
import { DEFAULT_RULES, PA_BONUS_AT, PA_DICE, PA_FIELDS, PA_FIXED, PA_SHORT } from '../../game/constants';
import { paScore, paTotal, paUpper, paWhyNot } from '../../game/pasch';
import type { LogEntry, PaField, PaRules, Table } from '../../game/types';

export const paRules = (t: Pick<Table, 'rules'>): PaRules => t.rules.pa ?? DEFAULT_RULES.pa;
/** Felder dieser Partie in Blockreihenfolge */
export const paFields = (t: Pick<Table, 'rules'>): readonly PaField[] => (paRules(t).short ? PA_SHORT : PA_FIELDS);

/** Höchstwert eines Feldes für „20/30“: oben fünfmal die Augenzahl, Festwerte wie Straßen, sonst fünf Sechsen */
export const paMax = (f: PaField): number => (/^n\d$/.test(f) ? PA_DICE * Number(f[1]) : (PA_FIXED[f] ?? PA_DICE * 6));

/** Punkte einer Person samt Bonus oben und Zusatzbonus */
export function paPoints(t: Table, pid: string): number {
  const card = t.pa?.P[pid];
  return card ? paTotal(card, t.pa?.x[pid] ?? 0) : 0;
}

/** Eingetragene und alle Felder einer Person, für „6/13“ */
export function paDone(t: Table, pid: string): { done: number; all: number } {
  const card = t.pa?.P[pid] ?? {};
  const all = paFields(t);
  return { done: all.filter((f) => card[f] !== undefined).length, all: all.length };
}

/** Stand oben für den Bonus: Summe und ob er schon sicher ist */
export function paBonusState(t: Table, pid: string): { up: number; got: boolean } {
  const up = paUpper(t.pa?.P[pid] ?? {});
  return { up, got: up >= PA_BONUS_AT };
}

/**
 * Die besten erlaubten Felder für den aktuellen Wurf, höchstens `n`: die meisten Punkte zuerst, bei Gleichstand die
 * Reihenfolge im Block. Leer, solange ich nicht dran bin oder noch nicht gewürfelt habe.
 */
export function paPicks(t: Table, pid: string, n = 3): { f: PaField; pts: number }[] {
  const P = t.pa;
  const card = P?.P[pid];
  if (!P || !card || P.roll === 0) return [];
  return paFields(t)
    .filter((f) => !paWhyNot(t, pid, { type: 'pascore', f }))
    .map((f) => ({ f, pts: paScore(P.dice, f, card, paRules(t)) }))
    .sort((a, b) => b.pts - a.pts)
    .slice(0, n);
}

type Stich = Extract<LogEntry, { k: 'pastich' }>;

/** Stechrunden der laufenden Partie (nach dem letzten `game`), in Reihenfolge */
export function paStich(log: readonly LogEntry[]): Stich[] {
  const out: Stich[] = [];
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.k === 'game') break;
    if (e.k === 'pastich') out.unshift(e);
  }
  return out;
}

export const diceSum = (d: readonly number[]): number => d.reduce((a, b) => a + (Number(b) || 0), 0);

/**
 * Wann die Zeilen des Stechens in der Mitte erscheinen (ms ab dem Eintrag): nach einer kurzen Ansage gleichmäßig
 * verteilt, die letzte spätestens `tail` ms vor dem Ende der Zeit `total`, die die Zeremonie dafür wartet
 * (paStichMs in src/ui/ceremony-plan.ts). Danach leuchtet die Siegerzeile auf.
 */
export function stichTimes(rows: number, total: number, lead = 500, tail = 400): number[] {
  const step = rows > 1 ? Math.max(250, (total - lead - tail) / (rows - 1)) : 0;
  return Array.from({ length: rows }, (_, k) => Math.round(lead + k * step));
}

/** Reihenfolge in der Bank: hohe Augen links, niedrige rechts, gleiche nach Würfelindex. Liefert die echten Indizes. */
export const bankOrder = (dice: readonly number[], idx: readonly number[]): number[] =>
  [...idx].sort((a, b) => (dice[b] ?? 0) - (dice[a] ?? 0) || a - b);
