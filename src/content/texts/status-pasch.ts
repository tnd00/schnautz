/*
 * Texte der Pasch-Lage (paStatus in src/ui/pasch/status.ts). Die gemeinsamen Formen („Du bist dran.“, „Lena ist
 * dran.“) stehen in status.ts. Namen kommen schon maskiert aus der Oberfläche.
 */

export const PA_STATUS = {
  roll: 'Wirf die Würfel.',
  /** Nach jedem Wurf, außer nach dem letzten */
  keep: 'Halte, was dir gefällt. Dann wirf nochmal oder trag gleich ein Feld ein.',
  /** Dasselbe, wenn dahinter oder davor noch ein Feld genannt wird */
  keepShort: 'Halte, wirf nochmal oder trag ein.',
  last: 'Keine Würfe mehr.',
  lastSub: 'Trag ein Feld ein. Passt nichts, streichst du eins.',
  stich: 'Stechen!',
  /** Ich bin im Stechen dran */
  stichMe: 'Du stichst. Wirf alle fünf.',
  /** Anwürfeln: Ich bin dran */
  openMe: 'Du wirfst an. Wirf alle fünf.',
  /** Anwürfeln, noch hat in dieser Runde niemand geworfen */
  openSub: 'Wer die meisten Augen wirft, fängt an.',
  /** Mit Ansage nach dem ersten Wurf, noch nichts angesagt */
  callSub: 'Sag erst ein Feld an, dann darfst du weiterwürfeln. Oder trag gleich ein.',
  watch: 'Du spielst ab der nächsten Partie mit.',
  overSub: 'Gleich kommt das Ergebnis.',
} as const;

/** Würfe aufsparen, hinter „Wirf die Würfel.“: „Dazu hast du 2 gesparte Würfe.“ */
export const paSavedNow = (n: number): string =>
  n === 1 ? 'Dazu hast du einen gesparten Wurf.' : `Dazu hast du ${n} gesparte Würfe.`;

/** „Wurf 2 von 3“ */
export const paRollOf = (n: number, of: number): string => `Wurf ${n} von ${of}`;

/** „Runde 4 von 13“ */
export const paRound = (r: number, of: number): string => `Runde ${r} von ${of}`;

/** Unterzeile, wenn jemand anderes würfelt: „Lena hat 2 von 3 Würfen.“, vor dem ersten Wurf die Runde */
export const paOtherRolls = (name: string, n: number, of: number): string =>
  `${name} hat ${n} von ${of} ${of === 1 ? 'Wurf' : 'Würfen'}.`;

/** „Gleichstand! Du und Lena stecht.“, `names` schon verbunden, `me`: Du ist dabei */
export const paStichSub = (names: string, me: boolean): string => `Gleichstand! ${names} ${me ? 'stecht' : 'stechen'}.`;

/** Nach der Enthüllung: „Lena gewinnt das Stechen.“ oder „Du gewinnst das Stechen.“ */
export const paStichWon = (name: string, me: boolean): string => `${name} ${me ? 'gewinnst' : 'gewinnt'} das Stechen.`;

/** Jemand anderes sticht: „<b>Lena</b> sticht.“ */
export const paStichOf = (name: string): string => `${name} sticht.`;

/** Stechen, noch hat niemand dieser Runde geworfen: „Gleichstand bei 212 Punkten, die Würfel entscheiden.“ */
export const paStichTie = (pts: number): string => `Gleichstand bei ${pts} Punkten, die Würfel entscheiden.`;

/** „führt“ zu `n` Leuten, `me` heißt: Ich bin dabei, „Du“ steht vorn */
const fuehrt = (n: number, me: boolean): string => (n > 1 ? (me ? 'führt' : 'führen') : me ? 'führst' : 'führt');

/** Höchster Wurf dieser Runde Stechen: „Lena führt im Stechen mit 21.“, `names` schon maskiert und verbunden */
export const paStichSoFar = (names: string, n: number, me: boolean, sum: number): string =>
  `${names} ${fuehrt(n, me)} im Stechen mit ${sum}.`;

/** Jemand anderes wirft an: „<b>Lena</b> wirft an.“ */
export const paOpenOf = (name: string): string => `${name} wirft an.`;

/** Höchster Wurf beim Anwürfeln: „Du und Lena führt beim Anwürfeln mit 21.“, sonst wie paStichSoFar */
export const paOpenSoFar = (names: string, n: number, me: boolean, sum: number): string =>
  `${names} ${fuehrt(n, me)} beim Anwürfeln mit ${sum}.`;

/** Anwürfeln gleichauf, die Besten werfen nochmal: „Gleichstand! Du und Lena werft nochmal.“, `me`: Du ist dabei */
export const paOpenAgain = (names: string, me: boolean): string =>
  `Gleichstand! ${names} ${me ? 'werft' : 'werfen'} nochmal.`;

/** Mit Ansage: „Angesagt ist Full House.“ */
export const paCalled = (f: string): string => `Angesagt ist ${f}.`;

/** Mit Ansage, jemand anderes: „Lena hat Full House angesagt.“ */
export const paCalledBy = (name: string, f: string): string => `${name} hat ${f} angesagt.`;

/** Von oben nach unten: „Dran ist das Feld Dreier.“ */
export const paOrderNow = (f: string): string => `Dran ist das Feld ${f}.`;
