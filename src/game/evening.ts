/*
 * W33: Bilanz des Abends. Ein Abend ist das Leben des Tisches: Er bleibt beim Gastgeberwechsel (im Stand), beim
 * Spielwechsel und wenn jemand geht oder einen KI-Platz übernimmt. Zeilen gehören Personen, nicht Plätzen: Wer einen
 * Platz verlässt (Übernahme durch einen Menschen, mitten in der Partie gehen), dessen Zeile löst sich vom Platz
 * (`detachEvening`) und behält ihren Namen. Wer wiederkommt, bekommt seine Zeile zurück (`joinEvening`).
 * W40: Jeder Mensch am Tisch hat ein Herz für eine andere Person des Abends (`setHeart`).
 * Die Wertung macht die App, hier stehen nur Zahlen. `p.stats` (Bilanz am Platz) bleibt davon unberührt.
 */
import type { BuRules } from './bunt-typen';
import { BU_ROUNDS, BU_WILD_COINS, COUNT_MAX, DEFAULT_RULES, RA_FIGS, SC_HALVES } from './constants';
import type {
  AbortSeat,
  ActResult,
  Evening,
  EveningCount,
  EveningRow,
  GameKind,
  Player,
  Show,
  State,
  Table,
} from './types';
import { GAMES, isGame, unreachable } from './games';
import { showOf } from './lazy-games';
import { rj } from './reject';
import { cut } from './names-filter';

/** So viele Zeilen hält ein Abend höchstens, damit die Ansicht klein bleibt (VIEW_MAX_BYTES) */
export const EVENING_ROWS = 16;

export const newEvening = (since = 0): Evening => ({ since, games: 0, starts: 0, rows: [] });

/** W37: Eine Partie beginnt (beginGame), sie bekommt die nächste Nummer des Abends, auch wenn sie später abbricht */
export function countStart(st: State): void {
  (st.evening ??= newEvening()).starts++;
}

const seatOf = (players: readonly Player[], id: string): Player | undefined => players.find((p) => p.id === id);

/** Die Zeile eines Platzes, neu angelegt, wenn es sie noch nicht gibt */
export function rowOf(ev: Evening, p: Player): EveningRow {
  let r = ev.rows.find((x) => x.id === p.id);
  if (!r) {
    r = { id: p.id, name: p.name, g: {} };
    if (p.bot) r.bot = true;
    ev.rows.push(r);
  }
  return r;
}

/** Wer mitgespielt hat, in der Reihenfolge, die bei gleichem Platz gilt (Shithead und Durak: wer zuerst fertig war) */
export function playedSeats(v: Table): Player[] {
  const keys = (o: object | null | undefined): Player[] => v.players.filter((p) => !!o && p.id in o);
  // W124: Noch nichts gegeben, aber alle setzen gerade für diese Partie
  if (v.phase === 'pot') return v.players;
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
    case 'schocken':
      return keys(v.sc?.P);
    case 'romme':
      return keys(v.ro?.P);
    case 'maumau':
      return keys(v.mm?.P);
    case 'gier':
      return keys(v.gi?.sum);
    case 'glocke':
      return keys(v.gl?.P);
    case 'bunt':
      return keys(v.bu?.P);
    case 'raus':
      return keys(v.ra?.P);
    default:
      return unreachable(v.game);
  }
}

/** Platz je ID. Schnautz: der Sieger vorn, dann wer später rausflog (gleiche Runde teilt), sonst `place` der Partie */
function placesOf(v: Table, seats: readonly Player[]): Map<string, number> {
  const key = (p: Player): number =>
    v.game === 'schnautz' ? (p.id === v.winner || !p.out ? -Infinity : -(p.outRound ?? 0)) : p.place || seats.length;
  return new Map(seats.map((p) => [p.id, 1 + seats.filter((x) => key(x) < key(p)).length]));
}

