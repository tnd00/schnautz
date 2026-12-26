/*
 * Schocken: Namen der Würfe und die Wörter, die der User noch wählt. Regeln, Legende und Tisch lesen sie nur von hier,
 * damit ein Wechsel eine kleine Änderung bleibt. Den Titel für die Person, die verliert, führt games.json (loserName).
 */

/** Namen der Würfe. `n` ist die Zahl neben zwei Einsen oder die Augenzahl des Generals */
export const SC_NAME = {
  aus: 'Schock aus',
  nine: 'Neuner',
  jule: 'Jule',
  schock: (n: number): string => `Schock ${n}`,
  general: 'General',
  generalOf: (n: number): string => `${['', '', 'Zweier', 'Dreier', 'Vierer', 'Fünfer', 'Sechser'][n] ?? n}-General`,
  doof: 'Schock doof',
  street: 'Straße',
  plain: 'Alles andere',
} as const;

/** „1 Deckel“, „5 Deckel“ */
export const scCaps = (n: number): string => `${n} Deckel`;
