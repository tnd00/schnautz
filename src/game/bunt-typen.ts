/*
 * Bunt (Kennung, das Spiel heißt „Zieh Vier“): Typen und Vertrag. Nur Typen, kein Code: types.ts holt sie sich mit
 * `import type`, das Einstiegsstück wächst dadurch nicht. Die Regeln (R1 bis R21) stehen im Plan vom 29.12.2026 im
 * Swift-Repo, die Härtefälle H1 bis H40 dort in docs/spiele. Vorbild für Aufbau und Abläufe ist maumau-typen.ts.
 *
 * VERTRAG
 *
 * Phasen: 'play', zwischen den Runden 'end' (Bereit), dann 'over'. Niemand scheidet aus, wer geht, spielt als KI weiter.
 *
 * Geheim: Stapel, fremde Hände und die gezogene Karte (`drew`) stehen in keiner fremden Ansicht, im Verlauf steht nur,
 * wie viele Karten jemand zieht. Auch beim Händetausch nennt er keine Karte. Nach der Runde liegen alle Hände offen.
 *
 * Wer dran ist (st.turn), steht vor genau einer dieser Lagen, in dieser Reihenfolge geprüft:
 *   pick    Farbwahl oder +4 liegt, die Farbe fehlt: nur buwish. Entfällt bei der letzten Karte
 *   seat    Nach einer 7 fehlt, mit wem getauscht wird (nur mit `swap`): nur buswap. Zu zweit wird nie gefragt
 *   pen > 0 Ziehpflicht: weitergeben (nur mit `stack`) oder budraw, das zieht alle `pen`
 *   drew    Die gezogene Karte passt: genau sie legen oder bukeep
 *   sonst   legen oder budraw
 * Kann jemand weder legen noch ziehen, ist der Zug von selbst vorbei (bupass). Der Tisch wartet dann nie.
 *
 * Ruf: wie „Mau“. `late` sind die offenen Fristen, die Zeit misst nur der Gastgeber (eigener Haken `H.buSync`, nie
 * `H.mauSync`), danach schickt er bulate. bulate gilt nur vom Platz des Gastgebers und nur für eine offene Frist. Mit
 * `swap` öffnen 7 und 0 nie eine. Ruf und Frist verfallen nach einer 7 bei den beiden, die tauschen, nach einer 0 bei
 * allen.
 *
 * Erwischen (`catch`, User, 31.12.2026): Dann straft niemand von selbst. Wer auf eine Karte kommt, steht in `neu`, auch
 * mit Ruf, sonst verriete die Liste, wer ihn vergessen hat. Das erste bulate schiebt den Platz nach `eins`, ab da geht
 * bucatch, das zweite nimmt ihn heraus, danach kostet es nichts mehr. Rufen geht, solange `late` gilt.
 *
 * Uhr: Ein Zug, eine Uhr (`t`). Bei `pick` und `seat` kommen 10 Sekunden dazu, sie beginnt nicht neu. Ist die Zeit um,
 * ruft der Gastgeber einmal `auto`, und danach muss der Zug vorbei sein, gelegt wird nie von selbst.
 *
 * Nach jeder Aktion, jeder Strafe und jedem Tausch wird geprüft, ob die Person am Zug noch etwas tun kann.
 *
 * `pts` (Abbruch-Wertung) rechnet auch auf einer Ansicht, dort ist `P[id]` nur eine Zahl.
 *
 * Partieende in der festen Reihenfolge wie mmEnd: buout oder bustop, buscore, Plätze, setReign, Zähler, buend,
 * settleDuel, offerRematch.
 */
import type { Card } from './types';

/** Eine der vier Kartenfarben. Wie sie heißen und aussehen, wissen nur Texte und Kartenbild */
export type BuColor = 1 | 2 | 3 | 4;

/** Bunt: Einstellungen in der Lobby */
export interface BuRules {
  /** Runden der Partie, 1 oder 3. Um Coins nur 1 */
  rounds: number;
  /** „Ziehkarten stapeln“, als einziger Schalter zuerst an */
  stack: boolean;
  /** „Hände tauschen“ mit 7 und 0. Nie um Coins */
  swap: boolean;
  /** „Ziehen, bis es passt“. Nie um Coins */
  draw: boolean;
  /** „Erwischen“: Strafe nur, wenn es jemand merkt. Um Coins immer an */
  catch: boolean;
  /** „Wild“: zwei Kartensätze und „Alles weg“, gestapelt wird immer. Nie um Coins, nie in der Show */
  wild: boolean;
}

