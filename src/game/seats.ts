/* Plätze am Tisch: beim Start mit KI auffüllen, Gäste setzen und KI-Plätze an Menschen übergeben. */
import { MIN_SEATS } from './constants';
import {
  addBot,
  addLog,
  addPlayer,
  dropVote,
  MAX_SEATS_ALL,
  pIdx,
  seated,
  seatLimit,
  stampSeat,
  uniqueName,
  nameKey,
} from './state';
import { detachEvening, joinEvening } from './evening';
import type { ActResult, GameKind, HostWhy, Phase, Player, Rng, Rules, State, View } from './types';
import { rj, type Reject } from './reject';
import { forgetRematch } from './rematch';
import { betPart } from './bets';
import { nameOk } from './names-filter';

export type SeatResult = { id: string } | { err: Reject };

/**
 * Lobby: Platzzahl in gültige Grenzen bringen und überzählige KIs abräumen. Freie Plätze bleiben in der Lobby frei,
 * mit KI gefüllt wird erst beim Start (fillForStart). Weniger Plätze als Menschen am Tisch gibt es nicht.
 */
export function syncSeats(st: State): void {
  if (st.phase !== 'lobby') return;
  const humans = st.players.filter((p) => !p.bot).length;
  // Die Einstellung gilt für beide Spiele, gekürzt wird erst beim Anwenden (seatLimit)
  st.rules.seats = Math.max(MIN_SEATS, humans, Math.min(st.rules.seats || MIN_SEATS, MAX_SEATS_ALL));
  const limit = Math.max(humans, seatLimit(st));
  while (st.players.length > limit) {
    const bi = st.players.map((p) => !!p.bot).lastIndexOf(true);
    if (bi < 0) break;
    const [b] = st.players.splice(bi, 1);
    addLog(st, { k: 'leave', p: b.id, name: b.name });
  }
}

/** Was der Start aus der Lobby macht, für start() und die Texte in der Lobby. */
export type StartPlan = {
  /** Spielen mit: Gastgeber, alle online und die KIs. Wer offline sitzt, fällt beim Start weg */
  seated: number;
  /** Davon KIs */
  bots: number;
  /** So viele KIs kommen beim Start dazu (nur mit Auffüllen) */
  add: number;
  /** So viele Leute spielen die Partie */
  n: number;
  /** So viele Plätze bleiben beim Start leer */
  empty: number;
};

type SeatsOf = { players: readonly Player[]; rules: Rules; game: GameKind; host: string };

/**
 * Wer beim Start mitspielt und wie viele KIs dazukommen. Gilt für State und View gleich. Mit Auffüllen kommen KIs bis
 * zur Platzzahl, nie mehr, als das Spiel erlaubt (seatLimit).
 */
export function startPlan(st: SeatsOf): StartPlan {
  const playing = st.players.filter((p) => seated(st, p));
  const limit = seatLimit(st);
  const add = st.rules.fill ? Math.max(0, limit - playing.length) : 0;
  const n = playing.length + add;
  return { seated: playing.length, bots: playing.filter((p) => p.bot).length, add, n, empty: Math.max(0, limit - n) };
}

/**
 * Start mit Auffüllen: Wer offline sitzt, spielt ohnehin nicht mit und räumt den Platz (wie in den Startfunktionen,
 * ohne Logeintrag), dann kommen KIs auf alle freien Plätze. Ohne Auffüllen bleibt alles, wie es ist.
 */
export function fillForStart(st: State, rng?: Rng): ActResult {
  const plan = startPlan(st);
  if (st.phase !== 'lobby' || !plan.add) return null;
  st.players = st.players.filter((p) => seated(st, p));
  for (let i = 0; i < plan.add; i++) {
    const err = addBot(st, rng);
    if (err) return err;
  }
  return null;
}

/** Zwischen zwei Partien */
export const between = (st: { phase?: Phase }): boolean => st.phase === 'lobby' || st.phase === 'over';

/** R1: Begann die laufende oder letzte Partie um Coins mit nur einem Menschen (`solo`)? Dann hat in ihr niemand gesetzt */
export const freeGame = (t: Pick<State, 'solo' | 'evening'> & Pick<View, 'eve'>): boolean =>
  t.solo != null && t.solo === (t.evening?.starts ?? t.eve?.[2]);

