import { BOT_NAMES } from '../content/names';
import { APP_VERSION, cmpVersion } from '../content/version';
import { rnd } from './cards';
import {
  CB_TARGETS,
  cloneRules,
  DEFAULT_RULES,
  DK_DECKS,
  GI_GOALS,
  GL_HAULS,
  RA_FIGS,
  LOG_LIMIT,
  MAX_SEATS,
  MIN_SEATS,
  BU_ROUNDS,
  MM_ROUNDS,
  OPEN_SEATS_MAX,
  RO_ROUNDS,
  SC_HALVES,
  STAKES,
  TURN_SECS,
} from './constants';
import type { Evening, GameKind, LogEntry, LogInput, Player, PlayerStats, Rng, Rules, ShRules, State } from './types';
import { forCoins, GAME_SINCE, GAMES, isGame, setReign } from './games';
import { rj, type Reject } from './reject';
import { dropLog } from './view';
import { asEvening, countEvening, joinEvening, newEvening } from './evening';
import { cosmFix } from './cosmetics';
import { cut } from './names-filter';

/** W37: Konto-Kennung als UUID, groß oder klein (Swift schreibt groß), gespeichert wird klein */
export const isAcc = (x: unknown): x is string =>
  typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);

export function mkPlayer(id: string, name: string, lives = 3, bot = false): Player {
  const p: Player = { id, name, lives: lives || 3, out: false, ready: false, online: true, wins: 0 };
  if (bot) p.bot = true;
  return p;
}

/** W27: Der Platz gehört ab jetzt diesem Menschen oder dieser KI, `since` zählt aus `st.seq` weiter (keine Uhrzeit). */
export function stampSeat(st: { seq?: number }, p: Player): void {
  p.since = st.seq = (st.seq ?? 0) + 1;
}

export function newState(hostId: string, hostName: string): State {
  const st: State = {
    phase: 'lobby',
    game: 'schnautz',
    sh: null,
    host: hostId,
    rules: cloneRules(),
    players: [mkPlayer(hostId, hostName)],
    round: 0,
    dealer: -1,
    turn: -1,
    deck: [],
    discard: [],
    hands: {},
    middle: [],
    spare: null,
    knocker: null,
    afterKnock: 0,
    passes: 0,
    turns: 0,
    last: null,
    result: null,
    winner: null,
    log: [],
    n: 0,
    games: 0,
    evening: newEvening(),
  };
  stampSeat(st, st.players[0]);
  return st;
}

/** Bilanz eines Spielers in einem Spiel, wird bei Bedarf angelegt. */
export function statsOf(p: Player, game: GameKind): PlayerStats {
  p.stats ??= {};
  return (p.stats[game] ??= { games: 0, wins: 0 });
}

/**
 * Partie zu Ende: Alle Plätze bekommen sie gezählt (wer ging, spielt als KI unter seinem Namen weiter). `last` sind
 * die Letzten nach Spielregel, nur für den Abend (W33).
 */
export function countGame(st: State, game: GameKind, winner: string | null, last: readonly string[] = []): void {
  st.players.forEach((p) => {
    if (p.late) return;
    const s = statsOf(p, game);
    s.games++;
    if (p.id === winner) s.wins++;
  });
  countEvening(st, game, winner, last);
}

/** Sitzt mit: der Gastgeber, wer online ist und wer nach einem Gastgeberwechsel gerade zurückkommt (W31) */
export const seated = (st: { host: string }, p: Player): boolean => p.id === st.host || p.online || !!p.rejoin;

/**
 * Wer bei einem Start sitzen bleibt: In der Lobby räumt offline Sitzende ihren Platz, nach dem Partieende und bei
 * „Neue Partie“ (`keepOffline`) bleiben alle, wer kurz weg ist, kommt so an den eigenen Platz zurück.
 */
export const startSeats = (st: State, keepOffline = false): Player[] =>
  st.players.filter((p) => seated(st, p) || keepOffline || st.phase !== 'lobby');

export function pIdx(st: { players: Player[] }, id: string | null | undefined): number {
  return st.players.findIndex((p) => p.id === id);
}

