/* Spielübergreifender Ablauf: bereit melden, neue Partie, Spieler verlässt den Tisch, zurück zur Lobby. */
import { startGame, startRound } from './schnautz';
import { awaitReturn, setHost, syncSeats } from './seats';
import { countStart, detachEvening, newEvening } from './evening';
import { abortable, abortStake } from './abort';
import { shBegin, shStart } from './shithead';
import { addLog, migrate, newState, pIdx, removePlayer, sanitizeRules, seated } from './state';
import type { ActResult, Rng, State, View } from './types';
import { isGame, unreachable } from './games';
import { dkStart } from './durak';
import { cbBegin, cbNextRound, cbStart } from './cabo';
import { countMomente, logicOf, newMomente, showOf } from './lazy-games';
import { rj } from './reject';

export function checkReady(st: State, rng?: Rng): ActResult {
  if (st.phase === 'swap') {
    const needS = st.players.filter((p) => !p.out);
    if (needS.length && needS.every((p) => p.ready)) shBegin(st);
    return null;
  }
  if (st.phase === 'peek') {
    if (st.players.every((p) => p.ready || !st.cb?.P[p.id])) cbBegin(st);
    return null;
  }
  if (st.phase !== 'end' && st.phase !== 'over') return null;
  if (!st.players.some((p) => p.ready)) return null;
  let need = st.players.filter((p) => p.online && (st.phase === 'over' || !p.out));
  // KIs warten auf die Menschen, sie halten das Spiel nie auf
  const humans = need.filter((p) => !p.bot);
  if (humans.length) need = humans;
  if (!need.some((p) => p.ready) || need.some((p) => !p.ready)) return null;
  // W100: Um Coins beginnt nur src/net/call.ts (goStake), erst muss der Server die Konten kennen
  if (st.phase === 'over') return st.rules.stake ? null : afterGame(st, rng);
  nextRound(st, rng);
  return null;
}

/** Alle sind nach der Partie bereit: gleich die nächste, in der Spielshow erst Sterne und Rad in der Lobby */
export function afterGame(st: State, rng?: Rng): ActResult {
  if (!showOf(st)) return beginGame(st, rng);
  toLobby(st, true);
  return null;
}

/** Nächste Runde in Spielen mit Runden (Schnautz, Cabo). */
export function nextRound(st: State, rng?: Rng): void {
  // W123: Das Austeilen räumt `result`, eine Runde, die an act() vorbei endete, muss vorher gezählt sein
  countMomente(st, null);
  switch (st.game) {
    case 'schnautz':
      startRound(st, rng, false);
      return;
    case 'cabo':
      cbNextRound(st, rng);
      return;
    case 'shithead':
    case 'durak':
      return;
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      logicOf(st.game)?.nextRound(st, rng);
      return;
    default:
      unreachable(st.game);
  }
}

export function beginGame(st: State, rng?: Rng, keepOffline = false): ActResult {
  const at = st.n;
  // W124: Um Coins steht die Nummer schon seit openPot fest, und wer seitdem ging, hat für diese Partie gesetzt
  const pot = st.phase === 'pot';
  if (!pot) freshSeats(st);
  const err = beginOf(st, rng, keepOffline);
  if (err) return err;
  if (!pot) countStart(st);
  st.mo = newMomente(at);
  return null;
}

/** Was an den Plätzen noch zur letzten Partie gehört */
function freshSeats(st: State): void {
  for (const p of st.players) {
    delete p.gone;
    delete p.late;
    delete p.joined;
    // W100: Wer in der letzten Partie ging, hat in dieser nicht gesetzt. Sein Platz ist ab jetzt eine gewöhnliche KI
    if (!st.rules.stake || !p.bot) continue;
    delete p.left;
    delete p.acc;
    delete p.sl;
    delete p.dh;
  }
}

function beginOf(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult {
  switch (st.game) {
    case 'shithead':
      st.dk = null;
      st.cb = null;
      return shStart(st, rng, keepOffline);
    case 'durak':
      st.cb = null;
      return dkStart(st, rng, keepOffline);
    case 'cabo':
      return cbStart(st, rng, keepOffline);
    case 'schnautz':
      st.sh = null;
      st.dk = null;
      st.cb = null;
      return startGame(st, rng, keepOffline);
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus': {
      const L = logicOf(st.game);
      if (!L) return rj('net.loading', { g: st.game });
      st.sh = null;
      st.dk = null;
      st.cb = null;
      return L.begin(st, rng, keepOffline);
    }
    default:
      return unreachable(st.game);
  }
}

