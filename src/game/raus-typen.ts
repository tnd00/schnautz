/*
 * Rausschmiss: Typen und Vertrag. Nur Typen, kein Code: types.ts holt sie sich mit `import type`, das Einstiegsstück
 * wächst dadurch nicht. Regeln: docs/spiele/laufspiel/plan.md im Swift-Repo (1 bis 16).
 *
 * VERTRAG
 *
 * Phasen: nur 'play' und 'over'. Keine Runden, niemand scheidet aus, wer geht, spielt als KI weiter.
 *
 * Nichts Geheimes, der ganze Stand darf zu allen. Den Würfel wirft allein der Gastgeber.
 *
 * Felder: Jede Figur steht in den Schritten ihrer eigenen Person. -1 wartet, 0 ist das eigene Tor, 1 bis W-1 die Bahn,
 * W bis W+F-1 das Ziel. W, L und F stehen ab dem Start im Stand und hängen danach an nichts anderem mehr. Das Feld im
 * Ring für alle rechnet raFeld (raus.ts) aus der Stelle in `ids`.
 *
 * Wer dran ist (st.turn), steht vor genau einer dieser Lagen:
 *   s       Anwürfeln: nur raroll. Der höchste Wurf beginnt, bei Gleichstand werfen nur die Besten noch einmal
 *   pick    Der Würfel liegt, es gibt mindestens einen Zug: nur ramove
 *   sonst   raroll. Geht mit dem Wurf nichts, ist sofort der nächste Versuch dran oder die nächste Person
 *
 * Pflichten beim Ziehen, in dieser Reihenfolge: Mit einer Sechs muss eine wartende Figur aufs freie Tor. Warten noch
 * Figuren, muss die eigene vom Tor, sobald sie kann. Unter dem, was dann noch geht, gilt `zwang`.
 *
 * Uhr: `t` steigt mit jedem Wurf und jedem Zug, danach läuft sie neu (Regel 13). Ist die Zeit um, macht die KI genau
 * einen Wurf oder einen Zug.
 *
 * Nur eine Möglichkeit (Regel 14): Nach drei Sekunden schickt der Gastgeber rago (src/net/raus.ts, Muster mmlate). Es
 * gilt nur von seinem Platz und nur, wenn es wirklich genau einen Zug gibt.
 *
 * Partieende in der festen Reihenfolge wie giend: rastop (nur Notbremse), Plätze, setReign, Zähler, raend, settleDuel,
 * offerRematch. Rausschmiss ist ein Gewinner-Spiel (User, 28.12.2026): Groß steht, wer gewinnt.
 */
import type { PaFling } from './types';

/** Rausschmiss: Einstellungen in der Lobby */
export interface RaRules {
  /** Figuren je Person, 2, 3 oder 4. Mit 2 nie um Coins */
  figs: number;
  /** „Rauswerfen ist Pflicht“. Um Coins immer an (raRules in raus.ts) */
  zwang: boolean;
  /** „Im Ziel nicht drängeln“: Dort überspringt man niemanden */
  haus: boolean;
  /** „Nur bis zum letzten Tor“: Wer fliegt, landet auf dem letzten freien Tor hinter sich */
  tor: boolean;
  /** „Erst mit einer Sechs“: Am Anfang steht noch niemand auf dem Tor */
  sechs: boolean;
}

export interface RaState {
  /** Wer mitspielt, in Sitzreihenfolge. Die Stelle bestimmt Tor, Farbe und Zeichen und bleibt die ganze Partie */
  ids: string[];
  /** Felder je Abschnitt, der Ring hat `ids.length * L` */
  L: number;
  /** Felder bis zum Ziel */
  W: number;
  /** Je Platz-ID die Stelle jeder Figur. Die Nummer einer Figur bleibt die ganze Partie dieselbe */
  P: Record<string, number[]>;
  /** Zählt jeden Wurf und jeden Zug, Schlüssel für Uhr, KI und Doppeltipps */
  t: number;
  /** Beendete Züge der Partie, daraus rechnet raRunde die Runde */
  z: number;
  /** Der letzte Wurf, er bleibt liegen. 0 vor dem ersten */
  d: number;
  /** `d` muss noch gezogen werden */
  pick?: true;
  /** Würfe, die diese Person in ihrem Zug noch hat, solange nichts geht: 1 bis 3 */
  left: number;
  /** Diese Person hat in ihrem Zug schon geworfen */
  mid?: true;
  /** So viele hat diese Person in diesem Zug schon rausgeworfen */
  hit: number;
  /** Seit dem letzten Wurf geschüttelt */
  shk?: true;
  /** Wer wen zuletzt rausgeworfen hat (Opfer zu Täter), bis das Opfer seinen nächsten Zug beendet hat */
  by: Record<string, string>;
  /** Anwürfeln: Wer in dieser Runde wirft, und was schon gefallen ist */
  s?: { ids: string[]; d: Record<string, number> };
}

