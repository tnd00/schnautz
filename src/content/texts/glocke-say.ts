// Englischer Zwilling: glocke-say.en.ts
/*
 * Klingelstreich: Texte am Tisch (Knöpfe, Zeilen, Meldungen, Ergebnisblatt, Vorlesesätze). Lädt mit dem Stück
 * src/ui/glocke nach. Namen kommen als Klartext, maskiert wird in der Oberfläche.
 */
const karten = (n: number): string => (n === 1 ? 'eine Karte' : `${n} Karten`);

export const GL_UI = {
  flip: 'Umdrehen',
  bell: 'Klingel',
  ring: 'Klingeln',
  pile: (n: number, of: number): string => `Haufen ${n} von ${of}`,
  last: 'Letzter Haufen',
  cards: (n: number): string => karten(n),
  down: (n: number): string => (n ? `${karten(n)} verdeckt` : 'nichts mehr verdeckt'),
  deck: (n: number): string => (n ? `Dein Stapel, ${karten(n)}` : 'Dein Stapel ist leer'),
  open: (card: string): string => (card ? `${card} offen` : 'nichts offen'),
  middle: (n: number): string => (n ? `${karten(n)} in der Mitte` : 'Mitte leer'),
  tag: { out: 'raus', bare: 'letzte Chance' },
  out: 'Du hast keine Karten mehr. Zuschauen geht noch.',
  off: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  loser: 'Fußabtreter',
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const GL_LINE = {
  turn: 'Dreh deine oberste Karte um.',
  hint: 'Fünf Gleiche? Klingeln darfst du immer!',
  bare: 'Keine Karte mehr zum Umdrehen. Klingle, sonst bist du raus.',
  over: 'Gleich steht fest, wer der Fußabtreter ist.',
};

/** Meldungen am Tisch, `name` null: ich */
export const GL_SAY = {
  wins: (n: number): { text: string; mine: string } => ({
    text: `klingelt und holt ${karten(n)}`,
    mine: `klingelst und holst ${karten(n)}`,
  }),
  /** Ich habe bei derselben Fünf auch geklingelt, nur später */
  before: (secs: string, n: number): string => `war ${secs} schneller und holt ${karten(n)}`,
  tie: 'Gleichzeitig!',
  ties: (names: string, n: number): string => `${names} klingeln zugleich. In der Mitte liegen jetzt ${karten(n)}.`,
  wrong: { text: 'klingelt falsch', mine: 'klingelst falsch' },
  /** `was`: „vier Pizzen“ */
  wrongAt: (was: string): string => `klingelst bei ${was}, nötig sind fünf`,
  out: { text: 'ist raus', mine: 'bist raus' },
  outTitle: 'Du bist raus!',
  again: 'Alle drehen ihren Stapel um.',
  last: 'Jetzt kommt der letzte Haufen!',
};

export const GL_SHEET = {
  loser: (name: string, me: boolean): string => (me ? 'Du bist der Fußabtreter!' : `${name} ist der Fußabtreter!`),
  noLoser: 'Hinten liegen mehrere gleichauf',
  wins: (name: string, me: boolean, n: number): string => `${me ? 'Du gewinnst' : `${name} gewinnt`} mit ${n} Karten.`,
  tie: 'Vorn liegen mehrere gleichauf, die Krone bleibt, wo sie ist.',
  core: (n: number): string => (n === 1 ? '1 Karte' : `${n} Karten`),
  out: 'raus',
  short: (n: number): string => String(n),
  count: (n: number): string => `${n === 1 ? 'einmal' : `${n}-mal`} Fußabtreter`,
};
