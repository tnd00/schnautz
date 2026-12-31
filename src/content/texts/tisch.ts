// Englischer Zwilling: tisch.en.ts
/*
 * W78: Sätze der Szene für den nativen Tisch (Tischsprache v1, src/native/tisch), die es am Web-Tisch so nicht gibt.
 * Reiner Text ohne HTML, nur das nachgeladene Stück importiert diese Datei.
 */
export const TISCH = {
  /** Endpunkte im Ergebnis um Coins, neben dem Betrag */
  points: (n: number | string): string => `${n} P`,
  /** Übrige Karten des Verlierers, ebenda */
  cards: (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`,
  /** `wurfgrund` am eigenen Platz */
  aimSelf: 'Auf dich selbst kannst du nicht werfen.',
  /** `wurfgrund`, wenn ich nicht am Tisch sitze */
  aimNoSeat: 'Du sitzt nicht an diesem Tisch.',
  /** Fehler, solange am Tisch noch etwas läuft (Flug, Zeremonie, Antwort auf den letzten Zug) */
  busy: 'Am Tisch läuft gerade noch etwas. Gleich noch einmal.',
  /** Fehler, wenn sich die Knöpfe gerade geändert haben (barGuard) */
  /** Durak: übrige Karten des Durak am Ende */
  rest: (cards: string): string => `Übrige Karten, ${cards}`,
  /** Durak: Nachziehstapel */
  deck: (n: number, under: string): string => `Stapel, ${n} ${n === 1 ? 'Karte' : 'Karten'}, unten ${under}`,
  deckEmpty: (trump: string): string => `Stapel leer, ${trump}`,
  /** Durak: Tischfläche */
  table: 'Angriffe auf dem Tisch',
  tableEmpty: 'Tisch leer',
  /** Durak: ein Paar auf dem Tisch */
  open: (card: string): string => `Angriff ${card}, offen`,
  beaten: (card: string, by: string): string => `Angriff ${card}, geschlagen mit ${by}`,
  /** Durak: abgewehrte Karten */
  bito: (n: number): string => `Bito, ${n} ${n === 1 ? 'Karte' : 'Karten'}`,
  /** Durak: Wort unter den abgewehrten Karten */
  bitoWord: 'Bito',
  /** W128: Hinweise am eigenen Platz, kurz genug für eine Zeile am Handy. Durak: ich verteidige */
  defend: 'Du verteidigst. Schlag jede Karte oder nimm auf.',
  /** Durak: Die Partie wartet auf mich, nachlegen oder passen */
  pile: 'Alles geschlagen. Leg nach oder tippe Passen.',
  pileTake: (name: string): string => `${name} nimmt auf. Leg nach oder tippe Passen.`,
  /** Shithead und Durak: fertig, `loser` ist der Titel des Verlierers */
  done: (place: number): string => `Fertig auf Platz ${place}!`,
  doneBet: (place: number, loser: string): string => `Fertig auf Platz ${place}! Tipp jetzt, wer ${loser} wird.`,
  /** Kurzform von „Für Lena spielen“ für schmale Knöpfe */
  goOn: 'Weiterspielen',
  /** Etikett am Platz: wie viele auf diese Person getippt haben (im Web 🔮 mit Zahl) */
  tips: (n: number): string => `${n} ${n === 1 ? 'Tipp' : 'Tipps'}`,
};