export const activeList = (st: { players: Player[] }): Player[] => st.players.filter((p) => !p.out);

/** Index des nächsten Spielers nach `i`, der noch im Spiel ist. */
export function nextActive(st: { players: Player[] }, i: number): number {
  const n = st.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n;
    if (!st.players[j].out) return j;
  }
  return -1;
}

/** Index des Spielers vor `i`, der noch im Spiel ist. */
export function prevActive(st: { players: Player[] }, i: number): number {
  const n = st.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (i - k + n * 2) % n;
    if (!st.players[j].out) return j;
  }
  return -1;
}

export function addLog(st: State, input: LogInput): void {
  const e = input as LogEntry;
  if (e.p && !e.name) {
    const li = pIdx(st, e.p);
    if (li >= 0) e.name = st.players[li].name;
  }
  st.n++;
  e.n = st.n;
  st.log.push(e);
  if (st.log.length > LOG_LIMIT) dropLog(st.log, st.log.length - LOG_LIMIT);
}

/** Nur Chat, Reaktionen, Würfe oder Klänge: Am Spiel hat sich nichts geändert, die KI muss nicht neu planen. */
export function cosmeticOnly(fresh: readonly LogEntry[]): boolean {
  return (
    fresh.length > 0 &&
    fresh.every((e) => e.k === 'chat' || e.k === 'emote' || e.k === 'toss' || e.k === 'sound' || e.k === 'dev')
  );
}

/** Höchstzahl über alle Spiele, so viele Plätze lassen sich einstellen. */
export const MAX_SEATS_ALL = Math.max(...Object.values(MAX_SEATS));

/** Höchstzahl am Tisch für dieses Spiel. */
export const maxSeats = (game: GameKind): number => MAX_SEATS[game] ?? MIN_SEATS;

/** Spiele, die es in dieser Version gibt */
export const gamesNow = (): GameKind[] => GAMES.filter((g) => cmpVersion(GAME_SINCE[g], APP_VERSION) <= 0);

type SeatsAt = { rules: Rules; game: GameKind; players: readonly Player[]; evening?: Evening };

/**
 * Höchstzahl für das nächste Spiel. In der Spielshow steht vor dem Drehen keins fest: Dann zählt, wie viele mit
 * mindestens zwei Spielen auf dem Rad gehen, nicht das Spiel davor. Der Abend in der Ansicht eines Gasts ist ungeprüft
 */
function nextMax(st: SeatsAt): number {
  const s = st.evening?.show;
  if (!s || s.next || s.at === 'finale') return maxSeats(st.game);
  const off: readonly GameKind[] = Array.isArray(s.off) ? s.off : [];
  const an = gamesNow().filter((g) => !off.includes(g));
  return an.map(maxSeats).sort((a, b) => b - a)[1] ?? maxSeats(st.game);
}

/** Höchstzahl an diesem Tisch. Wer an einem offenen schon sitzt, bleibt, auch über OPEN_SEATS_MAX (Tische vor 2.33). */
export const tableMax = (st: SeatsAt): number =>
  st.rules.open
    ? Math.max(st.players.filter((p) => !p.bot).length, Math.min(OPEN_SEATS_MAX, maxSeats(st.game)))
    : nextMax(st);

/** So viele Plätze hat der Tisch gerade: eingestellt, aber nie mehr als Spiel und offener Tisch erlauben. */
export const seatLimit = (st: SeatsAt): number =>
  Math.max(MIN_SEATS, Math.min(st.rules.seats || MIN_SEATS, tableMax(st)));

/** Ähnlich aussehende kleine Zeichen auf ein lateinisches (kyrillisch, griechisch) */
const LOOK: Record<string, string> = {
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  і: 'i',
  ј: 'j',
  ѕ: 's',
  ԁ: 'd',
  ԛ: 'q',
  ԝ: 'w',
  ӏ: 'l',
  α: 'a',
  β: 'b',
  ε: 'e',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  I: 'l',
};

/**
 * Schlüssel zum Vergleich von Namen (W47): NFKC, Formatzeichen wie U+200B weg, ähnliche Zeichen zusammen, klein. Nur
 * zum Vergleichen, angezeigt wird der Name unverändert.
 */
