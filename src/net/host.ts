/*
 * Gastgeber: hält den vollständigen Spielzustand, rechnet alle Züge und schickt jedem Gast
 * seine gefilterte Ansicht. Der Zustand wird lokal gespeichert, damit man nach dem Neuladen
 * weitermachen kann.
 */
import type { DataConnection, Peer } from 'peerjs';
import { loadPeer, peerLib } from './peerlib';
import { hostAutoNext, nextFor, stopAutoNext } from './autonext';
import { clockFor, hostClock, noteMemo, resetClock } from './clock';
import { abortable } from '../game/abort';
import { act, soundOk, unready } from '../game/actions';
import { DK_LOOK_MS, EMOTE_HOST_WINDOW_MS, REMATCH_ANN_MS, shWinMs, TOSS_HOST_WINDOW_MS } from '../game/constants';
import { CB_CLOCK } from '../game/cabo';
import { checkReady, lateReturn, quitPlayer } from '../game/flow';
import {
  awaitReturn,
  banKey,
  between,
  helloSeat,
  mustKnock,
  reclaimSeat,
  seatGuest,
  setHost,
  syncSeats,
  markStranger,
  takeSeat,
} from '../game/seats';
import { newEvening } from '../game/evening';
import { cosmeticOnly, migrate, newState, pIdx, removePlayer, uniqueName } from '../game/state';
import type { Action, GameKind, LogEntry, State, View } from '../game/types';
import { fitView, viewFor } from '../game/view';
import { App, drawFail, watch } from '../ui/app';
import { applyView } from '../ui/apply';
import { num, type Timer } from '../ui/dom';
import { resetTableUI } from '../ui/reset';
import { seqMsOf } from '../ui/shithead/sequence';
import { setNet, setWait, showScreen } from '../ui/screens';
import { renderResume, showStartError } from '../ui/start';
import { beat, LS, seenAt } from '../ui/storage';
import { noteGuestVersion, showBackHint } from '../ui/update';
import { APP_VERSION, cmpVersion } from '../content/version';
import { hostLostMs } from './guest';
import { cleanName, genCode, genId, PREFIX, peerOptions } from './ids';
import {
  asMessage,
  asSavedGuest,
  asSavedHost,
  type GuestMessage,
  type HostMessage,
  type SavedHost,
  rejectAct,
  wireReject,
} from './protocol';
import { ctxOfState, rejectLog } from '../content/texts';
import { NET_TEXT } from '../content/texts/ui-core';
import { type Reject, rj } from '../game/reject';
import { allowAct, allowBurst, newRateBook, rateSound } from './rate';
import { animFloor, botNet, FAST, fastOn } from './pace';
import { SEAL_RE } from './sanitize-view';
import { keepSignal, safeClose, safeDestroy } from './signal';
import { dlog } from '../ui/devlog';
import {
  browserBus,
  browserLocks,
  claimVerdict,
  dedupe,
  holdsHostLock,
  newClaim,
  onHostLockLost,
  releaseHostLock,
  TAB,
  type Claim,
} from './tablock';
import { isApp } from '../ui/native';
import { noLive } from './nolive';
import { openGuard } from '../game/open-guard';
import { loadGuard } from '../ui/open';
import { gameMissing, loadGame } from '../ui/game-ui';

// Karenz beim Cabo-Schnappen: Nur der Gastgeber rechnet Züge, er bringt die Uhr mit (src/game/cabo.ts)
CB_CLOCK.now = () => Date.now();

const HEARTBEAT_MS = 5000;
const GUEST_TIMEOUT_MS = 16000;
const LOBBY_DROP_MS = 75000;
/** P17: Zwischen zwei Spielen einer Show behält so lange den Platz, wer gerade weg ist */
const SHOW_DROP_MS = 600_000;
const RESUME_WINDOW_MS = 8000;
/** W31: So lange gilt nach einem Gastgeberwechsel als da, wer vorher online war (Suche des Gasts, RETRY_MS in guest.ts) */
export const REJOIN_MS = 20_000;

/** Was der Gastgeber pro Verbindung wissen muss. */
interface ConnInfo {
  pid?: string;
  seen: number;
  chat: number;
  /** Absichtlich geschlossen (ersetzt oder verabschiedet), kein Verbindungsabbruch. */
  replaced: boolean;
  /** Version des Gastes aus hello */
  v?: string;
  /** Einmalwert dieser Verbindung für den Schlüsselnachweis */
  nonce?: string;
  /** W101: Siegel, das dieses Gerät mit seinem hello bewiesen hat (src/net/siegel.ts) */
  sl?: string;
  /** W51: klopft gerade an (src/net/knock.ts), die Frist von HELLO_WAIT_MS gilt dann nicht */
  knock?: boolean;
  /** 2.30: eigener Schlüssel dieses Gasts fürs Verzeichnis (src/net/directory.ts) */
  dirkey?: string;
}

export const H = {
  st: null as State | null,
  peer: null as Peer | null,
  conns: new Map<string, DataConnection>(),
  info: new WeakMap<DataConnection, ConnInfo>(),
  /** Neue Spieler-ID eines Gastes, der einen verwaisten Platz übernommen hat. */
  alias: Object.create(null) as Record<string, string>,
  /** Geheimer Schlüssel pro Platz, damit niemand einen fremden Platz kapert. */
  keys: Object.create(null) as Record<string, string>,
  retries: 0,
  hb: null as ReturnType<typeof setInterval> | null,
  winT: null as Timer | null,
  winId: null as number | null,
  /** Stand des Verlaufs beim letzten Versand. */
  commitN: 0,
  /** Stand des Verlaufs fürs Spiel-Log (src/net/stats.ts). Nach dem Fortsetzen der aktuelle, sonst käme alles noch einmal */
  statN: 0,
  /** Zeitsperren für Würfe und Klänge, nur im Speicher */
  rate: newRateBook(),
  /**
   * Der Peer war schon einmal offen. Vorher wird nichts gespeichert, keine KI zieht und keine Uhr läuft, damit ein
   * zweiter Tab, der noch auf den Tischcode wartet, keine eigene Kopie weiterspielt (Wartebildschirm).
   */
  live: false,
  /** Cabo (2.10): Bis dahin warten KI und Uhr nach dem Ansehen eines Menschen (Merkpause, src/net/clock.ts) */
  memoUntil: 0,
  /** Cabo (2.10): Bis dahin läuft die Zählshow, die KI meldet sich erst danach bereit (src/net/autonext.ts) */
  showUntil: 0,
  /** Offene Tische (2.16): Der Eintrag im Verzeichnis war zuletzt offen, beim Zumachen muss er raus (directory.ts) */
  dirOn: false,
  /** Start nach Countdown (W16, src/net/autostart.ts): Zeitpunkt des Starts, 0 ohne Countdown */
  goAt: 0,
  /** W100: Uhr am Tisch mit Einsatz (src/net/call.ts): Ende je Platz, der fehlt */
  call: null as Record<string, number> | null,
  /** W100: bis wann jemand Neues hereinkommt, solange diese Uhr läuft: per Code, aus der Liste */
  lastIn: null as [number, number] | null,
  /** W100: Plätze, deren Gerät ein Konto hat (hello `ac`), auch ohne Einsatz, damit die Lobby es vorher weiß */
  coins: new Set<string>(),
  /** W27: Als Nachfolger übernommen, noch nicht offen. Wer vorher Gast war, kommt so wieder an seinen Platz */
  took: null as { pid: string; key: string; name: string } | null,
  /** W27: Verlassen mit Nachfolger läuft (hostLeaving), ab da speichert dieser Tab den Tisch nicht mehr */
  leaving: false,
  /** 2.30: Der Tisch wartet auf den Server (call.ts), geht als `hold` in die Ansichten */
  hold: null as View['hold'] | null,
  /** 2.30: Tisch übernommen oder fortgesetzt, um Coins sind die Konten dieser Plätze noch ungeprüft (call.ts) */
  recheck: new Set<string>(),
  /** W51: Jemand klopft gerade an (src/net/knock.ts hält die Anfrage) */
  knock: false,
  /** Spielshow (src/net/show.ts, trägt sich beim Laden ein): Ende der laufenden Frist, 0 ohne */
  show: 0,
  showSync: null as ((st: State) => void) | null,
  /** Mau-Mau (src/net/mau.ts, trägt sich mit dem Spiel ein): Fristen zum Rufen, vor jedem Versand */
  mauSync: null as ((st: State) => void) | null,
  /** Bunt: dasselbe für seinen Ruf, trägt sich mit dem Spiel ein */
  buSync: null as ((st: State) => void) | null,
  /** Rausschmiss: die drei Sekunden bis zum einzigen Zug (src/net/raus.ts, ebenso), nach noteMemo */
  raSync: null as ((st: State) => void) | null,
  /** Gibt es gerade nur einen Zug? Dann überlegt die KI kürzer */
  raOnly: null as ((st: State) => boolean) | null,
  /** Klingelstreich (src/net/glocke.ts, ebenso): vor jedem Versand, Meldung eines Geräts und ob ein Rennen läuft */
  gl: null as { sync(st: State): void; msg(id: string, m: object): void; hot(): boolean; shut(): boolean } | null,
};