export interface BuState {
  /** Gezogen wird vom Ende */
  deck: Card[];
  /** Ablage, die oberste Karte ist die letzte */
  pile: Card[];
  P: Record<string, Card[]>;
  /** Runde ab 1 */
  r: number;
  /** Zählt die Züge der Partie, Schlüssel der Uhr. Wunsch, Tausch, Ruf und Strafe zählen nie */
  t: number;
  /** Züge dieser Runde von allen zusammen, für die Notbremse (buTurns) */
  n: number;
  /** Züge hintereinander, in denen niemand legen oder ziehen konnte */
  stuck: number;
  /** Wer diese Runde angefangen hat */
  start: string;
  /** Es geht andersherum */
  rev?: true;
  /** Ziehpflicht: so viele Karten zieht, wer dran ist. 0 ohne */
  pen: number;
  /** Die Person am Zug sucht die Farbe aus */
  pick?: true;
  /** Die Person am Zug sucht aus, mit wem sie die Hand tauscht */
  seat?: true;
  /** Gewünschte Farbe, solange eine Farbwahl oder +4 oben liegt */
  wish?: BuColor;
  /** Eben gezogen und passt */
  drew?: Card;
  /** Wer zuletzt ausgesetzt hat, bis die nächste Person gelegt oder gezogen hat (Etikett am Platz) */
  sat?: string;
  /** Hat gerufen und hält höchstens zwei Karten */
  ruf: string[];
  /** Offene Fristen: vorletzte Karte gelegt und nicht gerufen */
  late: string[];
  /** Eben auf eine Karte gekommen, noch nicht zu erwischen (nur mit `catch`) */
  neu?: string[];
  /** Hier geht bucatch, ob gerufen oder nicht (nur mit `catch`) */
  eins?: string[];
  /** Punkte je Platz-ID über die fertigen Runden, wenig ist gut */
  sum: Record<string, number>;
  /** Ergebnis der letzten Runde, bis die nächste gegeben wird */
  res?: BuResult;
}

export interface BuResult {
  /** Wer keine Karte mehr hatte, null: Notbremse oder niemand konnte mehr */
  by: string | null;
  /** Punkte dieser Runde je Platz-ID */
  pts: Record<string, number>;
}

/** Ansicht eines Platzes: fremde Hände und Stapel nur als Anzahl, von der Ablage nur die obersten Karten */
export interface BuView extends Omit<BuState, 'deck' | 'pile' | 'P' | 'drew'> {
  deck: number;
  pile: Card[];
  /** Alle Karten der Ablage */
  piles: number;
  /** Nach der Runde liegen alle Hände offen */
  P: Record<string, Card[] | number>;
  /** Die Karte nur am eigenen Platz, bei allen anderen true */
  drew?: Card | true;
}

export type BuAction =
  | { type: 'buplay'; card: Card }
  /** Eine Karte vom Stapel (mit `draw`, bis eine passt), bei Ziehpflicht alle */
  | { type: 'budraw' }
  /** Die gezogene Karte behalten */
  | { type: 'bukeep' }
  | { type: 'buwish'; f: BuColor }
  /** Hand mit `p` tauschen */
  | { type: 'buswap'; p: string }
  /** Rufen, auch außer der Reihe */
  | { type: 'buruf' }
  /** `p` erwischen, auch außer der Reihe */
  | { type: 'bucatch'; p: string }
  /** Frist von `p` abgelaufen. Schickt nur der Gastgeber (`auto`) */
  | { type: 'bulate'; p: string };

export type BuLog =
  | { k: 'budeal'; r: number; start: string; top: Card }
  /** `pen` Ziehpflicht danach, `rev` hat gedreht, `last` war die letzte Karte, `auto`: Um Coins legt die Uhr (R20), `off`: so viele Karten gingen mit „Alles weg“ */
  | { k: 'buplay'; p: string; c: Card; off?: number; pen?: number; rev?: true; last?: true; auto?: true }
  /** `auto`: Die Zeit war um */
  | { k: 'buwish'; p: string; f: BuColor; auto?: true }
  /** `cnt` wirklich gezogene Karten (0, wenn keine mehr da ist), `must`: aus einer Ziehpflicht */
  | { k: 'budraw'; p: string; cnt: number; must?: true }
  /** `p` setzt aus */
  | { k: 'busit'; p: string }
  /** `p` kann weder legen noch ziehen */
  | { k: 'bupass'; p: string }
  /** Die Ablage ist jetzt der neue Stapel, `cnt` Karten */
  | { k: 'bumix'; cnt: number }
  | { k: 'buruf'; p: string }
  /** Rufen vergessen, `cnt` Strafkarten, `by`: wer es gemerkt hat */
  | { k: 'buforgot'; p: string; cnt: number; by?: string }
  /** 7: `p` hat die Hand mit `to` getauscht. `auto`: Die Zeit war um */
  | { k: 'buswap'; p: string; to: string; auto?: true }
  /** 0: Alle haben ihre Hand in Spielrichtung weitergegeben */
  | { k: 'bugive'; p: string }
  /** `p` hat keine Karte mehr, `four`: mit einer +4 */
  | { k: 'buout'; p: string; four?: true }
  /** Runde ohne Sieger vorbei: Notbremse oder niemand kann mehr */
  | { k: 'bustop'; how: 'brake' | 'stuck' }
  /** Runde gezählt, `by` fehlt nach bustop */
  | { k: 'buscore'; r: number; by?: string; pts: Record<string, number>; sum: Record<string, number> }
  /** Partieende wie `mmend`: `p` hat die meisten Punkte, `w` gewinnt, `again`: Krone verteidigt */
  | { k: 'buend'; p?: string; w?: string; again?: true };
