/*
 * Rommé: Typen. Nur Typen, kein Code: types.ts holt sie sich mit `import type`, das Einstiegsstück wächst dadurch nicht.
 * Der Vertrag dazu steht oben in romme.ts.
 *
 * Karten wie überall (`HA`, zweites Deck `HA:2`), dazu sechs Joker `X1` bis `X6`. Ein Joker hat weder Farbe noch Wert,
 * `suitOf` und `rankOf` gelten für ihn nicht (`isJoker` in romme.ts davor fragen).
 */
import type { Card } from './types';

/** Rommé: Einstellungen in der Lobby, alle Schalter zuerst aus */
export interface RoRules {
  /** Runden der Partie, 1, 3 oder 5 */
  rounds: number;
  /** „40 zum ersten Auslegen“ statt 30 */
  first40: boolean;
  /** „Klopfen“: außer der Reihe die liegen gelassene Karte der Ablage nehmen, dazu eine Strafkarte */
  klopfen: boolean;
  /** „Ablage erst nach dem Auslegen“ */
  late: boolean;
  /** „Reihe über das Ass“: K-A-2 */
  around: boolean;
  /** „Ohne Joker auslegen“: bis die Punkte zum ersten Auslegen zusammen sind */
  pure: boolean;
}

/**
 * Eine Figur auf dem Tisch. `run`: `c` in der Reihenfolge der Reihe, `at` ist die Stelle der ersten Karte (Ass 1, Bube
 * 11, König 13, das Ass nach dem König 14). `set`: drei oder vier gleiche Werte, `at` fehlt.
 */
export interface RoFig {
  id: number;
  /** Wer sie ausgelegt hat. Anlegen dürfen alle */
  by: string;
  k: 'set' | 'run';
  c: Card[];
  at?: number;
  /** Karten aus dem laufenden Zug, sie lassen sich bis zum Ablegen zurücknehmen. Ist alles neu, ist es die Figur auch */
  neu?: Card[];
}

/** Ein Schritt im laufenden Zug. Zurücknehmen streicht Schritte und spielt die übrigen vom Grundstand neu ab */
export type RoOp =
  | { k: 'lay'; f: number; c: Card[]; at?: number }
  | { k: 'add'; f: number; c: Card[]; lo?: true }
  | { k: 'swap'; f: number; c: Card };

export interface RoState {
  /** Gezogen wird vom Ende */
  deck: Card[];
  /** Ablage, die oberste Karte ist die letzte */
  pile: Card[];
  P: Record<string, Card[]>;
  figs: RoFig[];
  /** Nummer der letzten Figur dieser Runde */
  fid: number;
  /** Wer in dieser Runde schon ausgelegt hat */
  open: string[];
  /** Runde ab 1 */
  r: number;
  /** Zählt die Züge der Partie, Schlüssel der Uhr */
  t: number;
  /** Wer diese Runde angefangen hat */
  start: string;
  /** Die Person am Zug hat gezogen, von der Ablage war es `c` */
  drew?: { from: 'deck' | 'pile'; c?: Card };
  /** Hand und Tisch direkt nach dem Ziehen, solange der Zug läuft. Steht in keiner Ansicht */
  base?: { hand: Card[]; figs: RoFig[] };
  /** Schritte seit dem Ziehen. Stehen in keiner Ansicht */
  ops: RoOp[];
  /** Augen der neuen eigenen Figuren in diesem Zug („24 von 30“) */
  pts: number;
  /** Getauschte minus ausgelegte Joker dieses Zugs. Über 0 müssen noch so viele auf den Tisch, egal welche */
  owe: number;
  /** Wer die oberste Karte der Ablage hingelegt hat. Fehlt bei der ersten einer Runde und wenn darüber etwas wegkam */
  top?: string;
  /** Klopfen: Diese Person bekommt die oberste Karte, wenn die Person am Zug vom Stapel zieht */
  knock?: string;
  /** Die Ablage wurde in dieser Runde schon neu gemischt */
  mixed?: true;
  /** Punkte je Platz-ID über die fertigen Runden, wenig ist gut */
  sum: Record<string, number>;
  /** Eselsbollen je Platz-ID: so viele Runden dieser Partie verloren. Nur Schmuck, fehlt, solange es keine gibt */
  bollen?: Record<string, number>;
  /** Ergebnis der letzten Runde, bis die nächste gegeben wird */
  res?: RoResult;
}

export interface RoResult {
  /** Wer ausgemacht hat, null: Der Stapel war zum zweiten Mal leer */
  by: string | null;
  /** Hand-Rommé: alles in einem Zug, vorher lag nichts von `by` */
  hand?: true;
  /** Punkte dieser Runde je Platz-ID */
  pts: Record<string, number>;
}

/** Ansicht eines Platzes: fremde Hände und Stapel nur als Anzahl, von der Ablage nur die obersten Karten */
export interface RoView extends Omit<RoState, 'deck' | 'pile' | 'P' | 'base' | 'ops'> {
  deck: number;
  /** Die obersten Karten der Ablage, die letzte liegt oben */
  pile: Card[];
  /** Alle Karten der Ablage */
  piles: number;
  /** Nach der Runde liegen alle Hände offen */
  P: Record<string, Card[] | number>;
}

