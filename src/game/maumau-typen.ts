/*
 * Mau-Mau: Typen und Vertrag. Nur Typen, kein Code: types.ts holt sie sich mit `import type`, das Einstiegsstück wächst
 * dadurch nicht. Regeln: docs/plans/2026-12-27-mau-mau.md im Swift-Repo (R1 bis R13, O1 bis O10, MM1 bis MM12).
 *
 * VERTRAG
 *
 * Phasen: 'play', zwischen den Runden 'end' (Bereit), dann 'over'. Niemand scheidet aus, wer geht, spielt als KI weiter.
 *
 * Geheim: Stapel, fremde Hände und die gezogene Karte (`drew`) stehen in keiner fremden Ansicht. Im Verlauf steht nur,
 * wie viele Karten jemand zieht, nie welche. Nach der Runde liegen alle Hände offen. Die Momente für die
 * Herausforderungen zählt src/game/momente.ts allein aus dem Verlauf.
 *
 * Wer dran ist (st.turn), steht vor genau einer dieser Lagen, in dieser Reihenfolge geprüft:
 *   pick    Der Bube liegt, die Farbe fehlt: nur mmwish
 *   pen > 0 Ziehpflicht: eine 7 legen (nur mit `stack`) oder mmdraw, das zieht alle `pen`
 *   skip    nur mit `eight`: eine 8 legen oder mmsit. Gefragt wird immer, auch ohne 8, sonst verriete der Tisch etwas
 *   drew    Die gezogene Karte passt: genau sie legen oder mmkeep
 *   sonst   legen oder mmdraw. Nach einem Ass (`more`, nur mit `ace`) ist man noch einmal in dieser Lage
 * Kann jemand weder legen noch ziehen, ist der Zug von selbst vorbei (mmpass). Der Tisch wartet dann nie.
 *
 * Mau: `late` sind die offenen Fristen. Die Zeit misst nur der Gastgeber (src/net/mau.ts), nach MAU_MS schickt er
 * mmlate. In Ansichten steht nur, wessen Frist offen ist. `mau` hat gerufen, bis die Hand wächst. mmlate gilt nur vom
 * Platz des Gastgebers und nur für eine offene Frist, sonst passiert nichts (Muster dkunlock in durak.ts).
 *
 * Uhr: Ein Zug, eine Uhr (`t`). Beim Farbwunsch kommen 10 Sekunden dazu, sie beginnt nicht neu. Ist die Zeit um, ruft der
 * Gastgeber einmal `auto`, und danach muss der Zug vorbei sein: Wunsch setzen, Ziehpflicht ziehen, aussetzen oder eine
 * Karte ziehen und behalten, nie legen.
 *
 * `pts` (Abbruch-Wertung) rechnet auch auf einer Ansicht, dort ist `P[id]` nur eine Zahl.
 *
 * Partieende in der festen Reihenfolge wie roEnd: mmout oder mmstop, mmscore, Plätze, setReign, Zähler, mmend, settleDuel,
 * offerRematch.
 */
import type { Card, Suit } from './types';

/** Mau-Mau: Einstellungen in der Lobby */
export interface MmRules {
  /** Runden der Partie, 1, 3 oder 5. Um Coins nur 1 oder 3 */
  rounds: number;
  /** „Sieben weitergeben“, als einziger Schalter zuerst an */
  stack: boolean;
  /** „Bube auf Bube“ */
  jack: boolean;
  /** „Noch mal nach dem Ass“ */
  ace: boolean;
  /** „9 dreht die Richtung“ */
  nine: boolean;
  /** „Acht weitergeben“ */
  eight: boolean;
  /** „Ziehen beendet den Zug“ */
  noplay: boolean;
  /** „Keine Sonderkarte zum Schluss“ */
  noend: boolean;
}

export interface MmState {
  /** Gezogen wird vom Ende */
  deck: Card[];
  /** Ablage, die oberste Karte ist die letzte */
  pile: Card[];
  P: Record<string, Card[]>;
  /** Runde ab 1 */
  r: number;
  /** Zählt die Züge der Partie, Schlüssel der Uhr. Noch mal nach dem Ass zählt als neuer Zug, Wunsch, Ruf und Strafe nie */
  t: number;
  /** Züge dieser Runde, für die Notbremse */
  n: number;
  /** Züge hintereinander, in denen niemand legen oder ziehen konnte */
  stuck: number;
  /** Wer diese Runde angefangen hat */
  start: string;
  /** Es geht andersherum */
  rev?: true;
  /** Ziehpflicht: so viele Karten zieht, wer dran ist. 0 ohne */
  pen: number;
  /** Offenes Aussetzen, nur mit `eight` */
  skip?: true;
  /** Die Person am Zug sucht nach einem Buben die Farbe aus */
  pick?: true;
  /** Gewünschte Farbe, bis sie jemand bedient */
  wish?: Suit;
  /** Nach einem Ass: noch eine Karte */
  more?: true;
  /** Eben gezogen und passt */
  drew?: Card;
  /** Wer zuletzt ausgesetzt hat, bis die nächste Person gelegt oder gezogen hat (Etikett am Platz) */
  sat?: string;
  /** Hat „Mau“ gerufen und hält höchstens zwei Karten */
  mau: string[];
  /** Offene Fristen: vorletzte Karte gelegt und nicht gerufen */
  late: string[];
  /** Punkte je Platz-ID über die fertigen Runden, wenig ist gut */
  sum: Record<string, number>;
  /** Ergebnis der letzten Runde, bis die nächste gegeben wird */
  res?: MmResult;
}

