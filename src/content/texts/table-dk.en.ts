/*
 * Englischer Zwilling von table-dk.ts (Weg A): Etiketten und Sätze am Durak-Tisch. Reiner Text ohne HTML.
 */
import { TABLE } from './table';

/** Was ich gerade tue, am Anfang des Satzes zum eigenen Platz */
const DOING = { lead: 'You attack', defend: 'You defend', throw: 'You can pile on' } as const;

export const DK_TABLE = {
  /** Satz am Gegnerplatz ohne Namen, etwa „AI, wears the crown, 5 cards in hand, defends“ */
  seat: (o: { bot: boolean; reign: string; hand: number; tag: string; hide: boolean }): string =>
    [o.bot ? 'AI' : '', o.reign, o.hide ? '' : TABLE.cards(o.hand), o.tag].filter(Boolean).join(', '),
  /** Amtierender Durak am Platz, für den Vorleser */
  reign: 'reigning Durak',
  /** Etiketten, die es nur bei Durak gibt */
  tag: { take: 'picks up', def: 'defends', att: 'attacks', passed: 'passed ✓', add: 'piles on?' },
  /** Dieselben Etiketten am eigenen Platz, hinter „You“ */
  meTag: { take: 'pick up', def: 'defend', att: 'attack', passed: 'passed ✓', add: 'can pile on' },
  /** Fächer an der Kachel: Wort unter der Zahl und Hinweis beim Überfahren */
  fan: (n: number): { word: string; title: string } => {
    const word = n === 1 ? 'card' : 'cards';
    return { word, title: `${n} ${word} in hand` };
  },
  /** Kachel ohne Handkarten: fertig oder gerade leer */
  empty: (done: boolean): string => (done ? 'no cards left' : 'Empty hand'),
  /** Eigener Platz, etwa „You defend, 6 cards in hand“ */
  me: (o: { doing: keyof typeof DOING | null; place: number; hand: number }): string =>
    [o.doing ? DOING[o.doing] : '', o.place ? TABLE.tag.place(o.place) : '', TABLE.cards(o.hand)]
      .filter(Boolean)
      .join(', '),
  /** Tischmitte mit dem Trumpf */
  center: (suit: string): string => `Middle of the table, trump ${suit}`,
  /** Kurzhinweis nach „You“, wenn nur noch Passen geht (nur am eigenen Gerät) */
  mustPass: 'have nothing to pile on, so pass',
  /** Wer nicht mitspielt */
  out: 'You are sitting this game out.',
  /** Richtungschip unter dem Angriff, eigener Platz in der passenden Form („You → Kalle“, „Elfi → you“) */
  dirMe: { att: 'You', def: 'you' },
  /** Knopf Weiterschieben mit Ziel, lang und am Handy kurz */
  push: (name: string): { long: string; short: string } => ({ long: `Transfer to ${name}`, short: `→ ${name}` }),
  /** Stempel auf dem Bito-Stapel */
  bito: 'Bito!',
  /** Einmal pro Partie, wenn der Stapel leer ist (mittel) */
  deckEmpty: 'Deck empty! From now on, whoever runs out of cards is done.',
  /** Große Meldung an den, den das Weiterschieben trifft, Unterzeile mit Namen (HTML, maskiert) */
  pushedTitle: 'Transferred!',
  pushedSub: (name: string): string => `${name} transfers it to you.`,
  /** Unentschieden in einer Meldung. `names` ist schon verbunden („You and Rudi“) */
  tie: {
    title: 'Tie!',
    sub: (names: string, _me: boolean): string => `${names} went out at the same time. No Durak.`,
  },
  /** Geteilter Platz bei „fertig“ mit Namen */
  sharedPlace: (place: number, names: string): string => `Place ${place}, together with ${names}.`,
} as const;
