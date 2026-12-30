/* Einziger Einstiegspunkt für alle Spielzüge. Der Gastgeber ruft act() für eigene Züge, Gäste und KIs auf. */
import {
  CHAT_MAX,
  EMOTES_ALL,
  LOBBY_CHAT_MAX,
  OPEN_RULES_MAX,
  openSeats,
  SOUNDS_ALL,
  TOSS_ALL,
  turnDefault,
} from './constants';
import { afterGame, beginGame, checkReady, nextRound, openPot, toLobby } from './flow';
import { checkInstant, endTurn, renewMiddle, szAuto } from './schnautz';
import { shAct, shAuto, shBegin } from './shithead';
import { challenge, rematchOpen } from './rematch';
import { between, fillForStart, handHost, kickSeat, lacking, syncSeats } from './seats';
import {
  activeList,
  addBot,
  addLog,
  dropVote,
  isAcc,
  maxSeats,
  migrate,
  nextActive,
  pIdx,
  removePlayer,
  sanitizeRules,
} from './state';
import type { Action, ActResult, LogEntry, Player, Rng, State, GameKind } from './types';
import { forCoins, GAME_SINCE, isGame, openRulesReject, unreachable } from './games';
import { dkAct, dkAuto, dkWaiting } from './durak';
import { CB_CLOCK, cbAct, cbAuto, cbBegin, cbWaiting } from './cabo';
import { betPart } from './bets';
import { setHeart } from './evening';
import { abortable, abortStake } from './abort';
import { cosmOf, isPhrase, ownsCosm } from './cosmetics';
import { noteHere } from './clock';
import { phaseReject, rj } from './reject';
import { LINE_ID } from './chat-ids';
import { openGuard, strangerSits } from './open-guard';
import { countMomente, isLazy, logicOf, showLogic, showOf } from './lazy-games';
import { chatOk, cut } from './names-filter';
import { APP_VERSION, cmpVersion } from '../content/version';

const MAX_EMOTES_IN_LOG = 6;
const MAX_TOSSES_IN_LOG = 6;
const MAX_SOUNDS_IN_LOG = 4;
const HOST_ONLY = rj('any.hostOnly');
const LOBBY_ONLY = rj('any.lobbyOnly');

/** Reaktionen, Würfe und Klänge haben je einen eigenen Deckel im Verlauf und verdrängen keine Spielzüge. */
function capLog(st: State, k: LogEntry['k'], max: number): void {
  const olds = st.log.filter((x) => x.k === k);
  while (olds.length >= max) st.log.splice(st.log.indexOf(olds.shift()!), 1);
}

/** Darf dieser Platz gerade diesen Klang schicken? Ohne Uhr, die Zeitsperren liegen beim Host. */
export function soundOk(st: State, pid: string, a: Action): boolean {
  if (a?.type !== 'sound' || !SOUNDS_ALL.includes(a.s) || st.phase === 'lobby') return false;
  const me = st.players[pIdx(st, pid)];
  // Kosmetik nur aus der eigenen Ausrüstung (W38)
  return !!me && !!a.bot === !!me.bot && ownsCosm(me, 'klang', a.s);
}

/**
 * Bricht der Gastgeber eine laufende Partie ab, steht es vor „Zurück in der Lobby“ im Verlauf. Nach dem Ende
 * (`over`) ist nichts mehr abzubrechen. Tipps rechnet niemand ab, sie verfallen. Mit Einsatz trägt der Eintrag die
 * Abbruch-Wertung, der Gastgeber kennt alle Karten (W37 Fall 12)
 */
export function logAbort(st: State, pid: string): void {
  if (!abortable(st)) return;
  const bets = Object.keys(betPart(st)?.bets ?? {}).length > 0;
  addLog(st, {
    k: 'abort',
    p: pid,
    game: st.game,
    ...(bets ? { bets: true } : {}),
    ...abortStake(st, pid, st.evening?.starts ?? 0),
  });
}