export const nameKey = (s: string): string =>
  s
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '')
    .toLowerCase()
    // I und l bleiben getrennt: sonst fielen echte Namen wie Elia und Ella zusammen
    .replace(/[^ -~]/g, (c) => LOOK[c] ?? c)
    .replace(/\s+/g, ' ')
    .trim();

const nameTaken = (st: State, name: string, except?: string) =>
  st.players.some((p) => p.id !== except && nameKey(p.name) === nameKey(name));

/** Hängt bei doppelten Namen eine Zahl an. */
export function uniqueName(st: State, name: string, except?: string): string {
  const base = name;
  let k = 2;
  while (nameTaken(st, name, except)) name = `${cut(base, 13)} ${k++}`;
  return name;
}

export function addPlayer(st: State, id: string, name: string): Reject | null {
  if (st.phase !== 'lobby') return rj('any.running');
  if (st.players.length >= seatLimit(st)) return rj('seat.full');
  name = uniqueName(st, name);
  const p = mkPlayer(id, name, st.rules.lives);
  stampSeat(st, p);
  st.players.push(p);
  // W33: Wer heute schon da war, zählt in seiner Zeile weiter
  joinEvening(st, p);
  addLog(st, { k: 'join', p: id, name });
  return null;
}

export function addBot(st: State, rng?: Rng): Reject | null {
  if (st.phase !== 'lobby') return rj('any.lobbyOnly');
  if (st.players.length >= seatLimit(st)) return rj('seat.full');
  const pool = BOT_NAMES.filter((n) => !nameTaken(st, n));
  const name = pool.length ? pool[Math.floor(rnd(rng) * pool.length)] : `KI ${st.players.length}`;
  const id = `b-${Math.floor(rnd(rng) * 0xffffffffffff)
    .toString(16)
    .padStart(12, '0')}`;
  const p = mkPlayer(id, name, st.rules.lives, true);
  stampSeat(st, p);
  st.players.push(p);
  addLog(st, { k: 'join', p: id, name, bot: true });
  return null;
}

export function removePlayer(st: State, id: string): void {
  if (st.phase !== 'lobby' || id === st.host) return;
  const i = pIdx(st, id);
  if (i < 0) return;
  const [p] = st.players.splice(i, 1);
  dropVote(st, id);
  addLog(st, { k: 'leave', p: id, name: p.name });
}

/** W28: Wer den Tisch verlässt, nimmt seine Stimme mit. Ohne Stimmen fehlt das Feld, die Ansicht bleibt klein. */
export function dropVote(st: State, id: string): void {
  if (!st.votes) return;
  delete st.votes[id];
  if (!Object.keys(st.votes).length) delete st.votes;
}

const BOOL_RULES = ['feuer', 'dealerChoice', 'knockFirst', 'knockDouble', 'oneSwim', 'low21', 'noPass'] as const;
const SH_BOOL_RULES = [
  'two',
  'three',
  'seven',
  'ten',
  'eight',
  'four',
  'cut',
  'deck5',
  'slow',
  'nine',
  'luck',
] as const;
const DK_BOOL_RULES = ['transfer', 'near', 'five', 'show', 'six', 'cheat'] as const;
const CB_BOOL_RULES = [
  'snap',
  'open',
  'minus',
  'king',
  'steal',
  'guard',
  'kami',
  'slow',
  'rounds',
  'among',
  'fifth',
] as const;
const PA_BOOL_RULES = ['more', 'short', 'force', 'call', 'order', 'hundred', 'drop', 'save', 'served', 'low'] as const;
const SC_BOOL_RULES = ['jule', 'doof', 'ones', 'nine', 'three', 'hand'] as const;
const RO_BOOL_RULES = ['first40', 'klopfen', 'late', 'around', 'pure'] as const;
const GI_BOOL_RULES = ['plain', 'reihum'] as const;
const BU_BOOL_RULES = ['stack', 'swap', 'draw'] as const;
const RA_BOOL_RULES = ['zwang', 'haus', 'tor', 'sechs'] as const;
const MM_BOOL_RULES = ['stack', 'jack', 'ace', 'nine', 'eight', 'noplay', 'noend'] as const;