/** Ein erlaubter Zug: Figur `i` von `v` nach `z`, dabei fliegt `to` mit seiner Figur `j` */
export interface RaMove {
  i: number;
  v: number;
  z: number;
  to?: string;
  j?: number;
}

/** `t`: Stand, auf den sich die Eingabe bezieht. Stimmt er nicht mehr, war es ein Doppeltipp oder schon gezogen */
export type RaAction =
  | { type: 'raroll'; t?: number; fl?: PaFling }
  /** Den Becher schütteln, einmal je Wurf im Verlauf */
  | { type: 'rashake' }
  /** Figur `i` zieht. Von den wartenden ist jede recht */
  | { type: 'ramove'; i: number; t?: number }
  /** Der einzige mögliche Zug läuft von allein. Schickt nur der Gastgeber (`auto`) */
  | { type: 'rago'; t: number };

export type RaLog =
  /** Anwürfeln einer Runde fertig. `first` beginnt, fehlt bei Gleichstand */
  | { k: 'raopen'; w: Record<string, number>; first?: string }
  /**
   * `p` würfelt `x`. `o`: beim Anwürfeln, `neu`: erster Wurf des Zugs, `no`: damit geht nichts, `left`: so viele Würfe
   * bleiben danach, nur mit `no`
   */
  | { k: 'raroll'; p: string; x: number; o?: true; neu?: true; no?: true; left?: number; fl?: PaFling }
  | { k: 'rashake'; p: string }
  /** Figur `i` von `v` nach `z`, beides in Schritten von `p`. Mit `to` fliegt jemand raus */
  | ({
      k: 'ramove';
      p: string;
      i: number;
      v: number;
      z: number;
      /**
       * Es gab nur diesen Zug und er lief nach drei Sekunden von allein. Er zählt als eigener, wenn `p` selbst gewürfelt
       * hat. Das weiß der Merker am raroll davor (momente.ts), der Kern erfährt nicht, wer den Wurf geschickt hat
       */
      auto?: true;
      /** Im Ziel angekommen, so viele eigene sind jetzt dort */
      home?: number;
    } & (RaHit | { to?: undefined }))
  /** Notbremse: nach so vielen Runden wird gezählt */
  | { k: 'rastop'; r: number }
  /** Partieende wie `paend`: `p` gewinnt, `last` ist allein Letzter, `again`: Krone verteidigt. Bei geteiltem Platz fehlen sie */
  | { k: 'raend'; p?: string; last?: string; again?: true };

/** Was ein Rauswurf dazu sagt */
export interface RaHit {
  /** Wer fliegt */
  to: string;
  /** Seine Figur und wo sie stand, in seinen Schritten */
  j: number;
  at: number;
  /** So viele Schritte fehlten ihr noch bis zum ersten Zielfeld, 1 bis W */
  rest: number;
  /** Tor, auf dem sie landet (nur mit `tor`), sonst fehlt es und sie wartet wieder */
  tor?: number;
  /** Der wievielte Rauswurf in diesem Zug */
  cnt: number;
  /** `to` hatte `p` seit dessen letztem Zug selbst rausgeworfen */
  rache?: true;
}

/** Gründe. `ra.zwang` nennt, wer fliegen muss (`p`) */
export type RaCode =
  /** Beim Anwürfeln gibt es nichts zu ziehen */
  | 'ra.open'
  | 'ra.roll'
  | 'ra.pick'
  /** Wartet und es fiel keine Sechs */
  | 'ra.six'
  /** Wartet, aber auf dem Tor steht eine eigene */
  | 'ra.gate'
  /** Sechs: Zuerst muss eine wartende Figur raus */
  | 'ra.enter'
  /** Zuerst muss das eigene Tor frei werden */
  | 'ra.clear'
  | 'ra.own'
  | 'ra.far'
  /** `haus`: Im Ziel wird nicht überholt */
  | 'ra.jump'
  | 'ra.zwang'
  /** Diese Figur gibt es nicht */
  | 'ra.fig'
  /** Doppeltipp oder schon gezogen. Die Oberfläche zeigt dazu nichts */
  | 'ra.stale';
