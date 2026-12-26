/*
 * Shock (Schocken): texts at the table (status, buttons, result sheet). Loads with src/ui/schocken. The names of the
 * rolls and `scCaps` are in common.en.ts, the title for whoever loses is in games.en.json (loserName). Names arrive
 * escaped from the UI.
 */
import { LOSER_NAME } from '../../game/games';
import { scCaps } from './common';

/** “1 roll”, “2 rolls” */
const throws = (n: number): string => (n === 1 ? '1 roll' : `${n} rolls`);

export const SC_UI = {
  roll: 'Roll',
  stand: 'Stand',
  turn: 'Flip sixes',
  middle: 'Middle',
  half: (n: number): string => (n === 3 ? 'Final' : `Half ${n}`),
  /** Below “Stand” for whoever starts */
  gives: (n: number): string => `Then everyone gets ${throws(n)}`,
  out: "You're not in this game.",
  hidden: 'The cup stays on until everyone is done.',
} as const;

/** Status, main line and sub line */
export const SC_STATUS = {
  first: 'You start. Your rolls set the limit for everyone.',
  roll: (left: number): string => `You have ${throws(left)}, the last one stays under the cup.`,
  only: 'You have 1 roll and it stays under the cup.',
  keep: (last: boolean): string =>
    last
      ? 'Set dice aside and roll again, or stand. The next roll stays under the cup.'
      : 'Set dice aside and roll again, or stand.',
  must: 'Sixes flipped. Now you have to roll again.',
  rollOf: (n: number, of: number): string => `Roll ${n} of ${of}`,
  max: (n: number): string => `Limit: ${throws(n)}`,
  safe: 'You have no lids left and are safe.',
  final: (names: string): string => `Final between ${names}.`,
  watch: 'You join from the next game.',
  halfOver: (n: number): string => `Half ${n} is over.`,
  overSub: 'The result is coming up.',
} as const;

/** “Lena has used 2 of 3 rolls.” */
export const scOther = (name: string, n: number, of: number): string => `${name} has used ${n} of ${of} rolls.`;

/** Result sheet */
export const SC_SHEET = {
  loser: (name: string, me: boolean): string =>
    me ? `You are the ${LOSER_NAME.schocken}!` : `${name} is the ${LOSER_NAME.schocken}!`,
  half: (name: string, me: boolean, n: number): string =>
    n === 3 ? `${name} ${me ? 'lose' : 'loses'} the final` : `${name} ${me ? 'lose' : 'loses'} half ${n}`,
  nextHalf: 'All lids back to the middle, the next half is coming up.',
  toFinal: (names: string): string => `${names} play the final, everyone else watches.`,
  wins: (name: string, me: boolean, n: number): string =>
    `👑 ${name} ${me ? 'win' : 'wins'} ${n === 0 ? 'without a single lid' : n === 1 ? 'with 1 lid' : `with ${n} lids`}`,
  tie: `The top spot is tied, the crown stays where it is.`,
  got: (n: number): string => (n ? `took ${scCaps(n)}` : 'no lids'),
  gotShort: (n: number): string => scCaps(n),
  lostHalf: 'lost a half',
  lost: 'lost the game',
  now: (n: number): string => (n ? scCaps(n) : 'no lids'),
} as const;

/** Screen reader: a roll by name and dice, “Shock 4, 4-1-1” */
export const scCupSay = (kind: string, dice: readonly number[]): string =>
  `${kind}, ${[...dice].sort((a, b) => b - a).join('-')}`;
