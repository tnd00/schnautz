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
};