/**
 * W37: Platz mit Konto an einem Tisch mit Einsatz, nur mit seinem Schlüssel zu haben (auch als KI nicht übernehmbar).
 * W100: Mitten in der Partie gilt das dort für jeden KI-Platz, denn gesetzt wird vor dem Start. R1: Hat niemand gesetzt,
 * bleibt der Tisch offen, sonst verpassen sich zwei, die beide allein gegen KIs spielen (User, 30.12.2026)
 */
const keyOnly = (st: State, p: Player): boolean => !!st.rules.stake && (!!p.acc || !(between(st) || freeGame(st)));

/**
 * W100: Leute, denen an einem Tisch mit Einsatz für die nächste Partie noch etwas fehlt: da, bereit, Konto und Siegel
 * (W101, ohne bekäme jemand seinen Platz nach einem Absturz nicht zurück, das nächste hello bringt es mit)
 */
export const lacking = (st: { players: readonly Player[] }): Player[] =>
  st.players.filter((p) => !p.bot && !(p.online && p.ready && p.acc && p.sl));

/** W100: Wer sich auf einen KI-Platz setzt, sagt um Coins selbst zu, das „Bereit“ der KI gilt nicht für ihn */
function dropReady(st: State, p: Player): void {
  if (st.rules.stake && between(st)) p.ready = false;
}

/**
 * Offene Tische: Ein Name allein holt keinen Platz zurück, das Gerät (`dh`) muss passen. Unter Freunden reicht er.
 * W37, W101: Name und `dh` stehen in jeder Ansicht. An Tischen mit Einsatz holt einen Platz deshalb nur sein Schlüssel
 * zurück (helloSeat), nach einem Absturz das Siegel (hostHello). Wer nur Name und Gerät nennt, gilt als fremd.
 */
const sameDevice = (st: State, p: Player, dh: string | undefined): boolean =>
  !st.rules.open || (!!dh && p.dh === dh && !st.rules.stake);

/** Welchen KI-Platz bekommt jemand? Gleicher Name zuerst, dann Plätze, die noch im Spiel sind, sonst der letzte. */
function botSeatFor(st: State, name: string, dh?: string): Player | null {
  const bots = st.players.filter((p) => p.bot && !keyOnly(st, p));
  if (!bots.length) return null;
  const lower = name.toLowerCase();
  const same = bots.find((p) => p.name.toLowerCase() === lower && sameDevice(st, p, dh));
  if (same) return same;
  const fin = betPart(st)?.finished ?? [];
  const playing = bots.filter((p) => !p.out && !fin.includes(p.id));
  return (playing.length ? playing : bots)[(playing.length ? playing : bots).length - 1];
}

/**
 * Ein Mensch übernimmt einen KI-Platz mit allem, was dazugehört: Karten, Platz in der Reihenfolge, Leben.
 * Er heißt dann wie er selbst und startet in der Bestenliste bei null.
 */
