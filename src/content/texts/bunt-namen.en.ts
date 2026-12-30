/* English twin of bunt-namen.ts */
import type { BuColor } from '../../game/bunt-typen';
import { buKind } from '../../game/bunt-karten';
import type { Card } from '../../game/types';

export const BU_COLOR: Readonly<Record<BuColor, string>> = { 1: 'Red', 2: 'Yellow', 3: 'Green', 4: 'Blue' };
export const BU_SIGN: Readonly<Record<BuColor, string>> = { 1: 'flame', 2: 'bolt', 3: 'leaf', 4: 'drop' };
export const buColor = (f: BuColor): string => `${BU_COLOR[f]} (${BU_SIGN[f]})`;

export const BU_CALL = 'Last one!';

const WORD: Readonly<Record<string, string>> = { s: 'Skip', r: 'Reverse', p: '+2', a: 'Clean sweep' };
const BLACK: Readonly<Record<string, string>> = { uw: 'Color card', uw4: 'Color card +4' };

export function buValue(c: Card): string {
  const { k, f } = buKind(c);
  return f ? (WORD[k[2]] ?? k[2]) : BLACK[k];
}
export function buName(c: Card): string {
  const { f } = buKind(c);
  return f ? `${BU_COLOR[f]} ${buValue(c)}, ${BU_SIGN[f]}` : buValue(c);
}
export function buWord(c: Card): string {
  const { f } = buKind(c);
  return f ? `${BU_COLOR[f]} ${buValue(c)} (${BU_SIGN[f]})` : buValue(c);
}