/**
 * Führt eine Aktion aus. Gibt `null` zurück, wenn sie geklappt hat, sonst einen Hinweis für die Person.
 * Aktionen von Gästen kommen ungeprüft aus dem Netz, deshalb wird hier alles validiert.
 * `auto`: Die KI zieht für einen Menschen (Uhr abgelaufen oder weg), das zählt nicht als eigener Zug (AFK).
 */
/** Wie sanitizeRules den Schalter `open` liest: nur wenn er im Payload steht */
const openWant = (r: unknown, cur: boolean): boolean =>
  r && typeof r === 'object' && 'open' in r ? !!(r as { open?: unknown }).open : cur;

/** W37: Der Payload nennt einen anderen Einsatz als den geltenden (`null` heißt keiner) */
const stakeChange = (r: unknown, cur?: number): boolean =>
  !!r && typeof r === 'object' && 'stake' in r && ((r as { stake?: unknown }).stake ?? undefined) !== cur;

/** W90: „Bereit“ in der Lobby gilt nicht mehr */
export const unready = (st: State): void => st.players.forEach((p) => (p.ready = false));

export function act(st: State, pid: string, a: Action, rng?: Rng, auto = false): ActResult {
  const vor = st.n;
  const err = perform(st, pid, a, rng, auto);
  // W123: Momente zählt der Verlauf. Ein abgelehnter Zug ändert auch am Zählwerk nichts
  if (!err) countMomente(st, auto ? null : pid, vor);
  return err;
}

