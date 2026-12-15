// Englischer Zwilling: tisch.en.ts
/*
 * W78: Sätze der Szene für den nativen Tisch (Tischsprache v1, src/native/tisch), die es am Web-Tisch so nicht gibt.
 * Reiner Text ohne HTML, nur das nachgeladene Stück importiert diese Datei.
 */
export const TISCH = {
  /** `wurfgrund` am eigenen Platz */
  aimSelf: 'Auf dich selbst kannst du nicht werfen.',
  /** `wurfgrund`, wenn ich nicht am Tisch sitze */
  aimNoSeat: 'Du sitzt nicht an diesem Tisch.',
  /** Fehler, solange am Tisch noch etwas läuft (Flug, Zeremonie, Antwort auf den letzten Zug) */
  busy: 'Am Tisch läuft gerade noch etwas. Gleich noch einmal.',
  /** Fehler, wenn sich die Knöpfe gerade geändert haben (barGuard) */
  guard: 'Die Knöpfe haben sich gerade geändert. Noch einmal tippen.',
  /** Durak: übrige Karten des Durak am Ende */
  rest: (cards: string): string => `Übrige Karten, ${cards}`,
  /** Durak: Nachziehstapel */
  deck: (n: number, under: string): string => `Stapel, ${n} Karten, unten ${under}`,
  deckEmpty: (trump: string): string => `Stapel leer, ${trump}`,
  /** Durak: Tischfläche */
  table: 'Angriffe auf dem Tisch',
  tableEmpty: 'Tisch leer',
  /** Durak: ein Paar auf dem Tisch */
  open: (card: string): string => `Angriff ${card}, offen`,
  beaten: (card: string, by: string): string => `Angriff ${card}, geschlagen mit ${by}`,
  /** Durak: abgewehrte Karten */
  bito: (n: number): string => `Bito, ${n} Karten`,
};
