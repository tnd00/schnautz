/* Gast: verbindet sich mit dem Gastgeber, schickt Züge und zeigt die empfangene Ansicht. */
import type { DataConnection, Peer } from 'peerjs';
import { loadPeer, peerLib } from './peerlib';
import { App, drawFail, watch } from '../ui/app';
import { applyView } from '../ui/apply';
import { $, num, type Timer } from '../ui/dom';
import { showReject, toast } from '../ui/feedback';
import { resetTableUI } from '../ui/reset';
import { setNet, setWait, showScreen } from '../ui/screens';
import { endInvite, renderResume, showStartError } from '../ui/start';
import { isApp } from '../ui/native';
import { beat, LS, SS } from '../ui/storage';
import { newerThanMe, noteHostVersion, reloadSoon } from '../ui/update';
import { UPD } from '../content/texts/update';
import { NET_TEXT } from '../content/texts/ui-core';
import { resetSay } from '../ui/a11y/say';
import { APP_VERSION, cmpVersion } from '../content/version';
import { genId, PREFIX, peerOptions } from './ids';
import type { Evening, View } from '../game/types';
import {
  asMessage,
  asReject,
  asSavedGuest,
  isView,
  readReject,
  rejectAct,
  type GuestMessage,
  type HostMessage,
  type SavedGuest,
  type SavedHost,
} from './protocol';
import { ctxOfView, rejectText } from '../content/texts';
import { abortable } from '../game/abort';
import { rj, type RejectCode } from '../game/reject';
import { KNOCK_MS } from '../game/constants';
import { sanitizeRules } from '../game/state';
import { sanitizeView } from './sanitize-view';
import { cosmFix } from '../game/cosmetics';
import { keepSignal, safeClose, safeDestroy } from './signal';
import { dlog } from '../ui/devlog';
import { hostNote } from '../ui/effects';
import { SEAT } from '../content/texts/seat';
import { releaseHostLock } from './tablock';

const RETRY_MS = 2500;

/**
 * Das Stück der Übergabe (handover.ts), immer über dasselbe Versprechen: Getrennte import()-Aufrufe lösen in Chrome
 * nicht in Aufrufreihenfolge auf, dann käme das letzte Stück eines Stands vor dem ersten an (2.18.1).
 */
let handoverMod: Promise<typeof import('./handover')> | null = null;
const handover = (): Promise<typeof import('./handover')> =>
  (handoverMod ??= import('./handover').catch((e: unknown) => {
    handoverMod = null;
    throw e;
  }));
const CONNECT_TIMEOUT_MS = 15000;
/**
 * Schon einmal verbunden: Ist der Gastgeber weg (App im Hintergrund), hängt jeder Versuch bis zur Frist. Kürzer, damit
 * der Gast den zurückgekehrten Gastgeber bald findet, statt einen alten Versuch abzuwarten.
 */
const RECONNECT_TIMEOUT_MS = 6000;

/**
 * Frist eines Verbindungsversuchs. ever: Der Gast war an diesem Tisch schon einmal verbunden. fails: Fehlversuche in
 * Folge. Jeder dritte bekommt wieder die volle Zeit, damit ein langsamer Weg über TURN im Mobilnetz nicht verhungert.
 */
export const connectTimeout = (ever: boolean, fails: number): number =>
  ever && fails % 3 !== 2 ? RECONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_MS;
const HEARTBEAT_MS = 4000;
const HOST_TIMEOUT_MS = 16000;

/** Frischer Beitritt: So lange ab dem Tipp auf Beitreten, dann steht fest, ob es den Tisch gibt. */
export const JOIN_GIVEUP_MS = 9000;
/** Nach dem WLAN-Rat: so lange weiter versuchen, dann aufgeben. */
export const SLOW_GIVEUP_MS = 30_000;
/** Zurück an den eigenen Tisch: länger als die mindestens 120 Sekunden, die ein Gastgeber zum Wiederaufbau braucht. */
export const RESUME_GIVEUP_MS = 150_000;
/** W115: Frischer Beitritt in der App an einen älteren Gastgeber, ab dem Tipp. Sie selbst gibt nach 80 s ohne Grund auf */
export const HOST_OLD_JOIN_MS = 70_000;
/** So lange braucht der Vermittlungsserver höchstens für „gibt es nicht“ (Frist 5 Sekunden plus Aufräumtakt). */
export const EXPIRE_WAIT_MS = 6500;
/** So lange wartet das hello höchstens auf Gerätekennung und Siegel */
const LOAD_MS = 8000;
/** Verbindung steht, aber noch kein welcome: kurz darauf noch einmal nachsehen. */
const LINKED_RECHECK_MS = 2000;
/** W27: So lange darf der Gastgeber weg sein, dann übernimmt der Nachfolger (src/net/handover.ts) */
export const HOST_LOST_MS = 60_000;

/** Frist bis zur Übernahme. Nur mit dem Testparameter ?peerhost= verkürzt ?hostlost=<ms> sie für die E2E-Tests. */
export function hostLostMs(search: string): number {
  const q = new URLSearchParams(search);
  const ms = Number(q.get('hostlost'));
  return q.has('peerhost') && ms > 0 ? ms : HOST_LOST_MS;
}

/**
 * W27: Ist der Gastgeber weg? `lost` ms ohne Lebenszeichen, `notFound`: Der Server kennt den Tisch nicht mehr. Ein
 * still abgerissener Gastgeber hält den Code beim Server noch bis zu 100 s, dann zählt die doppelte Frist.
 */