function perform(st: State, pid: string, a: Action, rng: Rng | undefined, auto: boolean): ActResult {
  if (!a || typeof a.type !== 'string') return rj('any.unknown');
  migrate(st);
  const pi = pIdx(st, pid);
  if (pi < 0) return rj('any.notSeated');
  const me = st.players[pi];
  const isHost = pid === st.host;

  switch (a.type) {
    case 'chat': {
      if (me.bot && !a.bot) return null;
      const lobby = st.phase === 'lobby';
      // Englisch am Tisch: Kurzsprüche reisen mit ihrem Namen, KI-Sprüche mit Kennung, jedes Gerät zeigt seine Sprache.
      // Ein Name zählt nur aus der eigenen Liste (W63), sonst bleibt es freier Text
      const ph =
        typeof a.phrase === 'string' && isPhrase(a.phrase) && ownsCosm(me, 'phrase', a.phrase) ? a.phrase : undefined;
      const line = me.bot && typeof a.line === 'string' && LINE_ID.test(a.line) ? a.line : undefined;
      // Mit Wächter schreibt der Gastgeber den Text des Kurzspruchs selbst, nie den des Gastes (Befund B1)
      const canon = ph ? openGuard()?.phrase(ph) : undefined;
      const text =
        canon ??
        cut(
          String(a.text || '')
            .replace(/\s+/g, ' ')
            .trim(),
          lobby ? LOBBY_CHAT_MAX : CHAT_MAX,
        );
      if (!text) return null;
      // Offener Tisch: Menschen nur mit Kurzsprüchen. Die Ausnahme hängt am Platz, nie am bot-Flag im Payload
      const quick = ph ? !!canon : !!openGuard()?.chat(text, me);
      if (st.rules.open && !me.bot && !quick) return rj('open.chat');
      // Freier Text geht durch den Filter, in der Lobby (W28) und in der Partie (W88)
      if (!me.bot && !canon && !chatOk(text)) return rj('chat.word');
      // Zeit beim Gastgeber (W28). CB_CLOCK ist seine Uhr (src/net/bots.ts), ohne sie (Tests, Sim) fehlt `at`
      const at = CB_CLOCK.now?.();
      addLog(st, {
        k: 'chat',
        p: pid,
        text,
        ...(me.bot ? { bot: true } : {}),
        ...(at === undefined ? {} : { at }),
        ...(ph ? { ph } : {}),
        ...(line ? { line } : {}),
      });
      return null;
    }
    case 'emote': {
      // Auch in der Lobby (W28), die Taktung liegt beim Host (gateAct)
      if (!EMOTES_ALL.includes(a.e)) return null;
      if (me.bot && !a.bot) return null;
      // Kosmetik nur aus der eigenen Ausrüstung des Platzes (W38), KIs haben keine
      if (!ownsCosm(me, 'emote', a.e)) return null;
      capLog(st, 'emote', MAX_EMOTES_IN_LOG);
      addLog(st, { k: 'emote', p: pid, e: a.e });
      return null;
    }
    case 'toss': {
      // Werfen dürfen alle mit Platz, auch wer fertig oder raus ist. Zug und Uhr bleiben unberührt.
      if (!TOSS_ALL.includes(a.item)) return null;
      if (me.bot && !a.bot) return null;
      if (!ownsCosm(me, 'wurf', a.item)) return null;
      const to = String(a.to || '');
      if (to === pid) return null;
      if (pIdx(st, to) < 0) return rj('any.noSuchSeat');
      capLog(st, 'toss', MAX_TOSSES_IN_LOG);
      addLog(st, { k: 'toss', p: pid, to, item: a.item });
      return null;
    }
    case 'sound': {
      if (!soundOk(st, pid, a)) return null;
      capLog(st, 'sound', MAX_SOUNDS_IN_LOG);
      addLog(st, a.quiet ? { k: 'sound', p: pid, s: a.s, quiet: true } : { k: 'sound', p: pid, s: a.s });
      return null;
    }
    case 'rules':
      if (!isHost) return HOST_ONLY;
      if (st.phase !== 'lobby') return LOBBY_ONLY;
      // Damit auch kein Einsatz, den gibt es nur am offenen Tisch
      if (showOf(st) && openWant(a.rules, false)) return rj('show.private');
      // W37: Der Einsatz kommt mit dem Aufmachen und bleibt, solange der Tisch offen bleibt (zu schalten räumt ihn)
      // Spiele ohne Coins lehnen einen Einsatz nicht ab, sanitizeRules streicht ihn
      if (st.rules.open && openWant(a.rules, true) && forCoins(st.game) && stakeChange(a.rules, st.rules.stake))
        return rj('stake.fixed');
      if (st.rules.open !== openWant(a.rules, st.rules.open)) {
        // Offen schalten nur mit Wächter und passenden Namen am Tisch. W66, W70: Zu geht nicht, solange ein Fremder
        // aus der Liste als Mensch am Tisch sitzt
        if (!st.rules.open && !openGuard()?.names(st)) return rj('open.names');
        if (strangerSits(st)) return rj('open.locked');
        if (!st.rules.open && st.players.filter((p) => !p.bot).length > openSeats(st.game))
          return rj('open.seats', { max: openSeats(st.game) });
      }
      {
        const next = sanitizeRules(a.rules, st.rules, st.game);
        // W62: Offene Tische nur mit Stufen und Sonderregeln nach Premium des Gastgebers, auch beim Aufmachen
        const vis = !!st.players[pIdx(st, st.host)]?.cosm?.vis;
        const bad =
          next.open && openRulesReject(next, st.game, vis ? OPEN_RULES_MAX : 0, st.rules.open ? st.rules : undefined);
        if (bad) return bad;
        if (next.stake && next.dk.cheat && st.game === 'durak') return rj('dk.cheatStake');
        // Freier Chat von vorher bleibt nicht für Fremde stehen
        if (next.open && !st.rules.open) st.log = st.log.filter((e) => e.k !== 'chat' || e.bot);
        // W90: Bereit war man für den alten Einsatz, bei Zieh Vier auch für die alten Karten
        if (next.stake !== st.rules.stake || (next.stake && next.bu.wild !== st.rules.bu.wild)) unready(st);
        // Ohne Einsatz steht an keinem Platz ein Konto, um Coins nennt es jeder neu (seatSync) und beweist es (beleg.ts)
        if (!next.stake) st.players.forEach((p) => delete p.acc);
        st.rules = next;
      }
      st.players.forEach((p) => {
        p.lives = st.rules.lives;
        // Ohne Uhr spielt keine KI für jemanden, der weg ist
        if (!st.rules.turnSecs) {
          delete p.afk;
          delete p.away;
        }
      });
      syncSeats(st);
      return null;
    case 'game': {
      if (!isHost) return HOST_ONLY;
      if (st.phase !== 'lobby') return LOBBY_ONLY;
      const game = isGame(a.game) ? a.game : 'schnautz';
      // W66: Jeder offene Tisch bleibt bei seinem Spiel, nicht nur der von einer Spiel-Seite der App
      if (st.rules.open && game !== st.game) return rj('open.game', { g: st.game });
      // Nach dem Finale geht es ohne Rad weiter
      if (showOf(st) && st.evening?.show?.at !== 'finale') return rj('show.game');
      // Ein nachgeladenes Spiel geht erst, wenn sein Stück beim Gastgeber da ist (der Rahmen lädt es vorher)
      if (isLazy(game) && !logicOf(game)) return rj('net.loading', { g: game });
      const humans = st.players.filter((p) => !p.bot).length;
      if (humans > maxSeats(game)) return rj('seat.tooMany', { max: maxSeats(game), g: game });
      setGame(st, game);
      return null;
    }
    case 'start':
      if (!isHost) return HOST_ONLY;
      if (st.phase !== 'lobby') return rj('any.running');
      return st.rules.stake ? setReady(st, me) : (showOf(st)?.start ?? startLobby)(st, rng);
    case 'show':
    case 'showset':
    case 'spin':
    case 'finale': {
      const S = showLogic();
      return S ? S.act(st, me, a, rng) : rj('net.loading', { g: st.game });
    }
    case 'addbot':
      if (!isHost) return HOST_ONLY;
      return addBot(st, rng);
    case 'rmbot': {
      if (!isHost) return HOST_ONLY;
      if (st.phase !== 'lobby') return LOBBY_ONLY;
      const bi = pIdx(st, String(a.id || ''));
      const gone = st.players[bi];
      // KIs und Menschen, die gerade offline sind. Wer online sitzt und der Gastgeber selbst bleiben
      if (!gone || gone.id === st.host || !(gone.bot || !gone.online)) return null;
      // Der Platz bleibt frei, mit Auffüllen kommt die KI erst beim Start
      removePlayer(st, gone.id);
      syncSeats(st);
      return null;
    }
    case 'kick':
      return isHost ? kickSeat(st, pid, String(a.id || '')) : HOST_ONLY;
    case 'host':
      // W27: in jeder Phase, die Partie läuft beim Nachfolger weiter (Übergabe im Netz, src/net/handover.ts)
      return isHost ? handHost(st, pid, String(a.id || '')) : HOST_ONLY;
    case 'vote':
      return vote(st, me, a.game);
    case 'heart':
      return setHeart(st, me, a.to);
    case 'cosm': {
      // W38: in jeder Phase, ohne Logeintrag und ohne als eigener Zug zu zählen (die App schickt es von selbst)
      if (me.bot) return null;
      const c = cosmOf(a.c, a.vis);
      if (c) me.cosm = c;
      else delete me.cosm;
      return null;
    }
    case 'acc': {
      // W37: Nur Menschen und nur um Coins, ohne Logeintrag. Andere sehen die Kennung ab dem Start (viewFor)
      if (me.bot) return null;
      if (a.id !== null && !isAcc(a.id)) return rj('any.unknown');
      const id = st.rules.stake ? a.id?.toLowerCase() : undefined;
      if (id === me.acc) return null;
      if (st.rules.stake) {
        // Mit Einsatz: von Start bis Ende der Partie bleibt am Platz, was beim Start dort stand, auch kein Konto
        if (st.phase !== 'lobby' && st.phase !== 'over') return rj('acc.locked');
        // Ein Konto sitzt nur an einem Platz, auch an dem, den es als KI verlassen hat
        if (id && st.players.some((p) => p.id !== me.id && p.acc === id)) return rj('acc.taken');
      }
      // W100: Bereit war man mit dem alten Konto. Kommt es nach einem Gastgeberwechsel erst wieder an, gilt es weiter
      if (st.rules.stake && me.acc) me.ready = false;
      if (id) me.acc = id;
      else delete me.acc;
      return null;
    }
    case 'tolobby':
      if (!isHost) return HOST_ONLY;
      logAbort(st, pid);
      toLobby(st);
      return null;
    case 'restart':
      if (!isHost) return HOST_ONLY;
      if (st.phase === 'lobby') return rj('any.notStarted');
      // W100: Um Coins müssen für die neue Partie erst wieder alle bereit sein, nach dem Partieende gilt, wer es schon ist
      if (st.rules.stake && st.phase === 'over') return setReady(st, me);
      logAbort(st, pid);
      if (showOf(st) && st.phase === 'over') return afterGame(st, rng);
      // Wer gerade kurz offline ist (Handy gesperrt), behält den Platz wie beim Neustart nach dem Partieende
      toLobby(st, true);
      if (showOf(st)) {
        // Geht dasselbe Spiel nicht gleich wieder los, wartet die Show in der Lobby
        showOf(st)?.start(st, rng);
        return null;
      }
      if (!st.rules.stake) return beginGame(st, rng, true);
      setReady(st, me);
      return null;
    case 'skip':
      if (!isHost) return HOST_ONLY;
      return skipOffline(st, rng);
    case 'force':
      if (!isHost) return HOST_ONLY;
      if (st.phase === 'end') nextRound(st, rng);
      else if (st.phase === 'swap') shBegin(st);
      else if (st.phase === 'peek') cbBegin(st);
      else if (st.phase === 'over') return st.rules.stake ? setReady(st, me) : afterGame(st, rng);
      return null;
    case 'ready':
      // W90: In der Lobby nur ein Zeichen für die anderen, gestartet wird weiter vom Gastgeber (checkReady tut dort nichts)
      if (st.phase !== 'end' && st.phase !== 'over' && (st.phase !== 'lobby' || me.bot)) return null;
      if (a.off) {
        if (st.rules.stake && between(st)) me.ready = false;
        return null;
      }
      {
        const err = setReady(st, me);
        if (err) return err;
      }
      // Wer selbst tippt, ist wieder da. Für Abwesende meldet src/net/bots.ts mit `auto`
      if (!auto) noteHere(st, pid);
      return checkReady(st, rng);
    case 'rematch':
      // Fordern zählt als bereit. Ein später oder unberechtigter Tipp ist einfach bereit, er scheitert nie
      if (st.phase !== 'over' || (me.bot && !a.bot)) return null;
      {
        const err = setReady(st, me);
        if (err) return err;
      }
      if (!auto) noteHere(st, pid);
      if (rematchOpen(st, pid)) challenge(st, pid);
      return checkReady(st, rng);
    case 'here':
      noteHere(st, pid);
      return null;
  }

  const err = gameMove(st, pid, pi, a, rng);
  // Ein eigener Zug zeigt, dass die Person da ist
  if (!err && !auto) noteHere(st, pid);
  return err;
}

