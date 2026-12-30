/*
 * W36: Ergebnis einer beendeten Partie aus Sicht eines Platzes, für die App (Game Center, Topf und Packs). Arbeitet
 * auf der Ansicht, damit jedes Gerät sein eigenes Ergebnis sieht. Die Brücke schickt es einmal je Partieende.
 */
import { finalRanking } from './evening';
import { isAcc } from './state';
import type { AbortSeat, GameKind, LogEntry, View } from './types';

/** Ein Platz in der Wertung. `left`: Der Mensch ging mitten in der Partie, die KI hat den Platz zu Ende gespielt */
export interface ResultSeat {
  id: string;
  place: number;
  left?: true;
  /** W37: Konto-Kennung des Platzes, wenn er sie gemeldet hat */
  acc?: string;
}

export interface GameResult {
  game: GameKind;
  /** Tischcode und Beginn des Abends: `<code>-<since>` */
  table: string;
  /** Nummer der Partie im Abend (`evening.starts`, abgebrochene zählen mit), mit `table` der Schlüssel der Partie */
  n: number;
  /** Eigener Platz ab 1 (Gleiche teilen ihn), 0 wenn man nicht mitgespielt hat */
  place: number;
  /** So viele haben mitgespielt */
  of: number;
  humans: number;
  bots: number;
  /** Shithead: eigene Bomben der Partie, sonst 0 */
  bombs: number;
  /** W123: eigene Momente der Partie, Zahl je Weg, nur Werte über 0. Fehlt, wenn es keine gab, und bei Abbruch */
  momente?: Record<string, number>;
  /** Vom ersten zum letzten Platz, Gleiche teilen sich `place` (Reihenfolge nach Spielregel, sonst wie am Tisch) */
  ranking: ResultSeat[];
}

/** Eine Zahl aus der Ansicht (kommt vom Gastgeber, ungeprüft), sonst 0 */
const int = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);

/**
 * W37: Schlüssel der Partie, wie ihn `result` meldet (`table`, `n`). `n` ist `v.eve[2]` (Starts des Abends). Alte
 * Ansichten ohne Starts zählen die laufende noch nicht mit, dort plus eins bis `over`. Der Code bleibt beim Wechsel
 */
export function matchOf(v: View, code: string): { table: string; n: number } {
  const [since, games, starts] = Array.isArray(v.eve) ? v.eve : [];
  // W37 Fall 12: `starts` zählt jede begonnene Partie (auch abgebrochene), ohne es wie bisher
  const n = starts != null ? int(starts) : int(games) + (v.phase === 'over' ? 0 : 1);
  return { table: `${code}-${int(since)}`, n };
}

/** Ergebnis für `v.me` aus einer Rangliste, mit `seatAcc` kommen fehlende Konten von den Plätzen */
function fromRank(
  v: View,
  key: { game: GameKind; table: string; n: number },
  rk: readonly AbortSeat[],
  bombs = 0,
  seatAcc = false,
): GameResult {
  const ranking = rk.map(([id, place, f = 0, a]): ResultSeat => {
    const acc = a ?? (seatAcc ? v.players.find((x) => x.id === id)?.acc : undefined);
    return {
      id,
      place,
      ...(f & 1 ? { left: true } : {}),
      ...(isAcc(acc) ? { acc: acc.toLowerCase() } : {}),
    };
  });
  const bots = rk.filter(([, , f = 0]) => f & 2).length;
  return {
    ...key,
    place:
      v.players.some((p) => p.id === v.me && p.late) || rk.some(([id, , f = 0]) => id === v.me && f & 4)
        ? 0
        : (ranking.find((r) => r.id === v.me)?.place ?? 0),
    of: ranking.length,
    humans: ranking.length - bots,
    bots,
    bombs,
    ranking,
  };
}

/** W97: Ergebnis der zuletzt beendeten Partie für `v.me`, null, wer nicht in ihr saß (viewFor schickt sie dann nicht) */
export function lastResultOf(v: View, code: string): GameResult | null {
  const p = v.prev;
  if (!p) return null;
  const r = fromRank(v, { game: p.g, table: `${code}-${int(p.s)}`, n: int(p.m) }, p.rk, int(p.b?.[v.me]));
  const mo = p.mo?.[v.me];
  return mo ? { ...r, momente: mo } : r;
}

/**
 * Ergebnis der Partie für `v.me`, null solange sie nicht vorbei ist. Die Wertung vom Moment des Endes geht vor: Wer
 * danach geht, stünde sonst bei allen, die erst später wieder da sind, als Gegangener in der Rangliste
 */
export function resultOf(v: View, code: string): GameResult | null {
  if (v.phase !== 'over') return null;
  return (
    lastResultOf(v, code) ??
    fromRank(
      v,
      { game: v.game, ...matchOf(v, code) },
      finalRanking(v),
      v.game === 'shithead' ? int(v.sh?.bombs?.[v.me]) : 0,
    )
  );
}

/**
 * W37 Fall 12: Ergebnis einer abgebrochenen Partie mit Einsatz aus ihrem abort-Eintrag, für `v.me`. Plätze und Wertung
 * stehen fest im Eintrag, fehlende Konten kommen von den Plätzen. Die Ansicht ist schon die Lobby (oder die neue Partie)
 */
export function abortResultOf(
  v: View,
  e: Extract<LogEntry, { k: 'abort' }>,
  code: string,
): (GameResult & { abort: true }) | null {
  if (!Array.isArray(e.rk) || !e.rk.length) return null;
  const key = { game: e.game, table: matchOf(v, code).table, n: int(e.m) };
  return { ...fromRank(v, key, e.rk, 0, true), abort: true };
}