function info(conn: DataConnection): ConnInfo {
  let i = H.info.get(conn);
  if (!i) {
    i = { seen: 0, chat: 0, replaced: false };
    H.info.set(conn, i);
  }
  return i;
}

/** Gegen die KI: Spiel, das nach dem Öffnen des Tisches gewählt wird, freie Plätze füllt die KI. */
let vsBots: GameKind | null = null;
/** Der Tisch wurde über „Gegen die KI spielen“ aufgemacht und die Lobby hat das noch nicht abgeholt. */
let vsBotsOpened = false;

/**
 * Für die Lobby: Kam dieser Tisch über „Gegen die KI spielen“? Liefert genau einmal true, beim ersten Abfragen
 * nach dem Aufbau, danach false. Die Lobby zeigt dann gleich „Spiel und Regeln“.
 */
export function openedVsBots(): boolean {
  const was = vsBotsOpened;
  vsBotsOpened = false;
  return was;
}

function resetHost(): void {
  serverSeen();
  vsBots = null;
  vsBotsOpened = false;
  H.conns = new Map();
  H.alias = Object.create(null);
  H.keys = Object.create(null);
  H.retries = 0;
  H.commitN = 0;
  H.statN = H.st?.n ?? 0;
  H.rate = newRateBook();
  H.live = false;
  H.dirOn = false;
  H.goAt = 0;
  H.call = null;
  H.hold = null;
  H.coins = new Set();
  H.took = null;
  H.leaving = false;
  App.view = null;
  App.seenN = 0;
}

export function hostNew(name: string): void {
  App.role = 'host';
  App.name = name;
  App.me = genId('h');
  App.code = genCode();
  H.st = newState(App.me, name);
  // W33: Der Abend beginnt mit dem Aufmachen
  H.st.evening = newEvening(Date.now());
  // Neue Tische füllen freie Plätze beim Start mit KI. Die Spiellogik selbst bleibt bei fill: false (Tests, Sim)
  H.st.rules.fill = true;
  resetHost();
  resetTableUI();
  hostOpen(false);
}

/** Neuer Tisch gegen die KI. Spiel und KI-Plätze kommen, sobald der Tisch offen ist (siehe hostOpen). */
export function hostNewVsBots(name: string, game: GameKind): void {
  hostNew(name);
  vsBots = game;
}

/**
 * Zuletzt gespieltes Spiel wählen und drei KI-Plätze füllen, mit denselben Aktionen wie in der Lobby. Die KIs
 * sitzen gleich sichtbar am Tisch, das Auffüllen beim Start würde sie erst später setzen. Gestartet wird nicht: Der
 * Host landet in der Lobby und kann Regeln und Plätze noch ändern.
 */
function startVsBots(st: State, game: GameKind): void {
  vsBots = null;
  if (st.phase !== 'lobby') return;
  const steps: Action[] = [
    { type: 'game', game },
    { type: 'rules', rules: { fill: true, seats: 4 } },
    { type: 'addbot' },
    { type: 'addbot' },
    { type: 'addbot' },
  ];
  for (const a of steps) {
    const e = act(st, App.me, a);
    if (e) {
      dlog('game', `Gegen die KI: ${a.type} abgelehnt, ${rejectLog(e, ctxOfState(st, App.me))}`);
      return;
    }
  }
  vsBotsOpened = true;
}

/** W94: Zuletzt am fortgesetzten Tisch, 0 beim Rollenwechsel. Geprüft erst, wenn der Code wieder diesem Tab gehört (hostOpen) */
let awayFrom = 0;

/** `keep`: Rollenwechsel am Tisch (W27, src/net/handover.ts), die Ansicht bleibt stehen statt „Wird aufgebaut…“ */
export function hostResume(saved: SavedHost, keep = false): void {
  App.role = 'host';
  App.me = saved.me;
  App.name = saved.name;
  App.code = saved.code;
  const st = saved.st;
  H.st = st;
  const [view, seen] = [App.view, App.seenN];
  resetHost();
  if (keep) [App.view, App.seenN] = [view, seen];
  H.recheck = new Set(st.players.flatMap((p) => (p.id === saved.me ? [] : [p.id])));
  awayFrom = keep ? 0 : seenAt(saved.code, saved.ts);
  Object.entries(saved.keys ?? {}).forEach(([k, v]) => {
    H.keys[k] = String(v);
  });
  // W31: Wer online war, meldet sich gleich neu an und behält bis dahin den Platz, auch bei einem schnellen Start
  const now = Date.now();
  awaitReturn(st, App.me, now, now + REJOIN_MS);
  // Nach einer Übergabe steht der Wasserstand der KI noch beim letzten Mal als Gastgeber, sonst redet sie über alles seither
  if (keep) botNet.on?.resetBots();
  else resetTableUI();
  migrate(st);
  // Tische bis 2.40 können noch Namen mit Emojis haben
  for (const p of st.players) p.name = uniqueName(st, cleanName(p.name) || NET_TEXT.guestName, p.id);
  // Klingelstreich um mehr als 100 (Tische bis 2.40) nimmt das Verzeichnis nicht mehr an, der Tisch hinge sonst fest.
  // Nur in der Lobby: In der Partie und danach gilt der Einsatz, den alle zugesagt haben, sonst zahlt die App nicht aus
  if (!keep && st.phase === 'lobby' && st.game === 'glocke' && (st.rules.stake ?? 100) !== 100) {
    st.rules.stake = 100;
    unready(st);
  }
  // Alte Stände kennen keinen Abend: er beginnt jetzt
  st.evening ??= newEvening(now);
  // Offener Tisch: Wächter laden, bevor die Gäste zurückkommen (hostMsg wartet sonst auf ihn)
  if (st.rules.open) void loadGuard();
  // Gespeichert, gezeichnet und gezogen wird erst, wenn der Tischcode wirklich diesem Tab gehört (open in hostOpen)
  // Läuft ein nachgeladenes Spiel oder eine Show, erst ihr Stück holen, damit KI und Uhr nicht ins Leere ziehen
  if (gameMissing(st.game) || (st.evening.show && !H.showSync)) {
    // Wartebildschirm schon jetzt, sonst blitzt beim Neuladen die Startseite auf, bis das Stück da ist
    hostWait(true);
    // Am Stand erkannt, nicht am Code: Nach „Abbrechen“ und noch einmal „Fortsetzen“ ist der Code derselbe
    const go = () => {
      if (App.role === 'host' && H.st === st) hostOpen(true);
    };
    // Ohne ihr Stück geht die Party „Ohne Ende“ weiter
    const show = st.evening.show && import('./show').catch(() => delete st.evening?.show);
    void Promise.allSettled([loadGame(st.game), show]).then(go);
    return;
  }
  hostOpen(true);
}