/**
 * W100: Bereit heißt um Coins „ich setze für die nächste Partie“, das geht nur mit Konto und Siegel (ohne fehlte die
 * Person trotzdem, siehe lacking). Rundenenden zählen nicht
 */
function setReady(st: State, me: Player): ActResult {
  if (st.rules.stake && st.phase !== 'end' && !me.bot) {
    if (!me.acc) return rj('stake.noAcc');
    if (!me.sl) return rj('open.device');
  }
  me.ready = true;
  return null;
}

/** Das nächste Spiel steht fest, vom Gastgeber gewählt oder vom Rad */
export function setGame(st: State, game: GameKind): void {
  // W61: Wer die Zeit nicht verstellt hat, bekommt die Standardzeit des neuen Spiels (Pasch 30 s)
  if (st.rules.turnSecs === turnDefault(st.game)) st.rules.turnSecs = turnDefault(game);
  // W90: Bereit war man für das alte Spiel
  if (game !== st.game) unready(st);
  st.game = game;
  syncSeats(st);
}

export function startLobby(st: State, rng?: Rng, pot = false): ActResult {
  // Alte Tische (Shithead bis 2.5 mit bis zu 10 Plätzen) erst in die heutigen Grenzen bringen
  syncSeats(st);
  if (st.players.length > maxSeats(st.game)) return rj('seat.tooMany', { max: maxSeats(st.game), g: st.game });
  // Mit Auffüllen bekommen erst jetzt alle freien Plätze eine KI. Danach sind es mindestens zwei und nie mehr,
  // als das Spiel erlaubt, die Startfunktion lehnt also nichts mehr ab
  const err = fillForStart(st, rng) ?? (pot ? null : beginGame(st, rng));
  // Abgestimmt ist, die Stimmen gelten nur bis zum Start (W28)
  if (!err) delete st.votes;
  return err;
}

