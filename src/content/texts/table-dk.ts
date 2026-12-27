/*
 * Durak am gemeinsamen Tisch (Plan 2.8 Runde 4b): Etiketten und Sätze für Vorleser und Gruppen, die
 * src/ui/render/durak.ts in die Modelle schreibt. Reiner Text ohne HTML, die Bausteine maskieren ihn.
 */
import { TABLE } from './table';

/** Was ich gerade tue, am Anfang des Satzes zum eigenen Platz */
const DOING = { lead: 'Du greifst an', defend: 'Du verteidigst', throw: 'Du darfst nachlegen' } as const;

export const DK_TABLE = {
  /**
   * Satz am Gegnerplatz ohne Namen, etwa „KI, trägt die Krone, 5 Handkarten, verteidigt“. Mit `hide` (bis zur
   * Enthüllung des Durak) ohne Kartenzahl, denn am Ende hat nur der Durak noch Karten.
   */
  seat: (o: { bot: boolean; reign: string; hand: number; tag: string; hide: boolean }): string =>
    [o.bot ? 'KI' : '', o.reign, o.hide ? '' : TABLE.cards(o.hand), o.tag].filter(Boolean).join(', '),
  /** Amtierender Durak am Platz, für den Vorleser */
  reign: 'amtierender Durak',
  /** Etiketten, die es nur bei Durak gibt */
  tag: {
    take: 'nimmt auf',
    def: 'verteidigt',
    att: 'greift an',
    passed: 'gepasst ✓',
    add: 'legt nach?',
    off: 'gesperrt',
  },
  /** Dieselben Etiketten am eigenen Platz, hinter „Du“ */
  meTag: {
    take: 'nimmst auf',
    def: 'verteidigst',
    att: 'greifst an',
    passed: 'gepasst ✓',
    add: 'darfst nachlegen',
    off: 'gesperrt',
  },
  /** Fächer an der Kachel: Wort unter der Zahl und Hinweis beim Überfahren */
  fan: (n: number): { word: string; title: string } => {
    const word = n === 1 ? 'Karte' : 'Karten';
    return { word, title: `${n} ${word} auf der Hand` };
  },
  /** Kachel ohne Handkarten: fertig oder gerade leer */
  empty: (done: boolean): string => (done ? 'keine Karten mehr' : 'Hand leer'),
  /** Eigener Platz, etwa „Du verteidigst, 6 Handkarten“ */
  me: (o: { doing: keyof typeof DOING | null; place: number; hand: number }): string =>
    [o.doing ? DOING[o.doing] : '', o.place ? TABLE.tag.place(o.place) : '', TABLE.cards(o.hand)]
      .filter(Boolean)
      .join(', '),
  /** Tischmitte mit dem Trumpf */
  center: (suit: string): string => `Tischmitte, Trumpf ${suit}`,
  /** Kurzhinweis nach „Du“, wenn nur noch Passen geht (src/ui/durak/nudge.ts, nur am eigenen Gerät) */
  mustPass: 'hast nichts zum Nachlegen, also passen',
  /** Wer nicht mitspielt */
  out: 'Du spielst diese Partie nicht mit.',
  /** Richtungschip unter dem Angriff, eigener Platz in der passenden Form („Du → Kalle“, „Elfi → dich“) */
  dirMe: { att: 'Du', def: 'dich' },
  /** Knopf Weiterschieben mit Ziel, lang und am Handy kurz */
  push: (name: string): { long: string; short: string } => ({ long: `Schieben an ${name}`, short: `→ ${name}` }),
  /** Derselbe Knopf, wenn der Trumpf nur gezeigt wird */
  show: (card: string, name: string): { say: string; long: string; short: string } => ({
    say: `${card} zeigen und an ${name} schieben`,
    long: `Zeigen → ${name}`,
    short: 'Zeigen',
  }),
  /** Tipp auf den Stapel: kleinster Trumpf gegen die offene Karte */
  swap: (give: string, got: string): string => `${give} gegen ${got} tauschen`,
  /** Schummeln: hinter dem Namen einer Karte auf dem Tisch, `name` hat sie gelegt */
  accuse: (name: string): string => `ein Tipp beschuldigt ${name}`,
  /** Dieselbe Stelle, solange eine Handkarte zum Nachlegen gewählt ist */
  letGo: 'ein Tipp lässt die gewählte Karte los',
  /** Schummeln: Der Angriff ist fertig und bleibt noch kurz liegen */
  look: 'Letzter Blick. War da was faul?',
  /** Stempel auf dem Bito-Stapel */
  bito: 'Bito!',
  /** Einmal pro Partie, wenn der Stapel leer ist (mittel) */
  deckEmpty: 'Stapel leer! Ab jetzt ist fertig, wer keine Karten mehr hat.',
  /** Große Meldung an den, den das Weiterschieben trifft, Unterzeile mit Namen (HTML, maskiert) */
  pushedTitle: 'Weitergeschoben!',
  pushedSub: (name: string, shown?: string): string =>
    shown ? `${name} zeigt ${shown} und schiebt an dich weiter.` : `${name} schiebt an dich weiter.`,
  /** Unentschieden in einer Meldung. `names` ist schon verbunden („Du und Rudi“), `me` heißt: ich bin dabei */
  tie: {
    title: 'Unentschieden!',
    sub: (names: string, me: boolean): string => `${names} ${me ? 'seid' : 'sind'} gleichzeitig fertig. Kein Durak.`,
  },
  /** Geteilter Platz bei „fertig“ mit Namen */
  sharedPlace: (place: number, names: string): string => `Platz ${place}, gleichzeitig mit ${names}.`,
} as const;