export interface MmResult {
  /** Wer keine Karte mehr hatte, null: Notbremse oder niemand konnte mehr */
  by: string | null;
  /** Punkte dieser Runde je Platz-ID */
  pts: Record<string, number>;
}

/** Ansicht eines Platzes: fremde Hände und Stapel nur als Anzahl, von der Ablage nur die obersten Karten */
export interface MmView extends Omit<MmState, 'deck' | 'pile' | 'P' | 'drew'> {
  deck: number;
  pile: Card[];
  /** Alle Karten der Ablage */
  piles: number;
  /** Nach der Runde liegen alle Hände offen */
  P: Record<string, Card[] | number>;
  /** Die Karte nur am eigenen Platz, bei allen anderen true */
  drew?: Card | true;
}

export type MmAction =
  | { type: 'mmplay'; card: Card }
  /** Eine Karte vom Stapel, bei Ziehpflicht alle */
  | { type: 'mmdraw' }
  /** Die gezogene Karte behalten */
  | { type: 'mmkeep' }
  /** Aussetzen annehmen, nur mit `eight` */
  | { type: 'mmsit' }
  | { type: 'mmwish'; s: Suit }
  /** „Mau“ rufen, auch außer der Reihe */
  | { type: 'mmmau' }
  /** Frist von `p` abgelaufen. Schickt nur der Gastgeber (`auto`) */
  | { type: 'mmlate'; p: string };

export type MmLog =
  | { k: 'mmdeal'; r: number; start: string; top: Card }
  /** `pen` Ziehpflicht danach, `rev` hat gedreht, `last` war die letzte Karte */
  | { k: 'mmplay'; p: string; c: Card; pen?: number; rev?: true; last?: true }
  /** `auto`: Die Zeit war um */
  | { k: 'mmwish'; p: string; s: Suit; auto?: true }
  /** `cnt` wirklich gezogene Karten (0, wenn keine mehr da ist), `must`: aus einer Ziehpflicht */
  | { k: 'mmdraw'; p: string; cnt: number; must?: true }
  /** `p` setzt aus */
  | { k: 'mmsit'; p: string }
  /** `p` kann weder legen noch ziehen */
  | { k: 'mmpass'; p: string }
  /** Die Ablage ist jetzt der neue Stapel, `cnt` Karten */
  | { k: 'mmmix'; cnt: number }
  | { k: 'mmmau'; p: string }
  /** „Mau“ vergessen, `cnt` Strafkarten */
  | { k: 'mmforgot'; p: string; cnt: number }
  /** `p` hat keine Karte mehr, `jack`: mit einem Buben */
  | { k: 'mmout'; p: string; jack?: true }
  /** Runde ohne Sieger vorbei: Notbremse oder niemand kann mehr */
  | { k: 'mmstop'; how: 'brake' | 'stuck' }
  /** Runde gezählt, `by` fehlt nach mmstop */
  | { k: 'mmscore'; r: number; by?: string; pts: Record<string, number>; sum: Record<string, number> }
  /** Partieende wie `roend`: `p` hat die meisten Punkte, `w` gewinnt, `again`: Krone verteidigt */
  | { k: 'mmend'; p?: string; w?: string; again?: true };

/** Gründe. `mm.noMatch` nennt die oberste Karte (`top`), `mm.wish` die gewünschte Farbe (`s`) */
export type MmCode =
  | 'mm.noMatch'
  | 'mm.wish'
  | 'mm.jackJack'
  | 'mm.sevenOnly'
  | 'mm.sevenJack'
  | 'mm.sevenOff'
  | 'mm.eightOnly'
  | 'mm.drawnOnly'
  | 'mm.drawn'
  | 'mm.noKeep'
  | 'mm.noSit'
  | 'mm.pickSuit'
  | 'mm.noWish'
  | 'mm.lastSpecial'
  | 'mm.mauEarly'
  | 'mm.mauDone'
  | 'mm.mauLate'
  | 'mm.empty';