/**
 * W100: Um Coins beginnt eine Partie nur hier, aus der Lobby oder nach der letzten. Jeder Knopf zum Starten macht dort
 * nur den Gastgeber bereit. Ruft src/net/call.ts auf, sobald niemand mehr fehlt und der Server die Konten kennt.
 */
export function goStake(st: State, rng?: Rng): ActResult {
  if (st.phase !== 'lobby' && st.phase !== 'over' && st.phase !== 'pot') return rj('any.running');
  if (st.phase !== 'pot' && lacking(st).length) return rj('stake.wait');
  // W124: Nach dem Zahlen gilt das nicht mehr, auch wenn alle anderen inzwischen gegangen sind
  const paid = st.phase === 'pot';
  if (paid) unready(st);
  const err = st.phase === 'lobby' ? startLobby(st, rng) : beginGame(st, rng);
  if (!err && !paid && st.players.filter((p) => !p.bot).length === 1) st.solo = st.evening?.starts;
  return err;
}

/**
 * W124: Erst zahlen, dann geben. Die Nummer der Partie steht fest und die Apps setzen, Karten und Würfel gibt es noch
 * nicht. Sonst könnte eine veränderte App ihre Hand ansehen und nur bei guten Karten zahlen. Danach gibt goStake
 */
export function potStake(st: State, rng?: Rng): ActResult {
  if (!between(st)) return rj('any.running');
  if (lacking(st).length) return rj('stake.wait');
  // Nachgeladene Spiele: Ohne Stück ließe sich später nichts geben
  if (isLazy(st.game) && !logicOf(st.game)) return rj('net.loading', { g: st.game });
  const err = st.phase === 'lobby' ? startLobby(st, rng, true) : null;
  if (!err) openPot(st);
  return err;
}

