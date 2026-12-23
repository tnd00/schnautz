/* Englischer Zwilling von tisch-pa.ts, Logik dort gleich halten. */
export const TISCH_PA = {
  dice: (n: readonly number[]): string => `Dice ${n.join(', ')}`,
  bonus: (up: number, at: number): string => `Bonus ${up} of ${at}`,
};