/** W97: Rangliste der beendeten Partie in der Form der Abbruch-Wertung, vom ersten zum letzten Platz */
export function finalRanking(t: Table): AbortSeat[] {
  const seats = playedSeats(t);
  const place = placesOf(t, seats);
  return seats
    .map((p): AbortSeat => {
      // Bit 4 wie in takeSeat: Den Platz hat die KI erspielt (`late`), wer jetzt dort sitzt, bekommt ihn nie nachgereicht.
      // R1: Wer in eine Partie ohne Einsatz dazukam (`joined`), zählt auch für die anderen wie eine KI
      const f = (p.gone ? 1 : 0) | (p.bot || p.joined ? 2 : 0) | (p.late || p.joined ? 4 : 0);
      return p.acc ? [p.id, place.get(p.id)!, f, p.acc] : [p.id, place.get(p.id)!, f];
    })
    .sort((a, b) => a[1] - b[1]);
}

/** Eine Partie ist zu Ende: jeder Platz am Tisch zählt sie in seiner Zeile, `last` sind die Letzten nach Spielregel */
export function countEvening(st: State, game: GameKind, winner: string | null, last: readonly string[]): void {
  const ev = (st.evening ??= newEvening());
  ev.games++;
  for (const p of st.players) {
    const r = rowOf(ev, p);
    r.name = p.name;
    if (p.late || p.joined) continue;
    const c = (r.g[game] ??= [0, 0, 0]);
    c[0]++;
    if (p.id === winner) c[1]++;
    if (last.includes(p.id)) c[2]++;
  }
  trimEvening(ev, st.players);
  // W97: Jetzt, nicht erst vor der nächsten Partie: Wer nach dem Ende geht, hat trotzdem zu Ende gespielt
  const bombs = game === 'shithead' && st.sh?.bombs;
  st.prev = { g: game, s: ev.since, m: ev.starts, rk: finalRanking(st), ...(bombs ? { b: { ...bombs } } : {}) };
  showOf(st)?.count(st, st.prev.rk);
}

/** Tipps am Partieende (shSettleBets): ein Tipp, bei einem Treffer auch die festgeschriebenen Punkte */
export function countEveningBet(st: State, pid: string, ok: boolean, q: number): void {
  const p = seatOf(st.players, pid);
  if (!p) return;
  const r = rowOf((st.evening ??= newEvening()), p);
  if (ok && st.evening.show) r.sh = (r.sh ?? 0) + 1;
  const c = (r.g[st.game] ??= [0, 0, 0]);
  c[3] = (c[3] ?? 0) + 1;
  c[4] = (c[4] ?? 0) + (ok ? 1 : 0);
  c[5] = (c[5] ?? 0) + (ok ? q : 0);
}

const played = (r: EveningRow): number => Object.values(r.g).reduce((n, c) => n + (c?.[0] ?? 0), 0);

/** Über der Grenze fallen Zeilen ohne Platz weg, zuerst KIs, dann Gegangene mit den wenigsten Sternen und Partien */
export function trimEvening(ev: Evening, players: readonly Player[]): void {
  // Eine KI, die nicht mehr da ist, kommt nie wieder, ihre Sterne halten die Zeile nicht
  const rank = (r: EveningRow): number => (r.bot ? 0 : 1e6 + (r.s ?? 0) * 1e7) + played(r);
  while (ev.rows.length > EVENING_ROWS) {
    const gone = ev.rows.filter((r) => !seatOf(players, r.id));
    if (!gone.length) break;
    const worst = gone.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    ev.rows.splice(ev.rows.indexOf(worst), 1);
  }
  tidyHearts(ev, players);
}

/** Herzen verfallen, wenn die Zeile fehlt oder wer es vergab, nicht mehr als Mensch sitzt */
function tidyHearts(ev: Evening, players: readonly Player[]): void {
  if (!ev.hearts) return;
  for (const [from, to] of Object.entries(ev.hearts)) {
    const p = seatOf(players, from);
    if (!p || p.bot || !ev.rows.some((r) => r.id === to)) delete ev.hearts[from];
  }
  if (!Object.keys(ev.hearts).length) delete ev.hearts;
}