/**
 * Übernimmt nur bekannte Regeln mit gültigen Werten, alles andere bleibt wie vorher. `game`: Spiel des Tisches, ohne
 * Coins (`forCoins`) fällt der Einsatz weg
 */
export function sanitizeRules(r: unknown, old?: Rules, game?: unknown): Rules {
  const o = cloneRules(old ?? DEFAULT_RULES);
  if (!r || typeof r !== 'object') return o;
  const src = r as Record<string, unknown>;
  if (src.lives != null) {
    const l = parseInt(String(src.lives), 10);
    if (!isNaN(l)) o.lives = Math.max(1, Math.min(6, l));
  }
  if (src.seats != null) {
    const s = parseInt(String(src.seats), 10);
    if (!isNaN(s)) o.seats = Math.max(MIN_SEATS, Math.min(MAX_SEATS_ALL, s));
  }
  if ('fill' in src) o.fill = !!src.fill;
  if ('open' in src) o.open = !!src.open;
  if ('fixed' in src) o.fixed = !!src.fixed;
  // W37: Ob der Einsatz sich noch ändern darf, prüft act(). Hier nur gültige Werte, und ohne offenen Tisch keiner
  if ('stake' in src) {
    if (STAKES.includes(src.stake as number)) o.stake = src.stake as number;
    else delete o.stake;
  }
  if (!o.open || (isGame(game) && !forCoins(game))) delete o.stake;
  // Klingelstreich geht nur um 100 (User, 28.12.2026). Mit einem anderen Einsatz setzt beim Server dort niemand
  if (o.stake && game === 'glocke') o.stake = 100;
  // W70: `locked` steht nur in der Ansicht (abgeleitet von strangerSits), nie in Regeln eines Stands
  delete o.locked;
  if (src.turnSecs != null) {
    const t = Number(src.turnSecs);
    // Nur die angebotenen Werte, sonst der nächstliegende
    if (Number.isFinite(t)) o.turnSecs = TURN_SECS.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
  }
  BOOL_RULES.forEach((k) => {
    if (k in src) o[k] = !!src[k];
  });
  if (src.sh && typeof src.sh === 'object') {
    const sh = src.sh as Record<string, unknown>;
    SH_BOOL_RULES.forEach((k) => {
      if (k in sh) o.sh[k] = !!sh[k];
    });
  }
  if (src.cb && typeof src.cb === 'object') {
    const cb = src.cb as Record<string, unknown>;
    CB_BOOL_RULES.forEach((k) => {
      if (k in cb) o.cb[k] = !!cb[k];
    });
    const t = Number(cb.target);
    if (CB_TARGETS.includes(t)) o.cb.target = t;
  }
  if (src.dk && typeof src.dk === 'object') {
    const dk = src.dk as Record<string, unknown>;
    DK_BOOL_RULES.forEach((k) => {
      if (k in dk) o.dk[k] = !!dk[k];
    });
    if (DK_DECKS.includes(dk.deck as number)) o.dk.deck = dk.deck as number;
  }
  if (src.pa && typeof src.pa === 'object') {
    const pa = src.pa as Record<string, unknown>;
    PA_BOOL_RULES.forEach((k) => {
      if (k in pa) o.pa[k] = !!pa[k];
    });
  }
  if (src.sc && typeof src.sc === 'object') {
    const sc = src.sc as Record<string, unknown>;
    SC_BOOL_RULES.forEach((k) => {
      if (k in sc) o.sc[k] = !!sc[k];
    });
    if (SC_HALVES.includes(sc.halves as number)) o.sc.halves = sc.halves as number;
  }
  if (src.ro && typeof src.ro === 'object') {
    const ro = src.ro as Record<string, unknown>;
    RO_BOOL_RULES.forEach((k) => {
      if (k in ro) o.ro[k] = !!ro[k];
    });
    if (RO_ROUNDS.includes(ro.rounds as number)) o.ro.rounds = ro.rounds as number;
  }
  if (src.mm && typeof src.mm === 'object') {
    const mm = src.mm as Record<string, unknown>;
    MM_BOOL_RULES.forEach((k) => {
      if (k in mm) o.mm[k] = !!mm[k];
    });
    if (MM_ROUNDS.includes(mm.rounds as number)) o.mm.rounds = mm.rounds as number;
  }
  if (src.gi && typeof src.gi === 'object') {
    const gi = src.gi as Record<string, unknown>;
    for (const k of GI_BOOL_RULES) if (k in gi) o.gi[k] = !!gi[k];
    if (GI_GOALS.includes(gi.goal as number)) o.gi.goal = gi.goal as number;
  }
  if (src.gl && typeof src.gl === 'object') {
    const { hauls } = src.gl as Record<string, unknown>;
    if (GL_HAULS.includes(hauls as number)) o.gl.hauls = hauls as number;
  }
  if (src.ra && typeof src.ra === 'object') {
    const ra = src.ra as Record<string, unknown>;
    for (const k of RA_BOOL_RULES) if (k in ra) o.ra[k] = !!ra[k];
    if (RA_FIGS.includes(ra.figs as number)) o.ra.figs = ra.figs as number;
  }
  if (src.bu && typeof src.bu === 'object') {
    const bu = src.bu as Record<string, unknown>;
    for (const k of BU_BOOL_RULES) if (k in bu) o.bu[k] = !!bu[k];
    if (BU_ROUNDS.includes(bu.rounds as number)) o.bu.rounds = bu.rounds as number;
  }
  // Was an einer anderen Regel hängt, fällt mit ihr weg. Sonst zählte es unsichtbar als Sonderregel
  if (!o.sh.four) o.sh.slow = false;
  if (!o.cb.snap) o.cb.slow = false;
  if (!o.dk.transfer) o.dk.show = false;
  if (o.cb.rounds) o.cb.target = DEFAULT_RULES.cb.target;
  if (o.pa.short) o.pa.served = false;
  // Um Coins gelten immer zwei Hälften, auch wenn der Einsatz erst danach dazukommt
  if (o.stake && o.sc.halves === 1) o.sc.halves = 0;
  // Die kurze Partie bei Gierschlund und Klingelstreich gibt es nie um Coins (a0, 27.12.2026)
  if (o.stake && o.gi.goal === 100) o.gi.goal = DEFAULT_RULES.gi.goal;
  if (o.stake && o.gl.hauls === 5) o.gl.hauls = DEFAULT_RULES.gl.hauls;
  // Um Coins ist Rauswerfen immer Pflicht, sonst machen zwei Freunde Gewinn. raRules (raus.ts) sichert es
  // noch einmal. Geht der Einsatz weg, geht auch die Pflicht
  if (o.stake) o.ra.zwang = true;
  else if (old?.stake) o.ra.zwang = DEFAULT_RULES.ra.zwang;
  // Diese drei gibt es nur am privaten Tisch
  if (o.open) o.ra.haus = o.ra.tor = o.ra.sechs = false;
  if (o.stake && o.ra.figs === 2) o.ra.figs = DEFAULT_RULES.ra.figs;
  // Bunt: Um Coins könnte sich ein Paar mit der 7 die gute Hand zuschieben, drei Runden sind noch nicht gerechnet
  // (a0, 29.12.2026)
  if (o.stake) o.bu = { ...o.bu, rounds: 1, swap: false, draw: false };
  // Mau-Mau nie mit fünf Runden: Zwei Leute mit Absprache hätten dann fast kein Risiko mehr (server, 27.12.2026)
  if (o.stake && o.mm.rounds === 5) o.mm.rounds = DEFAULT_RULES.mm.rounds;
  return o;
}