function hostSave(): void {
  if (!H.st || !H.live || H.leaving) return;
  const saved: SavedHost = {
    code: App.code,
    me: App.me,
    name: App.name,
    st: H.st,
    keys: H.keys,
    ts: Date.now(),
    tab: TAB,
  };
  LS.set('host', saved);
}

/** H3: So lange ohne Antwort vom Vermittlungsserver, dann sagt die Warteseite, woran es liegt (die App liest `net`) */
const NO_SERVER_MS = 8000;
let serverTo: ReturnType<typeof setTimeout> | null = null;
let noServer = false;

/** Der Vermittlungsserver hat geantwortet oder ein neuer Aufbau beginnt */
function serverSeen(): void {
  if (serverTo) clearTimeout(serverTo);
  serverTo = null;
  noServer = false;
}

function hostWait(resume: boolean): void {
  if (App.view) return;
  showScreen('wait');
  if (noServer) setWait(NET_TEXT.noServer, NET_TEXT.noServerSub);
  else setWait(resume ? NET_TEXT.rebuild : NET_TEXT.build);
  serverTo ??= setTimeout(() => {
    if (App.role !== 'host' || H.live || App.view) return;
    noServer = true;
    setNet('reconnecting');
    setWait(NET_TEXT.noServer, NET_TEXT.noServerSub);
  }, NO_SERVER_MS);
}

function hostOpen(resume: boolean): void {
  setNet(noServer ? 'reconnecting' : 'connecting');
  hostWait(resume);
  if (H.peer) {
    const old = H.peer;
    H.peer = null;
    safeDestroy(old);
  }
  const P = peerLib();
  if (!P) {
    // PeerJS lädt nach (src/net/peerlib.ts). Danach weiter, solange dieser Tab noch denselben Tisch aufbaut
    const code = App.code;
    const again = () => {
      if (App.role === 'host' && App.code === code && !H.peer) hostOpen(resume);
    };
    void loadPeer().then(again, () => setTimeout(again, 3000));
    return;
  }
  const peer = new P.Peer(PREFIX + App.code, peerOptions());
  H.peer = peer;
  const cur = () => H.peer === peer;
  let opened = false;
  peer.on('open', () => {
    if (!cur()) return;
    opened = true;
    serverSeen();
    H.retries = 0;
    // W27: Als Nachfolger offen, der Gastplatz an diesem Tisch ist vorbei
    if (H.took && asSavedGuest(LS.get<unknown>('guest', null))?.code === App.code) LS.del('guest');
    H.took = null;
    setNet('online');
    const first = !H.live;
    H.live = true;
    if (first && resume && awayFrom && H.st && Date.now() - awayFrom > hostLostMs(location.search))
      lateReturn(H.st, App.me);
    // War der Code lange belegt, konnte bis jetzt niemand zurückkommen: Die Suchfrist zählt ab dem Öffnen
    if (first && resume) H.st?.players.forEach((p) => p.rejoin && (p.rejoin = Date.now() + REJOIN_MS));
    // Die Gäste brauchen einen Moment zum Neuverbinden, bevor die 4er-Sperre endet
    if (first && resume && H.st?.sh?.win?.lock) H.st.sh.win.until = Date.now() + RESUME_WINDOW_MS;
    if (vsBots && H.st) startVsBots(H.st, vsBots);
    if (first && !resume) logStats(true);
    // W27: Verlassen und Weitergeben sollen nicht erst aufs Nachladen warten (events.ts ruft hostLeave per import())
    if (first) void import('./handover').catch(() => 0);
    // W34: Auch der Gastgeber trägt an jedem Tisch seine Gerätekennung, damit man ihn aus dem Chat blockieren kann
    // W101: Mit Siegel bekommt er seinen Platz zurück, wenn nach einem Absturz jemand anderes übernommen hat
    if (first)
      void Promise.all([
        import('./device').then((m) => m.deviceHash()),
        // Lädt es nicht, bleibt wenigstens die Kennung
        import('./siegel').then((m) => m.ownSeal()).catch(() => ''),
      ]).then(ownSeat, () => 0);
    hostCommit();
    if (first && resume) showBackHint();
  });
  peer.on('connection', (conn) => {
    if (cur()) hostAttach(conn);
  });
  peer.on('disconnected', () => {
    if (!cur() || peer.destroyed) return;
    dlog('net', 'Signalserver getrennt, verbinde neu');
    setNet('reconnecting');
    keepSignal(peer, cur);
  });
  peer.on('error', (err) => {
    if (!cur()) return;
    const t = err?.type;
    dlog('net', `Peer-Fehler ${t ?? String(err)}`);
    if (t === 'unavailable-id') {
      serverSeen();
      // Code belegt: neuer Tisch bekommt einfach einen neuen Code
      if (!resume && !opened && H.st?.phase === 'lobby' && H.st.players.length === 1) {
        App.code = genCode();
        hostOpen(false);
        return;
      }
      // W27: Sitzen andere Menschen am Tisch, kann nach einem Absturz ein Nachfolger den Code haben. Antwortet dort
      // jemand, geht es als Gast an den eigenen Platz, statt zwei Minuten zu kämpfen (src/net/handover.ts)
      if (H.st?.players.some((p) => !p.bot && p.id !== App.me))
        void import('./handover').then(
          (m) => m.checkRival(),
          () => 0,
        );
      if (H.retries++ < 40) {
        setNet('reconnecting');
        setWait(NET_TEXT.rebuild, NET_TEXT.rebuildSub);
        setTimeout(() => {
          if (cur()) hostOpen(true);
        }, 3000);
        return;
      }
      // Wer als Nachfolger übernehmen wollte, bleibt Gast am Tisch
      if (H.took)
        void import('./handover').then(
          (m) => m.hostToGuest(),
          () => 0,
        );
      else hostFail(NET_TEXT.codeBusy);
      return;
    }
    if (t === 'browser-incompatible') {
      hostFail(NET_TEXT.noWebrtc);
      return;
    }
    // webrtc betrifft nur eine einzelne Verbindung (kaputtes Angebot eines Gasts), der Tisch bleibt erreichbar
    if (t === 'peer-unavailable' || t === 'webrtc') return;
    setNet('reconnecting');
    // PeerJS meldet den Fehler, bevor es den Peer zerstört (etwa „zu viele Verbindungen“), deshalb erst später nachsehen
    setTimeout(() => {
      if (cur() && peer.destroyed) hostOpen(true);
    }, 3000);
    if (peer.disconnected && !peer.destroyed) keepSignal(peer, cur);
  });
  H.hb ??= setInterval(hostHeartbeat, HEARTBEAT_MS);
}