/**
 * Jemand verlässt den Tisch. In der Lobby wird der Platz frei (mit Auffüllen bekommt er beim Start eine KI),
 * mitten in der Partie spielt die KI unter demselben Namen weiter.
 */
export function quitPlayer(st: State, pid: string, rng?: Rng): void {
  const i = pIdx(st, pid);
  if (i < 0) return;
  if (st.phase === 'lobby') {
    st.players[i].online = false;
    removePlayer(st, pid);
    syncSeats(st);
    return;
  }
  toBot(st, pid, rng);
}

/** Aus einem Menschen wird eine KI: Platz, Karten, Name und Bilanz bleiben, nur das KI-Zeichen kommt dazu. */
export function toBot(st: State, pid: string, rng?: Rng, pay?: true): void {
  const p = st.players[pIdx(st, pid)];
  if (!p || p.bot || pid === st.host) return;
  p.bot = true;
  // 2.30: Wer nicht gesetzt hat, gilt in der Wertung nicht als gegangen, sonst zählte der Server den Platz nicht mit
  if (!pay) p.left = p.gone = true;
  // W33: Die Zeile der Person bleibt stehen, wie sie ist, die KI auf dem Platz zählt in einer eigenen
  detachEvening(st, pid, p.name);
  // dh bleibt (2.16): Wer geht, bleibt blockiert und meldbar, und nur dasselbe Gerät holt den Platz an offenen Tischen zurück
  p.online = true;
  delete p.offSince;
  addLog(st, pay ? { k: 'tobot', p: pid, pay } : { k: 'tobot', p: pid });
  // War die Person die Letzte, auf die alle gewartet haben, geht es jetzt weiter
  if (st.phase === 'end' || st.phase === 'over' || st.phase === 'swap' || st.phase === 'peek') checkReady(st, rng);
}

/**
 * 2.30: Das Konto an diesem Platz hat für die laufende Partie nicht gesetzt (src/net/unpaid.ts), die KI spielt weiter.
 * Zurückholen kann sich den Platz niemand mehr. Das Konto bleibt stehen, bis die Partie aus ist, weil der Server es in
 * der Wertung erwartet (Ende in call.ts). Ging die Person schon vorher, ändert sich am Tisch nichts mehr
 */
export function unpaidSeat(st: State, pid: string, rng?: Rng): void {
  const p = st.players[pIdx(st, pid)];
  if (!p) return;
  delete p.left;
  delete p.sl;
  toBot(st, pid, rng, true);
}

export function toLobby(st: State, keepOffline = false): void {
  showOf(st)?.leave(st);
  st.phase = 'lobby';
  if (!keepOffline) st.players = st.players.filter((p) => seated(st, p));
  st.players.forEach((p) => {
    p.lives = st.rules.lives;
    p.out = false;
    p.ready = false;
    p.place = 0;
    delete p.outRound;
  });
  clearTable(st);
  addLog(st, { k: 'lobby' });
  syncSeats(st);
}

/** Nichts liegt mehr auf dem Tisch, von keinem Spiel */
function clearTable(st: State): void {
  Object.assign(st, {
    hands: {},
    middle: [],
    deck: [],
    discard: [],
    spare: null,
    knocker: null,
    turn: -1,
    dealer: -1,
    result: null,
    winner: null,
    round: 0,
    last: null,
    passes: 0,
    turns: 0,
    sh: null,
    dk: null,
    cb: null,
    pa: null,
    sc: null,
    ro: null,
    mm: null,
    gi: null,
    gl: null,
    ra: null,
    bu: null,
    rematch: null,
    rematchDuel: null,
  } satisfies Partial<State>);
}

/**
 * W124: Die nächste Partie um Coins bekommt ihre Nummer, alle setzen. Gegeben wird danach mit goStake (actions.ts). Im
 * Topf heißt `ready`, dass der Einsatz da ist (src/net/unpaid.ts), damit alle sehen, auf wen es wartet
 */
export function openPot(st: State): void {
  freshSeats(st);
  st.players.forEach((p) => (p.ready = false));
  // Eine geforderte Revanche gilt für diese Partie
  const { rematchDuel } = st;
  clearTable(st);
  st.rematchDuel = rematchDuel;
  countStart(st);
  st.phase = 'pot';
}

/** W94: So weit springt die Zählung der Partien, weil ein Nachfolger Nummern vergeben haben kann, die `st` nicht kennt */
const LATE_STARTS = 1000;

