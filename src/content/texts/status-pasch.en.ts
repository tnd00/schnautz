/*
 * Englischer Zwilling von status-pasch.ts (Weg A): Lage am Yacht-Tisch. Namen kommen schon maskiert.
 */

export const PA_STATUS = {
  roll: 'Roll the dice.',
  /** Nach jedem Wurf, außer nach dem letzten */
  keep: 'Hold what you like. Then roll again or score a box right away.',
  /** Dasselbe, wenn dahinter oder davor noch ein Feld genannt wird */
  keepShort: 'Hold, roll again or score.',
  last: 'No rolls left.',
  lastSub: 'Score a box. If nothing fits, scratch one.',
  stich: 'Roll-off!',
  /** Ich bin im Stechen dran */
  stichMe: 'Your roll-off. Roll all five.',
  /** Anwürfeln: Ich bin dran */
  openMe: 'Your opening roll. Roll all five.',
  /** Anwürfeln, noch hat in dieser Runde niemand geworfen */
  openSub: 'Highest roll goes first.',
  /** Mit Ansage nach dem ersten Wurf, noch nichts angesagt */
  callSub: 'Call a box first, then you may keep rolling. Or score right away.',
  watch: 'You join from the next game.',
  overSub: 'Results coming up.',
} as const;

/** Würfe aufsparen, hinter „Roll the dice.“: „You also have 2 saved rolls.“ */
export const paSavedNow = (n: number): string =>
  n === 1 ? 'You also have one saved roll.' : `You also have ${n} saved rolls.`;

/** „Roll 2 of 3“ */
export const paRollOf = (n: number, of: number): string => `Roll ${n} of ${of}`;

/** „Round 4 of 13“ */
export const paRound = (r: number, of: number): string => `Round ${r} of ${of}`;

/** Unterzeile, wenn jemand anderes würfelt: „Lena is on roll 2 of 3.“ */
export const paOtherRolls = (name: string, n: number, of: number): string => `${name} is on roll ${n} of ${of}.`;

/** „You and Lena are tied, the dice decide.“ */
export const paStichSub = (names: string, _me: boolean): string => `${names} are tied, the dice decide.`;

/** Nach der Enthüllung: „Lena wins the roll-off.“ oder „You win the roll-off.“ */
export const paStichWon = (name: string, me: boolean): string => `${name} ${me ? 'win' : 'wins'} the roll-off.`;

/** Jemand anderes sticht: „<b>Lena</b> is rolling off.“ */
export const paStichOf = (name: string): string => `${name} is rolling off.`;

/** Stechen, noch hat niemand dieser Runde geworfen */
export const paStichTie = (pts: number): string => `Tied at ${pts} points, the dice decide.`;

const leads = (n: number, me: boolean): string => (n > 1 || me ? 'lead' : 'leads');

/** Höchster Wurf dieser Runde Stechen */
export const paStichSoFar = (names: string, n: number, me: boolean, sum: number): string =>
  `${names} ${leads(n, me)} the roll-off with ${sum}.`;

/** Jemand anderes wirft an: „<b>Lena</b> rolls to start.“ */
export const paOpenOf = (name: string): string => `${name} rolls to start.`;

/** Höchster Wurf beim Anwürfeln */
export const paOpenSoFar = (names: string, n: number, me: boolean, sum: number): string =>
  `${names} ${leads(n, me)} the opening roll with ${sum}.`;

/** Anwürfeln gleichauf, die Besten werfen nochmal: „Tie! You and Lena roll again.“ */
export const paOpenAgain = (names: string, _me: boolean): string => `Tie! ${names} roll again.`;

/** Mit Ansage, mein Zug: „You called Full house.“ */
export const paCalled = (f: string): string => `You called ${f}.`;

/** Mit Ansage, jemand anderes: „Lena called Full house.“ */
export const paCalledBy = (name: string, f: string): string => `${name} called ${f}.`;

/** Von oben nach unten: „Next box, Threes.“ */
export const paOrderNow = (f: string): string => `Next box, ${f}.`;
