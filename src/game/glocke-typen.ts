/*
 * Glocke: Typen. Nur Typen, kein Code. Der Vertrag dazu steht oben in glocke.ts, die Zeitmessung in glocke-zeit.ts.
 * Kennung bis zur Wahl des Namens: `glocke`, Kürzel `gl`.
 */

/** Glocke: Einstellungen in der Lobby */
export interface GlRules {
  /** Nach so vielen gewonnenen Haufen ist Schluss */
  hauls: number;
}

/** Was eine Person hat */
export interface GlSeat {
  /** Verdeckte Karten. Welche das sind, steht nirgends, erst beim Umdrehen entscheidet der Zufall */
  n: number;
  /** Offener Stapel, die oberste zuletzt. Nur sie zählt */
  o: string[];
  /** Ausgeschieden, als wievielte Person */
  out?: number;
}

export interface GlState {
  /** Nummer des Bildes, steigt mit jeder Änderung an den offenen Karten. Ein Schlag nennt das Bild, das zu sehen war */
  t: number;
  /** Das erste Bild seit dem letzten Urteil. Schläge auf ältere Bilder kommen zu spät und kosten nichts */
  ab: number;
  /** Es liegt eine Fünf, seit diesem Bild */
  five?: number;
  /** Die letzte Fünf ist zugedeckt, sie begann mit diesem Bild. Ein Schlag darauf kann noch unterwegs sein */
  was?: number;
  /** Reihenfolge am Tisch */
  ids: string[];
  /** Wer als Nächstes umdreht */
  turn: string;
  P: Record<string, GlSeat>;
  /** Liegen geblieben, weil zwei gleichzeitig waren. Gehört zum nächsten Haufen */
  pot: string[];
  /** Gewonnene Haufen */
  won: number;
  /** Wer bei diesem Bild schon falsch gehauen hat, zahlt nicht noch einmal */
  bad: string[];
  /** Umgedrehte Karten der Partie */
  cnt: number;
  over?: true;
}

/** Was ein Gerät meldet: `ms` nach dem Moment, in dem Bild `bild` dort zu sehen war */
export interface GlClaim {
  bild: number;
  ms: number;
}

/** Urteil über eine Fünf. `lead`: Vorsprung auf die Zweiten, fehlt, wenn sonst niemand gehauen hat */
export type GlVerdict = { win: string; ms: number; lead?: number } | { tie: string[]; ms: number };

export type GlLog =
  /** `p` deckt `c` auf, danach gilt Bild `t` */
  | { k: 'glcard'; p: string; c: string; t: number }
  /** `p` bekommt den Haufen mit `cnt` Karten, davon `pot` vom letzten Mal */
  | { k: 'glwin'; p: string; cnt: number; ms: number; lead?: number; pot?: number }
  /** Gleichzeitig: `cnt` Karten liegen jetzt in der Mitte, die nächste Fünf holt alles */
  | { k: 'gltie'; ps: string[]; cnt: number; ms: number }
  /**
   * Falsch gehauen. `who` bekommt je eine Karte. `cnt`: im letzten Duell bekommt das Gegenüber den ganzen Haufen. Nicht
   * `to`, das ist überall genau eine Person (src/net/sanitize-view.ts)
   */
  | { k: 'glfalse'; p: string; who: string[]; cnt?: number }
  | { k: 'glout'; p: string }
  /** Niemand hat mehr verdeckte Karten, alle drehen ihren offenen Stapel um */
  | { k: 'glre' }
  /** Nur noch dieser Haufen, dann ist Schluss */
  | { k: 'gllast' };

export type GlCode =
  | 'gl.notYourTurn'
  /** Ausgeschieden */
  | 'gl.out'
  | 'gl.over';
