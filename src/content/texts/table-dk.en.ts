/*
 * Englischer Zwilling von table-dk.ts (Weg A): Etiketten und Sätze am Durak-Tisch. Reiner Text ohne HTML.
 */
import { ordinal } from './list.en';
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
  tag: { take: 'picks up', def: 'defends', att: 'attacks', passed: 'passed ✓', add: 'piles on?', off: 'locked out' },
  /** Dieselben Etiketten am eigenen Platz, hinter „You“ */
  meTag: { take: 'pick up', def: 'defend', att: 'attack', passed: 'passed ✓', add: 'can pile on', off: 'locked out' },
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
  /** Derselbe Knopf, wenn der Trumpf nur gezeigt wird */
  show: (card: string, name: string): { say: string; long: string; short: string } => ({
    say: `Show ${card} and transfer to ${name}`,
    long: `Show → ${name}`,
    short: 'Show',
  }),
  /** Tipp auf den Stapel: kleinster Trumpf gegen die offene Karte */
  swap: (give: string, got: string): string => `Swap ${give} for ${got}`,
  /** Schummeln: hinter dem Namen einer Karte auf dem Tisch, `name` hat sie gelegt */
  accuse: (name: string): string => `one tap accuses ${name}`,
  /** Dieselbe Stelle, solange eine Handkarte zum Nachlegen gewählt ist */
  letGo: 'one tap lets go of the selected card',
  /** Schummeln: Der Angriff ist fertig und bleibt noch kurz liegen */
  look: 'Last look. Anything fishy?',
  /** Stempel auf dem Bito-Stapel */
  bito: 'Bito!',
  /** Einmal pro Partie, wenn der Stapel leer ist (mittel) */
  deckEmpty: 'Deck empty! From now on, whoever runs out of cards is done.',
  /** Große Meldung an den, den das Weiterschieben trifft, Unterzeile mit Namen (HTML, maskiert) */
  pushedTitle: 'Transferred!',
  pushedSub: (name: string, shown?: string): string =>
    shown ? `${name} shows ${shown} and transfers it to you.` : `${name} transfers it to you.`,
  /** Unentschieden in einer Meldung. `names` ist schon verbunden („You and Rudi“) */
  tie: {
    title: 'Tie!',
    sub: (names: string, _me: boolean): string => `${names} went out at the same time. No Durak.`,
  },
  /** Geteilter Platz bei „fertig“ mit Namen */
  sharedPlace: (place: number, names: string): string => `${ordinal(place)} place, together with ${names}.`,
} as const;