export function takeSeat(st: State, seatId: string, name: string): void {
  const p = st.players[pIdx(st, seatId)];
  if (!p) return;
  const from = p.name;
  // W33: Am Abend behält die KI (oder wer ging) die eigene Zeile, der Mensch bekommt eine neue
  detachEvening(st, p.id, from);
  // W97: Die letzte Partie hat hier jemand anderes gespielt, ihre Wertung (mit fremden Konten) bekommt der Neue nicht
  const last = st.prev?.rk.find(([id]) => id === p.id);
  if (last) last[2] = (last[2] ?? 0) | 4;
  delete st.mo?.n[p.id];
  // Sieg, Krone und Bilanz hat die KI erspielt, die hier schon fertig war
  delete p.late;
  if (st.phase === 'play' && betPart(st)?.finished.includes(p.id)) p.late = true;
  delete p.joined;
  if (!between(st) && freeGame(st)) p.joined = true;
  // Cabo: Hat jemand an diesem Platz schon angesehen und ging dann, gibt es kein zweites Ansehen. Sonst sähe man alle vier
  const looked = !!p.left && Object.keys(st.cb?.know[p.id] ?? {}).length > 0;
  delete p.bot;
  delete p.left;
  delete p.gone;
  // Neuer Besitzer, neues Gerät: Der Gastgeber trägt dessen dh gleich nach, die App ihre Konto-Kennung (W37)
  delete p.dh;
  delete p.sl;
  delete p.acc;
  // W70: Ob der neue Besitzer fremd ist, sagt sein hello (markStranger), nicht der alte Besitzer
  delete p.stranger;
  // W38: Die Ausrüstung gehört dem alten Besitzer, der neue bringt seine eigene mit (oder keine)
  delete p.cosm;
  p.name = uniqueName(st, name, p.id);
  joinEvening(st, p);
  p.online = true;
  delete p.offSince;
  p.stats = {};
  // Neuer Mensch: Er ist ab jetzt da, für die Nachfolge zählt nicht, wie lange die KI schon saß (W27)
  stampSeat(st, p);
  // Neuer Mensch, neue Zählung (AFK)
  delete p.afk;
  delete p.away;
  p.wins = 0;
  p.shc = 0;
  p.dkc = 0;
  // Krone oder Shithead-Titel der KI gehen nicht auf den Menschen über
  Object.values(st.reigns ?? {}).forEach((rg) => {
    if (rg.win === p.id) rg.win = null;
    if (rg.lose === p.id) rg.lose = null;
  });
  // Ebenso Forderung, Duell und Tipp der KI
  forgetRematch(st, p.id);
  const bets = betPart(st)?.bets;
  if (bets) delete bets[p.id];
  // W36: Auch die Bomben im Ergebnis gehören dem, der vorher hier saß
  if (st.sh?.bombs) delete st.sh.bombs[p.id];
  // Tauschrunde und Ansehen: Wer übernimmt, entscheidet selbst und meldet sich selbst bereit. Was die KI bei Cabo
  // gesehen hat, sieht der Mensch nicht und nutzt auch der Ersatzzug nach Ablauf der Uhr nicht (viewFor mit
  // `ownKnow`), im Ansehen sieht er selbst zwei an
  if (st.phase === 'swap' || (st.phase === 'peek' && !looked)) p.ready = false;
  dropReady(st, p);
  if (st.cb) {
    delete st.cb.reveal[p.id];
    delete st.cb.know[p.id];
  }
  // In der Lobby gibt es noch keine Karten, der Verlauf sagt dann nicht „samt Karten“
  addLog(
    st,
    st.phase === 'lobby'
      ? { k: 'takeover', p: p.id, name: p.name, from, lobby: true }
      : { k: 'takeover', p: p.id, name: p.name, from },
  );
}

/**
 * W70: Fremd ist nur, wer aus der Liste offener Tische kommt (hello mit `ot`). Der Merker bleibt am Platz, auch bei
 * toBot und reclaimSeat, zählt aber nur, solange ein Mensch darauf sitzt (`strangerSits`). Party-Mitglieder und wer in
 * der Lobby kurz die Verbindung verliert und neu beitritt, sperren den Tisch nicht.
 * Grenze: Wer den Code eines offenen Tisches abtippt statt ihn aus der Liste zu wählen, zählt als Freund, das nehmen
 * wir hin.
 */
export function markStranger(st: State, p: Player): void {
  if (st.rules.open) p.stranger = true;
}

/**
 * Sperrliste: Namen klein und Schlüssel (`k-` plus Hex) in einer Liste, höchstens 30, damit der gespeicherte Tisch
 * klein bleibt.
 */
export function banKey(st: State, x: string | undefined): void {
  if (x && (st.ban ??= []).push(x) > 30) st.ban.shift();
}

/**
 * Rauswerfen (nur Lobby, nur Menschen, nie der Gastgeber): Platz weg, Name gesperrt. Den Schlüssel kennt nur der
 * Gastgeber, er sperrt ihn mit `banKey`, sobald er den Eintrag `kick` sieht.
 */
export function kickSeat(st: State, by: string, id: string): ActResult {
  if (st.phase !== 'lobby') return rj('any.lobbyOnly');
  const i = pIdx(st, id);
  const p = st.players[i];
  if (!p || p.bot || p.id === st.host) return rj('any.noSuchSeat');
  banKey(st, nameKey(p.name));
  // Die Kennung steht in jeder Ansicht. Trägt sie noch jemand am Tisch, ist sie vielleicht abgeschrieben
  if (!st.players.some((x) => x !== p && x.dh === p.dh)) banKey(st, p.dh);
  outSeat(st, by, i);
  return null;
}