/** Neue ID für eine Zeile, Herzen für sie wandern mit */
function reId(ev: Evening, r: EveningRow, id: string): void {
  for (const [from, to] of Object.entries(ev.hearts ?? {})) if (to === r.id) ev.hearts![from] = id;
  const s = ev.show;
  for (const l of [...(s?.res ?? []), s?.win, ...(s?.bonus ?? []).map((b) => b.ids)])
    if (l?.includes(r.id)) l[l.indexOf(r.id)] = id;
  r.id = id;
}

/**
 * Wer bisher auf dem Platz saß, verlässt ihn (ein Mensch übernimmt den KI-Platz, ein Mensch geht mitten in der
 * Partie): Seine Zeile löst sich unter neuer ID mit seinem Namen, sein vergebenes Herz verfällt.
 */
export function detachEvening(st: State, seatId: string, name: string): void {
  const ev = st.evening;
  if (!ev) return;
  delete ev.hearts?.[seatId];
  const r = ev.rows.find((x) => x.id === seatId);
  if (!r) return;
  let k = 2;
  while (ev.rows.some((x) => x.id === `${seatId}~${k}`)) k++;
  reId(ev, r, `${seatId}~${k}`);
  r.name = name;
}

/**
 * Ein Mensch bekommt den Platz `p` (neu in der Lobby, Übernahme, Zurückholen). Gibt es eine Menschen-Zeile ohne Platz
 * mit seinem Namen, ist das er: Sie zählt auf dem Platz weiter, beim Zurückholen zuerst die dieses Platzes.
 * Ein Herz von früher lebt nicht wieder auf.
 */
export function joinEvening(st: State, p: Player): void {
  const ev = st.evening;
  if (!ev) return;
  delete ev.hearts?.[p.id];
  tidyHearts(ev, st.players);
  if (!ev.rows.some((r) => r.id === p.id)) {
    const name = p.name.toLowerCase();
    const mine = ev.rows.filter((r) => !r.bot && !seatOf(st.players, r.id) && r.name.toLowerCase() === name);
    const r = mine.find((x) => x.id.startsWith(`${p.id}~`)) ?? mine[0];
    if (r) reId(ev, r, p.id);
  }
  showOf(st)?.join(st, p);
}

/**
 * W40: Das Herz von `me` geht an die Zeile `to` oder zurück (`null`). Nur Menschen, nicht an sich selbst, nicht an
 * eine KI, nur an Zeilen des Abends oder an jemanden, der gerade sitzt. In jeder Phase.
 */
export function setHeart(st: State, me: Player, to: unknown): ActResult {
  if (me.bot) return null;
  const ev = (st.evening ??= newEvening());
  if (to === null) {
    delete ev.hearts?.[me.id];
    tidyHearts(ev, st.players);
    return null;
  }
  const id = typeof to === 'string' ? to.slice(0, 40) : '';
  if (id === me.id) return rj('heart.self');
  const row = ev.rows.find((r) => r.id === id);
  const seat = seatOf(st.players, id);
  if (!row && !seat) return rj('heart.unknown');
  if (row?.bot || seat?.bot) return rj('heart.bot');
  if (!row && seat) rowOf(ev, seat);
  (ev.hearts ??= {})[me.id] = id;
  trimEvening(ev, st.players);
  return null;
}

/** Gültige Herzen: nur von Menschen, die gerade sitzen */
const heartsOf = (ev: Evening | null, players: readonly Player[]): [string, string][] =>
  Object.entries(ev?.hearts ?? {}).filter(([from]) => {
    const p = seatOf(players, from);
    return !!p && !p.bot;
  });

/** Das eigene Herz für die Brücke, fehlt ohne */
export function myHeart(ev: Evening | null, players: readonly Player[], me: string): string | undefined {
  return heartsOf(ev, players).find(([from]) => from === me)?.[1];
}

const isCount = (x: unknown): x is EveningCount =>
  Array.isArray(x) && (x.length === 3 || x.length === 6) && x.every((n) => Number.isInteger(n) && n >= 0);

