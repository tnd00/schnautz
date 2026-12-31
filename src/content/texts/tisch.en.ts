/* Englischer Zwilling von tisch.ts, Logik dort gleich halten. */
import { ordinal } from './list.en';

export const TISCH = {
  /** Endpunkte im Ergebnis um Coins, neben dem Betrag */
  points: (n: number | string): string => `${n} pts`,
  cards: (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`,
  aimSelf: 'You cannot throw at yourself.',
  aimNoSeat: 'You are not seated at this table.',
  busy: 'Something is still happening at the table. Try again in a moment.',
  rest: (cards: string): string => `Cards left, ${cards}`,
  deck: (n: number, under: string): string => `Deck, ${n} ${n === 1 ? 'card' : 'cards'}, ${under} at the bottom`,
  deckEmpty: (trump: string): string => `Deck empty, ${trump}`,
  table: 'Attacks on the table',
  tableEmpty: 'Table empty',
  open: (card: string): string => `Attack ${card}, open`,
  beaten: (card: string, by: string): string => `Attack ${card}, beaten with ${by}`,
  bito: (n: number): string => `Bito, ${n} ${n === 1 ? 'card' : 'cards'}`,
  bitoWord: 'Bito',
  defend: 'You defend. Beat every card or pick up.',
  pile: 'All beaten. Pile on or tap Pass.',
  pileTake: (name: string): string => `${name} picks up. Pile on or tap Pass.`,
  done: (place: number): string => `You finished ${ordinal(place)}!`,
  doneBet: (place: number, loser: string): string => `You finished ${ordinal(place)}! Bet on who'll be the ${loser}.`,
  goOn: 'Play on',
  tips: (n: number): string => `${n} ${n === 1 ? 'bet' : 'bets'}`,
};