/**
 * W94: Gastgeber `me` kommt nach mehr als HOST_LOST_MS zurück. Saßen andere Menschen am Tisch, hat vielleicht jemand
 * übernommen, die Partie als Abbruch gewertet, weitergespielt und ist wieder gegangen. Deshalb springt die Zählung, und
 * eine Partie mit Einsatz endet ohne Wertung: Eine zweite, andere Rangliste brächte allen die Rückgabe
 */
export function lateReturn(st: State, me: string): void {
  if (!st.players.some((p) => !p.bot && p.id !== me)) return;
  const ev = (st.evening ??= newEvening());
  const m = ev.starts;
  ev.starts += LATE_STARTS;
  if (!st.rules.stake || !abortable(st)) return;
  // Mit Nummer, aber ohne Wertung: Für diese Partie kommt hier kein Ergebnis mehr (`ohne` in bridge.ts)
  addLog(st, { k: 'abort', p: me, game: st.game, m });
  toLobby(st, true);
}

/**
 * W27: Der Gastgeber ist abgestürzt, `me` übernimmt und baut aus seiner letzten Ansicht einen Lobby-Stand. Plätze und
 * ihre IDs, Namen, KIs, Bilanz, Krone, Regeln und Spiel bleiben, die Partie ist weg (die Ansicht kannte fremde Karten
 * nicht). Alle Menschen außer `me` sitzen offline, bis sie sich neu melden, auch der alte Gastgeber auf seinem Platz.
 * Wer in der Ansicht online war, behält den Platz bis `until` (W31, `awaitReturn`, Zeit `now` beim neuen Gastgeber).
 * `away`: `me` war selbst ohne Netz, eine Partie um Coins endet dann ohne Wertung (Frage 106).
 */
export function lobbyFromView(v: View, me: string, now = 0, until = now, away = false): State {
  const players = structuredClone(v.players).map((p) => ({ ...p, ready: false }));
  players.forEach((p) => delete p.offSince);
  const st: State = {
    ...newState(me, ''),
    host: v.host,
    players,
    rules: sanitizeRules(v.rules, undefined, v.game),
    game: isGame(v.game) ? v.game : 'schnautz',
    log: structuredClone(v.log),
    n: typeof v.n === 'number' ? v.n : 0,
    games: typeof v.games === 'number' ? v.games : 0,
    reigns: structuredClone(v.reigns),
    loser: v.loser ?? null,
    seq: v.seq,
    // W33: Der Abend bleibt, migrate prüft ihn
    evening: structuredClone(v.evening),
    // W97: Der Nachfolger reicht das Ergebnis der letzten Partie weiter nach, wenn er selbst in ihr saß
    ...(v.prev ? { prev: structuredClone(v.prev) } : {}),
    // R1: Für diese Partie nennt der Tisch dem Verzeichnis weiter keine Konten
    ...(v.solo != null ? { solo: v.solo } : {}),
  };
  migrate(st);
  // W37 Fall 12: Mitten in der Partie fehlt `evening` in der Ansicht. Beginn und Starts kommen aus `eve`, damit der
  // Schlüssel des Tisches bleibt und keine Nummer doppelt vergeben wird
  const [since, games = 0, starts] = Array.isArray(v.eve) ? v.eve : [];
  if (Number.isFinite(since)) {
    const ev = (st.evening ??= newEvening(since));
    ev.since = since!;
    ev.games = Math.max(ev.games, games);
    // Wie matchOf: ohne Starts (alter Gastgeber) zählt die laufende Partie als nächste
    ev.starts = Math.max(ev.starts, starts ?? games + (v.phase === 'over' ? 0 : 1));
  }
  // Nur der Nachfolger wertet die abgebrochene Partie mit Einsatz, aus seiner Ansicht, der alte Gastgeber zuletzt
  if (abortable(v) && v.rules.stake) {
    const m = st.evening?.starts ?? 0;
    addLog(st, { k: 'abort', p: v.host, game: st.game, ...(away ? { m } : abortStake(v, v.host, m)) });
  }
  awaitReturn(st, me, now, until);
  st.players.forEach((p) => (p.online = !!p.bot || p.id === me));
  toLobby(st, true);
  // W100: Wer um Coins schon bereit war, bleibt es, auch wenn sein Konto hier erst wieder ankommen muss
  if (v.rules.stake && (v.phase === 'lobby' || v.phase === 'over'))
    st.players.forEach((p) => (p.ready = !p.bot && !!v.players.find((x) => x.id === p.id)?.ready));
  setHost(st, me, 'lost');
  showOf(st)?.lost(st, v);
  return st;
}