/**
 * W28: Stimme fürs nächste Spiel. Nur in der Lobby, nur Menschen, nur Spiele, die es in dieser Version gibt, eine
 * Stimme je Platz. Wählen tut weiter der Gastgeber, die Stimmen zeigen nur, was die Leute wollen.
 */
function vote(st: State, me: Player, game: unknown): ActResult {
  // W41: auch während der Partie, für die nächste. Der Start einer Partie leert die Stimmen
  if (me.bot) return null;
  if (st.rules.open) return rj('vote.fixed', { g: st.game });
  if (game === null) {
    dropVote(st, me.id);
    return null;
  }
  if (!isGame(game) || cmpVersion(GAME_SINCE[game], APP_VERSION) > 0) return rj('any.unknown');
  (st.votes ??= {})[me.id] = game;
  return null;
}

function gameMove(st: State, pid: string, pi: number, a: Action, rng?: Rng): ActResult {
  // W124: Solange die Einsätze in den Topf gehen, liegt noch kein Spiel auf dem Tisch
  if (st.phase === 'pot') return rj('stake.pot');
  switch (st.game) {
    case 'shithead':
      return a.type.startsWith('sh') ? shAct(st, pid, pi, a, rng) : rj('any.unknown');
    case 'durak':
      return a.type.startsWith('dk') || a.type === 'shbet' ? dkAct(st, pid, pi, a, rng) : rj('any.unknown');
    case 'cabo':
      return a.type.startsWith('cb') ? cbAct(st, pid, pi, a, rng) : rj('any.unknown');
    case 'schnautz':
      return schnautzMove(st, pid, pi, a, rng);
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus': {
      // Nicht mit ??: Ein gelungener Zug liefert null
      const L = logicOf(st.game);
      return L ? L.move(st, pid, pi, a, rng) : rj('net.loading', { g: st.game });
    }
    default:
      return unreachable(st.game);
  }
}