export const hostGone = (lost: number, notFound: boolean, ms: number): boolean =>
  lost >= ms && (notFound || lost >= 2 * ms);

/** Was die Suche nach dem Tisch bisher weiß. Zeiten in Millisekunden wie Date.now(). */
export interface Search {
  /** Rückkehr an einen Tisch, an dem dieser Platz schon saß, statt frischer Beitritt */
  resume: boolean;
  /** Beginn der Suche */
  since: number;
  /** Der eigene Peer war schon offen, der Vermittlungsserver antwortet also */
  signal: boolean;
  /** Der Vermittlungsserver hat mindestens einmal gemeldet, dass es den Tisch nicht gibt (peer-unavailable) */
  notFound: boolean;
  /** Eine Verbindung zum Tisch steht gerade, die Antwort des Gastgebers fehlt noch */
  linked: boolean;
  /** Start des letzten Verbindungsversuchs, 0 ohne */
  tryAt: number;
  /** Seit wann der WLAN-Rat steht, 0 ohne */
  slowAt: number;
  /** Frist der Rückkehr */
  resumeMs?: number;
}

/** Warum die Suche endet: kein Tisch (frisch), Tisch weg (Rückkehr), kein Server oder keine direkte Verbindung. */
export type SearchEnd = 'notfound' | 'gone' | 'server' | 'slow';

export type SearchStep =
  /** Weiter suchen, nächste Prüfung um `at` */
  | { t: 'wait'; at: number }
  /** Den Tisch gibt es, nur die direkte Verbindung hakt: WLAN-Rat zeigen, nächste Prüfung um `at` */
  | { t: 'slow'; at: number }
  | { t: 'end'; why: SearchEnd };

/**
 * Reine Zeitlogik der Suche nach dem Tisch, solange noch kein welcome kam. Ein frischer Beitritt endet beim ersten
 * peer-unavailable, sonst nach JOIN_GIVEUP_MS. Ohne peer-unavailable hängt es dann an der direkten Verbindung, also
 * WLAN-Rat und noch SLOW_GIVEUP_MS. Die Rückkehr an den eigenen Tisch versucht es RESUME_GIVEUP_MS lang.
 */
export function searchStep(s: Search, now: number): SearchStep {
  if (s.linked) return { t: 'wait', at: now + LINKED_RECHECK_MS };
  if (s.resume) {
    const end = s.since + (s.resumeMs ?? RESUME_GIVEUP_MS);
    if (now < end) return { t: 'wait', at: end };
    return { t: 'end', why: s.notFound ? 'gone' : s.signal ? 'slow' : 'server' };
  }
  if (s.notFound) return { t: 'end', why: 'notfound' };
  if (s.slowAt) {
    const end = s.slowAt + SLOW_GIVEUP_MS;
    return now < end ? { t: 'wait', at: end } : { t: 'end', why: 'slow' };
  }
  const end = s.since + JOIN_GIVEUP_MS;
  if (now < end) return { t: 'wait', at: end };
  if (!s.signal) return { t: 'end', why: 'server' };
  // Ging der letzte Versuch spät los, erst abwarten, ob der Server „gibt es nicht“ meldet
  const heard = s.tryAt + EXPIRE_WAIT_MS;
  if (s.tryAt && now < heard) return { t: 'wait', at: heard };
  return { t: 'slow', at: now + SLOW_GIVEUP_MS };
}

/**
 * Gastgeber mit älterer Version (net.hostOld): Der Gast sucht wie bei der Rückkehr weiter, bis der Gastgeber neu
 * geladen hat. Die Frist läuft ab dem ersten Mal (`oldAt`, 0 ohne), jedes weitere Mal verlängert sie nicht. W115:
 * `tapAt` ist der Tipp eines frischen Beitritts in der App, dann läuft die kürzere Frist ab dort.
 */
export function hostOldSearch(
  oldAt: number,
  now: number,
  tapAt = 0,
): { first: boolean; since: number; resumeMs?: number } {
  if (oldAt) return { first: false, since: oldAt };
  return tapAt ? { first: true, since: tapAt, resumeMs: HOST_OLD_JOIN_MS } : { first: true, since: now };
}

/** Meldung auf der Startseite und ob die Einladung endet. */
export function searchEndText(why: SearchEnd, code: string): { msg: string; endInv: boolean } {
  switch (why) {
    case 'notfound':
      return {
        msg: NET_TEXT.notFound(code),
        endInv: true,
      };
    case 'gone':
      return {
        msg: NET_TEXT.gone(code),
        endInv: true,
      };
    case 'server':
      return { msg: NET_TEXT.server, endInv: false };
    case 'slow':
      return {
        msg: NET_TEXT.slow(code),
        endInv: false,
      };
  }
}

/** Saß dieser Platz schon an diesem Tisch? Der Eintrag entsteht erst bei welcome, ein bloßer Versuch zählt nicht. */
function wasSeated(code: string, pid: string): boolean {
  const gs = asSavedGuest(LS.get<unknown>('guest', null));
  return !!gs && gs.code === code && gs.pid === pid;
}