/**
 * Platz weg. `slow` (W100): nicht rechtzeitig bereit, ohne Sperre, wer will, setzt sich wieder dazu. `table` (2.30): Der
 * Server lehnt den Tisch ab, niemand hier kann etwas dafür
 */
export function outSeat(st: State, by: string, i: number, slow?: true | 'table'): void {
  const [p] = st.players.splice(i, 1);
  dropVote(st, p.id);
  // Weniger Leute verletzen keine Platzgrenze, syncSeats wäre hier ohne Wirkung
  addLog(st, { k: 'kick', p: by, to: p.id, out: p.name, ...(slow && { slow }) });
}

/** Plätze, die ein neuer Gast jetzt bekäme: in der Lobby freie und KI-Plätze, in der Partie nur KI-Plätze. */
export const openSeats = (st: State): number =>
  st.phase === 'lobby'
    ? Math.max(0, seatLimit(st) - st.players.filter((p) => !p.bot).length)
    : st.players.filter((p) => p.bot && !keyOnly(st, p)).length;

/** Gesperrt an diesem Tisch? Namen vergleicht es über `nameKey`, damit „Аnna“ mit kyrillischem А nicht durchkommt. */
export const isBanned = (st: State, key: string, name: string): boolean =>
  !!st.ban?.some((x) => x === key || x === name.toLowerCase() || x === nameKey(name));

/** Hier saß in dieser Partie ein Mensch (KIs haben nie ein Konto): Die KI spielt nur, sie spottet und wirft nicht für ihn */
export const wasHuman = (p: Player): boolean => !!p.left || !!p.acc;

/** KI-Platz, den eine Person mit diesem Namen verlassen hat. */
export const isOwnLeftSeat = (p: Player, name: string): boolean =>
  !!p.bot && !!p.left && p.name.toLowerCase() === name.toLowerCase();

/** Wer gegangen war, holt sich den eigenen Platz von der KI zurück. Name und Bilanz bleiben. */
export function reclaimSeat(st: State, seatId: string): void {
  const p = st.players[pIdx(st, seatId)];
  if (!p?.bot) return;
  // W33: Die KI behält ihre Zeile, die Person bekommt ihre zurück
  detachEvening(st, p.id, p.name);
  delete p.bot;
  delete p.left;
  delete p.gone;
  joinEvening(st, p);
  p.online = true;
  delete p.offSince;
  // Wer zurückkommt, ist da, auch wenn er vor dem Gehen weg war (AFK)
  delete p.afk;
  delete p.away;
  // Die KI kann in der Tauschrunde schon bereit gewesen sein, tauschen soll die Person selbst. Beim Cabo-Ansehen
  // nicht, denn dort hätte sie ihre zwei Karten schon gesehen
  if (st.phase === 'swap') p.ready = false;
  dropReady(st, p);
  addLog(st, { k: 'back', p: p.id });
}

/**
 * Ein Mensch mit diesem Namen, der gerade offline am Tisch sitzt: Das ist die Person selbst, etwa mit neuem Tab oder
 * Browser. Der Gastgeber zählt nicht, KI-Plätze holt `reclaimSeat` zurück.
 */
function ghostSeatFor(st: State, name: string, dh?: string): Player | null {
  const lower = name.toLowerCase();
  return (
    st.players.find(
      (p) => !p.bot && !p.online && p.id !== st.host && p.name.toLowerCase() === lower && sameDevice(st, p, dh),
    ) ?? null
  );
}

/**
 * Platz für einen Gast: Sitzt jemand mit gleichem Namen gerade offline am Tisch, ist das sein Platz. Sonst in der
 * Lobby ein freier Platz, sonst ein KI-Platz. Läuft schon eine Partie, geht nur ein KI-Platz, den der Gast dann
 * mitten im Spiel übernimmt.
 */
export function seatGuest(st: State, pid: string, name: string, dh?: string): SeatResult {
  const plan = guestPlan(st, name, dh);
  switch (plan.k) {
    case 'ghost':
      plan.p.online = true;
      delete plan.p.offSince;
      return { id: plan.p.id };
    case 'add': {
      const err = addPlayer(st, pid, name);
      return err ? { err } : { id: pid };
    }
    case 'reclaim':
      reclaimSeat(st, plan.p.id);
      return { id: plan.p.id };
    case 'take':
      takeSeat(st, plan.p.id, name);
      return { id: plan.p.id };
    case 'full':
      return { err: st.phase === 'lobby' ? rj('seat.full') : rj('seat.fullPlaying') };
  }
}