const isNat = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= COUNT_MAX;
const idList = (x: unknown): string[] =>
  Array.isArray(x)
    ? x
        .filter((s) => typeof s === 'string')
        .slice(0, EVENING_ROWS)
        .map((s: string) => s.slice(0, 40))
    : [];

/** So viele Spiele hat eine Show */
export const SHOW_OF: readonly unknown[] = [3, 5, 7];
const SHOW_AT: readonly unknown[] = ['start', 'wahl', 'rad', 'spiel', 'halt', 'finale'] satisfies Show['at'][];

/** Regeln von Bunt aus dem Speicher: Was krumm ist oder fehlt, kommt aus der Vorgabe */
export function asBuRules(x: unknown): BuRules {
  const o = (x ?? {}) as { [K in keyof BuRules]?: unknown };
  const r = { ...DEFAULT_RULES.bu };
  for (const k of ['stack', 'swap', 'draw', 'catch', 'wild'] as const) if (typeof o[k] === 'boolean') r[k] = o[k];
  if (BU_ROUNDS.includes(o.rounds as number)) r.rounds = o.rounds as number;
  return r;
}

/** Bunt um Coins: eine Runde, immer mit Stapeln, ohne Tausch und langes Ziehen. Nur „Wild“ ist zu wählen, wenn es frei ist */
export const buCoins = (r?: BuRules): BuRules => ({
  ...{ rounds: 1, stack: true, swap: false, draw: false, catch: true },
  wild: BU_WILD_COINS && r?.wild === true,
});

/** Jedes neue Feld von `Show` braucht hier eine Zeile, sonst ist es nach dem nächsten Zug weg (migrate) */
function asShow(x: unknown): Show | null {
  const o = x as { [K in keyof Show]: unknown } | null | undefined;
  if (!o || !SHOW_OF.includes(o.of) || !SHOW_AT.includes(o.at) || !Array.isArray(o.done)) return null;
  const s: Show = {
    of: o.of as number,
    at: o.at as Show['at'],
    done: o.done.filter(isGame).slice(0, o.of as number),
    dreh: isNat(o.dreh) ? o.dreh : 0,
  };
  if (isGame(o.next)) s.next = o.next;
  if (Array.isArray(o.w))
    s.w = o.w
      .filter((f): f is [GameKind, number] => Array.isArray(f) && isGame(f[0]) && isNat(f[1]) && f[1] > 0)
      .slice(0, GAMES.length)
      .map(([g, n]) => [g, n]);
  if (typeof o.pos === 'number' && o.pos >= 0 && o.pos <= 1) s.pos = o.pos;
  if (o.neu === true) s.neu = true;
  if (o.frei === true) s.frei = true;
  if (Array.isArray(o.off)) s.off = GAMES.filter((g) => (o.off as unknown[]).includes(g));
  if (o.ki === true) s.ki = true;
  const zahlen = s.next === 'raus' ? RA_FIGS : SC_HALVES;
  if (typeof o.keep === 'boolean' || zahlen.includes(o.keep as number)) s.keep = o.keep as boolean | number;
  else if (o.keep && typeof o.keep === 'object') s.keep = asBuRules(o.keep);
  if (Array.isArray(o.res)) s.res = [idList(o.res[0]), idList(o.res[1])];
  if (Array.isArray(o.win)) s.win = idList(o.win);
  if (Array.isArray(o.bonus))
    s.bonus = o.bonus
      .filter((b) => b && typeof b.t === 'string' && isNat(b.n))
      .slice(0, 3)
      .map((b) => ({ t: b.t.slice(0, 24), n: b.n, ids: idList(b.ids) }));
  return s;
}

