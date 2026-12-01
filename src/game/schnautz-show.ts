/*
 * Schnautz-Rundenende (2.11): Fahrplan fürs Aufdecken, wie die Cabo-Zählshow (src/game/cabo-show.ts). Gastgeber und
 * Gast rechnen ihn aus demselben `SchnautzResult`, damit der Countdown zur nächsten Runde (src/net/autonext.ts) und
 * die KI-Sprüche nie in die Show fallen. Ohne DOM, die Oberfläche spielt exakt nach `seats`, `blinkAt`, `flyAt` und
 * `bannerAt`.
 *
 * Nach dem Klopfen dreht reihum ab dem Klopfer jeder Platz seine drei Karten und bekommt die Wertplakette. Bei 31
 * und Feuer heben sich stattdessen die drei Karten mit Stempel in die Mitte, danach drehen alle anderen zugleich.
 * Dann blinkt 💔 an der niedrigsten Hand, ihr Leben fliegt weg, zuletzt steht das Banner.
 */
import { szResult } from './games';
import type { LogEntry, Result, SchnautzResult } from './types';

/** Takte der Show in Millisekunden */
export const SZ_SHOW = {
  /** Der letzte Flug landet, „Aufdecken …“ steht, bevor der erste Platz dreht */
  lead: 600,
  /** Reihum: so weit liegen zwei Plätze auseinander (drehen und Plakette) */
  seat: 400,
  /** 31 und Feuer: Die drei Karten heben sich mit Stempel ⭐ oder Flammen in die Mitte */
  lift: 1400,
  /** Nach dem Heben drehen alle anderen Plätze zugleich */
  rest: 500,
  /** Die letzte Plakette steht kurz, bevor 💔 blinkt oder das Banner kommt */
  tail: 400,
  /** 💔 an der niedrigsten Hand blinkt zweimal */
  blink: 1000,
  /** Das Leben fliegt weg (bei Feuer alle zugleich) */
  fly: 800,
  /** Banner „Aufgedeckt!“ mit Zeile und Folge */
  banner: 2300,
} as const;

export interface SzShowSeat {
  id: string;
  /** Ab hier dreht dieser Platz seine Karten und bekommt die Wertplakette */
  at: number;
}

export interface SzShowPlan {
  /** Gesamtdauer bis das Banner wieder geht, 0 ohne Show */
  ms: number;
  /** 31 oder Feuer: Heben statt reihum */
  hot: boolean;
  /** Reihenfolge des Aufdeckens. Bei 31 und Feuer steht der Platz mit dem Heben vorn */
  seats: SzShowSeat[];
  /** Beginn des Hebens, null ohne 31 und Feuer */
  liftAt: number | null;
  /** 💔 blinkt an den Verlierern, null ohne Verlierer (Gleichstand) */
  blinkAt: number | null;
  /** Die Leben fliegen weg, null ohne Verlierer */
  flyAt: number | null;
  bannerAt: number;
}

const NONE: SzShowPlan = { ms: 0, hot: false, seats: [], liftAt: null, blinkAt: null, flyAt: null, bannerAt: 0 };

/**
 * Reihum ab dem Klopfer in Sitzreihenfolge (die Reihenfolge der Schlüssel in `vals`, sie übersteht JSON). Bei 31 und
 * Feuer beginnt der Platz, der es hat, ohne Klopfer der erste Platz.
 */
export function szShowOrder(r: SchnautzResult): string[] {
  const ids = Object.keys(r.vals);
  const first = r.reason === 'knock' ? r.knocker : r.by;
  const k = first ? ids.indexOf(first) : -1;
  return k > 0 ? ids.slice(k).concat(ids.slice(0, k)) : ids;
}

/** Fahrplan der Show. `ffwd`: Der Gastgeber spult vor (`ffwdInLog`), dann gibt es keine Show. */
export function szShowPlan(r: SchnautzResult, ffwd: boolean): SzShowPlan {
  const order = szShowOrder(r);
  if (ffwd || r.reason === 'quit' || !order.length) return NONE;
  const hot = r.reason === 'schnautz' || r.reason === 'feuer';
  let t: number = SZ_SHOW.lead;
  let seats: SzShowSeat[];
  let liftAt: number | null = null;
  if (hot) {
    liftAt = t;
    const rest = t + SZ_SHOW.lift;
    seats = order.map((id, i) => ({ id, at: i === 0 ? t : rest }));
    t = order.length > 1 ? rest + SZ_SHOW.rest : rest;
  } else {
    seats = order.map((id, i) => ({ id, at: t + i * SZ_SHOW.seat }));
    t += order.length * SZ_SHOW.seat;
  }
  t += SZ_SHOW.tail;
  const lose = r.losers.length > 0;
  const blinkAt = lose ? t : null;
  const flyAt = lose ? t + SZ_SHOW.blink : null;
  const bannerAt = lose ? t + SZ_SHOW.blink + SZ_SHOW.fly : t;
  return { ms: bannerAt + SZ_SHOW.banner, hot, seats, liftAt, blinkAt, flyAt, bannerAt };
}

/** Dauer der Show, die dieser Schub auslöst: nur mit `result` und einem Schnautz-Ergebnis, sonst 0. */
export function szShowMs(fresh: readonly LogEntry[], result: Result | null | undefined, ffwd: boolean): number {
  const r = szResult(result);
  if (!r || !fresh.some((e) => e.k === 'result')) return 0;
  return szShowPlan(r, ffwd).ms;
}
