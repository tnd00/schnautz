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
};

/** Zeilen am eigenen Platz und für den Vorleser */
export const RA_LINE = {
  open: 'Der höchste Wurf fängt an.',
  roll: 'Du bist dran, würfel.',
  tries: (n: number): string => (n === 1 ? 'Du hast noch einen Wurf.' : `Du hast noch ${n} Würfe.`),
  pick: 'Such dir eine Figur aus.',
  only: 'Nur diese Figur kann ziehen, gleich läuft sie von selbst.',
  over: 'Gleich steht fest, wer gewinnt.',
};

export const RA_SHEET = {
  loser: (name: string, me: boolean): string => (me ? 'Du bist der Stubenhocker!' : `${name} ist der Stubenhocker!`),
};
