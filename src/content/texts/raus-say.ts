// Englischer Zwilling: raus-say.en.ts
/*
 * Rausschmiss: Texte am Tisch. Lädt mit dem Stück src/ui/raus nach. Namen kommen als Klartext, maskiert wird in der
 * Oberfläche.
 */
export const RA_UI = {
  roll: 'Würfeln',
  die: (n: number): string => (n ? `Gewürfelt ist eine ${n}` : 'Noch nicht gewürfelt'),
  wait: 'wartet zu Hause',
  gate: 'steht auf dem Tor',
  home: 'ist im Ziel',
  left: (n: number): string => (n === 1 ? 'noch ein Feld bis zum Ziel' : `noch ${n} Felder bis zum Ziel`),
  fig: (i: number, where: string): string => `Figur ${i} ${where}`,
  homes: (n: number, of: number): string => `${n} von ${of} im Ziel`,
  off: 'Du spielst diese Partie nicht mit.',
  notIn: 'spielt nicht mit',
  ai: 'KI',
  loser: 'Stubenhocker',
  /** Etikett am Platz: Am engsten Platz passt das Wort nur in zwei Zeilen, der weiche Strich zeigt die Stelle */
  loserTag: 'Stuben\u00ADhocker',
  board: (n: number): string => `Spielfeld mit ${n} Feldern`,
  cup: 'Würfelbecher',
  mine: (i: number, where: string): string => `Deine Figur ${i} ${where}`,
  other: (name: string, i: number, where: string): string => `${name}, Figur ${i} ${where}`,
  hits: (name: string): string => `wirft ${name} raus`,
  threw: (n: number): string => `Hat eine ${n} geworfen`,
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const RA_LINE = {
  open: 'Der höchste Wurf fängt an.',
  roll: 'Du bist dran, würfel.',
  tries: (n: number): string => (n === 1 ? 'Du hast noch einen Wurf.' : `Du hast noch ${n} Würfe.`),
  pick: 'Such dir eine Figur aus.',
  only: 'Nur diese Figur kann ziehen, gleich läuft sie von selbst.',
  over: 'Gleich steht fest, wer gewinnt.',
  /** Notbremse in Sicht */
  last: (n: number): string => `Noch ${n} ${n === 1 ? 'Zug' : 'Züge'}, dann wird gezählt.`,
};

/** Meldungen am Tisch. Namen als null heißen: ich */
export const RA_SAY = {
  begins: { text: 'fängt an', mine: 'fängst an' },
  tied: 'Gleichstand! Die Höchsten werfen noch einmal.',
  nothing: { text: 'kann nicht ziehen', mine: 'kannst nicht ziehen' },
  home: { text: 'bringt eine Figur ins Ziel', mine: 'bringst eine Figur ins Ziel' },
  out: 'Rausschmiss!',
  kicks: (from: string | null, to: string | null): string =>
    `${from === null ? 'Du wirfst' : `${from} wirft`} ${to ?? 'dich'} raus.`,
  /** Beim ersten Mal, je eigenem Zug einer. `across` nur, wenn das Ziel nicht am eigenen Tor liegt */
  tips: ['Wirf alle raus, die dir im Weg stehen.', 'Mit einer Sechs kommt die nächste Figur dazu.'],
  across: 'Dein Ziel liegt gegenüber von deinem Tor.',
  soon: 'Gleich wird gezählt!',
  soonSub: (n: number): string => `Noch ${n} ${n === 1 ? 'Zug' : 'Züge'} für alle zusammen.`,
  stop: 'Schluss, jetzt wird gezählt!',
  stopSub: 'Zuerst die Figuren im Ziel, dann die Felder.',
  brake: 'Das dauert zu lange. Jetzt zählen zuerst die Figuren im Ziel, dann die Felder.',
};

export const RA_SHEET = {
  /** Notbremse */
  why: (n: number): string => `Schluss nach ${n} Runden.`,
  loser: (name: string, me: boolean): string => (me ? 'Du bist der Stubenhocker!' : `${name} ist der Stubenhocker!`),
};