/** Einfacher Ersatzzug, wenn ein Zug der KI abgelehnt wurde. Das Spiel darf nie hängen. */
export function fallbackMove(st: State, pid: string, rng?: Rng): void {
  plainMove(st, pid, rng);
  countMomente(st, null);
}

function plainMove(st: State, pid: string, rng?: Rng): void {
  switch (st.game) {
    case 'shithead':
      if (st.phase === 'swap') act(st, pid, { type: 'shready' }, rng, true);
      else shAuto(st, pid, rng);
      return;
    case 'durak':
      dkAuto(st, pid, rng);
      return;
    case 'cabo':
      cbAuto(st, pid, rng);
      return;
    case 'schnautz':
      act(st, pid, szAuto(st, pid), rng, true);
      return;
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      logicOf(st.game)?.auto(st, pid, rng);
      return;
    default:
      unreachable(st.game);
  }
}

/**
 * Der Gastgeber spielt einen einfachen Zug für jemanden, der gerade offline ist. Nur ohne Zugzeit, mit ihr zieht die KI
 * (skipTurn in src/net/clock.ts), sonst bekäme jemand durch einen Tipp einen schlechteren Zug als nach Ablauf der Uhr
 */
function skipOffline(st: State, rng?: Rng): ActResult {
  switch (st.game) {
    case 'shithead': {
      if (st.phase !== 'play' || st.sh?.win?.lock) return null;
      const who = st.players[st.turn];
      if (!who) return null;
      if (who.online) return rj('any.allHere', { p: who.id });
      return shAuto(st, who.id, rng);
    }
    case 'cabo': {
      const ids = cbWaiting(st);
      const who = st.players.find((p) => ids.includes(p.id) && !p.online && !p.bot);
      if (!who) return ids.length ? rj('any.allHere') : null;
      // Ein Tipp spielt den ganzen Zug: ziehen, ablegen oder tauschen, eine Fähigkeit auslassen
      const t0 = st.cb?.t;
      const phase = st.phase;
      let err: ActResult = null;
      for (let i = 0; i < 4 && !err; i++) {
        err = cbAuto(st, who.id, rng);
        if (st.phase !== phase || st.cb?.t !== t0 || phase !== 'play') break;
      }
      return err;
    }
    case 'durak': {
      // Wer gerade aufhält und offline ist, bekommt einen einfachen Zug
      const ids = dkWaiting(st);
      const who = st.players.find((p) => ids.includes(p.id) && !p.online && !p.bot);
      if (!who) return ids.length ? rj('any.allHere') : null;
      return dkAuto(st, who.id, rng);
    }
    case 'schnautz': {
      const who = st.phase === 'choose' ? st.players[st.dealer] : st.phase === 'play' ? st.players[st.turn] : null;
      if (!who) return null;
      if (who.online) return rj('any.allHere', { p: who.id });
      return act(st, who.id, szAuto(st, who.id), rng, true);
    }
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus': {
      const L = logicOf(st.game);
      const ids = L?.waiting(st) ?? [];
      const who = st.players.find((p) => ids.includes(p.id) && !p.online && !p.bot);
      if (!L || !who) return ids.length ? rj('any.allHere') : null;
      return L.auto(st, who.id, rng);
    }
    default:
      return unreachable(st.game);
  }
}

