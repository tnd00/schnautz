/*
 * Englischer Zwilling von ui-dk-cb-pa.ts (Weg A): Durak am Tisch. Namen kommen schon maskiert.
 */

import { ordinal } from './list.en';

export const DK_UI = {
  /** Titel am offenen Trumpf */
  trump: 'Trump',
  /** Leerer Stapel zeigt das Trumpfzeichen, „Trump: Hearts“ ohne Doppelpunkt */
  trumpOf: (suit: string): string => `Trump is ${suit}`,
  /** Überschrift der Mitte, `sym` ist das Zeichen als HTML */
  cap: (sym: string, suit: string): string => `Trump ${sym} ${suit}`,
  deckLeft: 'Cards left to draw',
  deck: 'Draw pile',
  bitoTitle: 'Bito, cards fended off',
  /** Zeile unter dem Angriff */
  upTo: (n: number): string => `Up to ${n} ${n === 1 ? 'card' : 'cards'}`,
  /** „Lena picks up · 2 more fit“, `who` als HTML */
  takeInfo: (who: string, me: boolean, room: number): string =>
    `${who} ${me ? 'pick' : 'picks'} up · ${room ? `${room} more ${room === 1 ? 'fits' : 'fit'}` : 'full'}`,
  room: (n: number): string => `Room for ${n}`,
  full: 'full',
  over: 'Over',
  attackHere: 'Attacks go here',
  /** Knöpfe */
  btn: {
    attack: 'Attack',
    add: 'Pile on',
    pass: 'Pass',
    passed: 'Passed ✓',
    beat: 'Beat',
    take: 'Pick up',
    /** Unter dem Stapel, wenn ich den kleinsten Trumpf tauschen kann */
    swap: 'Swap',
  },
  /** Titel des Ergebnisblatts mit dem Durak, `name` als HTML */
  sheetTitle: (name: string, me: boolean): string =>
    me ? 'You are the <span class="r">Durak!</span>' : `${name} is the <span class="r">Durak!</span>`,
  tieLead: 'The last ones went out at the same time. No Durak this time.',
  /** Trumpffarben als Wort */
  suit: { C: 'Clubs', S: 'Spades', H: 'Hearts', D: 'Diamonds' } as Readonly<Record<string, string>>,
  /** Wen etwas trifft, aus meiner Sicht */
  whom: 'you',
  /** Mit wem ich mir den Platz teile */
  withMe: 'you',
  /** Ich in einer Liste von Namen */
  me: 'You',
  /** Ziel beim Weiterschieben, wenn der Name fehlt */
  nextOne: 'the next one',
  dealTitle: (suit: string): string => `Trump is ${suit}`,
  dealPrevMe: 'You were the last Durak. Guess who gets attacked first.',
  dealPrev: (name: string): string => `${name} was the last Durak and gets attacked first.`,
  /** Niemand hat Trumpf, das Los entscheidet */
  dealRandom: (att: string, me: boolean, def: string): string =>
    `Nobody has a trump, so we draw lots: ${att} ${me ? 'attack' : 'attacks'} ${def}.`,
  dealLow: (att: string, me: boolean, def: string): string =>
    `${att} ${me ? 'have' : 'has'} the lowest trump and ${me ? 'attack' : 'attacks'} ${def}.`,
  /** `shown` ist der Trumpf, der zum Weiterschieben nur gezeigt wurde */
  pushes: (to: string, shown?: string): { text: string; mine: string } => ({
    text: shown ? `shows ${shown} and transfers to ${to}` : `transfers to ${to}`,
    mine: shown ? `show ${shown} and transfer to ${to}` : `transfer to ${to}`,
  }),
  /** Kleinster Trumpf gegen die Karte unter dem Stapel */
  swapped: (give: string, got: string): { text: string; mine: string } => ({
    text: `swaps ${give} for ${got}`,
    mine: `swap ${give} for ${got}`,
  }),
  pickup: (n: number): { text: string; mine: string } => {
    const c = `${n} ${n === 1 ? 'card' : 'cards'}`;
    return { text: `picks up ${c}`, mine: `pick up ${c}` };
  },
  bito: { text: 'fends off everything', mine: 'fend off everything' },
  bitoBig: (name: string, me: boolean): string => `Bito! ${name} ${me ? 'beat' : 'beats'} it all.`,
  bitoSub: (n: number): string => `${n} ${n === 1 ? 'card goes' : 'cards go'} to the Bito pile.`,
  /** Schummeln: beim Schummeln erwischt, `to` ist der Name oder „you“ */
  caughtTitle: 'Busted!',
  caught: (to: string, card: string): { text: string; mine: string } => ({
    text: `catches ${to} with ${card}`,
    mine: `catch ${to} with ${card}`,
  }),
  caughtSub: (by: string, _byMe: boolean, to: string, card: string): string => `${by} caught ${to} with ${card}.`,
  /** Schummeln: Die Karte lag zu Recht da */
  accused: (to: string): { text: string; mine: string } => ({
    text: `accuses ${to}. All clean`,
    mine: `accuse ${to}. All clean`,
  }),
  out: (place: number): { text: string; mine: string } => ({
    text: `finished ${ordinal(place)}`,
    mine: `finished ${ordinal(place)}`,
  }),
  outTitle: (name: string, me: boolean): string => `${name} ${me ? 'are' : 'is'} out!`,
  place: (n: number): string => `${ordinal(n)} place.`,
  noDurak: 'No Durak this time.',
} as const;
