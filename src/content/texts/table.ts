/*
 * Namen und Sätze der Bausteine am Tisch (src/ui/table, src/ui/cards.ts): Kartennamen für den Vorleser, Namen der
 * Gruppen und Zonen. Reiner Text ohne HTML, die Bausteine maskieren ihn.
 */
import type { Rank, Suit } from '../../game/types';

export const SUIT_NAME: Readonly<Record<Suit, string>> = { C: 'Kreuz', S: 'Pik', H: 'Herz', D: 'Karo' };

export const RANK_NAME: Readonly<Record<Rank, string>> = {
  2: 'Zwei',
  3: 'Drei',
  4: 'Vier',
  5: 'Fünf',
  6: 'Sechs',
  7: 'Sieben',
  8: 'Acht',
  9: 'Neun',
  10: 'Zehn',
  B: 'Bube',
  D: 'Dame',
  K: 'König',
  A: 'Ass',
};

/** Buchstaben für Bube und Dame in der Kartenecke, auf Deutsch B und D (User, 31.12.2026) */
export const CORNER: Readonly<Record<'B' | 'D', string>> = { B: 'B', D: 'D' };

const handWord = (n: number): string => (n === 1 ? 'Handkarte' : 'Handkarten');

export const TABLE = {
  /** W124, um Coins vor dem Geben: Kopf der Mitte, was gerade läuft, am eigenen Platz */
  pot: {
    cap: 'Einsätze kommen in den Topf',
    sub: 'Gegeben wird, sobald alle gesetzt haben. Das dauert meist nur ein paar Sekunden.',
    /** Etikett und Satz am Platz: noch nicht da, schon da */
    seat: 'setzt gerade',
    done: 'hat gesetzt',
    /** Es fehlen nur noch ein oder zwei, `n` ist ihre Zahl */
    wait: (names: string, n: number): string => `Es ${n === 1 ? 'fehlt' : 'fehlen'} noch ${names}.`,
    waitMe: 'Dein Einsatz ist noch unterwegs.',
  },
  /** Liste der Gegnerkacheln */
  opps: 'Leute am Tisch',
  /** Eigene Kachel im Gegner-Karussell (User 02.12.2026): wer ich bin und ob ich dran oder als Nächstes dran bin */
  meTile: { me: 'Du', next: 'als Nächstes' },
  /** Knopfleiste am eigenen Platz */
  bar: 'Aktionen',
  /** Rücken ohne eigenen Namen, aber antippbar */
  back: 'verdeckte Karte',
  /** Anhang am Kartennamen bei Durak */
  trump: ', Trumpf',
  /** Anhang am Kartennamen bei Cabo, nur für offene Karten */
  points: (n: number) => `, ${n} ${n === 1 ? 'Punkt' : 'Punkte'}`,
  /** Name des eigenen Platzes, dahinter der Satz aus dem Modell */
  me: (say: string) => (say ? `Dein Platz. ${say}` : 'Dein Platz'),
  /** Kachel eines Gegners: Name und Satz aus dem Modell */
  seat: (name: string, say: string) => (say ? `${name}, ${say}` : name),
  /** Wurfziel an der Kachel */
  aim: (name: string) => `Auf ${name} werfen`,
  /** Leerer Stapel */
  empty: 'leer',
  /** KI-Zeichen am Namen */
  bot: 'KI-Platz',
  /** Rückfall, wenn ein Name fehlt */
  someone: 'Jemand',
  /** Rückfall für {what} in Sprüchen über den Verlierer (src/ui/taunts.ts) */
  loser: 'Verlierer',
  /** Kurzes KI-Zeichen neben dem Namen */
  botTag: 'KI',
  /** Schnautz: Etikett am Platz, wer raus ist */
  outTag: 'raus',
  /** Schnautz: wer kein Leben mehr hat, und die Leben als Hinweis */
  swims: 'schwimmt',
  lives: (n: number) => `${n} Leben`,
  /** Schnautz: besondere Werte der Hand (src/ui/cards.ts, valHTML) */
  val: { feuer: 'Feuer · 33', drei: '30,5 · Drei Gleiche', schnautz: '31 · Schnautz' },
  /** Dezimalzeichen in Werten wie 30,5 */
  dec: ',',
  /** AFK (2.9): dreimal Zeit um, die KI spielt für diesen Menschen, bis er wieder da ist */
  away: {
    /** Satz über dem Knopf am eigenen Platz */
    me: 'Die KI spielt für dich.',
    btn: 'Ich bin wieder da',
    /** 💤 vor dem Namen an der Kachel, für Vorleser und Tooltip */
    seat: 'gerade weg, die KI spielt',
    /** Meldungen am Tisch (src/ui/effects.ts): an alle anderen klein mit Ton, an sich selbst groß */
    note: (name: string) => `💤 ${name} ist wohl eingeschlafen, die KI übernimmt.`,
    selfTitle: 'Eingeschlafen?',
    selfSub: 'Dreimal Zeit um, die KI spielt jetzt für dich. Tipp auf „Ich bin wieder da“, sobald du zurück bist.',
    back: (name: string) => `${name} ist wieder wach und spielt selbst.`,
  },
  /**
   * Kurze Etiketten an der Kachel, in allen vier Spielen dieselben Wörter. Der volle Satz steht im Vorlesetext des
   * Platzes.
   */
  tag: {
    turn: 'ist dran',
    out: 'gegangen',
    place: (n: number) => `Platz ${n}`,
    ready: 'bereit ✓',
  },
  /** Krone oder Verlierer-Zeichen am Platz, für den Vorleser */
  crown: 'trägt die Krone',
  /** W69: Premium-Siegel hinter dem Namen, für den Vorleser */
  prem: 'Premium',
  /** Wort zur Zahl der Handkarten */
  handWord,
  /** Wert am Platz: Zahl der Handkarten */
  cards: (n: number) => `${n} ${handWord(n)}`,
} as const;