export const G = {
  peer: null as Peer | null,
  conn: null as DataConnection | null,
  /** Verbindung wird gerade aufgebaut. */
  pending: false,
  reTimer: null as Timer | null,
  lastPong: 0,
  /** Wann der letzte Ping rausging und wie lange die Antwort brauchte */
  pingAt: 0,
  rtt: 0,
  /** Letzte Pings samt Uhr des Gastgebers (glOffset in src/game/glocke-zeit.ts) */
  pings: [] as { sent: number; host: number; back: number }[],
  stopped: true,
  hb: null as ReturnType<typeof setInterval> | null,
  /** Mindestens einmal verbunden gewesen. */
  ever: false,
  /** Zurück an den eigenen Tisch statt frischer Beitritt (längere Frist). */
  resume: false,
  /** Beginn der Suche (guestStart) */
  since: 0,
  /** Eigener Peer war seit guestStart schon offen. */
  signal: false,
  /** Meldungen „gibt es nicht“ (peer-unavailable) seit guestStart oder der letzten Zeitgrenze */
  notFound: 0,
  /** Verbindungsversuche, die in die Zeitgrenze liefen */
  fails: 0,
  /** Start des letzten Verbindungsversuchs */
  tryAt: 0,
  /** Seit wann der WLAN-Rat steht */
  slowAt: 0,
  downSince: 0,
  /** Zeitgrenze des laufenden Verbindungsversuchs */
  connTo: null as Timer | null,
  /** Nächste Prüfung der Fristen (searchStep) */
  giveTo: null as Timer | null,
  /**
   * Nur für E2E: Version, die das hello vortäuscht (alter Build). Setzen lässt sie sich nur über window.__schnautz,
   * das es nur beim Entwickeln und mit dem Testparameter ?peerhost= gibt. Nach dem Neuladen ist sie weg.
   */
  fakeV: '',
  /** Beitritt aus der Liste offener Tische (2.16): der Gastgeber weist ab, wenn sein Tisch nicht offen ist */
  ot: false,
  /** Hash der Gerätekennung (src/net/device.ts), leer bis berechnet, `dhP`: Kennung und Siegel laden noch */
  dh: '',
  dhP: null as Promise<unknown> | null,
  /** W101: Siegel dieses Geräts (src/net/siegel.ts), kommt mit `dhP` */
  sl: '',
  /** Einmalwert dieser Verbindung, falls er vor dem hello kam */
  nonce: '',
  /** Seit wann der Gast auf einen Gastgeber mit älterer Version wartet, 0 ohne (hostOldSearch) */
  oldAt: 0,
  /** Frist der Rückkehr, kürzer nur nach HOST_OLD_JOIN_MS */
  resumeMs: RESUME_GIVEUP_MS,
  /** Wartet auf den Einmalwert für den Schlüsselnachweis (sayHello) */
  helloTo: null as Timer | null,
  /** W51: Frist beim Anklopfen, etwas länger als die des Gastgebers */
  knockTo: null as Timer | null,
  /** Auf dieser Verbindung ging ein Nachweis statt des Schlüssels raus */
  proofSent: false,
  /** W27: Letzte Ansicht vom Gastgeber, auch wenn die Oberfläche sie noch zurückhält (Abläufe, Stück lädt) */
  last: null as View | null,
  /** W33: Der Abend kommt nur in Ansichten der Lobby, für einen Absturz mitten in der Partie merkt der Gast ihn hier */
  evening: null as Evening | null,
  /**
   * W27: Der ganze Stand für die Übergabe samt fremder Handkarten (handover.ts). Gilt bis zur nächsten Ansicht, bis
   * `moving` einen anderen nennt oder die Suche endet (dropHeir). Solange er da ist, hält dieser Tab die Tab-Sperre
   */
  heir: null as (SavedHost & { dir?: string[] }) | null,
  /** W27: Stücke der Übergabe, die noch nicht vollständig sind */
  parts: [] as string[],
  /** W27: Ein Nachweis wurde abgelehnt, dieser Versuch geht mit demselben Platz und frischem Schlüssel (adoptStep) */
  adopt: false,
  /** W27: Der Gastgeber hat nach einem Absturz gewechselt. Ohne vorige Ansicht meldet das die erste (hostNote) */
  note: false,
  /** W27: Schlüssel fürs Verzeichnis, falls dieser Platz nach einem Absturz übernimmt */
  dirkey: '',
};

/** W27: Übergabe vergessen, damit keine fremden Handkarten im Speicher bleiben, und die Tab-Sperre dafür freigeben */
export function dropHeir(): void {
  const held = !!G.heir;
  G.heir = null;
  G.parts = [];
  if (held) releaseHostLock();
}

/**
 * W27: Abweisung `seat.taken` beim Wiederverbinden. Nach einem Absturz kennt der neue Gastgeber keine Schlüssel und
 * lehnt jeden Nachweis ab. Dann erst derselbe Platz mit frischem Schlüssel (`adopt`, der alte geht nie im Klartext
 * raus, der Gastgeber nimmt ihn nur an, wenn Platz und Name passen), klappt auch das nicht, ein frischer Platz.
 */
export function adoptStep(proofSent: boolean, adopt: boolean): 'adopt' | 'fresh' | null {
  return proofSent ? 'adopt' : adopt ? 'fresh' : null;
}

/**
 * hello an den Gastgeber. Wer an diesem Tisch mit diesem Platz und Schlüssel schon begrüßt wurde, schickt den
 * Schlüssel nie im Klartext, sondern wartet auf den Einmalwert und schickt nur den Nachweis (src/net/proof.ts).
 * Ein Gastgeber älterer Version schickt keinen: Nach 5 Sekunden geht das hello ohne Schlüssel raus, er weist es dann
 * wegen der Version ab. Ein frischer Schlüssel geht wie bisher mit, der Gastgeber kennt ihn ja noch nicht. Soll er für
 * den alten Platz gelten (`adopt`, nach einem Absturz), geht der Beweis zum Siegel mit (W101, src/net/siegel.ts).
 * Exportiert für tests/unit/siegel-hello.test.ts.
 */
