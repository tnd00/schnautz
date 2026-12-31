/* Englischer Zwilling von table.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import { ordinal } from './list.en';
import type { Rank, Suit } from '../../game/types';

export const SUIT_NAME: Readonly<Record<Suit, string>> = { C: 'Clubs', S: 'Spades', H: 'Hearts', D: 'Diamonds' };

export const RANK_NAME: Readonly<Record<Rank, string>> = {
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
  10: 'Ten',
  B: 'Jack',
  D: 'Queen',
  K: 'King',
  A: 'Ace',
};

export const CORNER: Readonly<Record<'B' | 'D', string>> = { B: 'J', D: 'Q' };

const handWord = (n: number): string => (n === 1 ? 'card in hand' : 'cards in hand');

export const TABLE = {
  pot: {
    cap: 'Stakes go into the pot',
    sub: 'We start as soon as everyone has paid in. That usually takes just a few seconds.',
    seat: 'paying in',
    done: 'paid in',
    wait: (names: string, n: number): string => `${names} still ${n === 1 ? 'has' : 'have'} to pay in.`,
    waitMe: 'Your stake is still on its way.',
  },
  opps: 'People at the table',
  meTile: { me: 'You', next: 'up next' },
  bar: 'Actions',
  back: 'face-down card',
  trump: ', trump',
  points: (n: number) => `, ${n} ${n === 1 ? 'point' : 'points'}`,
  me: (say: string) => (say ? `Your seat. ${say}` : 'Your seat'),
  seat: (name: string, say: string) => (say ? `${name}, ${say}` : name),
  aim: (name: string) => `Throw at ${name}`,
  empty: 'empty',
  bot: 'AI seat',
  away: {
    me: 'The AI is playing for you.',
    btn: "I'm back",
    seat: 'away, the AI is playing',
    note: (name: string) => `💤 ${name} seems to have dozed off, the AI takes over.`,
    selfTitle: 'Dozed off?',
    selfSub: "Time ran out three times, so the AI plays for you now. Tap “I'm back” once you are.",
    back: (name: string) => `${name} is awake again and playing.`,
  },
  tag: {
    turn: 'their turn',
    out: 'left',
    place: (n: number) => `${ordinal(n)} place`,
    ready: 'ready ✓',
  },
  crown: 'wears the crown',
  prem: 'Premium',
  handWord,
  cards: (n: number) => `${n} ${handWord(n)}`,
  someone: 'Someone',
  loser: 'loser',
  botTag: 'AI',
  outTag: 'out',
  swims: 'swimming',
  lives: (n: number) => `${n} ${n === 1 ? 'life' : 'lives'}`,
  val: { feuer: 'Fire! · 33', drei: '30.5 · Three of a kind', schnautz: '31 · Thirty-One!' },
  dec: '.',
} as const;
