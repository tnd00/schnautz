// Englischer Zwilling: tisch-pa.en.ts
/*
 * W78: Sätze der Pasch-Szene für den nativen Tisch (src/native/tisch/pasch.ts), die es am Web-Tisch so nicht gibt.
 * Reiner Text ohne HTML, nur das nachgeladene Stück importiert diese Datei. Namen sind schon Klartext.
 */
export const TISCH_PA = {
  /** Schale mit den Augen aller fünf Würfel */
  dice: (n: readonly number[]): string => `Würfel ${n.join(', ')}`,
  /** Zeile unter der oberen Hälfte des Blocks */
  bonus: (up: number, at: number): string => `Bonus ${up} von ${at}`,
};
