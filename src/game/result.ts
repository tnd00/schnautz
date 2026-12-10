/*
 * W36: Ergebnis einer beendeten Partie aus Sicht eines Platzes, für die App (Game Center, Topf und Packs). Arbeitet
 * auf der Ansicht, damit jedes Gerät sein eigenes Ergebnis sieht. Die Brücke schickt es einmal je Partieende.
 */
import { unreachable } from './games';
import { isAcc } from './state';
import type { GameKind, Player, View } from './types';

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
  /** Partien des Abends samt dieser (`evening.games` nach dem Zählen), mit `table` der Schlüssel der Partie */
  n: number;
  /** Eigener Platz ab 1 (Gleiche teilen ihn), 0 wenn man nicht mitgespielt hat */
  place: number;
  /** So viele haben mitgespielt */
  of: number;
  humans: number;
  bots: number;
  /** Shithead: eigene Bomben der Partie, sonst 0 */
  bombs: number;
  /** Vom ersten zum letzten Platz, Gleiche teilen sich `place` (Reihenfolge nach Spielregel, sonst wie am Tisch) */
  ranking: ResultSeat[];
}

/** Wer mitgespielt hat, in der Reihenfolge, die bei gleichem Platz gilt (Shithead und Durak: wer zuerst fertig war) */
function seatsOf(v: View): Player[] {
  const keys = (o: object | null | undefined): Player[] => v.players.filter((p) => !!o && p.id in o);
  switch (v.game) {
    case 'schnautz':
      return v.players;
    case 'shithead':
    case 'durak': {
      const done = (v.game === 'shithead' ? v.sh?.finished : v.dk?.finished) ?? [];
      const all = keys(v.game === 'shithead' ? v.sh?.P : v.dk?.P);
      const at = (p: Player): number => (done.includes(p.id) ? done.indexOf(p.id) : done.length);
      return [...all].sort((a, b) => at(a) - at(b));
    }
    case 'cabo':
      return keys(v.cb?.P);
    case 'pasch':
      return keys(v.pa?.P);
    default:
      return unreachable(v.game);
  }
}

/** Platz je ID. Schnautz: der Sieger vorn, dann wer später rausflog (gleiche Runde teilt), sonst `place` der Partie */
function placesOf(v: View, seats: readonly Player[]): Map<string, number> {
  const key = (p: Player): number =>
    v.game === 'schnautz' ? (p.id === v.winner || !p.out ? -Infinity : -(p.outRound ?? 0)) : p.place || seats.length;
  return new Map(seats.map((p) => [p.id, 1 + seats.filter((x) => key(x) < key(p)).length]));
}

/** Eine Zahl aus der Ansicht (kommt vom Gastgeber, ungeprüft), sonst 0 */
const int = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);

/**
 * W37: Schlüssel der Partie, wie ihn `result` meldet (`table`, `n`). Während der Partie zählt `v.eve` die laufende
 * noch nicht mit (countEvening erst am Ende), deshalb plus eins bis `over`. Der Code bleibt beim Gastgeber-Wechsel
 */
export function matchOf(v: View, code: string): { table: string; n: number } {
  const [since, n] = Array.isArray(v.eve) ? v.eve : [];
  return { table: `${code}-${int(since)}`, n: int(n) + (v.phase === 'over' ? 0 : 1) };
}

/** Ergebnis der Partie für `v.me`, null solange sie nicht vorbei ist. Abend aus `v.eve` (viewFor) */
export function resultOf(v: View, code: string): GameResult | null {
  if (v.phase !== 'over') return null;
  const seats = seatsOf(v);
  const place = placesOf(v, seats);
  const ranking = [...seats]
    .sort((a, b) => place.get(a.id)! - place.get(b.id)!)
    .map((p): ResultSeat => ({
      id: p.id,
      place: place.get(p.id)!,
      ...(p.gone ? { left: true } : {}),
      ...(isAcc(p.acc) ? { acc: p.acc.toLowerCase() } : {}),
    }));
  const bots = seats.filter((p) => p.bot).length;
  return {
    game: v.game,
    ...matchOf(v, code),
    place: place.get(v.me) ?? 0,
    of: seats.length,
    humans: seats.length - bots,
    bots,
    bombs: v.game === 'shithead' ? (v.sh?.bombs?.[v.me] ?? 0) : 0,
    ranking,
  };
}
