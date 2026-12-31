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
  /** W125: shaking leaves the roll alone until something is set aside */
  shakeLock: 'Your roll stays put. Tap the cup to roll again.',
  /** Middle: “Half 1, round 3” and the limit */
  cap: (half: number, r: number): string => `${half === 3 ? 'Final' : `Half ${half}`}, round ${r}`,
  limit: (n: number): string => `Everyone gets ${throws(n)}`,
  pot: (n: number): string => (n ? `${scCaps(n)} in the middle` : 'Middle empty'),
  /** Dice for the screen reader */
  die: (n: number, out: boolean): string => (n ? `Die ${n}${out ? ', set aside' : ''}` : 'hidden die'),
  tray: (dice: readonly number[]): string => (dice.some((d) => d) ? `Dice ${dice.join(', ')}` : 'Cup'),
  /** Labels at the seat */
  under: 'under the cup',
  safe: 'safe',
  notIn: 'not in this game',
  ai: 'AI',
  now: (name: string): string => `On the table, ${name}`,
  cupOf: (name: string): string => `${name}'s roll`,
  myCup: 'Your roll',
  lostHalf: 'lost a half',
  throws: 'is rolling',
  cup: (word: string, next: string): string => `Cup, ${word}, ${next}`,
  meSay: (turn: boolean, caps: string): string => `${turn ? "It's your turn, " : ''}${caps}`,
  lift: 'Cups up!',
  /** Once per page load before your first roll, the short form after that */
  hint: (how: 'shake' | 'touch' | 'mouse', first: boolean): string =>
    how === 'mouse'
      ? first
        ? 'Drag from the cup to the middle or click it.'
        : 'Drag or click'
      : how === 'shake'
        ? first
          ? 'Swipe from the cup to the middle or shake your phone.'
          : 'Swipe or shake'
        : first
          ? 'Swipe from the cup to the middle or tap it.'
          : 'Swipe or tap',
  motion: 'To roll by shaking, your phone will ask for motion data in a moment.',
} as const;

/** Messages at the table, `text` after the name, `mine` after “You” */
interface Say {
  text: string;
  mine: string;
}
export const SC_SAY = {
  open: { text: 'has the lowest roll and starts', mine: 'have the lowest roll and start' } as Say,
  tie: 'Tied at the bottom, roll again!',
  turn: (n: number): Say => ({
    text: n === 2 ? 'flips three sixes into two ones' : 'flips two sixes into a one',
    mine: n === 2 ? 'flip three sixes into two ones' : 'flip two sixes into a one',
  }),
  max: (n: number): Say => ({
    text: `stands, everyone gets ${throws(n)}`,
    mine: `stand, everyone gets ${throws(n)}`,
  }),
  /** `top`: the highest roll, it sets the number. `by`: whose it is. Two sentences, short of space the app drops the second */
  gets: (n: number, top: string, by: string): Say => ({
    text: `gets ${scCaps(n)}`,
    mine: top ? `rolled lowest, ${scCaps(n)}. Best: ${top} by ${by}.` : `get ${scCaps(n)}`,
  }),
  /** Below the title for three ones */
  all: (name: string, me: boolean): string => `${name} ${me ? 'get' : 'gets'} every single lid.`,
  half: (n: number): string => (n === 3 ? 'Final over!' : `Half ${n} over!`),
  halfLost: (name: string, me: boolean): string => `${name} ${me ? 'have' : 'has'} all the lids.`,
  begins: { text: 'starts', mine: 'start' } as Say,
  /** `other`: gegen wen ich selbst spiele */
  final: (names: string, other?: string): string =>
    other ? `Final! You against ${other}.` : `Final! ${names} settle it between them.`,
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
  /** My open roll and what it costs the lowest player: “Straight, 2 lids” */
  worth: (name: string, caps: number): string => `${name}, ${scCaps(caps)}`,
  max: (n: number): string => `Everyone gets up to ${throws(n)}`,
  safe: 'You have no lids left and are safe.',
  final: (names: string): string => `Final between ${names}.`,
  finalMe: 'you',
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
  /** `more`: Es sitzen noch andere am Tisch */
  toFinal: (names: string, other: string | undefined, more: boolean): string =>
    `${other ? `You play the final against ${other}` : `${names} play the final`}${more ? ', everyone else watches' : ''}.`,
  wins: (name: string, me: boolean, n: number): string =>
    `👑 ${name} ${me ? 'win' : 'wins'} ${n === 0 ? 'without a single lid' : n === 1 ? 'with 1 lid' : `with ${n} lids`}`,
  tie: `The top spot is tied, the crown stays where it is.`,
  got: (n: number): string => (n ? `took ${scCaps(n)}` : 'no lids'),
  /** Taken, not in front of you: at the end there are often none left */
  gotShort: (n: number): string => `took ${n}`,
  lostHalf: 'lost a half',
  lost: 'lost the game',
  /** Counter at the seat across all games */
  count: (n: number): string => (n === 1 ? `${LOSER_NAME.schocken} once` : `${LOSER_NAME.schocken} ${n} times`),
} as const;

/** Screen reader: a roll by name and dice, “Shock 4, 4-1-1”. Without a name the first part already is the dice */
export const scCupSay = (kind: string, dice: readonly number[]): string => {
  const pips = [...dice].sort((a, b) => b - a).join('-');
  return kind === pips ? pips : `${kind}, ${pips}`;
};
