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