function hostFail(msg: string, destroyDelay = 0): void {
  vsBots = null;
  vsBotsOpened = false;
  H.live = false;
  resetTableUI();
  const p = H.peer;
  H.peer = null;
  safeDestroy(p, destroyDelay);
  releaseHostLock();
  App.role = null;
  App.view = null;
  setNet('off');
  showScreen('start');
  renderResume();
  showStartError(msg);
}

/** So lange darf eine Verbindung ohne angenommenes hello offen bleiben */
const HELLO_WAIT_MS = 30_000;

function hostAttach(conn: DataConnection): void {
  const ci = info(conn);
  ci.nonce = genId('n');
  const hi = () => hostSend(conn, { t: 'nonce', n: ci.nonce! });
  if (conn.open) hi();
  else conn.on('open', hi);
  conn.on('data', (m) => hostMsg(conn, m));
  conn.on('close', () => hostClosed(conn));
  conn.on('error', () => hostClosed(conn));
  // Wer nach 30 Sekunden keinen Platz hat (nie oder falsch angemeldet), fliegt raus, sonst stauen sich Verbindungen.
  // Gäste geben schon nach 15 Sekunden selbst auf, ein echter Beitritt ist also längst durch.
  setTimeout(() => {
    if (!info(conn).pid && !info(conn).knock) safeClose(conn);
  }, HELLO_WAIT_MS);
}

export function hostSend(conn: DataConnection, m: HostMessage): void {
  try {
    if (conn.open) void conn.send(m);
  } catch {
    /* Verbindung gerade weg, der Herzschlag merkt das */
  }
}

/** Abweisung beim Beitritt: Code und Argumente, dazu `msg` aus Sicht des Gastes `pid` für Gäste von 2.7. */
export function rejectConn(conn: DataConnection, st: State, pid: string, r: Reject): void {
  hostSend(conn, { t: 'reject', ...wireReject(r, ctxOfState(st, pid)) });
  safeClose(conn, 600);
}

/**
 * Neulade-Pflicht beim hello: Eine ältere Seite (auch ohne Versionsangabe) muss neu laden, bei einer neueren muss es
 * der Gastgeber. Gleiche Version mit anderem Build geht durch, den Build prüft die Update-Prüfung in update.ts.
 */
export function helloVerdict(v: string | undefined): Reject | null {
  const c = cmpVersion(v, APP_VERSION);
  return c < 0 ? rj('net.update') : c > 0 ? rj('net.hostOld') : null;
}

/**
 * W27: Nach einem Absturz kennt der neue Gastgeber keine Schlüssel. Beim ersten hello eines Platzes nimmt er den
 * (frischen) Schlüssel an, wenn Platz-ID und Name passen. Den eigenen Platz des Gastgebers bekommt so niemand.
 * W101: Mit Einsatz zählt dazu das bewiesene Siegel `sl`. Fehlt es am Platz oder im hello, bekommt ihn niemand
 */
export function adoptOk(st: State, pid: string, name: string, me: string, sl?: string): boolean {
  const p = st.players[pIdx(st, pid)];
  return !!p && pid !== me && p.name === name && (!st.rules.stake || (!!sl && p.sl === sl));
}

/**
 * Ein Gast meldet sich an: neuer Platz, Wiederkehr, Übernahme eines verwaisten Platzes oder eines KI-Platzes.
 * Ein übernommener Platz behält seine ID, der Gast bekommt sie mit `welcome` und meldet sich künftig damit.
 */
