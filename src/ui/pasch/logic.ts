/*
 * Pasch am Tisch, reine Hilfen ohne DOM (Hub Stufe 3): welche Felder groß als Vorschlag stehen, Stand des Blocks und
 * das Stechen aus dem Verlauf. Getestet in tests/unit/pasch-ui.test.ts.
 */
import { DEFAULT_RULES, PA_BONUS_AT, PA_DICE, PA_FIELDS, PA_FIXED, PA_SERVED, PA_SHORT } from '../../game/constants';
import { paRank } from '../../bots/pasch';
import { paRollsOf } from '../../game/clock';
import { PA_SERVE, paScore, paTotal, paUpper, paWhyNot } from '../../game/pasch';
import type { LogEntry, PaField, PaRules, Table } from '../../game/types';

export const paRules = (t: Pick<Table, 'rules'>): PaRules => t.rules.pa ?? DEFAULT_RULES.pa;
/** Felder dieser Partie in Blockreihenfolge */
export const paFields = (t: Pick<Table, 'rules'>): readonly PaField[] => (paRules(t).short ? PA_SHORT : PA_FIELDS);

/** Höchstwert eines Feldes für „20/30“: oben fünfmal die Augenzahl, Festwerte, sonst fünf Sechsen, dazu „Serviert“ */
export const paMax = (f: PaField, rules: PaRules = DEFAULT_RULES.pa): number =>
  (/^n\d$/.test(f) ? PA_DICE * Number(f[1]) : (PA_FIXED[f] ?? PA_DICE * 6)) +
  (rules.served && !rules.short && PA_SERVE.includes(f) ? PA_SERVED : 0);

/** Punkte einer Person samt Bonus oben und Zusatzbonus */
export function paPoints(t: Table, pid: string): number {
  const card = t.pa?.P[pid];
  return card ? paTotal(card, t.pa?.x[pid] ?? 0) : 0;
}

/**
 * „Würfe aufsparen“: gesparte Würfe einer Person, im eigenen Zug nur, was davon noch da ist. 0 ohne die Regel, im
 * Stechen und nach der Partie
 */
export function paSaved(t: Table, pid: string): number {
  const P = t.pa;
  const n = (t.phase === 'play' && paRules(t).save && !P?.s && P?.sv?.[pid]) || 0;
  return P && t.players[t.turn]?.id === pid ? Math.min(n, paRollsOf(t, pid) - P.roll) : n;
}

/** Hat `pid` in diesem Zug alle Würfe verbraucht? */
export const paSpent = (t: Table, pid: string | null | undefined): boolean => !!t.pa && t.pa.roll >= paRollsOf(t, pid);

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
 * Die besten erlaubten Felder für den aktuellen Wurf, höchstens `n`: was am wenigsten verschenkt zuerst (Bewertung der
 * starken KI, paRank), nicht einfach die meisten Punkte. Leer, solange ich nicht dran bin oder noch nicht gewürfelt habe.
 */
export function paPicks(t: Table, pid: string, n = 3): { f: PaField; pts: number }[] {
  const P = t.pa;
  const card = P?.P[pid];
  if (!P || !card || P.roll === 0) return [];
  // Was am wenigsten verschenkt zuerst (paRank), Felder ohne Bewertung hinten in Blockreihenfolge
  const order = paRank(card, t.rules.pa, P.dice, P.c, P.roll);
  const rank = (f: PaField): number => (order.includes(f) ? order.indexOf(f) : 99);
  return paFields(t)
    .filter((f) => !paWhyNot(t, pid, { type: 'pascore', f }))
    .map((f) => ({ f, pts: paScore(P.dice, f, card, paRules(t), P.roll) }))
    .sort((a, b) => rank(a.f) - rank(b.f))
    .slice(0, n);
}

type Stich = Extract<LogEntry, { k: 'pastich' }>;
type Open = Extract<LogEntry, { k: 'paopen' }>;

/** Einträge einer Art aus der laufenden Partie (nach dem letzten `game`), in Reihenfolge */
function since<K extends 'pastich' | 'paopen'>(log: readonly LogEntry[], k: K): Extract<LogEntry, { k: K }>[] {
  const out: Extract<LogEntry, { k: K }>[] = [];
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.k === 'game') break;
    if (e.k === k) out.unshift(e as Extract<LogEntry, { k: K }>);
  }
  return out;
}

/** Stechrunden der laufenden Partie (nach dem letzten `game`), in Reihenfolge */
export const paStich = (log: readonly LogEntry[]): Stich[] => since(log, 'pastich');

/** Runden des Anwürfelns der laufenden Partie, die letzte trägt `first`, wenn es entschieden ist */
export const paOpens = (log: readonly LogEntry[]): Open[] => since(log, 'paopen');

/**
 * Muss `pid` vor dem nächsten Wurf ein Feld ansagen (Hausregel „Mit Ansage“)? In ihrem Zug nach dem ersten Wurf,
 * solange nichts angesagt ist und noch Würfe da sind. Dann heißt der Knopf „Ansagen“ (Ansage-Modus im Block) und der
 * Becher wartet, eintragen geht trotzdem.
 */
export function paCalling(t: Table, pid: string): boolean {
  const P = t.pa;
  return (
    !!P &&
    t.phase === 'play' &&
    !P.s &&
    !P.c &&
    paRules(t).call &&
    t.players[t.turn]?.id === pid &&
    P.roll > 0 &&
    !paSpent(t, pid)
  );
}

/** Wie lange eine eingetragene Zahl sich hineinschreibt (und ein Strich die Null streicht), in ms */
export const INK_MS = 900;

/** Zuletzt eingetragenes Feld auf diesem Gerät, solange es sich noch hineinschreibt (`at`: performance.now()) */
export const INK = { p: '', f: '', at: -Infinity };

/**
 * Attribute für ein Feld, das sich gerade hineinschreibt: Klasse `ink` und die schon vergangene Zeit als negative
 * Verzögerung, damit ein Neuzeichnen die Bewegung nicht von vorn beginnt. Sonst leer.
 */
export function inkOf(pid: string, f: string, now = performance.now()): { cls: string; style: string } {
  const gone = now - INK.at;
  if (INK.p !== pid || INK.f !== f || gone < 0 || gone >= INK_MS) return { cls: '', style: '' };
  return { cls: ' ink', style: ` style="--ink:${-Math.round(gone / 50) * 50}ms"` };
}

/** Stiftstrich über ein gestrichenes Feld (eine Null), gezeichnet in CSS (table/pasch-hand.css) */
export const STRIKE =
  '<svg class="pstrike" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">' +
  '<path pathLength="1" d="M3 7C25 4 52 7 74 4.5S93 3 97 3.5"/></svg>';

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