export function sayHello(nonce?: string): void {
  const m: GuestMessage = { t: 'hello', pid: App.me, key: App.key, name: App.name, v: G.fakeV || APP_VERSION };
  // Offene Tische brauchen Gerätekennung und Siegel, auf beides warten. Reißt die Verbindung dabei ab, wartet auch die
  // nächste, sonst käme jemand um Coins ohne Siegel an und bekäme den eigenen Platz nicht
  const load = G.dhP;
  if (!(G.dh && G.sl) && load) {
    const conn = G.conn;
    void load.then(() => {
      if (G.dhP === load) G.dhP = null;
      if (G.conn === conn) sayHello(nonce);
    });
    return;
  }
  if (G.dh) m.dh = G.dh;
  if (G.sl) m.sl = G.sl;
  if (G.ot) m.ot = 1;
  if (App.coins) m.ac = 1;
  const gs = asSavedGuest(LS.get<unknown>('guest', null));
  const known = G.ever || (gs?.code === App.code && gs.pid === App.me && gs.key === App.key);
  // 2.30: Um Coins öffnet nur das bewiesene Siegel einen Platz, den es schon gibt. Ob es hier um Coins geht, weiß erst
  // der Gastgeber, deshalb schickt den Beweis jedes Gerät mit Konto und jedes, das zurückkommt
  const seal = !!G.sl && (G.adopt || known || G.resume || App.coins);
  if (!(known || seal) || !globalThis.crypto?.subtle) return void sendToHost(m);
  const conn = G.conn;
  nonce ??= G.nonce || undefined;
  if (nonce === undefined) {
    G.helloTo = setTimeout(() => {
      G.helloTo = null;
      if (G.conn === conn) sendToHost(known ? { ...m, key: '' } : m);
    }, 5000);
    return;
  }
  void Promise.all([
    known && import('./proof').then(({ proof }) => proof(App.key, nonce)),
    // Ohne Siegel geht es an Tischen ohne Einsatz trotzdem weiter
    seal && import('./siegel').then((s) => s.sealProof(nonce, App.code, m.pid)).catch(() => null),
  ])
    .then(([kh, p]) => {
      if (G.conn !== conn) return;
      const sent = sendToHost({ ...m, ...(known && { key: '', kh: kh || '' }), ...(p || {}) });
      if (known && sent) G.proofSent = true;
    })
    .catch(() => undefined);
}

/**
 * Beitreten oder an den eigenen Tisch zurück. `resume` (ohne Angabe: Dieser Platz wurde an diesem Tisch schon
 * begrüßt) gibt dem Gastgeber Zeit zum Neuladen, ein frischer Beitritt mit falschem Code endet schnell. `keep`:
 * Rollenwechsel am selben Tisch (W27, src/net/handover.ts), die Ansicht bleibt stehen statt „Verbinde…“.
 */
export function guestStart(
  code: string,
  name: string,
  pid: string,
  key?: string,
  resume = wasSeated(code, pid),
  keep = false,
): void {
  // Aus der Liste gewählt (src/open/tables.ts merkt den Code, auch über fehlenden Namen und Neuladen hinweg)
  G.ot = SS.get('otcode', '') === code;
  G.dhP = Promise.race([
    Promise.allSettled([
      import('./device').then(async (m) => (G.dh = await m.deviceHash())),
      import('./siegel').then(async (m) => (G.sl = await m.ownSeal())),
    ]),
    // Hängt das Laden, geht das hello ohne beides hinaus, ohne Einsatz reicht das
    new Promise((go) => setTimeout(go, LOAD_MS)),
  ]);
  App.role = 'guest';
  App.code = code;
  App.name = name;
  App.me = pid;
  App.key = key || genId('k');
  dropHeir();
  if (!keep) {
    App.view = null;
    App.seenN = 0;
    resetTableUI();
  }
  SS.set(`pid:${code}`, pid);
  SS.set(`key:${code}`, App.key);
  const kept = LS.get<[string, Evening] | null>('evening', null);
  Object.assign(G, {
    stopped: false,
    ever: false,
    resume,
    since: Date.now(),
    signal: false,
    notFound: 0,
    fails: 0,
    tryAt: 0,
    slowAt: 0,
    downSince: 0,
    oldAt: 0,
    resumeMs: RESUME_GIVEUP_MS,
    last: null,
    evening: kept?.[0] === code ? kept[1] : null,
    dirkey: '',
    adopt: false,
    note: false,
  });
  dlog('net', resume ? `Zurück an Tisch ${code}` : `Beitritt zu Tisch ${code}`);
  if (!keep) {
    showScreen('wait');
    setWait(NET_TEXT.connecting(code), NET_TEXT.connectingSub);
  }
  setNet('connecting');
  // Ein Versuch von vorher darf den neuen nicht blockieren
  dropPending();
  guestPeer();
  G.hb ??= setInterval(guestHeartbeat, HEARTBEAT_MS);
  searchCheck();
}

