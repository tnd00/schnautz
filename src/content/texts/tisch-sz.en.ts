/* Englischer Zwilling von tisch-sz.ts, Logik dort gleich halten. */
export const TISCH_SZ = {
  closed: (n: number): string => `${n} face-down ${n === 1 ? 'card' : 'cards'}`,
  open: (val: string): string => `Face-up hand, worth ${val}`,
  middle: 'Three face-up cards in the middle',
  spare: 'Second hand, face down',
  choose: 'Keep your hand or take the second one blind.',
  all: (val: string): string => `Swap all three cards with the middle, new hand worth ${val}`,
};