export type RoAction =
  /** Ziehen. `pile` nimmt die oberste Karte der Ablage */
  | { type: 'rodraw'; from: 'deck' | 'pile' }
  /**
   * Auslegen, die Reihenfolge ist egal. Kann ein Joker an mehreren Stellen stehen, zählt die Lage mit den meisten Augen,
   * mit `at` (Stelle der ersten Karte, `roWays`) die gewünschte
   */
  | { type: 'rolay'; cards: Card[]; at?: number }
  /** Anlegen an Figur `f`. Passt es an beiden Enden, zählt das obere, mit `lo` das untere */
  | { type: 'roadd'; f: number; cards: Card[]; lo?: true }
  /** Echte Karte gegen den Joker in Figur `f` */
  | { type: 'roswap'; f: number; card: Card }
  /** Zurücknehmen: diese Karte samt allem aus demselben Schritt, sonst alles Neue an Figur `f`, sonst alles aus diesem Zug */
  | { type: 'roback'; f?: number; card?: Card }
  /** Ablegen, das beendet den Zug */
  | { type: 'rodrop'; card: Card }
  /** Klopfen (Schalter): sich für die oberste Karte der Ablage anmelden. `card` ist die Karte, die man gesehen hat */
  | { type: 'roknock'; card: Card };

export type RoLog =
  | { k: 'rodeal'; r: number; start: string; top: Card }
  /** `c` nur von der Ablage. Was jemand vom Stapel zieht, steht nirgends */
  | { k: 'rodraw'; p: string; from: 'deck' | 'pile'; c?: Card }
  /**
   * Vorläufig, nur für Klang und Flug: Der Verlauf zeigt diese vier nicht und zählt aus ihnen nichts, denn bis zum
   * Ablegen lässt sich alles zurücknehmen
   */
  | { k: 'rolay'; p: string; f: number; c: Card[] }
  | { k: 'roadd'; p: string; f: number; c: Card[] }
  | { k: 'roswap'; p: string; f: number; c: Card; j: Card }
  /** `c` sind die Karten, die zurück auf die Hand gehen */
  | { k: 'roback'; p: string; c: Card[] }
  /**
   * Der ganze Zug, sobald er gilt. `c` abgelegt, `lay` ausgelegte Figuren, `add` angelegte Karten, `swap` echte Karten
   * gegen Joker, `first` Augen beim ersten Auslegen, `o` wie viele Karten an Figuren von anderen gingen
   */
  | {
      k: 'rodrop';
      p: string;
      c: Card;
      lay?: { k: 'set' | 'run'; c: Card[] }[];
      add?: Card[];
      swap?: Card[];
      first?: number;
      o?: number;
    }
  /** `p` klopft und will `c`, noch hat die Person am Zug Vorrang */
  | { k: 'roknock'; p: string; c: Card }
  /** `p` bekommt die Karte, `pen`: dazu eine Strafkarte (fehlt nur, wenn keine Karte mehr da ist) */
  | { k: 'rotake'; p: string; c: Card; pen?: true }
  /** Die Ablage ist jetzt der neue Stapel, `cnt` Karten */
  | { k: 'romix'; cnt: number }
  | { k: 'roout'; p: string; hand?: true }
  /** Runde gezählt, `by` fehlt, wenn der Stapel leer war */
  | { k: 'roscore'; r: number; by?: string; pts: Record<string, number>; sum: Record<string, number> }
  /** Partieende wie `scend`: `p` hat die meisten Punkte, `w` gewinnt, `again`: Krone verteidigt. Bei geteiltem Platz fehlen sie */
  | { k: 'roend'; p?: string; w?: string; again?: true };

export type RoCode =
  | 'ro.drawFirst'
  | 'ro.drawn'
  | 'ro.pileEmpty'
  | 'ro.pileLocked'
  | 'ro.noMeld'
  | 'ro.tooShort'
  | 'ro.sameSuit'
  | 'ro.setFull'
  | 'ro.aceMid'
  | 'ro.jokers'
  | 'ro.jokerPair'
  /** Argument `n`: so viele Punkte fehlen */
  | 'ro.points'
  | 'ro.pure'
  | 'ro.addLate'
  | 'ro.noFit'
  | 'ro.jokerCard'
  | 'ro.jokerSet'
  | 'ro.jokerBack'
  | 'ro.keepOne'
  | 'ro.jokerDrop'
  | 'ro.fixed'
  | 'ro.knockOff'
  | 'ro.knockLate'
  | 'ro.knockTurn'
  /** Neu gegenüber romme-texte.md: Die Karte hat man eben selbst abgelegt */
  | 'ro.knockOwn'
  /** Neu: Die eben von der Ablage genommene Karte geht nicht im selben Zug zurück */
  | 'ro.sameCard';
