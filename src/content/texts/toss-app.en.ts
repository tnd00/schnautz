/* Englischer Zwilling von toss-app.ts, gleiche Schlüssel. */
import type { TossApp } from '../../game/types';
import type { TossText } from './ui-sheets';

export const TOSS_APP_TEXT: Readonly<Record<TossApp, TossText>> = {
  melone: {
    hit: 'throws a watermelon at you',
    title: 'Watermelon from',
    ask: 'Watermelon at who?',
    btn: 'Throw watermelon',
    on: 'Watermelon at',
  },
  sternschnuppe: {
    hit: 'sends you a shooting star',
    title: 'Shooting star from',
    ask: 'Who gets the shooting star?',
    btn: 'Send shooting star',
    on: 'Shooting star for',
  },
  kuerbis: {
    hit: 'throws a pumpkin at you',
    title: 'Pumpkin from',
    ask: 'Pumpkin at who?',
    btn: 'Throw pumpkin',
    on: 'Pumpkin at',
  },
  bombe: {
    hit: 'throws a bomb at you',
    title: 'Bomb from',
    ask: 'Bomb at who?',
    btn: 'Throw bomb',
    on: 'Bomb at',
  },
  eselsmuetze: {
    hit: 'puts a donkey hat on you',
    title: 'Donkey hat from',
    ask: 'Who gets the donkey hat?',
    btn: 'Give donkey hat',
    on: 'Donkey hat for',
  },
  becher: {
    hit: 'throws a dice cup at you',
    title: 'Dice cup from',
    ask: 'Dice cup at who?',
    btn: 'Throw dice cup',
    on: 'Dice cup at',
  },
  wolle: {
    hit: 'rolls a ball of yarn at you',
    title: 'Ball of yarn from',
    ask: 'Ball of yarn at who?',
    btn: 'Roll ball of yarn',
    on: 'Ball of yarn at',
  },
  koffer: {
    hit: 'throws a suitcase at you',
    title: 'Suitcase from',
    ask: 'Suitcase at who?',
    btn: 'Throw suitcase',
    on: 'Suitcase at',
  },
};