/** Fristen der Suche prüfen und die nächste Prüfung planen. Gibt true zurück, wenn die Suche damit endet. */
function searchCheck(): boolean {
  if (G.giveTo) clearTimeout(G.giveTo);
  G.giveTo = null;
  if (G.stopped || G.ever) return false;
  const now = Date.now();
  const s = searchStep(
    {
      resume: G.resume,
      since: G.since,
      signal: G.signal,
      notFound: G.notFound > 0,
      linked: !!G.conn?.open,
      tryAt: G.tryAt,
      slowAt: G.slowAt,
      resumeMs: G.resumeMs,
    },
    now,
  );
  if (s.t === 'end') {
    dlog('net', `Suche endet (${s.why})`);
    // Der Gastgeber hat in der Frist nicht neu geladen: Grund nennen, die Einladung bleibt
    if (G.oldAt) guestFail(rejectText(rj('net.hostOld'), ctxOfView(App.view)), false, 'net.hostOld');
    else {
      const e = searchEndText(s.why, App.code);
      guestFail(e.msg, e.endInv, 'net.unavailable');
    }
    return true;
  }
  if (s.t === 'slow') {
    G.slowAt = now;
    waitSlow();
  }
  G.giveTo = setTimeout(searchCheck, Math.max(0, s.at - now));
  return false;
}

/** WLAN-Rat: Den Tisch gibt es, nur die direkte Verbindung kommt nicht zustande. */
function waitSlow(): void {
  setWait(NET_TEXT.slowTitle, NET_TEXT.slowSub);
}

/** Zeitgrenze des Verbindungsversuchs abräumen. */
function clearConnTo(): void {
  if (G.connTo) clearTimeout(G.connTo);
  G.connTo = null;
}

/** Halb offene Verbindung abräumen, damit der nächste Versuch gleich starten kann. */
function dropPending(): void {
  clearConnTo();
  G.pending = false;
  const c = G.conn;
  if (c && !c.open) {
    // Erst lösen, dann schließen: So plant close keinen zweiten Versuch
    G.conn = null;
    safeClose(c);
  }
}

/** Schickt eine Nachricht an den Gastgeber. Gibt false zurück, wenn gerade keine Verbindung besteht. */
export function sendToHost(m: GuestMessage): boolean {
  if (!G.conn?.open) return false;
  try {
    void G.conn.send(m);
    return true;
  } catch {
    // Nur bei Spielzügen melden, nicht bei Herzschlag oder Abschied
    if (m.t === 'act') toast(NET_TEXT.sendFail);
    return true;
  }
}

function guestPeer(): void {
  if (G.peer) {
    const o = G.peer;
    G.peer = null;
    safeDestroy(o);
  }
  const P = peerLib();
  if (!P) {
    // PeerJS lädt nach (src/net/peerlib.ts), danach weiter, solange die Suche noch läuft
    void loadPeer().then(
      () => {
        if (!G.stopped && !G.peer) guestPeer();
      },
      () => guestRetry(true),
    );
    return;
  }
  const peer = new P.Peer(peerOptions());
  G.peer = peer;
  const cur = () => G.peer === peer && !G.stopped;
  peer.on('open', () => {
    if (!cur()) return;
    G.signal = true;
    if (G.reTimer) clearTimeout(G.reTimer);
    G.reTimer = null;
    guestConnect();
  });
  peer.on('disconnected', () => {
    if (cur() && !peer.destroyed) keepSignal(peer, cur);
  });
  peer.on('error', (err) => {
    if (!cur()) return;
    const t = err?.type;
    dlog('net', `Peer-Fehler ${t ?? String(err)}`);
    if (t === 'peer-unavailable') {
      // Der Server kennt den Tisch gerade nicht. PeerJS lässt die Verbindung halb offen stehen, sie würde sonst bis
      // zur Zeitgrenze jeden neuen Versuch blockieren.
      G.notFound++;
      dropPending();
      if (searchCheck()) return;
      setNet('reconnecting');
      if (G.oldAt) setWait(UPD.hostReload, UPD.hostReloadSub);
      else if (!G.ever) setWait(NET_TEXT.noAnswer(App.code), NET_TEXT.noAnswerSub);
      guestRetry();
      return;
    }
    if (t === 'browser-incompatible') {
      guestFail(NET_TEXT.noWebrtc);
      return;
    }
    if (!G.conn?.open) setNet('reconnecting');
    guestRetry(peer.destroyed);
  });
}

function guestConnect(): void {
  if (G.stopped) return;
  const peer = G.peer;
  if (!peer || peer.destroyed) {
    guestRetry(true);
    return;
  }
  if (G.conn && (G.conn.open || G.pending)) return;
  if (peer.disconnected || !peer.open) {
    guestRetry();
    return;
  }
  if (G.conn) {
    const old = G.conn;
    G.conn = null;
    safeClose(old);
  }
  const conn = peer.connect(PREFIX + App.code, { reliable: true, serialization: 'json' });
  if (!conn) {
    guestRetry();
    return;
  }
  G.conn = conn;
  G.nonce = '';
  // Ein anderer Gastgeber hat eine andere Uhr
  G.pings = [];
  G.pending = true;
  G.tryAt = Date.now();
  clearConnTo();
  G.connTo = setTimeout(
    () => {
      // Nur den eigenen Versuch abräumen, nie einen neueren
      if (G.conn !== conn) return;
      G.connTo = null;
      G.pending = false;
      if (conn.open) return;
      G.conn = null;
      safeClose(conn);
      G.fails++;
      // Zeitgrenze ohne „gibt es nicht“: Den Tisch gibt es, die direkte Verbindung hakt. Die letzte Auskunft zählt.
      G.notFound = 0;
      if (!G.ever && !G.stopped && !G.oldAt) waitSlow();
      guestRetry();
    },
    connectTimeout(G.ever, G.fails),
  );
  conn.on('open', () => {
    if (G.conn !== conn) return;
    clearConnTo();
    G.pending = false;
    G.fails = 0;
    G.lastPong = Date.now();
    if (G.helloTo) clearTimeout(G.helloTo);
    G.helloTo = null;
    G.proofSent = false;
    sayHello();
  });
  conn.on('data', (m) => {
    if (G.conn === conn) guestMsg(m);
  });
  conn.on('close', () => {
    if (G.conn !== conn) return;
    clearConnTo();
    G.pending = false;
    G.conn = null;
    dlog('net', 'Verbindung zum Gastgeber zu');
    // W27: Der ganze Stand ist da und der alte Gastgeber weg, auch ohne `moving`: übernehmen
    if (G.heir) void handover().then((h) => h.heirTake());
    if (!G.stopped) {
      setNet('reconnecting');
      guestRetry();
    }
  });
  conn.on('error', () => {
    /* close folgt */
  });
}