export function hostHello(
  conn: DataConnection,
  st: State,
  m: Extract<GuestMessage, { t: 'hello' }>,
  knocked = false,
): void {
  const ci = info(conn);
  let pid = String(m.pid || '');
  const key = String(m.key || '').slice(0, 40);
  const name = cleanName(m.name) || NET_TEXT.guestName;
  const v = typeof m.v === 'string' ? m.v.slice(0, 20) : undefined;
  const bad = helloVerdict(v);
  if (bad) {
    dlog('net', `${name} abgewiesen, Version ${v ?? 'unbekannt'} statt ${APP_VERSION}`);
    rejectConn(conn, st, pid, bad);
    // Der Gast ist neuer: sofort nachsehen und selbst neu laden
    noteGuestVersion(name, v);
    return;
  }
  const dh = typeof m.dh === 'string' && /^[0-9a-f]{16}$/.test(m.dh) ? m.dh : undefined;
  // Offene Tische: Beitritt aus der Liste nur an offene, dort prüft der Wächter Name und Sperren (src/open/guard.ts)
  const open = st.rules.open ? openGuard()?.hello(st, name, dh) : m.ot && rj('open.private');
  if (open) return rejectConn(conn, st, pid, open);
  const sl = typeof m.sl === 'string' && SEAL_RE.test(m.sl) ? m.sl : undefined;
  // Ohne Siegel kommt auch, wer im Browser spielt, dann ist die App der Grund
  if (st.rules.stake && !sl) return rejectConn(conn, st, pid, rj(m.ac ? 'open.device' : 'stake.app'));
  // 2.30: Wer weg war, als die KI den Platz ohne Einsatz übernahm, erfährt den Grund hier. Ohne das hieße es nur, alle
  // Plätze seien besetzt, und der gemerkte Tisch wäre weg
  const was = st.players[pIdx(st, pid)] ?? st.players[pIdx(st, H.alias[pid])];
  if (st.rules.stake && !between(st) && st.paid === st.evening?.starts && was?.bot && was.acc && !was.left)
    return rejectConn(conn, st, pid, rj('stake.unpaid'));
  const seat = helloSeat(st, H.keys, H.alias, pid, key, name, () => genId('p'), dh);
  if (seat.k === 'reject') {
    rejectConn(conn, st, pid, seat.r);
    return;
  }
  if (ci.pid) return;
  // W100: Wer zurückkommt, bleibt, nach dem Neuladen nennt die App ihr Konto erst später
  if (st.rules.stake && (seat.k === 'new' || seat.k === 'take')) {
    if (!m.ac) return rejectConn(conn, st, pid, rj('stake.app'));
    if (H.lastIn && Date.now() > H.lastIn[m.ot ? 1 : 0]) return rejectConn(conn, st, pid, rj('stake.soon'));
  }
  // Ohne Schlüssel oder mit falschem Nachweis gibt es keinen Platz
  if (!key) {
    rejectConn(conn, st, pid, rj('seat.taken'));
    return;
  }
  pid = seat.pid;
  // W27: Ein Platz ohne bekannten Schlüssel (neuer Gastgeber nach einem Absturz) nur mit passendem Namen
  if (seat.k === 'own' && !H.keys[pid] && !adoptOk(st, pid, name, App.me, ci.sl)) {
    rejectConn(conn, st, pid, rj('seat.taken'));
    return;
  }
  // 2.30: Jeder frühere Gastgeber kennt die Platzschlüssel. Um Coins gehört deshalb das bewiesene Siegel dazu, sonst
  // spielte er mit fremden Karten und fremdem Einsatz. Der Platz bleibt für den, dem er gehört
  const own = seat.k === 'own' || seat.k === 'reclaim' ? st.players[pIdx(st, pid)]?.sl : undefined;
  if (st.rules.stake && own && ci.sl !== own) return rejectConn(conn, st, pid, rj('seat.seal'));
  // W51: Mitten in der Partie fragt der Gastgeber erst, bevor jemand einen KI-Platz übernimmt (src/net/knock.ts)
  if (!knocked && mustKnock(st, seat, name, dh)) {
    if (ci.knock) return;
    ci.knock = true;
    void import('./knock').then((k) => k.knockIn(conn, { ...m, key }, name));
    return;
  }
  if (seat.k === 'reclaim') reclaimSeat(st, pid);
  else if (seat.k === 'take') takeSeat(st, pid, name);
  let p = st.players[pIdx(st, pid)];
  if (!p) {
    // Auch der Platz, auf dem dieselbe Person gerade offline sitzt (neuer Tab oder Browser, gleicher Name)
    const r = seatGuest(st, pid, name, dh);
    if ('err' in r) {
      rejectConn(conn, st, pid, r.err);
      return;
    }
    if (r.id !== pid) {
      dlog('net', `${name} bekommt den Platz ${r.id}`);
      H.alias[pid] = r.id;
      pid = r.id;
    }
    p = st.players[pIdx(st, pid)];
  }
  H.keys[pid] = key;
  if (dh) p.dh = dh;
  // 2.30: Kam der Einsatz erst nach dem Hinsetzen, kann das Siegel am Platz fehlen. Dann öffnet ihn der Schlüssel allein,
  // das Konto beweist hier also jeder noch einmal
  if (st.rules.stake && !p.sl && between(st)) delete p.acc;
  if (sl) p.sl = sl;
  H.coins[m.ac ? 'add' : 'delete'](pid);
  // W70: Nur wer aus der Liste offener Tische kommt, ist fremd (Grenze steht bei markStranger)
  if (m.ot) markStranger(st, p);
  const old = H.conns.get(pid);
  if (old && old !== conn) {
    info(old).replaced = true;
    hostSend(old, { t: 'replaced' });
    safeClose(old, 300);
  }
  H.conns.set(pid, conn);
  ci.pid = pid;
  p.online = true;
  delete p.offSince;
  delete p.rejoin;
  hostSend(conn, { t: 'welcome', pid, v: APP_VERSION });
  ci.v = v;
  dlog('net', `${name} kommt an den Tisch, Version ${ci.v ?? 'unbekannt'}`);
  hostCommit();
}

/** Ablehnung an einen Gast: nur Code und Argumente, den Text rendert er selbst */
export function hostReject(conn: DataConnection, e: Reject, type: string): void {
  // Typ des Zugs nur, wenn er wie ein Aktionsname aussieht, damit nichts Fremdes zurückgeht
  const k = rejectAct({ act: type });
  const r = e.a ? { e: e.e, a: e.a } : { e: e.e };
  hostSend(conn, k ? { t: 'err', ...r, act: k } : { t: 'err', ...r });
}

/** Zug eines Gasts ausführen: allen zeigen oder ihm die Ablehnung schicken */
export function guestAct(conn: DataConnection, st: State, id: string, g: Action): void {
  const e = act(st, id, g);
  if (!e) return hostCommit();
  dlog('game', `${st.players[pIdx(st, id)]?.name ?? id}: ${g.type} abgelehnt, ${rejectLog(e, ctxOfState(st, id))}`);
  hostReject(conn, e, g.type);
}

let belegMod: Promise<typeof import('./beleg')> | null = null;

/** Nachricht eines Gasts (exportiert für tests/unit/siegel-hello.test.ts) */
export function hostMsg(conn: DataConnection, raw: unknown): void {
  const m = asMessage<GuestMessage>(raw);
  const st = H.st;
  if (!m || !st) return;
  const ci = info(conn);
  ci.seen = Date.now();
  if (m.t === 'hello') {
    // Offener Tisch ohne Wächter (gleich nach dem Neuladen): erst das Stück laden, nie mit falscher Ablehnung antworten
    if (st.rules.open && !openGuard()) {
      void loadGuard().then((ok) => ok && hostMsg(conn, raw));
      return;
    }
    // Das Siegel zählt nur um Coins, ohne Einsatz braucht niemand sein Stück (src/net/siegel.ts)
    const sealed = !!st.rules.stake && typeof m.sg === 'string';
    const kh = typeof m.kh === 'string';
    if (!sealed && !kh) return hostHello(conn, st, m);
    // Zurückkehrender Gast: Der Host rechnet den Nachweis mit dem gespeicherten Schlüssel nach
    const pid = String(m.pid || '');
    const known = H.keys[pid] ?? '';
    const n = ci.nonce ?? '';
    void Promise.all([
      sealed && import('./siegel').then((s) => s.provenSeal(m.pk, m.sg, n, App.code, pid)),
      kh && import('./proof').then(({ proof }) => proof(known, n)),
    ])
      .then(([sl, h]) => {
        if (sl) ci.sl = sl;
        if (H.st) hostHello(conn, H.st, kh ? { ...m, key: known && h === m.kh ? known : '' } : m);
      })
      .catch(() => undefined);
    return;
  }
  const id = ci.pid;
  // Wer anklopft, bekommt Antwort auf den Herzschlag, sonst gäbe der Gast auf und klopfte neu an
  if (!id && ci.knock && m.t === 'ping') return hostSend(conn, { t: 'pong' });
  if (!id) return;
  if (H.conns.get(id) !== conn) {
    safeClose(conn);
    return;
  }
  switch (m.t) {
    case 'ping': {
      hostSend(conn, { t: 'pong', at: Date.now() });
      const pp = st.players[pIdx(st, id)];
      if (pp && !pp.online) {
        pp.online = true;
        delete pp.offSince;
        delete pp.rejoin;
        hostCommit();
      }
      return;
    }
    case 'gl':
      return H.gl?.msg(id, m);
    case 'act': {
      const a = m.a as Action | undefined;
      const now = Date.now();
      if (!allowAct(H.rate, id, now)) return;
      // Einfacher Schutz gegen Spam, Reaktionen, Würfe und Klänge prüft gateAct
      if (a?.type === 'chat') {
        if (now - ci.chat < 600) return;
        ci.chat = now;
      }
      const g = gateAct(st, id, a as Action, now);
      if (!g) return;
      // 2.30: Um Coins muss ein Konto erst bewiesen sein (src/net/beleg.ts)
      if (g.type === 'acc' && st.rules.stake) {
        // Immer dasselbe Versprechen, sonst überholte in Chrome das ältere Konto das neuere (wie handoverMod in guest.ts)
        (belegMod ??= import('./beleg')).then((b) => b.proveAcc(conn, id, g)).catch(() => (belegMod = null));
        return;
      }
      guestAct(conn, st, id, g);
      return;
    }
    case 'bye':
      ci.replaced = true;
      H.conns.delete(id);
      quitPlayer(st, id);
      hostCommit();
      safeClose(conn, 300);
      return;
  }
}