/** Aus dem Speicher oder dem Netz: nur Zeilen mit passender Form, sonst null */
export function asEvening(x: unknown): Evening | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (!Number.isFinite(o.since) || !Number.isInteger(o.games) || !Array.isArray(o.rows)) return null;
  const rows: EveningRow[] = [];
  for (const r of o.rows.slice(0, EVENING_ROWS) as unknown[]) {
    if (!r || typeof r !== 'object') continue;
    const { id, name, bot, g, mo, ...z } = r as Record<string, unknown>;
    if (typeof id !== 'string' || typeof name !== 'string' || !g || typeof g !== 'object') continue;
    const row: EveningRow = { id: id.slice(0, 40), name: cut(name, 40), g: {} };
    if (bot === true) row.bot = true;
    for (const k of ['s', 'sn', 'sl', 'sh'] as const) if (isNat(z[k])) row[k] = z[k];
    for (const [k, c] of Object.entries(g)) if (isGame(k) && isCount(c)) row.g[k] = [...c];
    if (mo && typeof mo === 'object')
      row.mo = Object.fromEntries(
        Object.entries(mo)
          .filter(([k, n]) => k.length <= 12 && Number.isSafeInteger(n))
          .slice(0, 40),
      ) as Record<string, number>;
    rows.push(row);
  }
  const count = (n: unknown): number => Math.min(COUNT_MAX, Math.max(0, n as number));
  const games = count(o.games);
  // Alte Stände kennen keine Starts, dann zählen die beendeten Partien
  const starts = Number.isInteger(o.starts) ? count(o.starts) : games;
  const ev: Evening = { since: o.since as number, games, starts, rows };
  if (o.hearts && typeof o.hearts === 'object') {
    const hearts = Object.entries(o.hearts)
      .filter(([from, to]) => from.length <= 40 && typeof to === 'string' && rows.some((r) => r.id === to))
      .slice(0, EVENING_ROWS);
    if (hearts.length) ev.hearts = Object.fromEntries(hearts) as Record<string, string>;
  }
  const show = asShow(o.show);
  if (show) ev.show = show;
  return ev;
}

/** Zahlen je Spiel und in Summe, wie die Brücke sie an die App gibt */
export interface EveningNums {
  games: number;
  wins: number;
  last: number;
  bets: number;
  betHits: number;
  betPts: number;
}

/** Eine Zeile, wie die Brücke sie an die App gibt (W33, Tipps und W40) */
export interface EveningOut extends Omit<EveningNums, 'games'> {
  id: string;
  name: string;
  bot: boolean;
  played: number;
  hearts: number;
  perGame: Partial<Record<GameKind, EveningNums>>;
}

const numsOf = (c: EveningCount): EveningNums => ({
  games: c[0],
  wins: c[1],
  last: c[2],
  bets: c[3] ?? 0,
  betHits: c[4] ?? 0,
  betPts: c[5] ?? 0,
});

/**
 * Zeilen für die App: alle des Abends, dazu wer gerade sitzt und noch keine Partie hat (mit null). Über der Grenze
 * fallen Zeilen ohne Platz weg wie im Stand.
 */
export function eveningRows(ev: Evening | null, players: readonly Player[]): EveningOut[] {
  const rows = [...(ev?.rows ?? [])];
  for (const p of players)
    if (!rows.some((r) => r.id === p.id))
      rows.push({ id: p.id, name: p.name, g: {}, ...(p.bot ? { bot: true as const } : {}) });
  trimEvening({ since: 0, games: 0, starts: 0, rows }, players);
  const hearts = heartsOf(ev, players);
  return rows.map((r) => {
    const perGame: EveningOut['perGame'] = {};
    const sum = numsOf([0, 0, 0]);
    for (const [k, c] of Object.entries(r.g) as [GameKind, EveningCount][]) {
      const n = (perGame[k] = numsOf(c));
      for (const f of Object.keys(sum) as (keyof EveningNums)[]) sum[f] += n[f];
    }
    const { games, ...rest } = sum;
    return {
      id: r.id,
      name: r.name,
      bot: !!r.bot,
      played: games,
      ...rest,
      hearts: hearts.filter(([, to]) => to === r.id).length,
      perGame,
    };
  });
}
