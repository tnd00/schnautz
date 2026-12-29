// Englischer Zwilling: board-doc.en.ts, Logik dort gleich halten
/*
 * Bestenliste als Daten (W25): Spalten, Reihenfolge und fertige Werte, die der Bogen (board.ts) als HTML zeichnet und
 * die Swift-App über die Brücke holt ({t:'get', what:'board'}, Typ BoardDoc in BridgeData.swift). Nur per import()
 * laden, nie ins Einstiegsstück.
 */
import type { GameKind, Player, PlayerStats, View } from '../../game/types';
import { num } from '../dom';
import { loserCount } from './marks';
import { LOSER_NAME, unreachable } from '../../game/games';

export interface Row {
  p: Player;
  s: PlayerStats;
}

/** Spalte: kurze Überschrift (mindestens 12 px lesbar), ausgeschrieben für Vorleser und Mauszeiger. */
export interface Col {
  key: string;
  h: string;
  full: string;
  val: (r: Row) => string;
}

export interface BoardDoc {
  game: GameKind;
  played: number;
  columns: { key: string; title: string }[];
  rows: { name: string; me: boolean; bot: boolean; values: string[] }[];
}

const avgPlace = (r: Row): number => (r.s.games ? num(r.s.places) / r.s.games : 99);
const comma = (x: number): string => x.toFixed(1).replace('.', ',');

/** Platz-Spiele zählen Siege, Verlierer-Titel und Platz, Schnautz zählt verlorene Leben und 31. */
export function placesGame(g: GameKind): boolean {
  switch (g) {
    case 'shithead':
    case 'durak':
    case 'cabo':
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return true;
    case 'schnautz':
      return false;
    default:
      return unreachable(g);
  }
}

/** Cabo-Rufe: richtig gerufen von allen Rufen. Cabo hat keinen Verlierer-Titel, an dessen Stelle stehen die Rufe. */
function caboCalls(s: PlayerStats): string {
  const n = num(s.cabos);
  return n ? `${num(s.cabosOk)}/${n}` : '·';
}

function columns(g: GameKind, tips: boolean): Col[] {
  const wins: Col = { key: 'wins', h: 'Siege', full: 'Gewonnene Partien', val: (r) => String(num(r.s.wins)) };
  const games: Col = { key: 'games', h: 'Partien', full: 'Gespielte Partien', val: (r) => String(num(r.s.games)) };
  if (!placesGame(g))
    return [
      wins,
      { key: 'lives', h: 'Leben', full: 'Verlorene Leben', val: (r) => String(num(r.s.coasters)) },
      { key: 'hot', h: '31', full: 'Runden mit 31 oder Feuer beendet', val: (r) => String(num(r.s.hot)) },
      games,
    ];
  const avg: Col = {
    key: 'place',
    h: 'Ø Platz',
    full: 'Durchschnittlicher Platz',
    val: (r) => (r.s.games ? comma(avgPlace(r)) : '·'),
  };
  // Pasch hat weder Verlierer-Titel noch Rufe, die Krone zählt schon in den Siegen
  if (g === 'pasch') return [wins, avg, games];
  const second: Col =
    g === 'cabo'
      ? { key: 'cabo', h: 'Spick', full: 'Spick-Rufe, die aufgingen, von allen Rufen', val: (r) => caboCalls(r.s) }
      : {
          key: 'loser',
          h: LOSER_NAME[g],
          full: `So oft ${LOSER_NAME[g]}`,
          val: (r) => String(num(loserCount(g, r.p))),
        };
  return [
    wins,
    second,
    avg,
    ...(tips
      ? [{ key: 'tips', h: 'Tipps', full: 'Punkte aus richtigen Tipps', val: (r: Row) => String(num(r.s.betPts)) }]
      : []),
    games,
  ];
}

export const rowsOf = (v: View, g: GameKind): Row[] =>
  v.players.map((p) => ({ p, s: p.stats?.[g] ?? { games: 0, wins: 0 } }));
/** Wie viele Partien hier fertig sind: Jede Partie zählt bei allen, die mitgespielt haben, also das Maximum */
export const playedOf = (v: View, g: GameKind): number => Math.max(0, ...rowsOf(v, g).map((r) => num(r.s.games)));

/** Zeilen eines Spiels in der Reihenfolge der Bestenliste und die Spalten dazu */
export function table(v: View, g: GameKind): { rows: Row[]; cols: Col[] } {
  const rows = rowsOf(v, g);
  const sh = placesGame(g);
  const lost = (r: Row) => loserCount(g, r.p);
  rows.sort((a, b) =>
    sh
      ? b.s.wins - a.s.wins || lost(a) - lost(b) || avgPlace(a) - avgPlace(b)
      : b.s.wins - a.s.wins || num(a.s.coasters) - num(b.s.coasters) || num(b.s.hot) - num(a.s.hot),
  );
  // Tipp-Punkte als eigene Spalte, sobald bei Shithead oder Durak jemand getippt hat
  const tips = sh && (g === 'shithead' || g === 'durak') && rows.some((r) => num(r.s.bets) > 0);
  return { rows, cols: columns(g, tips) };
}

/** Bestenliste des gewählten Spiels aus Sicht dieses Geräts (`v.me`). Ohne fertige Partie gibt es keine Zeilen. */
export function boardDoc(v: View): BoardDoc {
  const g = v.game;
  const played = playedOf(v, g);
  const { rows, cols } = table(v, g);
  return {
    game: g,
    played,
    columns: cols.map((c) => ({ key: c.key, title: c.h })),
    rows: played
      ? rows.map((r) => ({ name: r.p.name, me: r.p.id === v.me, bot: !!r.p.bot, values: cols.map((c) => c.val(r)) }))
      : [],
  };
}