/**
 * Zeitsperren für Würfe und Klänge, gleich für Gäste, den Host und die KI. Zu schnell heißt still verworfen.
 * Klänge baut der Host neu zusammen, `quiet` kommt nur von hier und nie vom Gast.
 */
export function gateAct(st: State, pid: string, a: Action, now = Date.now()): Action | null {
  if (a?.type === 'emote') return allowBurst(H.rate, 'emote', pid, EMOTE_HOST_WINDOW_MS, now) ? a : null;
  if (a?.type === 'toss') return allowBurst(H.rate, 'toss', pid, TOSS_HOST_WINDOW_MS, now) ? a : null;
  if (a?.type !== 'sound') return a;
  if (!soundOk(st, pid, a)) return null;
  const verdict = rateSound(H.rate, pid, now);
  if (verdict === 'seat') return null;
  const s: Action = { type: 'sound', s: a.s };
  if (a.bot) s.bot = true;
  if (verdict === 'quiet') s.quiet = true;
  return s;
}

/** Dev-Menü: offene Verbindungen mit letztem Lebenszeichen und Version. */
export function hostConns(): { pid: string; open: boolean; seen: number; v?: string }[] {
  return [...H.conns].map(([pid, c]) => ({ pid, open: c.open, seen: info(c).seen, v: info(c).v }));
}

function hostClosed(conn: DataConnection): void {
  const ci = info(conn);
  if (ci.knock && !ci.pid) void import('./knock').then((k) => k.knockEnd(conn, 'gone'));
  if (ci.replaced || !ci.pid || !H.st || H.conns.get(ci.pid) !== conn) return;
  dlog('net', `Verbindung zu ${H.st.players[pIdx(H.st, ci.pid)]?.name ?? ci.pid} zu`);
  H.conns.delete(ci.pid);
  hostDrop(ci.pid);
}

function hostDrop(pid: string, noCommit = false): void {
  const st = H.st;
  if (!st) return;
  const i = pIdx(st, pid);
  if (i < 0) return;
  H.conns.delete(pid);
  const p = st.players[i];
  p.online = false;
  p.offSince ??= Date.now();
  if (st.phase !== 'lobby') checkReady(st);
  if (!noCommit) hostCommit();
}

/** Erkennt Gäste, die still verschwunden sind, und räumt verwaiste Plätze in der Lobby ab. */
function hostHeartbeat(): void {
  const st = H.st;
  if (App.role !== 'host' || !st || !H.live) return;
  beat(App.code);
  dirSync();
  // Frage 106: War dieses Gerät um Coins selbst zu lange ohne Netz? (outage.ts)
  if (st.rules.stake && st.phase !== 'lobby') void import('./handover').then((m) => m.hostPulse()).catch(() => 0);
  const now = Date.now();
  let changed = false;
  const show = st.evening?.show?.at;
  const dropMs = show === 'wahl' || show === 'rad' || show === 'halt' ? SHOW_DROP_MS : LOBBY_DROP_MS;
  st.players.slice().forEach((p) => {
    // W31: Wer nach dem Gastgeberwechsel nicht zurückkam, räumt den Platz beim Start wie alle, die offline sind
    if (p.rejoin && now > p.rejoin) {
      delete p.rejoin;
      // Ab jetzt zählt die Frist der Lobby, sonst bliebe der Platz belegt, bis jemand startet
      if (!p.online) p.offSince ??= now;
      changed = true;
    }
    if (p.id === App.me || p.bot) return;
    const c = H.conns.get(p.id);
    const alive = !!(c && c.open && now - info(c).seen < GUEST_TIMEOUT_MS);
    if (!alive && p.online) {
      dlog('net', `${p.name} antwortet nicht mehr`);
      changed = true;
      if (c) {
        info(c).replaced = true;
        safeClose(c);
      }
      hostDrop(p.id, true);
    }
    if (!p.online && st.phase === 'lobby' && p.offSince && now - p.offSince > dropMs) {
      changed = true;
      removePlayer(st, p.id);
      syncSeats(st);
    }
  });
  if (changed) hostCommit();
}

/** Ansicht für einen Platz, mit Restzeit der 4er-Sperre statt absoluter Uhrzeit. */
function hostView(st: State, pid: string, own = false): View {
  const v = viewFor(st, pid);
  if (v.sh?.win) {
    v.sh.win.left = Math.max(0, num(v.sh.win.until) - Date.now());
    delete v.sh.win.until;
  }
  clockFor(v, own);
  nextFor(v);
  // Wer fehlt, sieht seine eigene Frist, alle anderen die letzte. Fehlt niemand, geht es gleich los
  if (H.call) {
    const at = H.call[pid] ?? Math.max(0, ...Object.values(H.call));
    v.call = { ms: Math.max(0, at - Date.now()), wait: Object.keys(H.call) };
  }
  if (H.hold && st.rules.stake && between(st)) v.hold = H.hold;
  if (H.show) v.show = Math.max(0, H.show - Date.now());
  // Was übers Netz geht, muss in eine PeerJS-Nachricht passen
  return own ? v : fitView(v);
}

export function hostOwnView(st: State): View {
  const v = hostView(st, App.me, true);
  if (v.sh?.win) v.sh.win.at = num(st.sh?.win?.until);
  return v;
}

/** Was gerade für alle wartet: 4er-Sperre bei Shithead, Hinsehen bei Durak */
function winOf(st: State): { id: number; until?: number } | null {
  if (st.phase !== 'play') return null;
  if (st.game === 'durak') return st.dk?.end ?? null;
  return st.game === 'shithead' && st.sh?.win?.lock ? st.sh.win : null;
}

/**
 * Neuer Stapel: Die Person am Zug wartet kurz, damit alle ihre 4er reinwerfen können.
 * Die Sperre beginnt erst nach der Animation, die alle gerade sehen. Beim Vorspulen (nur noch KIs, Fertige dürfen
 * nicht reinwerfen) ist sie kurz. hostWin läuft vor botTick, deshalb fastOn statt des rohen Felds.
 * Durak mit „Schummeln“ nimmt denselben Zeitgeber fürs Hinsehen am Ende eines Angriffs (`dk.end`).
 */
