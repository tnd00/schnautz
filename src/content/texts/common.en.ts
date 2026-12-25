/*
 * Englischer Zwilling von common.ts (Weg A): Feldnamen bei Yacht und die Fähigkeiten bei Sneak Peek.
 */
import type { PaField } from '../../game/types';

/** Yacht: Namen der Felder im Block */
export const PA_FIELD_NAME: Readonly<Record<PaField, string>> = {
  n1: 'Ones',
  n2: 'Twos',
  n3: 'Threes',
  n4: 'Fours',
  n5: 'Fives',
  n6: 'Sixes',
  k3: 'Three of a kind',
  k4: 'Four of a kind',
  full: 'Full house',
  small: 'Small straight',
  large: 'Large straight',
  pasch: 'Yacht',
  chance: 'Chance',
};

/** Die Fähigkeiten bei Sneak Peek, Zeichen, Name und was sie erlauben (nach „may“). König nur mit Hausregel */
export const CB_POWER = {
  peek: { sign: '👁️', name: 'Look', may: 'look at one of their cards' },
  spy: { sign: '🔍', name: 'Spy', may: 'spy' },
  swap: { sign: '🔀', name: 'Blind swap', may: 'swap blind' },
  king: { sign: '👑', name: 'King swap', may: 'look at two cards and swap' },
} as const;
