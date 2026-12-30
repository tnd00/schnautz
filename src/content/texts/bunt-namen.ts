// Englischer Zwilling: bunt-namen.en.ts
/*
 * Bunt: wie Farben, Zeichen, Karten und der Ruf heißen. Nur hier, damit eine andere Wahl des Users an einer Stelle
 * ankommt. Eine Farbe steht nie allein (R21): Wo kein Zeichen daneben gezeichnet ist, nennt der Satz es mit.
 */
import type { BuColor } from '../../game/bunt-typen';
import { buKind } from '../../game/bunt-karten';
import type { Card } from '../../game/types';

/** Name der Farbe, nur wo ihr Zeichen daneben steht */
export const BU_COLOR: Readonly<Record<BuColor, string>> = { 1: 'Rot', 2: 'Gelb', 3: 'Grün', 4: 'Blau' };
export const BU_SIGN: Readonly<Record<BuColor, string>> = { 1: 'Flamme', 2: 'Blitz', 3: 'Blatt', 4: 'Tropfen' };
/** Farbe im Satz: „Rot (Flamme)“ */
export const buColor = (f: BuColor): string => `${BU_COLOR[f]} (${BU_SIGN[f]})`;

/** Das Wort, das man vor der letzten Karte ruft */
export const BU_CALL = 'Letzte!';

const WORD: Readonly<Record<string, string>> = { s: 'Aussetzen', r: 'Richtung', p: '+2', a: 'Alles weg' };
const BLACK: Readonly<Record<string, string>> = { uw: 'Farbwahl', uw4: 'Farbwahl +4' };

/** Zahl oder Zeichen ohne Farbe: „7“, „Aussetzen“, „+2“ */
export function buValue(c: Card): string {
  const { k, f } = buKind(c);
  return f ? (WORD[k[2]] ?? k[2]) : BLACK[k];
}
/** Name einer Karte: „Rot 7, Flamme“, „Farbwahl +4“ */
export function buName(c: Card): string {
  const { f } = buKind(c);
  return f ? `${BU_COLOR[f]} ${buValue(c)}, ${BU_SIGN[f]}` : buValue(c);
}
/** Dieselbe Karte mitten im Satz: „Rot 7 (Flamme)“ */
export function buWord(c: Card): string {
  const { f } = buKind(c);
  return f ? `${BU_COLOR[f]} ${buValue(c)} (${BU_SIGN[f]})` : buValue(c);
}