function hostWin(st: State, fresh: LogEntry[]): void {
  const w = winOf(st);
  if (!w) {
    resetHostTimers();
    return;
  }
  if (H.winId === w.id) return;
  if (!w.until || w.until < Date.now())
    w.until =
      Date.now() + seqMsOf(fresh) + (fastOn(st) ? FAST.win : st.game === 'durak' ? DK_LOOK_MS : shWinMs(st.rules));
  H.winId = w.id;
  if (H.winT) clearTimeout(H.winT);
  H.winT = setTimeout(
    () => {
      H.winT = null;
      const s2 = H.st;
      if (!s2 || winOf(s2)?.id !== w.id) return;
      // Das Fenster schließt der Gastgeber für alle, kein eigener Zug (AFK)
      act(s2, App.me, { type: s2.game === 'durak' ? 'dkunlock' : 'shunlock', id: w.id }, undefined, true);
      hostCommit();
    },
    Math.max(0, w.until - Date.now()),
  );
}

export function resetHostTimers(): void {
  if (H.winT) clearTimeout(H.winT);
  H.winT = null;
  H.winId = null;
}

/** Alles, was beim Host im Hintergrund läuft, anhalten (Tisch zu oder neu). */
export function stopHostClocks(): void {
  resetHostTimers();
  resetClock();
  stopAutoNext();
}

/** Nach jeder Änderung: speichern, an alle senden, selbst anzeigen, KI anstoßen. */
/** Was im Spiel-Log landet: Start, Ende und Abbruch einer Partie */
const STAT_KINDS = new Set([
  'game',
  'shend',
  'dkend',
  'cbend',
  'szend',
  'paend',
  'scend',
  'roend',
  'mmend',
  'giend',
  'glend',
  'raend',
  'buend',
  'abort',
]);
/** Lädt das Stück fürs Spiel-Log gerade? Dann ist ein Ladefehler still (vite:preloadError in main.ts lädt nicht neu) */
let statLoads = 0;
export const statsLoading = (): boolean => statLoads > 0;

/**
 * Spiel-Log in Supabase, nur auf der Live-Seite (nie lokal, in Vorschauen oder Tests). Das Stück lädt erst nach, wenn
 * es etwas zu schreiben gibt, deshalb geht eine Kopie des Stands mit.
 */
export function logStats(tisch: boolean): void {
  const st = H.st;
  if (!st) return;
  // Der Tisch selbst verschiebt den Wasserstand nicht, ein Start gegen die KI im selben Zug kommt danach
  const fresh = tisch ? [] : st.log.filter((e) => e.n > H.statN);
  if (!tisch) H.statN = st.n;
  // Die App zählt wie die Live-Seite, sie hat keine eigene Webadresse. Testbuilds (eigene Update-Adresse, W19) nie
  if (typeof location === 'undefined' || (location.hostname !== 'tnd00.github.io' && !isApp())) return;
  if (import.meta.env.VITE_UPDATE_BASE || noLive()) return;
  if (!tisch && !fresh.some((e) => STAT_KINDS.has(e.k))) return;
  const snap = structuredClone({ st, fresh });
  const code = App.code;
  const now = Date.now();
  statLoads++;
  // Das Log darf das Spiel nie stören: Fehlt das Stück (alte Version, Blocker), passiert einfach nichts
  import('./stats')
    .then((m) => m.sendStats(tisch ? [m.tischRow(snap.st, code)] : m.statRows(snap.st, snap.fresh, code, now)))
    .catch(() => undefined)
    .finally(() => statLoads--);
}

/** W34, W101: eigene Gerätekennung und Siegel an den eigenen Platz, gleich an alle (`dh` setzt auch directory.ts) */
function ownSeat([dh, sl]: string[]): void {
  const me = H.st?.players.find((p) => p.id === App.me);
  if (!me) return;
  if (dh) me.dh ||= dh;
  // Das Siegel gehört zum Gerät von jetzt: Ist das gespeicherte Paar weg, gilt das neue
  if (sl) me.sl = sl;
  hostCommit();
}

/**
 * Offene Tische (2.16): Eintrag im Verzeichnis pflegen (`close`: Tisch wird aufgelöst). Das Stück lädt nur bei offenem
 * oder eben geschlossenem Tisch.
 */
function dirSync(close?: boolean): void {
  const st = H.st;
  const code = App.code;
  if (st && H.live && (st.rules.open || H.dirOn))
    void import('./directory').then((m) => m.dirTick(st, code, close)).catch(() => 0);
}

/** Rausgeworfen: Schlüssel sperren, Gast sofort mit Grund trennen. Platz (kickSeat) und Schlüssel (pruneSeats) gehen. */
function hostKick(st: State, fresh: LogEntry[]): void {
  for (const e of fresh) {
    if (e.k !== 'kick') continue;
    // Namen und Schlüssel stehen in einer Liste: Nur was wie ein Schlüssel aussieht, sonst sperrte er einen fremden Namen
    if (!e.slow && H.keys[e.to]?.startsWith('k-')) banKey(st, H.keys[e.to]);
    const conn = H.conns.get(e.to);
    // Ohne Eintrag in conns ist das Schließen für hostClosed kein Verbindungsabbruch mehr
    H.conns.delete(e.to);
    if (conn) rejectConn(conn, st, e.to, rj(e.slow === 'table' ? 'stake.table' : e.slow ? 'seat.slow' : 'seat.kicked'));
  }
}

/** Ein Fehler beim Zeichnen hält den Tisch nicht an: Danach kommen noch Rundenwechsel, Uhren um Coins und die KI */
function drawOwn(st: State): void {
  try {
    applyView(hostOwnView(st));
  } catch (e) {
    drawFail(e);
  }
}

export function hostCommit(): void {
  const st = H.st;
  if (!st || !H.live) return;
  // W27: Von Hand weitergegeben. Der Stand geht an den Nachfolger, alle anderen sehen ihn erst dort (handover.ts)
  if (st.host !== App.me) {
    H.live = false;
    // Neuladen während der Übergabe führt nicht als Gastgeber zurück, der Stand bleibt bis zur Bestätigung im Speicher
    hostLeaving();
    void import('./handover').then(
      (m) => m.handOff(),
      () => {
        setHost(st, App.me, 'hand');
        H.leaving = false;
        H.live = true;
        hostCommit();
      },
    );
    return;
  }
  H.showSync?.(st);
  H.mauSync?.(st);
  H.buSync?.(st);
  H.gl?.sync(st);
  const fresh = st.log.filter((e) => e.n > H.commitN);
  H.commitN = st.n;
  // Vor dem Aufräumen der Schlüssel, sonst wäre der des Rausgeworfenen schon weg
  hostKick(st, fresh);
  pruneSeats(st);
  logStats(false);
  dirSync();
  hostWin(st, fresh);
  // Die Uhr fürs Zeitlimit steht, solange Karten fliegen oder die 4er-Sperre läuft (bei Pasch fliegen keine)
  const win = st.game === 'shithead' ? st.sh?.win : null;
  // Startet mit einer Revanche-Forderung gleich die neue Partie, steht die Uhr bis die Ansage durch ist
  const rematchAnn = fresh.some((e) => e.k === 'rematch') ? REMATCH_ANN_MS : 0;
  // Cabo: Nach dem Ansehen eines Menschen steht die Uhr für die Merkpause (src/game/cabo-show.ts)
  const memo = noteMemo(st, fresh);
  H.raSync?.(st);
  const fly = st.game === 'pasch' ? 0 : animFloor(st.game, fresh, seqMsOf(fresh));
  hostClock(st, Math.max(fly, win?.lock ? num(win.until) - Date.now() : 0, memo) + rematchAnn);
  botNet.on?.botChatter();
  hostSave();
  H.conns.forEach((conn, pid) => hostSend(conn, { t: 'state', s: hostView(st, pid) }));
  drawOwn(st);
  // Countdown zur nächsten Schnautz-Runde erst, wenn die Meldungen beim Host durch sind, dann allen schicken
  if (hostAutoNext(st, fresh)) {
    H.conns.forEach((conn, pid) => hostSend(conn, { t: 'state', s: hostView(st, pid) }));
    drawOwn(st);
  }
  // W100: Uhren zwischen zwei Partien um Coins, dort beginnt auch die nächste. 2.30: In der Partie, wer gesetzt hat
  if (H.call || st.rules.stake) void import('./call').then((m) => m.callSync(fresh)).catch(() => 0);
  // Nur Chat, Reaktionen, Würfe oder Klänge: Geplante KI-Züge behalten ihre Denkpause
  if (!cosmeticOnly(fresh)) botNet.on?.botTick();
}