function guestRetry(recreate = false): void {
  if (G.reTimer || G.stopped) return;
  G.reTimer = setTimeout(() => {
    G.reTimer = null;
    if (G.stopped) return;
    if (recreate || !G.peer || G.peer.destroyed) guestPeer();
    else guestConnect();
  }, RETRY_MS);
}

/** Sofort neu verbinden, etwa wenn der Tab wieder sichtbar wird. */
export function guestWake(): void {
  if (App.role !== 'guest' || G.stopped || G.conn?.open) return;
  if (G.reTimer) clearTimeout(G.reTimer);
  G.reTimer = null;
  guestRetry();
}

function guestHeartbeat(): void {
  if (App.role !== 'guest' || G.stopped) return;
  const c = G.conn;
  if (c?.open) {
    if (App.view) beat(App.code);
    G.pingAt = Date.now();
    sendToHost({ t: 'ping' });
    if (Date.now() - G.lastPong > HOST_TIMEOUT_MS) {
      G.conn = null;
      safeClose(c);
      setNet('reconnecting');
      guestRetry();
    }
  } else if (!c && !G.reTimer) guestRetry();
  // W27: Gastgeber zu lange weg, die eigene Leitung zum Server steht: Wer nachfolgt, übernimmt (handover.ts)
  const lost = Date.now() - G.lastPong;
  const [nf, ms] = [G.notFound > 0, hostLostMs(location.search)];
  const v = G.last;
  // Frage 106: Liegt es an diesem Gerät oder am Gastgeber? (outage.ts)
  if (lost > HEARTBEAT_MS + 1000 && v?.rules.stake && abortable(v))
    void handover()
      .then((h) => h.guestPulse())
      .catch(() => 0);
  if (G.ever && v && !G.conn?.open && G.peer?.open && hostGone(lost, nf, ms))
    void handover().then((h) => h.hostLost(lost, nf, ms));
  if (App.view && App.net !== 'online') {
    $('#netbar').textContent = G.downSince && Date.now() - G.downSince > 20000 ? NET_TEXT.hostAway : NET_TEXT.connLost;
  }
}

