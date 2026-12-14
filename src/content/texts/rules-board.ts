/*
 * Rahmen von Regelbogen (src/ui/render/rules.ts) und Bestenliste (src/ui/render/board.ts). Beide laden nach, deshalb
 * ein eigenes Modul außerhalb des Einstiegs. Englischer Zwilling: rules-board.en.ts.
 */

export const RULES_UI = {
  title: 'Regeln',
  /** Reiter der Spiele, für den Vorleser */
  tabs: 'Spiel',
  /** Zeichen am Reiter des Spiels, das gerade läuft */
  here: 'am Tisch',
  /** Sprungleiste oben, für den Vorleser */
  jump: 'Springe zu',
  /** Karte mit dem, was vom Standard abweicht */
  house: 'Sonderregeln',
  /** Vorlesetext hinter einer Sonderregel mit Sprungziel */
  more: (section: string) => `mehr unter „${section}“`,
} as const;

export const BOARD_UI = {
  title: 'Bestenliste',
  /** Wort hinter der Zahl der Partien */
  games: (n: number) => (n === 1 ? 'Partie' : 'Partien'),
  none: (game: string) => `Noch keine Partie ${game} fertig.`,
  /** Tabelle eines Spiels, für den Vorleser */
  table: (game: string) => `Bestenliste ${game}`,
  place: 'Platz',
  name: 'Name',
  lead: 'Zählt alle fertigen Partien, seit dieser Tisch offen ist.',
  emptyBig: 'Noch blitzeblank.',
  empty:
    'Noch keine Partie fertig, also darf hier noch keiner angeben. Nach der ersten steht fest, wer prahlen darf und wer sich was anhören muss.',
} as const;