/**
 * W27: Verlassen mit Nachfolger, noch bevor handover.ts geladen ist (events.ts). Ab jetzt liegt der Stand nur noch im
 * Speicher, bis der Nachfolger ihn hat. Lädt der Tab vorher neu, führen weder autoresume noch „Fortsetzen“ als
 * Gastgeber zurück, der Nachfolger übernimmt wie nach einem Absturz.
 */
export function hostLeaving(): void {
  H.leaving = true;
  LS.del('host');
}

/** W51: Geht der Tisch beim Gastgeber zu, endet eine offene Anfrage mit gone (auch für die App) */
export function dropKnock(): void {
  if (H.knock) void import('./knock').then((k) => k.knockDrop());
}

/**
 * `quit`: Die Person löst den Tisch selbst auf (Frage 89). Mitten in einer Partie um Coins zählt das wie „Zur Lobby“:
 * Alle bekommen erst den Abbruch mit der Wertung, dann `closed`, auch das eigene Gerät liest sie dort.
 */
export function hostClose(quit = false): void {
  const st = H.st;
  if (quit && st?.rules.stake && abortable(st)) {
    act(st, App.me, { type: 'tolobby' });
    logStats(false);
    H.conns.forEach((conn, pid) => hostSend(conn, { t: 'state', s: hostView(st, pid) }));
    watch.last?.(hostOwnView(st));
  }
  dropKnock();
  dirSync(true);
  H.conns.forEach((conn) => hostSend(conn, { t: 'closed' }));
  safeDestroy(H.peer, 400);
  H.peer = null;
  H.live = false;
  LS.del('host');
  H.st = null;
  H.conns = new Map();
  releaseHostLock();
}

/** Abbrechen, während der Tisch noch aufgebaut wird. */
export function hostCancel(): void {
  dropKnock();
  vsBots = null;
  vsBotsOpened = false;
  safeDestroy(H.peer);
  H.peer = null;
  if (H.live && H.st && H.st.players.length === 1 && H.st.phase === 'lobby') LS.del('host');
  H.live = false;
  H.st = null;
  releaseHostLock();
}

/**
 * Weg mit Schlüsseln und Umleitungen für Plätze, die es nicht mehr gibt (in der Lobby entfernt). Sonst landet eine
 * alte Gast-ID über `H.alias` auf einer fremden Platz-ID.
 */
function pruneSeats(st: State): void {
  const seat = (id: string) => pIdx(st, id) >= 0;
  for (const k of Object.keys(H.alias)) if (!seat(H.alias[k])) delete H.alias[k];
  if (st.phase !== 'lobby') return;
  for (const k of Object.keys(H.keys)) if (!seat(k)) delete H.keys[k];
}

/**
 * Ein anderer Tab übernimmt. `save`: ein letztes Mal speichern, bevor die Sperre frei wird (nur bei einer frischen,
 * freiwilligen Übergabe). `end`: Im anderen Tab geht ein neuer Tisch auf, dieser hier ist für alle zu.
 * Danach speichert dieser Tab nichts mehr, KI und Uhr stehen, der Peer ist zu und gibt den Tischcode frei.
 */
function hostYield(save: boolean, end: boolean): void {
  if (App.role !== 'host' || !H.st) return;
  dropKnock();
  dlog('net', `Anderer Tab übernimmt${save ? ', letzter Stand gespeichert' : ''}${end ? ', Tisch zu' : ''}`);
  // Gespeichert wird nur, solange dieser Tab die Sperre noch hält, sonst liest der neue Tab womöglich schon
  if (save && (holdsHostLock() || !browserLocks())) hostSave();
  H.live = false;
  if (end) {
    H.conns.forEach((conn) => hostSend(conn, { t: 'closed' }));
    if (asSavedHost(LS.get<unknown>('host', null))?.code === App.code) LS.del('host');
  }
  H.st = null;
  H.conns = new Map();
  hostFail(end ? NET_TEXT.tabNew : NET_TEXT.tabMoved, end ? 400 : 0);
}

function onClaim(c: Claim): void {
  const v = claimVerdict(c, { tab: TAB, code: App.code, hosting: App.role === 'host' && !!H.st }, Date.now());
  if (v === 'ignore') return;
  hostYield(v === 'keep', v === 'end');
}

const bus = typeof window === 'undefined' ? null : browserBus();

/** Ein anderer Tab will Gastgeber werden: Anspruch an alle Tabs dieses Browsers. Nie mit Schlüssel oder Stand. */
export function sendHostClaim(code: string): void {
  dlog('net', `Anspruch auf ${code || 'einen neuen Tisch'} an andere Tabs`);
  bus?.send(newClaim(code));
}

/** Einmal beim Start: auf Ansprüche anderer Tabs hören, auf eine weggenommene Sperre und auf fremde Speicherstände. */
export function initHostTabs(): void {
  bus?.listen(dedupe(onClaim));
  // Beim Neuladen nimmt Safari der alten Seite die Sperre selbst weg. Das ist kein anderer Tab, und wer hier abtritt,
  // löscht den Merker, mit dem die neue Seite an den Tisch zurückfindet (update.ts)
  let leaving = false;
  const lost = () => {
    if (leaving) return;
    dlog('net', 'Ein anderer Tab hat sich den Tisch genommen');
    hostYield(false, false);
  };
  onHostLockLost(lost);
  window.addEventListener('pagehide', () => (leaving = true));
  // Zurück aus dem Seitencache: Ist die Sperre inzwischen weg, gilt es doch
  window.addEventListener('pageshow', () => {
    leaving = false;
    if (H.live && browserLocks() && !holdsHostLock()) lost();
  });
  window.addEventListener('storage', (e) => {
    if (e.key !== 'schnautz:host' || !e.newValue || App.role !== 'host' || !H.live) return;
    let tab: unknown;
    let code: unknown;
    try {
      const o = JSON.parse(e.newValue) as { tab?: unknown; code?: unknown };
      tab = o.tab;
      code = o.code;
    } catch {
      return;
    }
    // Ein anderer Tab mit 2.7 schreibt den Eintrag: Er ist jetzt Gastgeber, dieser Tab hört ohne Speichern auf
    if (typeof tab !== 'string' || tab === TAB) return;
    hostYield(false, code !== App.code);
  });
}