/** Nachricht vom Gastgeber (exportiert für tests/unit/handover.test.ts) */
export function guestMsg(raw: unknown): void {
  const m = asMessage<HostMessage>(raw);
  if (!m) return;
  switch (m.t) {
    case 'nonce':
      // Nur wer auf den Einmalwert wartet, antwortet, sonst ist das hello schon raus (oder nimmt ihn gleich mit)
      // 2.30: Einer je Verbindung, sonst ließe der Gastgeber die App im Dauerlauf anmelden (belegt in bridge.ts)
      if (typeof m.n === 'string') G.nonce ||= m.n;
      if (G.helloTo && typeof m.n === 'string') {
        clearTimeout(G.helloTo);
        G.helloTo = null;
        sayHello(m.n);
      }
      return;
    case 'pong':
      G.lastPong = Date.now();
      if (G.pingAt) G.rtt = G.lastPong - G.pingAt;
      if (typeof m.at === 'number') G.pings = [...G.pings.slice(-9), { sent: G.pingAt, host: m.at, back: G.lastPong }];
      if (App.net !== 'online') setNet('online');
      return;
    case 'knock':
      // W51: Die Partie läuft, der Gastgeber entscheidet. Eigener Text, nie einer vom Gastgeber (W44)
      // Nach einem Abriss (etwa Gastgeberwechsel) klopft der Gast neu an, die Frist beginnt dann von vorn
      knockDone();
      dlog('net', 'Klopfe an, der Gastgeber entscheidet');
      setWait(NET_TEXT.knocking, NET_TEXT.knockingSub);
      watch.knocking?.();
      G.knockTo = setTimeout(
        () => guestFail(rejectText(rj('seat.knockLate'), ctxOfView(App.view)), false, 'seat.knockLate'),
        KNOCK_MS + 5000,
      );
      return;
    case 'welcome': {
      knockDone();
      const hv = typeof m.v === 'string' ? m.v : undefined;
      // Gastgeber mit älterer Version (bis 2.7 weist er neuere Gäste nicht selbst ab): nicht mitspielen
      if (cmpVersion(hv, APP_VERSION) < 0) {
        dlog('net', `Gastgeber hat Version ${hv ?? 'unbekannt'}, er muss neu laden`);
        waitHostReload();
        return;
      }
      // Beides braucht erst der Rückweg nach einem Abriss. Nach einem Deploy mitten in der Partie gäbe es die Dateien
      // nicht mehr und der Gast käme nie zurück (W102), deshalb jetzt schon holen
      if (!G.ever) for (const p of [import('./proof'), handover()]) p.catch(() => 0);
      G.ever = true;
      G.oldAt = 0;
      G.adopt = false;
      // W70: Die Liste zählt weiter, auch beim Wiederverbinden. Wer aus der Liste kam, in der Lobby abgeräumt wird und
      // neu beitritt, ist wieder fremd (markStranger), und an einem inzwischen privaten Tisch weist der Gastgeber ab
      // Nach dem Beitritt keinen alten Verlauf vorlesen
      resetSay(App.seenN);
      // Ab jetzt sucht der Gast ohne Frist weiter, wenn die Verbindung abreißt
      if (G.giveTo) clearTimeout(G.giveTo);
      G.giveTo = null;
      G.slowAt = 0;
      // Nach dem Neuverbinden keine alten Würfe und Klänge nachspielen
      App.fxSync = true;
      noteHostVersion(hv);
      G.lastPong = Date.now();
      setNet('online');
      if (typeof m.pid === 'string' && m.pid && m.pid !== App.me) {
        App.me = m.pid;
        SS.set(`pid:${App.code}`, m.pid);
      }
      const saved: SavedGuest = { code: App.code, pid: App.me, key: App.key, name: App.name, ts: Date.now() };
      LS.set('guest', saved);
      return;
    }
    case 'state': {
      G.lastPong = Date.now();
      setNet('online');
      // W55: Zahlen, Karten, Kennungen und Spiel landen als HTML am Tisch, eine unpassende Ansicht gilt nicht
      if (!isView(m.s) || !sanitizeView(m.s)) {
        dlog('err', 'Ansicht vom Gastgeber war ungültig und wurde verworfen');
        return;
      }
      // W42: Regeln kommen ungeprüft aus dem Netz und landen als HTML am Tisch, also wie beim Gastgeber bereinigen
      m.s.rules = sanitizeRules(m.s.rules, undefined, m.s.game);
      // W38: Ausrüstung ebenso, die Menüs lesen sie (menuOf)
      m.s.players.forEach(cosmFix);
      G.last = m.s;
      // Auch am Gerät: Mitten in der Partie kommt er in keiner Ansicht, wer dann neu lädt und übernimmt, braucht ihn aber
      if (m.s.evening) LS.set('evening', [App.code, (G.evening = m.s.evening)]);
      // W27: Nach einer gescheiterten Übergabe spielt der alte Gastgeber weiter, der gelieferte Stand gilt nicht mehr
      dropHeir();
      const win = m.s.sh?.win;
      // Restzeit in lokale Uhrzeit umrechnen, sofort beim Empfang
      if (win && win.left != null) win.at = Date.now() + num(win.left);
      if (m.s.clock) m.s.clock.at = Date.now() + num(m.s.clock.left);
      const first = !App.view;
      try {
        applyView(m.s);
      } catch (e) {
        drawFail(e);
      }
      // W27: Ohne vorige Ansicht laufen keine Effekte, den Wechsel nach einem Absturz meldet dann diese Stelle
      if (G.note && first) lostNote(m.s);
      G.note = false;
      return;
    }
    case 'reject': {
      knockDone();
      // Mit Code rendert der Gast selbst, sonst steht der eigene Rückfall da (nie der Text vom Gastgeber, W44)
      const r = readReject(m, ctxOfView(App.view), NET_TEXT.joinFail);
      dlog('net', `Abgewiesen: ${r.text}${r.code ? ` [${r.code}]` : ''}`);
      if (r.code === 'net.hostOld') {
        waitHostReload();
        return;
      }
      // Nachweis abgelehnt: Schlüssel beim Gastgeber unbekannt (neuer Gastgeber nach Absturz) oder der Platz ist weg
      // (etwa offline geräumt und zurück in der Lobby). Der alte Schlüssel geht nie im Klartext raus
      const step = r.code === 'seat.taken' ? adoptStep(G.proofSent, G.adopt) : null;
      if (step) {
        LS.del('guest');
        if (step === 'adopt') {
          dlog('net', 'Schlüssel beim Gastgeber unbekannt, derselbe Platz mit frischem Schlüssel');
          // Der Schlüssel fürs Verzeichnis gilt beim Server weiter, bis der neue Gastgeber einen besseren schickt
          const { dirkey } = G;
          guestStart(App.code, App.name, App.me, genId('k'), true, true);
          Object.assign(G, { adopt: true, note: true, dirkey });
        } else {
          dlog('net', 'Platz beim Gastgeber weg, neu beitreten');
          guestStart(App.code, App.name, genId('p'), genId('k'), false);
        }
        return;
      }
      const back = { code: App.code, name: App.name };
      // Rausgeworfen: kein Fortsetzen (den Merker fürs Neuladen löscht showStartError) und der Code bringt nichts mehr
      const kicked = r.code === 'seat.kicked';
      if (kicked) LS.del('guest');
      guestFail(r.text, !keepsInvite(typeof m.msg === 'string' ? m.msg : undefined, r.code), r.code);
      if (kicked) $<HTMLInputElement>('#joincode').value = '';
      // Diese Seite ist älter als der Tisch: neu laden und danach von selbst wieder beitreten
      if (r.code === 'net.update') reloadSoon(newerThanMe(), back);
      return;
    }
    case 'err': {
      // W100: Ob dieses Konto setzen kann, weiß nur die eigene App (canStake), nie der Gastgeber
      if (/^stake\.(low|locked|refund)$/.test(String(m.e))) return;
      const r = readReject(m, ctxOfView(App.view), NET_TEXT.notNow);
      dlog('game', `Gastgeber lehnt ab: ${r.text}${r.code ? ` [${r.code}]` : ''}`);
      // Mit Code zeigt der Gast den Grund am Tisch (Karte wackelt, Hinweis am Stapel), sonst wie bisher als Toast
      const rj = asReject(m);
      if (rj) showReject(rj, rejectAct(m), r.text);
      else toast(r.text);
      App.busy = false;
      return;
    }
    case 'closed':
      dlog('net', 'Tisch aufgelöst');
      LS.del('guest');
      // W120: Mit eigenem Code, sonst liest man in der App nur den allgemeinen Satz
      guestFail(NET_TEXT.closed, true, 'net.closed');
      return;
    case 'replaced':
      guestFail(NET_TEXT.replaced, false, 'net.replaced');
      return;
    // W27: Übergabe an diesen Platz. Wer nicht übernimmt, sucht nach `moving` einfach weiter wie nach einem Neuladen
    case 'handover':
      void handover().then((h) => h.heirPart(m));
      return;
    case 'moving':
      dlog('net', 'Der Tisch zieht um');
      if (m.to === App.me) void handover().then((h) => h.heirMoving());
      else dropHeir();
      return;
    case 'dirkey':
      if (typeof m.k === 'string' && /^[0-9a-f]{24}$/.test(m.k)) G.dirkey = m.k;
      return;
  }
}

