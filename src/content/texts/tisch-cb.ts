// Englischer Zwilling: tisch-cb.en.ts
/*
 * W78: Sätze der Spicker-Szene für den nativen Tisch (src/native/tisch/cabo.ts), die es am Web-Tisch so nicht gibt.
 * Reiner Text ohne HTML, nur das nachgeladene Stück importiert diese Datei. Namen und Karten sind schon Klartext.
 */
export const TISCH_CB = {
  /** Reihe von jemand anderem */
  row: (name: string): string => `Reihe von ${name}`,
  /** Kurzform am Platz, wenn die Reihe nicht hinpasst */
  cards: (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`,
  /** Grund an der eigenen Karte, solange man schnappen könnte. Halten wie am Web-Tisch gibt es dort nicht */
  snapHow: 'Zum Schnappen zieh die Karte auf die Ablage oder tippe erst auf Schnappen.',
  /** Mitte: gezogene Karte und Fähigkeit */
  held: (card: string): string => `Deine gezogene Karte, ${card}`,
  heldBy: (name: string): string => `Gezogene Karte von ${name}`,
  holdEmpty: 'Platz für die gezogene Karte',
  power: (name: string): string => `Fähigkeit ${name}`,
  /** Nachziehstapel */
  deck: (n: number): string => (n ? `Stapel, ${TISCH_CB.cards(n)}` : 'Stapel, leer'),
};