function schnautzMove(st: State, pid: string, pi: number, a: Action, rng?: Rng): ActResult {
  switch (a.type) {
    case 'keep':
    case 'take': {
      // In play sind die Karten schon verteilt, sonst sagt die Phase den Grund
      if (st.phase !== 'choose') return phaseReject(st) ?? rj('sz.chosen');
      if (pi !== st.dealer) return rj('sz.dealerOnly', { p: st.players[st.dealer]?.id ?? '' });
      const oldHand = st.hands[pid].slice();
      const spare = st.spare ?? [];
      if (a.type === 'keep') {
        st.middle = spare;
      } else {
        st.middle = st.hands[pid];
        st.hands[pid] = spare;
      }
      st.spare = null;
      st.phase = 'play';
      st.turn = nextActive(st, st.dealer);
      addLog(st, { k: a.type, p: pid });
      st.last = { k: a.type, p: pid, n: st.n, give: a.type === 'take' ? oldHand : null };
      checkInstant(st);
      return null;
    }
    case 'swap':
    case 'swapAll':
    case 'pass':
    case 'knock':
      break;
    default:
      return rj('any.unknown');
  }
  if (st.phase !== 'play') return phaseReject(st) ?? rj('any.unknown');
  if (pi !== st.turn) {
    const now = st.players[st.turn]?.id;
    return now ? rj('any.notYourTurn', { p: now }) : rj('any.notYourTurn');
  }
  const hand = st.hands[pid];
  switch (a.type) {
    case 'swap': {
      const h = a.h | 0;
      const m = a.m | 0;
      if (h < 0 || h > 2 || m < 0 || m > 2) return rj('any.cardGone');
      const take = st.middle[m];
      const give = hand[h];
      hand[h] = take;
      st.middle[m] = give;
      st.passes = 0;
      addLog(st, { k: 'swap', p: pid, take, give });
      st.last = { k: 'swap', p: pid, h, m, n: st.n, take, give };
      return endTurn(st, pid);
    }
    case 'swapAll': {
      const old = hand.slice();
      const took = st.middle.slice();
      st.hands[pid] = st.middle;
      st.middle = old;
      st.passes = 0;
      addLog(st, { k: 'swapAll', p: pid });
      st.last = { k: 'swapAll', p: pid, n: st.n, take: took, give: old };
      return endTurn(st, pid);
    }
    case 'pass':
      if (st.rules.noPass) return rj('sz.noPass');
      st.passes++;
      addLog(st, { k: 'pass', p: pid });
      st.last = { k: 'pass', p: pid, n: st.n };
      if (!st.knocker && st.passes >= activeList(st).length) renewMiddle(st, rng);
      return endTurn(st, pid);
    case 'knock':
      if (st.knocker) return rj('sz.knocked', { p: st.knocker });
      if (!st.rules.knockFirst && st.turns < activeList(st).length) {
        return rj('sz.knockEarly');
      }
      st.knocker = pid;
      st.afterKnock = activeList(st).length - 1;
      st.passes = 0;
      addLog(st, { k: 'knock', p: pid });
      st.last = { k: 'knock', p: pid, n: st.n };
      st.turns++;
      st.turn = nextActive(st, st.turn);
      return null;
  }
  return rj('any.unknown');
}