/** Was `seatGuest` täte, ohne etwas zu ändern (W51: Übernahmen mitten in der Partie klopfen an). */
function guestPlan(
  st: State,
  name: string,
  dh?: string,
): { k: 'ghost' | 'reclaim' | 'take'; p: Player } | { k: 'add' | 'full' } {
  const ghost = ghostSeatFor(st, name, dh);
  if (ghost) return { k: 'ghost', p: ghost };
  if (st.phase === 'lobby' && st.players.length < seatLimit(st)) return { k: 'add' };
  const seat = botSeatFor(st, name, dh);
  if (!seat) return { k: 'full' };
  // Gleicher Name auf dem Platz, den ein Mensch verlassen hat: Das ist die Person selbst
  return { k: isOwnLeftSeat(seat, name) && sameDevice(st, seat, dh) ? 'reclaim' : 'take', p: seat };
}

/**
 * W51: Muss dieses hello anklopfen? Nur an privaten Tischen mitten in der Partie und nur, wenn es einen KI-Platz
 * übernähme. Wer seinen eigenen Platz zurückholt (Schlüssel oder gleicher Name an seinem Platz), klopft nie an.
 */
export function mustKnock(st: State, seat: HelloSeat, name: string, dh?: string): boolean {
  if (st.phase === 'lobby' || st.rules.open) return false;
  return planOf(st, seat, name, dh) === 'take';
}

/** Was dieses hello am Tisch täte, `new` löst guestPlan auf */
const planOf = (st: State, seat: HelloSeat, name: string, dh?: string) =>
  seat.k === 'new' ? guestPlan(st, name, dh).k : seat.k;

/** Gast-IDs, wie ids.ts sie erzeugt. Alles andere ist ein Platz, der dem Gast nicht (mehr) gehört. */
const GUEST_ID = /^p-[0-9a-f]{12}$/;

/** Was ein hello mit dem Platz macht. `fresh` liefert eine neue Gast-ID, `keys` und `alias` hält der Host. */
export type HelloSeat = { k: 'reject'; r: Reject } | { k: 'own' | 'reclaim' | 'take' | 'new'; pid: string };

/**
 * Die Entscheidung beim Anmelden, ohne etwas zu ändern: Nur wer den Schlüssel eines Platzes kennt, kommt auf ihn.
 * Fremde Platz-IDs mit falschem Schlüssel werden abgewiesen, KI-Plätze übernommen, Gesperrte bleiben draußen.
 */
export function helloSeat(
  st: State,
  keys: Readonly<Record<string, string>>,
  alias: Readonly<Record<string, string>>,
  pid: string,
  key: string,
  name: string,
  fresh: () => string,
  dh?: string,
): HelloSeat {
  // W88: Neu an den Tisch kommt ein Name nur durch den Filter. Wer schon einen Platz hat (Schlüssel oder gleicher
  // Name), kommt auch mit einem gesperrten Namen zurück
  const named = (s: HelloSeat): HelloSeat =>
    ['add', 'take'].includes(planOf(st, s, name, dh)) && !nameOk(name) ? { k: 'reject', r: rj('open.name') } : s;
  // Eigene Gast-ID oder ein Platz, den dieser Gast mit seinem Schlüssel schon hatte
  const ownSeat = !!key && keys[pid] === key && pIdx(st, pid) >= 0;
  // Wer auf dem eigenen Platz sitzt, ist nie gesperrt, auch wenn jemand mit gleichem Namen rausflog
  if (!ownSeat && isBanned(st, key, name)) return { k: 'reject', r: rj('seat.kicked') };
  // Eine Platz-ID, die nicht mehr diesem Gast gehört (übernommen oder weg): wie ein frischer Beitritt
  // W94: Der Gastgeber von vorhin (Platz h-…) kommt nach einer Übernahme ohne bekannten Schlüssel. Wie bei Gästen
  // reichen dann Platz-ID und Name (adoptOk), sonst säße er am offenen Tisch mit Einsatz auf einem neuen Platz
  const old = st.players[pIdx(st, pid)];
  const wasHost = !!old && !old.bot && !old.online && pid !== st.host && !keys[pid] && old.name === name;
  if (!GUEST_ID.test(pid) && !ownSeat && !wasHost) pid = fresh();
  // Umleitungen nur für IDs, die selbst kein Platz sind, sonst landet der echte Besitzer woanders
  if (alias[pid] && pIdx(st, pid) < 0) pid = alias[pid];
  const p = st.players[pIdx(st, pid)];
  // Mit dem eigenen Schlüssel ist es die Person, die gegangen war, sonst eine Übernahme
  if (p?.bot) {
    // W100: Um Coins nur, solange die Partie läuft, in der er ging (beginGame räumt `left`)
    if (keys[pid] === key && (p.left || !st.rules.stake)) return { k: 'reclaim', pid };
    // W37: Fremde bekommen einen anderen Platz (seatGuest), den mit Konto hält die KI für den Besitzer frei
    if (keyOnly(st, p)) return named({ k: 'new', pid: fresh() });
    return named({ k: isOwnLeftSeat(p, name) && sameDevice(st, p, dh) ? 'reclaim' : 'take', pid });
  }
  if (p && keys[pid] && keys[pid] !== key) return { k: 'reject', r: rj('seat.taken') };
  return named({ k: p ? 'own' : 'new', pid });
}

