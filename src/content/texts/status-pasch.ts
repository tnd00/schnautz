/*
 * Texte der Pasch-Lage (paStatus in src/ui/pasch/status.ts). Die gemeinsamen Formen („Du bist dran.“, „Lena ist
 * dran.“) stehen in status.ts. Namen kommen schon maskiert aus der Oberfläche.
 */

export const PA_STATUS = {
  roll: 'Wirf die Würfel.',
  /** Nach dem ersten oder zweiten Wurf */
  keep: 'Halte, was dir gefällt. Dann wirf nochmal oder trag gleich ein Feld ein.',
  last: 'Keine Würfe mehr.',
  lastSub: 'Trag ein Feld ein. Passt nichts, streichst du eins.',
  stich: 'Stechen!',
  watch: 'Du spielst ab der nächsten Partie mit.',
  overSub: 'Gleich kommt das Ergebnis.',
} as const;

/** „Wurf 2 von 3“ */
export const paRollOf = (n: number, of: number): string => `Wurf ${n} von ${of}`;

/** „Runde 4 von 13“ */
export const paRound = (r: number, of: number): string => `Runde ${r} von ${of}`;

/** Unterzeile, wenn jemand anderes würfelt: „Lena hat 2 von 3 Würfen.“, vor dem ersten Wurf die Runde */
export const paOtherRolls = (name: string, n: number, of: number): string =>
  `${name} hat ${n} von ${of} ${of === 1 ? 'Wurf' : 'Würfen'}.`;

/** „Lena und Du liegen gleichauf, die Würfel entscheiden.“, `names` schon verbunden */
export const paStichSub = (names: string): string => `${names} liegen gleichauf, die Würfel entscheiden.`;

/** Nach der Enthüllung: „Lena gewinnt das Stechen.“ oder „Du gewinnst das Stechen.“ */
export const paStichWon = (name: string, me: boolean): string => `${name} ${me ? 'gewinnst' : 'gewinnt'} das Stechen.`;
