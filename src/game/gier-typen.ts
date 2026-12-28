/*
 * Gier: Typen. Nur Typen, kein Code. Der Vertrag dazu steht oben in gier.ts, die Karten in gier-karten.ts.
 */

/** Gier: Einstellungen in der Lobby */
export interface GiRules {
  /** Ziel der Partie, 100, 200 oder 300 Punkte */
  goal: number;
  /** „Ohne Sonderkarten“ */
  plain: boolean;
  /** „Reihum“: Jede Karte ist ein Zug, dann kommt die nächste Person. Ohne sie zieht man am Stück, bis man aufhört oder raus ist */
  reihum: boolean;
}

/** Was vor einer Person liegt */
export interface GiSeat {
  /** Zahlen und Bonuskarten in der Reihenfolge, in der sie kamen. Keine Zahl liegt doppelt */
  c: string[];
  /** Schwein gehabt, höchstens eins */
  pig?: string;
  /** Noch drin, fertig oder raus */
  s: 'in' | 'done' | 'bust';
  /** Die doppelte Zahl, an der es lag. Ihr Zwilling liegt in `c` */
  bad?: string;
}

/** Was abzuarbeiten ist, bevor der nächste Zug beginnt. Das erste zuerst */
export type GiTodo =
  /** `p` nimmt noch `left` Karten, `by` hat das ausgelöst. `held`: Sonderkarten, die danach drankommen */
  | { k: 'take'; p: string; by: string; left: number; held: string[] }
  /** `p` gibt die Sonderkarte `c` jemandem */
  | { k: 'give'; p: string; c: string };

export interface GiState {
  /** Runde ab 1 */
  r: number;
  /** Zählt jede Entscheidung der Partie, Schlüssel für Uhr, KI und Doppeltipps */
  t: number;
  /** Wer diese Runde angefangen hat */
  start: string;
  P: Record<string, GiSeat>;
  /** Gespielt und nicht mehr im Stapel. Der Stapel selbst steht nirgends (giDeck) */
  used: string[];
  /** Wer beim Austeilen noch eine Karte bekommt. Danach leer */
  deal: string[];
  todo: GiTodo[];
  /** Die Person am Zug (st.turn) wählt, wer `c` bekommt */
  ask?: { c: string; to: string[] };
  /** Wer als Nächstes an der Reihe ist, nach dieser Person wird gesucht. Am Stück liegt sie nach einer Karte vor der am Zug */
  after: string;
  /** Punkte je Platz-ID über die fertigen Runden */
  sum: Record<string, number>;
  /** Wer in dieser Runde schon einen eigenen Zug hatte, Pflichtkarten zählen nicht */
  dran?: string[];
  /** Wer in dieser Runde alle sieben Zahlen hatte */
  all?: string;
  /** Ergebnis der letzten Runde, bis die nächste beginnt */
  res?: GiResult;
}

export interface GiResult {
  /** Punkte dieser Runde je Platz-ID, wer raus war hat 0 */
  pts: Record<string, number>;
  /** Wer alle sieben Zahlen hatte. Am Stück können das mehrere sein, dann die letzte Person */
  all?: string;
}

/** `t`: Stand, auf den sich die Eingabe bezieht. Stimmt er nicht mehr, war es ein Doppeltipp oder eine alte Vorwahl */
export type GiAction =
  | { type: 'gidraw'; t?: number }
  | { type: 'gistop'; t?: number }
  /** Die offene Sonderkarte bekommt `to` */
  | { type: 'gipick'; to: string; t?: number };

export type GiLog =
  | { k: 'giround'; r: number; start: string }
  /** `p` bekommt eine offene Karte. `deal`: beim Austeilen, `by`: wegen „drei“ von dieser Person */
  | { k: 'gicard'; p: string; c: string; deal?: true; by?: string }
  /** `c` war doppelt, `p` ist raus. `by` wie bei gicard */
  | { k: 'gibust'; p: string; c: string; by?: string }
  /** `c` war doppelt, `pig` hat gerettet, beide sind weg */
  | { k: 'gisave'; p: string; c: string; pig: string }
  /** `p` gibt `c` an `to`. `only`: Es gab nur dieses Ziel, niemand hat gewählt. `vor`: heim, bevor `to` dran war */
  | { k: 'gigive'; p: string; c: string; to: string; only?: true; vor?: true }
  /** Niemand kann `c` nehmen, sie ist weg */
  | { k: 'gilost'; p: string; c: string }
  | { k: 'gistop'; p: string; pts: number }
  /** `p` hat sieben verschiedene Zahlen. `end`: Damit ist die Runde vorbei (reihum), sonst nur der eigene Zug */
  | { k: 'giall'; p: string; end?: true }
  /** Der Stapel war leer, `cnt` gespielte Karten sind der neue */
  | { k: 'gimix'; cnt: number }
  /** Es gibt gar keine Karte mehr, alle hören auf */
  | { k: 'gidry' }
  | { k: 'giscore'; r: number; pts: Record<string, number>; sum: Record<string, number>; all?: string }
  /** Partieende wie `roend`: `p` hat die wenigsten Punkte, `w` gewinnt, `again`: Krone verteidigt. Bei geteiltem Platz fehlen sie */
  | { k: 'giend'; p?: string; w?: string; again?: true };

/** Gründe, Texte in docs/spiele/gier-texte.md im Swift-Repo. `gi.notIn` und `gi.hasPig` nennen die Person (`p`) */
export type GiCode =
  /** Aufhören ohne Karte */
  | 'gi.empty'
  /** Aufhören nur mit einem Schwein */
  | 'gi.onlyPig'
  | 'gi.full'
  | 'gi.toast'
  /** Erst die Pflichtkarten nehmen */
  | 'gi.serving'
  | 'gi.pickFirst'
  | 'gi.noPick'
  | 'gi.notIn'
  | 'gi.hasPig'
  | 'gi.selfPig'
  /** Doppeltipp oder alte Vorwahl. Die Oberfläche zeigt dazu nichts */
  | 'gi.stale';