/**
 * W27: Wer übernimmt, wenn `without` (sonst der Gastgeber) geht: der Mensch, der am längsten da ist (kleinstes
 * `since`), nur online und nicht weg. KIs nie. Geht auch auf der letzten Ansicht eines Gasts. null heißt niemand.
 * W100: Zwischen zwei Partien um Coins gehen die Bereiten vor. Auch sendDirKey fragt hier, der Schlüssel fürs
 * Verzeichnis liegt also immer bei dem, der übernähme
 */
export function successorOf(
  st: { players: readonly Player[]; host: string; rules?: Rules; phase?: Phase },
  without: string = st.host,
): string | null {
  const late = (p: Player): boolean => !!st.rules?.stake && between(st) && !p.ready;
  let best: Player | null = null;
  for (const p of st.players) {
    if (p.id === without || p.bot || !p.online || p.away) continue;
    // Ohne since (alte Stände) zählt die Reihenfolge am Tisch, dann gewinnt der Erste
    if (!best || (late(p) === late(best) ? (p.since ?? Infinity) < (best.since ?? Infinity) : late(best))) best = p;
  }
  return best?.id ?? null;
}

/**
 * W31: Gastgeberwechsel. Alle anderen Menschen, die online waren, melden sich gerade beim neuen Gastgeber an. Bis
 * `until` gelten sie beim Start und beim Weg in die Lobby noch als da (`seated`), sonst räumte ein schneller Start
 * ihren Platz und sie kämen nur noch über einen KI-Platz mit anderer ID zurück. `seated` prüft keine Zeit, deshalb
 * fallen hier alte Merker weg: abgelaufene (bis `now`) und solche, die nicht in dieses Fenster passen (andere Uhr).
 */
export function awaitReturn(st: State, me: string, now: number, until: number): void {
  for (const p of st.players) {
    if (p.id === me || p.bot || !(p.rejoin! > now && p.rejoin! <= until)) delete p.rejoin;
    if (p.id === me || p.bot) continue;
    if (p.online && until > now) p.rejoin = until;
    p.online = false;
  }
}

/** W27: `id` wird Gastgeber. Der Verlauf sagt allen, wer übernimmt, von wem und warum. */
export function setHost(st: State, id: string, why: HostWhy): void {
  const from = st.host;
  const fn = st.players[pIdx(st, from)]?.name;
  st.host = id;
  addLog(st, fn ? { k: 'host', p: id, from, fn, why } : { k: 'host', p: id, from, why });
}

/** W27: Gastgeber von Hand weitergeben. Nur an einen Menschen, der gerade verbunden am Tisch sitzt. */
export function handHost(st: State, by: string, id: string): ActResult {
  const p = st.players[pIdx(st, id)];
  if (!p) return rj('host.unknown');
  if (p.id === by) return rj('host.self');
  if (p.bot) return rj('host.bot');
  if (!p.online) return rj('host.offline');
  setHost(st, id, 'hand');
  return null;
}
