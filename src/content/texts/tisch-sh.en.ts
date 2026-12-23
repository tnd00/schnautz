/* Englischer Zwilling von tisch-sh.ts, Logik dort gleich halten. */
import { TABLE } from './table';

const cards = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;

export const TISCH_SH = {
  tableMe: 'Your table cards',
  table: (name: string): string => `Table cards of ${name}`,
  deck: (n: number): string => (n ? `Draw pile, ${cards(n)}` : 'Draw pile empty'),
  pile: (n: number, top: string): string => (n ? `Pile, ${top} on top, ${cards(n)}` : `Pile, ${TABLE.empty}`),
  burned: (n: number): string => `Burned, ${cards(n)}`,
};