/** W27: Wer übernimmt hat, steht im letzten Eintrag `host` mit Grund `lost`. Nur melden, wenn er jetzt Gastgeber ist */
function lostNote(v: View): void {
  const e = v.log.filter((x) => x.k === 'host').at(-1);
  if (e?.k !== 'host' || e.why !== 'lost' || e.p !== v.host || e.p === App.me) return;
  const p = v.players.find((x) => x.id === e.p);
  if (p) hostNote(SEAT.hostBack(p.name));
}

/** Gastgeber mit älterer Version: Verbindung lösen und wie bei der Rückkehr weiter suchen, bis er neu geladen hat. */
function waitHostReload(): void {
  clearConnTo();
  G.pending = false;
  const c = G.conn;
  G.conn = null;
  safeClose(c);
  const { first, ...s } = hostOldSearch(G.oldAt, Date.now(), !G.resume && isApp() ? G.since : 0);
  if (first) {
    Object.assign(G, { resumeMs: RESUME_GIVEUP_MS }, s, {
      oldAt: s.since,
      resume: true,
      ever: false,
      notFound: 0,
      slowAt: 0,
      tryAt: 0,
    });
    resetTableUI();
    App.view = null;
    showScreen('wait');
  }
  setWait(UPD.hostReload, UPD.hostReloadSub);
  setNet('reconnecting');
  if (!searchCheck()) guestRetry();
}

export function guestStop(): void {
  G.stopped = true;
  dropHeir();
  knockDone();
  if (G.reTimer) clearTimeout(G.reTimer);
  G.reTimer = null;
  if (G.giveTo) clearTimeout(G.giveTo);
  G.giveTo = null;
  clearConnTo();
  G.pending = false;
  const c = G.conn;
  const p = G.peer;
  G.conn = null;
  G.peer = null;
  safeClose(c);
  safeDestroy(p, 300);
}

function knockDone(): void {
  if (G.knockTo) clearTimeout(G.knockTo);
  G.knockTo = null;
}

/** Tisch verlassen: dem Gastgeber Bescheid geben und die Verbindung beenden. */
export function guestLeave(): void {
  sendToHost({ t: 'bye' });
  LS.del('guest');
  guestStop();
}

/** Codes, nach denen die Einladung bleibt. */
const KEEP_INVITE: ReadonlySet<RejectCode> = new Set<RejectCode>([
  'seat.full',
  'seat.fullPlaying',
  'seat.slow',
  'seat.seal',
  'stake.soon',
  'stake.unpaid',
  'seat.knockLate',
  'seat.knockBusy',
  'net.oldPage',
  'net.update',
  'net.hostOld',
  'open.name',
  'open.private',
]);

/**
 * Abweisungen, nach denen die Einladung bleibt: Der Tisch ist voll (später klappt es vielleicht) oder eine der beiden
 * Seiten soll neu laden (dann braucht es den Code im Link). Mit Code entscheidet der Code. Ohne Code (Gastgeber von
 * 2.6) der Text, die drei Wortteile sind deshalb in src/content/texts/reject.ts eingefroren.
 */
export function keepsInvite(msg: string | undefined, code?: RejectCode | null): boolean {
  if (code) return KEEP_INVITE.has(code);
  return !!msg && /voll|alle Plätze sind besetzt|Lade die Seite neu/.test(msg);
}

/** Zurück zur Startseite mit Fehler. `endInv`: Der Tisch ist nicht zu erreichen, die Einladung endet. */
function guestFail(msg: string, endInv = false, code?: string | null): void {
  if (G.last) watch.last?.(G.last);
  resetTableUI();
  guestStop();
  App.role = null;
  $('#netbar').hidden = true;
  App.view = null;
  setNet('off');
  showScreen('start');
  renderResume();
  if (endInv) endInvite();
  showStartError(msg, code ?? undefined);
}
