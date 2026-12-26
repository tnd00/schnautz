/*
 * Gemeinsamer Teil des Textkatalogs: die Fähigkeiten bei Cabo. Nur Konstanten, ohne DOM und ohne Import aus ui, net
 * oder bots. Die Wortregeln (Glossar) prüft tests/unit/texts.test.ts.
 */
import type { PaField } from '../../game/types';

/** Pasch: Namen der Felder im Block */
export const PA_FIELD_NAME: Readonly<Record<PaField, string>> = {
  n1: 'Einer',
  n2: 'Zweier',
  n3: 'Dreier',
  n4: 'Vierer',
  n5: 'Fünfer',
  n6: 'Sechser',
  k3: 'Dreierpasch',
  k4: 'Viererpasch',
  full: 'Full House',
  small: 'Kleine Straße',
  large: 'Große Straße',
  pasch: 'Pasch',
  chance: 'Chance',
};

/** Die Fähigkeiten bei Cabo, Zeichen, Name und was sie erlauben (nach „darf“). König nur mit Hausregel */
export const CB_POWER = {
  peek: { sign: '👁️', name: 'Ansehen', may: 'eine eigene Karte ansehen' },
  spy: { sign: '🔍', name: 'Spionieren', may: 'spionieren' },
  swap: { sign: '🔀', name: 'Blindtausch', may: 'blind tauschen' },
  king: { sign: '👑', name: 'Königstausch', may: 'zwei Karten ansehen und tauschen' },
} as const;

/** Schocken: Namen der Würfe, nur hier. `n` ist die Zahl neben zwei Einsen oder die Augenzahl des Generals */
export const SC_NAME = {
  aus: 'Schock aus',
  nine: 'Neuner',
  jule: 'Jule',
  schock: (n: number): string => `Schock ${n}`,
  general: 'General',
  generalOf: (n: number): string => `${['', '', 'Zweier', 'Dreier', 'Vierer', 'Fünfer', 'Sechser'][n] ?? n}-General`,
  doof: 'Schock doof',
  street: 'Straße',
  plain: 'Alles andere',
} as const;

/** Schocken: „1 Deckel“, „5 Deckel“ */
export const scCaps = (n: number): string => `${n} Deckel`;
