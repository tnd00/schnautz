/*
 * Cabo-Zählshow (2.10): Fahrplan fürs Aufdecken am Rundenende. Gastgeber und Gast rechnen ihn aus demselben
 * `CaboResult`, damit der Countdown zur nächsten Runde (src/net/autonext.ts) und die KI-Sprüche nie in die Show
 * fallen. Ohne DOM, die Oberfläche spielt exakt nach `at`, `cards`, `sumAt` und `doneAt`.
 */
import { CB_MEMO_MS } from './constants';
import { pIdx } from './state';
import type { CaboResult, LogEntry, Result, State } from './types';

/** Takte der Show in Millisekunden */
export const CB_SHOW = {
  /** „Aufdecken …“ steht, bevor die erste Karte dreht */
  lead: 400,
  /** Bis 4 Leute dreht jede Karte einzeln, so weit liegen zwei Karten auseinander */
  card: 220,
  /** Ab so vielen Leuten drehen die Karten eines Platzes gleichzeitig */
  together: 5,
  /** Gleichzeitig: die Drehung, danach zählt die Summe hoch */
  flip: 380,
  count: 230,
  /** Summe steht, dann wandern die Punkte in den Gesamtstand und der nächste Platz beginnt */
  tail: 600,
  /** Stempel beim Rufer („Geschafft!“, „Daneben! +10“) oder Kamikaze als Pointe */
  stamp: 900,
  /** Ohne Pointe steht die letzte Summe noch kurz */
  end: 300,
} as const;

export interface CbShowSeat {
  id: string;
  /** Beginn dieses Platzes */
  at: number;
  /** Je Karte (Reihenfolge der Hand) der Beginn ihrer Drehung, ab 5 Leuten alle gleich */
  cards: number[];
  /** Ab hier steht die volle Summe */
  sumAt: number;
  /** Punkte sind im Gesamtstand, der nächste Platz beginnt */
  doneAt: number;
}

export interface CbShowPlan {
  /** Gesamtdauer samt Stempel, 0 ohne Show */
  ms: number;
  /** Karten eines Platzes drehen gleichzeitig (ab 5 Leuten) */
  together: boolean;
  seats: CbShowSeat[];
  /** Beginn des Stempels, null ohne Rufer und ohne Kamikaze */
  stampAt: number | null;
}

const NONE: CbShowPlan = { ms: 0, together: false, seats: [], stampAt: null };

/**
 * Reihenfolge: mit Rufer alle anderen aufsteigend nach Summe und der Rufer zuletzt, ohne Ruf absteigend (der Kleinste
 * zuletzt). Kamikaze ist die Pointe und kommt ganz ans Ende. Gleichstand bleibt in Sitzreihenfolge (`sums`).
 */
export function cbShowOrder(r: CaboResult): string[] {
  const ids = Object.keys(r.sums);
  const by = r.caller ? 1 : -1;
  const out = ids.filter((id) => id !== r.caller && id !== r.kami).sort((a, b) => by * (r.sums[a] - r.sums[b]));
  if (r.caller && r.caller in r.sums && r.caller !== r.kami) out.push(r.caller);
  if (r.kami && r.kami in r.sums) out.push(r.kami);
  return out;
}

/** Fahrplan der Show. `ffwd`: Der Gastgeber spult vor (`ffwdInLog`), dann gibt es keine Show. */
export function cbShowPlan(r: CaboResult, ffwd: boolean): CbShowPlan {
  const order = cbShowOrder(r);
  if (ffwd || !order.length) return NONE;
  const together = order.length >= CB_SHOW.together;
  let t: number = CB_SHOW.lead;
  const seats = order.map((id): CbShowSeat => {
    const n = r.hands[id]?.length ?? 0;
    const at = t;
    const cards = Array.from({ length: n }, (_, k) => (together ? at : at + k * CB_SHOW.card));
    const sumAt = together ? at + CB_SHOW.flip + CB_SHOW.count : at + n * CB_SHOW.card;
    t = sumAt + CB_SHOW.tail;
    return { id, at, cards, sumAt, doneAt: t };
  });
  const pointe = !!r.kami || (!!r.caller && r.caller in r.sums);
  const stampAt = pointe ? t : null;
  return { ms: t + (pointe ? CB_SHOW.stamp : CB_SHOW.end), together, seats, stampAt };
}

/** Dauer der Show, die dieser Schub auslöst: nur mit `cbround` und einem Cabo-Ergebnis, sonst 0. */
export function cbShowMs(fresh: readonly LogEntry[], result: Result | null | undefined, ffwd: boolean): number {
  if (result?.reason !== 'cabo' || !fresh.some((e) => e.k === 'cbround')) return 0;
  return cbShowPlan(result, ffwd).ms;
}

/**
 * Merkpause (2.10): Hat in diesem Schub ein Mensch selbst angesehen (`cbpeek`, `cbspy` oder als Letzter `cblook`,
 * mit dem die Runde beginnt), warten KI und Uhr `CB_MEMO_MS`. Züge der KI für jemanden (Ablauf, AFK) zählen nicht.
 */
export function cbMemoMs(st: State, fresh: readonly LogEntry[]): number {
  if (st.game !== 'cabo') return 0;
  const human = (id: string | undefined): boolean => {
    const p = st.players[pIdx(st, id)];
    return !!p && !p.bot && !p.away && !fresh.some((e) => e.k === 'timeout' && e.p === id);
  };
  const looks = fresh.filter((e) => e.k === 'cblook');
  const lastLook = st.phase === 'play' && looks.length > 0 && human(looks[looks.length - 1].p);
  const peek = fresh.some((e) => (e.k === 'cbpeek' || e.k === 'cbspy' || e.k === 'cbking') && human(e.p));
  return lastLook || peek ? CB_MEMO_MS : 0;
}