/** Bringt gespeicherte Zustände älterer Versionen auf den aktuellen Stand. */
export function migrate(st: State): void {
  if (!isGame(st.game)) st.game = 'schnautz';
  const old = (st as State & { reign?: { win?: string | null; sh?: string | null; game?: unknown } }).reign;
  if (old) {
    if (isGame(old.game)) setReign(st, old.game, old.win ?? null, old.sh ?? null);
    delete (st as { reign?: unknown }).reign;
  }
  if (st.reigns && typeof st.reigns !== 'object') delete st.reigns;
  // Die Sperrliste kommt aus dem Speicher des Gastgebers, krumm heißt weg
  if (st.ban && !Array.isArray(st.ban)) delete st.ban;
  // W27: Ältere Stände kennen kein `since`, dann gilt die Reihenfolge am Tisch
  if (typeof st.seq !== 'number') st.seq = Math.max(0, ...st.players.map((p) => p.since ?? 0));
  // Neue Einträge zählen ab `n` weiter, hinter dem Verlauf sähe sie niemand (App.seenN). Aus dem Speicher ist beides ungeprüft
  const top = Math.max(0, ...st.log.map((e) => e?.n).filter(Number.isFinite));
  if (!(st.n >= top)) st.n = top;
  // Vor den Plätzen: Ohne Einsatz steht dort kein Konto
  if ('stake' in st.rules && (!st.rules.open || !STAKES.includes(st.rules.stake!) || !forCoins(st.game)))
    delete st.rules.stake;
  st.players.forEach((p) => {
    if (typeof p.since !== 'number') stampSeat(st, p);
    // Das Konto steht nur an Tischen mit Einsatz am Platz (bis 2.30 an jedem)
    if ('acc' in p && !(st.rules.stake && isAcc(p.acc))) delete p.acc;
    // W70: Stände von 2.24 trugen `locked` in den Regeln (nur an offenen Tischen). Einmal in die sichere Richtung
    // mitnehmen: Alle Menschen außer dem Gastgeber gelten als fremd, bis sie gehen
    if (st.rules.locked && !p.bot && p.id !== st.host) p.stranger = true;
    if (p.stranger !== true) delete p.stranger;
    cosmFix(p);
  });
  if (st.votes && (typeof st.votes !== 'object' || Array.isArray(st.votes))) delete st.votes;
  // Ältere Tische kannten keine Platzzahl: so viele wie schon da sind, mindestens wie früher vier
  if (typeof st.rules.seats !== 'number') st.rules.seats = Math.max(DEFAULT_RULES.seats, st.players.length);
  if (typeof st.rules.fill !== 'boolean') st.rules.fill = DEFAULT_RULES.fill;
  if (typeof st.rules.open !== 'boolean') st.rules.open = false;
  // W70: steht nur in der Ansicht (strangerSits), die Plätze haben ihn oben schon übernommen
  delete st.rules.locked;
  if (typeof st.rules.turnSecs !== 'number') st.rules.turnSecs = DEFAULT_RULES.turnSecs;
  if (!st.rules.sh) st.rules.sh = { ...DEFAULT_RULES.sh };
  if (!st.rules.dk || typeof st.rules.dk !== 'object') st.rules.dk = { ...DEFAULT_RULES.dk };
  DK_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.dk[k] !== 'boolean') st.rules.dk[k] = DEFAULT_RULES.dk[k];
  });
  if (!DK_DECKS.includes(st.rules.dk.deck)) st.rules.dk.deck = DEFAULT_RULES.dk.deck;
  BOOL_RULES.forEach((k) => {
    if (typeof st.rules[k] !== 'boolean') st.rules[k] = DEFAULT_RULES[k];
  });
  if (!st.rules.cb || typeof st.rules.cb !== 'object') st.rules.cb = { ...DEFAULT_RULES.cb };
  CB_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.cb[k] !== 'boolean') st.rules.cb[k] = DEFAULT_RULES.cb[k];
  });
  if (!CB_TARGETS.includes(st.rules.cb.target)) st.rules.cb.target = DEFAULT_RULES.cb.target;
  if (!st.rules.pa || typeof st.rules.pa !== 'object') st.rules.pa = { ...DEFAULT_RULES.pa };
  PA_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.pa[k] !== 'boolean') st.rules.pa[k] = DEFAULT_RULES.pa[k];
  });
  if (!st.rules.sc || typeof st.rules.sc !== 'object') st.rules.sc = { ...DEFAULT_RULES.sc };
  SC_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.sc[k] !== 'boolean') st.rules.sc[k] = DEFAULT_RULES.sc[k];
  });
  if (!SC_HALVES.includes(st.rules.sc.halves)) st.rules.sc.halves = DEFAULT_RULES.sc.halves;
  if (!st.rules.ro || typeof st.rules.ro !== 'object') st.rules.ro = { ...DEFAULT_RULES.ro };
  RO_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.ro[k] !== 'boolean') st.rules.ro[k] = DEFAULT_RULES.ro[k];
  });
  if (!RO_ROUNDS.includes(st.rules.ro.rounds)) st.rules.ro.rounds = DEFAULT_RULES.ro.rounds;
  if (!st.rules.mm || typeof st.rules.mm !== 'object') st.rules.mm = { ...DEFAULT_RULES.mm };
  MM_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.mm[k] !== 'boolean') st.rules.mm[k] = DEFAULT_RULES.mm[k];
  });
  if (!MM_ROUNDS.includes(st.rules.mm.rounds)) st.rules.mm.rounds = DEFAULT_RULES.mm.rounds;
  if (!st.rules.gi || typeof st.rules.gi !== 'object') st.rules.gi = { ...DEFAULT_RULES.gi };
  GI_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.gi[k] !== 'boolean') st.rules.gi[k] = DEFAULT_RULES.gi[k];
  });
  if (!GI_GOALS.includes(st.rules.gi.goal)) st.rules.gi.goal = DEFAULT_RULES.gi.goal;
  if (!GL_HAULS.includes(st.rules.gl?.hauls)) st.rules.gl = { ...DEFAULT_RULES.gl };
  if (!st.rules.ra || typeof st.rules.ra !== 'object') st.rules.ra = { ...DEFAULT_RULES.ra };
  RA_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.ra[k] !== 'boolean') st.rules.ra[k] = DEFAULT_RULES.ra[k];
  });
  if (!RA_FIGS.includes(st.rules.ra.figs)) st.rules.ra.figs = DEFAULT_RULES.ra.figs;
  if (!st.rules.bu || typeof st.rules.bu !== 'object') st.rules.bu = { ...DEFAULT_RULES.bu };
  BU_BOOL_RULES.forEach((k) => {
    if (typeof st.rules.bu[k] !== 'boolean') st.rules.bu[k] = DEFAULT_RULES.bu[k];
  });
  if (!BU_ROUNDS.includes(st.rules.bu.rounds)) st.rules.bu.rounds = DEFAULT_RULES.bu.rounds;
  (Object.keys(DEFAULT_RULES.sh) as (keyof ShRules)[]).forEach((k) => {
    if (!(k in st.rules.sh)) st.rules.sh[k] = DEFAULT_RULES.sh[k];
  });
  // Alte Fenster kannten keine Sperre
  const w = st.sh?.win;
  if (w && typeof w.lock !== 'boolean') w.lock = true;
  // Gespeicherte Tische können kaputte Revanche-Felder haben
  const r = st.rematch;
  if (r && (!Array.isArray(r.can) || typeof r.game !== 'number')) st.rematch = null;
  const d = st.rematchDuel;
  if (d && (typeof d.by !== 'string' || typeof d.vs !== 'string' || typeof d.game !== 'number')) st.rematchDuel = null;
  if (st.sh && st.sh.bets && typeof st.sh.bets !== 'object') delete st.sh.bets;
  // W33: Der Abend kommt aus dem Speicher oder vom alten Gastgeber, krumm heißt weg (der Gastgeber legt neu an)
  // W37 Fall 12: Alte Stände kennen starts nicht. Mitten in der Partie zählt die laufende schon mit
  const noStarts = !!st.evening && !Number.isInteger((st.evening as { starts?: unknown }).starts);
  const ev = asEvening(st.evening);
  if (ev && noStarts && st.phase !== 'lobby' && st.phase !== 'over') ev.starts = ev.games + 1;
  if (ev) st.evening = ev;
  else delete st.evening;
  // W97: Kaputte Wertung aus dem Speicher weg, viewFor liest die Einträge
  if (st.prev && !(Array.isArray(st.prev.rk) && st.prev.rk.every(Array.isArray))) delete st.prev;
  st.players.forEach((p) => {
    if (p.rejoin !== undefined && !Number.isFinite(p.rejoin)) delete p.rejoin;
  });
}
