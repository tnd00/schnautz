/* Englischer Zwilling von tisch-sz.ts, Logik dort gleich halten. */
export const TISCH_SZ = {
  closed: (n: number): string => `${n} face-down ${n === 1 ? 'card' : 'cards'}`,
  open: (val: string): string => `Open hand, worth ${val}`,
  middle: 'Three open cards in the middle',
  spare: 'Second hand, face down',
  all: (val: string): string => `Swap all three cards with the middle, then hand worth ${val}`,
};
