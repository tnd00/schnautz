/*
 * Brücke zur Swift-Hülle (web-wuensche.md W1 bis W5, Stufe 2 dazu W5, W9, W12 bis W17, W19 bis W21): Swift ruft
 * window.schnautzFrame per evaluateJavaScript und hört über den Message-Handler `schnautz` auf Ereignisse. Befehle
 * nehmen denselben Weg wie die Knöpfe der Startseite (Name ins Feld, startHost oder startJoin), Spiel, KI und offen
 * danach über dieselben Aktionen wie die Lobby, nie am Kern vorbei. Lädt nur in der App nach (src/main.ts). Vertrag:
 * Abschnitt „Schnittstelle Stufe 2“ im Plan des Swift-Projekts, für die native Lobby (Stufe 3, lobby, leave, open)
 * „Schnittstelle“ in docs/plans/2026-12-09-lobby.md dort, JSON-Beispiele in tests/fixtures/bridge.
 * 2.17 (W22 bis W25): alle Einstellungen in prefs, Dev-Menü als Web-Bogen (sheet), Lobby-Musik in der Spielhalle
 * (hallMusic), Inhalte für native Bögen (get: rules, gamesettings, board, changelog). Die Daten kommen aus denselben
 * Quellen wie die Bögen im Web (src/ui/render/*-doc.ts), sie laden wie dort nach.
 * 2.18 (W26 bis W30): Schütteln aus der App (shake), Chat, Abstimmen und Emotes in der Lobby, Ereignisse host und
 * emote aus dem Verlauf, aktive Sonderregeln im Lobby-Block.
 * 2.19 (Paket 2): Gerätekennung `dev` an Chat und Emotes, Chat melden (W34), Blockierte mit Namen (W18), Brückenversion
 * (W35), Meldungen am Tisch als cue (W10), Rahmen offen (W11), Ergebnis der Partie (W36).
 * 2.20 (Paket 3): Konto-Kennung (account, W37), Einsatz beim Aufmachen (host mit stake, W37), Ausrüstung (cosmetics, W38).
 * 2.23 (W58): Avatar in cosmetics.equip.avatar, zurück an die App in lobby.seats[] und party.seats[] als `avatar`.
 * 2.25 (W69): Premium-Abzeichen als cosmetics.badge, zurück in lobby.seats[] und party.seats[] als `badge: true`.
 * 2.28 (W94): gespeicherter Tisch als `saved` auf dem Startbildschirm, zurück mit resume.
 * Konto und Ausrüstung merkt die Brücke und schickt sie an jedem Tisch einmal an den eigenen Platz.
 */
import type { Klemmt } from './klemmt';
import type { Meldung } from './tisch/meldung';
import { chatText } from '../content/chat-text';
import { APP_VERSION } from '../content/version';
import { ctxOfState, rejectText } from '../content/texts';
import { BRIDGE_TEXT } from '../content/texts/ui-core';
import { frameState, send } from '../core/api';
import { act } from '../game/actions';
import { EMOTE_GAP_MS, KNOCK_MS, MIN_SEATS, STAKES, TOSS_GAP_MS } from '../game/constants';
import { cosmOf, isPhrase, phraseTier } from '../game/cosmetics';
import { asEvening, eveningRows, myHeart, playedSeats, SHOW_OF, type EveningOut } from '../game/evening';
import { abortable } from '../game/abort';
import { abortResultOf, lastResultOf, matchOf, resultOf, type GameResult } from '../game/result';
import { forCoins, GAME_INFO, isGame } from '../game/games';
import { between, startPlan } from '../game/seats';
import { isAcc, maxSeats, seatLimit, tableMax } from '../game/state';
import { canRespin, showFew, wheelOf } from '../game/show';
import type { Action, CosmIn, Evening, GameKind, LogEntry, Show, View } from '../game/types';
import { autoStart, stopAutoStart } from '../net/autostart';
import { deviceHash } from '../net/device';
import { dirListing, report } from '../net/directory';
import { SETS } from '../net/dispatch';
import { G } from '../net/guest';
import { H, hostCommit } from '../net/host';
import { noLive } from '../net/nolive';
import { cleanCode, cleanName } from '../net/ids';
// Trägt die Spielshow ein, in der App ist sie damit immer da
import { SHOW_MS } from '../net/show';
import { asSavedGuest, asSavedHost, GUEST_RESUME_MS, HOST_RESUME_MS } from '../net/protocol';
import { blockDh, blockedList, unblockDh } from '../open/blocked';
import { App, watch, type NetState, type Role } from '../ui/app';
import { offeredGames } from '../ui/app-games';
import { muted } from '../ui/blocked';
import { burst } from '../ui/burst';
import { boardView } from '../ui/ceremony';
import { $ } from '../ui/dom';
import { onCue, type CueEvent } from '../ui/feedback';
import { setFrameOpen } from '../ui/frame-pause';
import { gameMissing, lazyUI, loadGame, lobbyUI } from '../ui/game-ui';
import { pById } from '../ui/helpers';
import {
  cancelConnect,
  askLeave,
  leaveTable,
  resumeGuest,
  resumeHostHere,
  startHost,
  startJoin,
  toggleSb,
  toggleSound,
} from '../ui/events';
import { designOf, setCosmLook, setDeck, setLook, type Design } from '../ui/look';
import { callSecs, nextSecs } from '../ui/nextround';
import { loadGuard, openCmd } from '../ui/open';
import { applyCalm, prefs, setPref, type Prefs } from '../ui/prefs';
import { screenNow, type Screen } from '../ui/screens';
import { lastGame } from '../ui/start';
import { LS, seenAt, SS } from '../ui/storage';
import { BRIDGE_VERSION } from './bridge-version';
import { checkApp, reloadApp } from '../ui/update';
import {
  MUSIC_FAV,
  MUSIC_HALL,
  MUSIC_PAUSE,
  musicDuck,
  musicSync,
  noteInput,
  renderSoundBtn,
  restartAudio,
  setSbVolume,
  unlockAudio,
} from '../ui/sound';

export { BRIDGE_VERSION };

type Grund = 'name' | 'verhalten' | 'spam';
/** W37: `stake` (Grundeinsatz aus STAKES) nur mit `open`, sonst error stake.invalid */
type HostCmd = {
  t: 'host';
  name: string;
  game?: GameKind;
  open?: boolean;
  bots?: boolean;
  autostart?: number;
  stake?: number;
};
/** Ton bei deinem Zug wie im Web-Teil */
type TurnTone = Prefs['turnTone'];
type Calm = Prefs['calm'];
type Deck = Prefs['deck'];
/** Alle Schalter der Bögen Ton, Bedienung und Design (W22), Lautstärken 0 bis 100 */
export interface BridgePrefs {
  look: Design;
  sound: boolean;
  haptic: boolean;
  soundboard: boolean;
  auto: boolean;
  deck: Deck;
  volume: number;
  turnTone: TurnTone;
  music: boolean;
  musicVol: number;
  musicTable: boolean;
  tableVol: number;
  calm: Calm;
  drag: boolean;
  dragSame: boolean;
  hitZones: boolean;
  zoom: boolean;
  shake: boolean;
  dev: boolean;
}
type PrefsCmd = { t: 'prefs' } & Partial<BridgePrefs>;
type GetWhat = 'rules' | 'gamesettings' | 'board' | 'changelog' | 'verlauf';
type GetCmd = { t: 'get'; what: GetWhat; game?: GameKind };

export type BridgeCommand =
  | HostCmd
  | { t: 'act'; a: Action }
  | { t: 'join'; code: string; name: string; fromList?: boolean }
  /** W94: Zurück an den gespeicherten Tisch (`state.saved`), sonst error resume.gone. Weiter wie beim Beitreten */
  | { t: 'resume'; code: string }
  | { t: 'answer'; yes: boolean }
  /** W34: `kind: 'chat'` mit `text` meldet eine Chatnachricht, auch an privaten Tischen */
  | { t: 'report'; code: string; name: string; grund: Grund; gemeldet?: string; kind?: 'chat'; text?: string }
  /** W18: `name` merkt die Blockierliste, ohne ihn der Name am Tisch */
  | { t: 'block'; dh: string; name?: string }
  | { t: 'unblock'; dh: string }
  | PrefsCmd
  | { t: 'lang'; lang: string }
  /** W100: `why` geht ohne Rückfrage, der Server hat das Setzen abgelehnt. Der Gastgeber übergibt geordnet */
  | { t: 'leave'; why?: 'stake' }
  /** `stake` (aus STAKES) nur mit `on: true`: Eine private Party geht auf und spielt ab dann um Coins */
  | { t: 'open'; on: boolean; stake?: number }
  | { t: 'sheet'; name: string }
  | { t: 'hallMusic'; on: boolean }
  /** W77: Musik pausieren, solange die App ein Stück vorspielt */
  | { t: 'musicPause'; on: boolean }
  | GetCmd
  /** W26: Schütteln, das die App selbst erkennt (CoreMotion) */
  /** W87: `finger` rührt am nativen Tisch den Becher, das geht auch ohne „Schütteln zum Würfeln“, stop endet ohne Wurf */
  | { t: 'shake'; phase: 'start' | 'end' | 'stop'; finger?: true }
  /** W68: Die App zeigt das Verbinden selbst, der Web-Teil hält seinen Wartebildschirm leer */
  | { t: 'nativeWait'; on: boolean }
  /** W72: Musik `sec` Sekunden still (oder mit `dim` nur leiser), 0 hebt auf */
  | { t: 'duck'; sec: number; dim: boolean }
  /** W28: Lobby. emote ohne `to` ist ein Emote (EMOTES), mit `to` ein Wurf (TOSS_ITEMS) auf diesen Platz */
  | { t: 'chat'; text: string; phrase?: string }
  | { t: 'vote'; game: GameKind | null }
  | { t: 'emote'; id: string; to?: string }
  /** W40: Herz des Abends an eine Zeile von `lobby.evening.rows`, `null` nimmt es zurück */
  | { t: 'heart'; to: string | null }
  /** Spielshow: Gastgeber, `of` 3, 5 oder 7 Spiele, 0 heißt „Ohne Ende“. `off` nimmt Spiele vom Rad, ohne bleibt es dabei */
  | { t: 'show'; of: number; off?: GameKind[] }
  /** Spielshow: die laufende ändern, Sterne und gespielte Spiele bleiben */
  | { t: 'showset'; of?: number; off?: GameKind[] }
  /** Spielshow: Rad drehen und „Jetzt Finale“ (Gastgeber) */
  | { t: 'spin' | 'finale' }
  /** W11: Ein Menü oder Bogen der App liegt über dem Tisch, Gesten und Hinweise pausieren */
  | { t: 'frame'; open: boolean }
  /** W37: Konto-Kennung aus Supabase Auth (UUID), `null` meldet ab. Nach jedem ready und bei Änderung */
  | { t: 'account'; id: string | null }
  /** 2.30: Antwort auf die Nachricht `beleg` mit demselben Wert. `ok`: Der Server hat die Anmeldung angenommen */
  | { t: 'beleg'; beleg: string; ok: boolean }
  /** W100: Warum dieses Konto gerade nicht setzen kann, leer wenn es geht. Nach jedem ready und bei Änderung */
  | { t: 'canStake'; why: typeof App.noStake }
  /** W38: eigene Ausrüstung mit vollen Kennungen (`design.sticker`), `visible` (Premium) zeigt sie auch anderen */
  | { t: 'cosmetics'; equip: CosmIn; visible: boolean; badge?: boolean; empty?: true; musik?: string }
  /** W51: Ja oder Nein zur Anfrage aus dem Ereignis knock, die erste Antwort zählt (Tisch oder App) */
  | { t: 'knock'; id: string; ok: boolean }
  /** W102: Jetzt auf den Stand aus dem Ereignis update umschalten. Die Seite lädt neu und meldet wieder ready */
  | { t: 'update' }
  /** W78: Tischsprache, geprüft im nachgeladenen Stück src/native/tisch */
  | { t: 'tisch'; x: TischCmd };

/**
 * Befehle der Tischsprache (v1.md und glocke-tisch.md im Swift-Repo). Nur was hier steht, kommt am Tisch an. `command`
 * (tisch/index.ts) und `zeit` nehmen nur diese Namen, ein vergessener ist ein Typfehler: Bis 2.38 fehlten hier die vier
 * von Klingelstreich und in der App kam kein Schlag an
 */
export const TISCH_T = [
  ...(['tisch', 'antippen', 'ablegen', 'knopf', 'geste', 'daneben'] as const),
  ...(['gesehen', 'gelesen', 'klingeln', 'still'] as const),
] as const;
export type TischT = (typeof TISCH_T)[number];
export type TischCmd = Record<string, unknown> & { t: TischT };
const isTisch = (o: Record<string, unknown>): o is TischCmd => TISCH_T.includes(o.t as TischT);

export interface BridgeGame {
  id: string;
  name: string;
  aka: string;
  /** `false`: Um Coins geht es hier nie. Fehlt sonst */
  coins?: false;
  tag: string;
  mark: string;
  category: string;
  color: string;
  min: number;
  max: number;
}

export interface BridgeLobby {
  /** W54: `dh` ist die Gerätekennung als Hash zum Melden und Blockieren, leer bei KI und wenn unbekannt */
  seats: {
    id: string;
    name: string;
    bot: boolean;
    host: boolean;
    me: boolean;
    online: boolean;
    ready: boolean;
    dh: string;
    /** W58: Avatar als Kennung (`avatar.🦊`), fehlt ohne Avatar oder wenn der Platz seine Kosmetik nicht zeigt */
    avatar?: string;
    /** W69: Premium-Abzeichen (Krone neben dem Namen), fehlt ohne */
    badge?: true;
    /** W100: nur am eigenen Platz, sobald das Konto beim Gastgeber dort steht. Vorher geht um Coins kein `ready` */
    acc?: true;
    /** W100: nur beim Gastgeber in der Lobby: Diese Person hat kein Konto dabei, um Coins spielt sie nicht mit */
    coins?: false;
  }[];
  /**
   * W100: Uhr um den Einsatz, fehlt ohne. `guests`: `wait` verliert nach `secs` den Platz, `host`: Der Gastgeber fehlt,
   * danach übernimmt jemand anderes, `start`: Alle sind bereit, es geht gleich los. Wer selbst fehlt, bekommt in `secs`
   * die eigene Frist, sonst ist es die letzte. Immer die Restzeit
   */
  call?: { who: 'guests' | 'host' | 'start'; secs: number; wait: string[] };
  /**
   * 2.30: Um Coins wartet der Tisch gerade auf den Server, etwa bis zu 75 s nach einem Absturz. Dann läuft keine Uhr und
   * es liegt an niemandem am Tisch. `long`: schon über 90 Sekunden. Fehlt sonst
   */
  hold?: 'wait' | 'long';
  /** seatLimit: so viele Plätze hat der Tisch gerade */
  limit: number;
  /** Leute von bis für das gewählte Spiel an diesem Tisch, offen höchstens 6 */
  min: number;
  max: number;
  /** Gastgeber darf jetzt starten, sonst der Grund als Ablehnungscode ('' wenn canStart) */
  canStart: boolean;
  startWhy: string;
  /** Freie Plätze beim Start mit KI füllen */
  fill: boolean;
  /** Sekunden bis zum Autostart, 0 wenn keiner läuft */
  countdown: number;
  /**
   * W28: die letzten Chat-Nachrichten, Blockierte fehlen. `id` ist die Nummer im Verlauf, `at` ms beim Gastgeber (0 ohne
   * Uhr), `dev` die Gerätekennung des Absenders zum Blockieren (W34, leer wenn unbekannt)
   */
  chat: { id: number; name: string; text: string; phrase?: string; at: number; me: boolean; dev: string }[];
  /** W28: Stimmen je Spiel (nur Spiele mit Stimmen), in der Reihenfolge der angebotenen Spiele. `ids` wie in `seats` */
  votes: { game: GameKind; count: number; ids: string[] }[];
  myVote: GameKind | null;
  /** W30: Titel der aktiven Sonderregeln, wie rules.sonder[].title */
  sonder: string[];
  /**
   * W33: Bilanz des Abends (src/game/evening.ts). `since` ms beim Gastgeber (0 unbekannt), `games` Partien, eine Zeile
   * je Person (höchstens 16), `me` die eigene, dazu Tipps und Herzen (W40). `myHeart` ist die Zeile, der das eigene
   * Herz gehört, fehlt ohne. Die Wertung macht die App
   */
  evening: {
    since: number;
    games: number;
    /** `stars` und `newStars` (aus dem letzten Spiel) nur in einer Show und nur bei denen, die um Sterne spielen */
    rows: (EveningOut & { me: boolean; stars?: number; newStars?: number })[];
    myHeart?: string;
    show?: BridgeShow;
  };
}

/** Party als Spielshow, ohne ist sie „Ohne Ende“. Kennungen meinen Zeilen des Abends */
export interface BridgeShow {
  of: number;
  /** Beendete Spiele der Reihe nach */
  played: GameKind[];
  at: Show['at'];
  /** Nur in `rad`: bis alle in der Lobby mit dem gezogenen Spiel sitzen. Danach geht nichts von allein weiter */
  secs?: number;
  next?: GameKind;
  /** Felder des Rads, vor dem Drehen mit den Stimmen von jetzt */
  wheel: { game: GameKind; weight: number }[];
  /** Stelle im gezogenen Feld, 0 bis 1 */
  pos?: number;
  /** Zählt jede Drehung */
  spin: number;
  /** Neu drehen geht noch (einmal je Show, nach einem Abbruch immer), in `rad` erst nach `SHOW_MS.spin` */
  canRespin: boolean;
  /** Spiele, die der Gastgeber vom Rad genommen hat */
  off: GameKind[];
  /** Zu wenige am Tisch, es geht erst weiter, wenn jemand dazukommt */
  few: boolean;
  /** Allein gegen die KI: Sie spielt um Sterne mit, steht auf der Treppe und kann den Abend gewinnen */
  ki: boolean;
  /** Nur im Finale. `t` ist `liebling`, `pech`, `hellseher` oder ein Weg der Herausforderungen (`durak.abwehr`) */
  bonus: NonNullable<Show['bonus']>;
  /** Erste und Letzte im letzten Spiel, in `wahl` und `finale` */
  result?: { first: string[]; last: string[] };
  winners?: string[];
}

/** W41: Plätze und Stimmen, solange eine Partie läuft (die Lobby fehlt dann), für „Wer ist da“ und „Als Nächstes“ */
export interface BridgeParty {
  seats: BridgeLobby['seats'];
  call?: BridgeLobby['call'];
  hold?: BridgeLobby['hold'];
  limit: number;
  votes: BridgeLobby['votes'];
  myVote: GameKind | null;
}

/** W94: Tisch, an den es nach einem Neustart von App oder Web-Teil zurückgeht */
export interface BridgeSaved {
  role: 'host' | 'guest';
  code: string;
  /** Spiel, laufende Partie und Einsatz kennt nur der Gastgeber */
  game?: GameKind;
  /** Zuletzt am Tisch, ms */
  at: number;
  running?: boolean;
  stake?: number;
}

export interface BridgeState {
  screen: Screen;
  role: Role;
  code: string;
  net: NetState;
  /** W116: nur beim Verbinden (`wait`) als Gast, der Gastgeber hat eine ältere Version und muss erst neu laden */
  hostOld?: true;
  /** Gemerkter Name, leer wenn keiner */
  name: string;
  version: string;
  game: string | null;
  phase: string | null;
  /** Zahl der Plätze in der Ansicht, 0 ohne Ansicht */
  seats: number;
  /** rules.open des aktuellen Tisches, false ohne Tisch */
  open: boolean;
  /** Offen geboren (rules.fixed: Gleich spielen, Spiel-Seite, host mit open), W70: nie die offen gestellte Party */
  fixedGame: boolean;
  /** W66, W70: Gerade sitzt ein Fremder aus der Liste, zumachen geht nicht (rules.locked), fällt zurück, sobald er geht */
  openLocked: boolean;
  /** Gerätekennung (deviceHash), leer bis bekannt */
  device: string;
  /** W18: blockierte Geräte mit dem zuletzt gesehenen Namen ('' wenn keiner bekannt) */
  blocked: { dh: string; name: string }[];
  lastGame: string;
  prefs: BridgePrefs;
  /** Angebotene Spiele mit Steckbrief und Leute von bis */
  games: BridgeGame[];
  /** Nur in der Lobby (native Lobby, Stufe 3), sonst fehlt das Feld */
  lobby?: BridgeLobby;
  /** W41: nur während einer Partie, wenn die Lobby fehlt */
  party?: BridgeParty;
  /** W37: Grundeinsatz des offenen Tisches, fehlt ohne */
  stake?: number;
  /**
   * W37: Schlüssel der laufenden Partie wie später in `result` (table, n), nur außerhalb der Lobby. W100: `own` nur mit
   * Einsatz, true, wenn an diesem Gerät jemand für diese Partie zugesagt hat (`noteYes`). Nur dann setzt die App.
   * Q36: `stakers`, so viele haben gesetzt, auch wer seitdem ging. Fehlt, solange es nicht sicher ist, und dient nur der
   * Anzeige. Seit 2.46 auch bei Gästen, dort kommt die Zahl ungeprüft vom Gastgeber
   * R1: `solo` heißt, diese Partie begann mit nur einem Menschen und geht für niemanden um Coins, auch nicht für Dazukommende
   */
  match?: { table: string; n: number; own?: boolean; solo?: true; stakers?: number };
  /**
   * W134: nur beim Gastgeber eines offenen Tisches, der gerade nicht in der Liste steht. `missing` kann gleich vorbei
   * sein, bei `gone` gehört der Eintrag jemand anderem. Fehlt sonst, auch bei einer Störung
   */
  listing?: 'missing' | 'gone';
  /** W94: nur auf dem Startbildschirm und nur, wenn es einen Tisch zum Zurückkehren gibt */
  saved?: BridgeSaved;
}

type Op =
  | 'host'
  | 'join'
  | 'resume'
  | 'report'
  | 'act'
  | 'leave'
  | 'open'
  | 'sheet'
  | 'get'
  | 'shake'
  | 'chat'
  | 'vote'
  | 'emote'
  | 'heart'
  | 'show'
  | 'showset'
  | 'spin'
  | 'finale'
  | 'account'
  | 'cosmetics'
  | 'knock'
  | 'bridge'
  | 'update'
  | 'tisch';
type Msg =
  | Klemmt
  | { e: 'ready'; state: BridgeState; bridge: number; tisch?: number }
  | { e: 'state'; state: BridgeState }
  /** W102: Der neue Stand `build` ist geladen, umgeschaltet wird erst mit dem Befehl update. Kommt mehrmals, auch nach jedem ready */
  | { e: 'update'; build: string }
  | { e: 'busy'; op: Op }
  /** `ms`: Restzeit bei toss.cool und emote.cool (W81) */
  | { e: 'error'; op: Op; code: string; text: string; min?: number; max?: number; ms?: number }
  | { e: 'ask'; op: Op; text: string; yes: string; no: string }
  | { e: 'halle' }
  | { e: 'sheet'; name: string; open: true }
  | { e: 'sheet'; open: false }
  | { e: 'data'; what: GetWhat; game?: GameKind; data: unknown }
  /** W27: `name` ist neuer Gastgeber */
  | { e: 'host'; name: string }
  /** W28: Emote (`to` null) oder Wurf in der Lobby, `from` und `to` sind Platz-IDs, `id` wie im Befehl emote */
  | { e: 'emote'; from: string; to: string | null; id: string; dev: string }
  /** W10: Meldung am Tisch in ihrer Stufe, `kind` die Logart oder `hint` */
  | ({ e: 'cue' } & CueEvent)
  /**
   * W36: Ergebnis der eigenen Partie, einmal je Partieende. W37 Fall 12: `abort` nach Abbruch mit Einsatz. W97: `late`,
   * wenn das Gerät das Ende verpasst hat und das Ergebnis nachkommt
   */
  | ({ e: 'result'; abort?: true; late?: true } & GameResult)
  /**
   * Frage 87: Die Person ging selbst mitten aus einer Partie um Coins (table und n wie in `result`). Der Server muss
   * dann nicht mehr auf ihre Meldung warten. Nicht, wenn die Uhr oder ein fehlender Einsatz sie vom Platz nahm
   */
  | { e: 'left'; table: string; n: number }
  /** Frage 106: Für diese Partie um Coins kommt von diesem Gerät sicher kein Ergebnis mehr, es zählt, was die anderen melden */
  | { e: 'ohne'; table: string; n: number }
  /** W51: Beim Gastgeber klopft `name` an (mitten in der Partie, privater Tisch), Antwort mit dem Befehl knock */
  | { e: 'knock'; id: string; name: string; secs: number }
  /** W91: Dieses Gerät klopft selbst an und wartet höchstens `secs`. Nach einem Abriss kommt es neu, die Zeit beginnt von vorn */
  | { e: 'knocking'; secs: number }
  /** W51: Die Anfrage ist vorbei: Ja, Nein, Zeit um oder Gast, Partie oder Gastgeber weg */
  | { e: 'knockEnd'; id: string; why: 'yes' | 'no' | 'late' | 'gone' }
  /**
   * 2.30: Dieses Gerät sitzt als Gast an einem Tisch um Coins. Die App meldet ihr Konto mit diesem Wert an
   * (`konto_platz`, Code aus ihrem eigenen Stand) und antwortet mit dem Befehl beleg. Erst danach geht das Konto an den
   * Platz. Kommt nach jeder neuen Verbindung und mehrmals, wenn die Antwort fehlt oder nein heißt
   */
  | { e: 'beleg'; beleg: string }
  /** W68: Der Tisch steht (Lobby oder Partie sichtbar), je Ankunft einmal, auch nach Neuladen und Gastgeberwechsel */
  | { e: 'connected'; code: string; role: 'host' | 'guest' }
  /** W78: Das Web zeichnet diese Partie nicht als Szene */
  | { e: 'tisch'; an: false; grund: 'spiel' | 'fehler' }
  /** W84: Klang am Tisch, solange die App Szenen zeigt, auch der eigene. `id` ohne Vorsatz (`horn`), den Ton spielt das Web */
  | { e: 'klang'; from: string; id: string }
  /** W81: Meldung am Tisch mit Text, nur solange die App Szenen zeigt */
  | Meldung;

/** Den Takt als Netz für Änderungen ohne Haken (etwa eine Ansicht, die ein Shithead-Ablauf zurückhält) */
const TICK_MS = 250;
const AGAIN = BRIDGE_TEXT.again;
/** So lange gilt eine Ablehnung als Antwort auf den Zug aus der App (W21), beim Gast samt Weg zum Gastgeber */
const ACT_MS = 5000;

/** Steckbrief aus src/content/games.json (seit Hub Stufe 0), dieselben Felder wie auf Startseite und in der Lobby */
export const gameInfo = (g: GameKind): BridgeGame => {
  const { name, aka, tag, mark, category, color } = GAME_INFO[g];
  // Ohne `coins` geht es um Coins, so brauchen ältere Spiele kein Feld
  const coins = forCoins(g) ? {} : { coins: false as const };
  return { id: g, name, aka, tag, mark, category, color, min: MIN_SEATS, max: maxSeats(g), ...coins };
};

/** Warum der Startknopf der Lobby nicht geht, wie startBar in src/ui/render/lobby.ts und case 'start' in act() */
function startWhy(v: View, host: boolean): string {
  if (!host) return 'any.hostOnly';
  if (v.phase !== 'lobby') return 'any.running';
  // In der Show dreht „Spiel starten“ das Rad, das nimmt nur Spiele, die mit so vielen gehen
  const at = v.evening?.show?.at;
  if (at && at !== 'finale') return showFew(v) ? 'show.few' : '';
  if (v.players.length > maxSeats(v.game)) return 'seat.tooMany';
  return startPlan(v).n < MIN_SEATS ? 'seat.tooFew' : '';
}

/** So viele Chat-Nachrichten trägt der Lobby-Block (W28) */
const CHAT_MAX = 30;

/** Fremde Konten zeigt die Ansicht in der Lobby nicht, beim Gastgeber steht der ganze Stand */
const hasCoins = (id: string): boolean => H.coins.has(id) || !!H.st?.players.some((p) => p.id === id && p.acc);

const seatsOf = (v: View, me: string): BridgeLobby['seats'] =>
  v.players.map((p) => ({
    id: p.id,
    name: p.name,
    bot: !!p.bot,
    host: p.id === v.host,
    me: p.id === me,
    online: p.online,
    ready: p.ready,
    dh: p.bot ? '' : (p.dh ?? ''),
    // Fremde nur mit vis (das regelt viewFor), der eigene immer
    ...(p.cosm?.avatar ? { avatar: `avatar.${p.cosm.avatar}` } : {}),
    ...(p.cosm?.badge ? { badge: true as const } : {}),
    ...(p.id === me && p.acc ? { acc: true as const } : {}),
    ...(App.role === 'host' && v.phase === 'lobby' && !p.bot && p.id !== me && !hasCoins(p.id)
      ? { coins: false as const }
      : {}),
  }));

/** W100: heruntergezählt wie der Countdown, dazu `hold` (2.30) */
function callOf(v: View): Pick<BridgeLobby, 'call' | 'hold'> {
  const wait = v.call?.wait;
  const hold = v.hold ? { hold: v.hold } : {};
  if (!wait) return hold;
  return {
    ...hold,
    call: { who: !wait.length ? 'start' : wait.includes(v.host) ? 'host' : 'guests', secs: callSecs(), wait },
  };
}

const votesOf = (v: View): BridgeLobby['votes'] => {
  const von = (game: GameKind): string[] => v.players.map((p) => p.id).filter((id) => v.votes?.[id] === game);
  return offeredGames()
    .map((game) => ({ game, count: von(game).length, ids: von(game) }))
    .filter((x) => x.count > 0);
};

function partyOf(v: View, me: string): BridgeParty {
  return {
    seats: seatsOf(v, me),
    ...callOf(v),
    limit: seatLimit(v),
    votes: votesOf(v),
    myVote: v.votes?.[me] ?? null,
  };
}

/** W63: Phrasentexte laden nach (initBridge), bis dahin trägt der Lobby-Chat nur den Text */
let phr: typeof import('../content/texts/quick') | null = null;
const phraseField = (text: string): { phrase?: string } => {
  const n = phr?.phraseOf(text);
  return n ? { phrase: `phrase.${n}` } : {};
};

/** Letzte Chatzeilen für die Lobby und, mit `platz`, für die Szene am Tisch (W81) */
function chatOf(v: View, me: string): (BridgeLobby['chat'][number] & { platz?: string })[] {
  return v.log
    .filter((e): e is Extract<LogEntry, { k: 'chat' }> => e.k === 'chat' && !muted(v, e))
    .slice(-CHAT_MAX)
    .map((e) => ({
      id: e.n,
      name: e.name ?? '',
      text: chatText(e),
      // W63: Kennung, wenn der Text eine Phrase ist, damit die App sie in ihrer Sprache zeigt
      ...(e.ph && isPhrase(e.ph) ? { phrase: `phrase.${e.ph}` } : phraseField(e.text)),
      at: e.at ?? 0,
      me: e.p === me,
      dev: devOf(v, e),
      ...(v.phase !== 'lobby' && pById(v, e.p) ? { platz: e.p } : {}),
      // W105: am Tisch die Seltenheit eines Kurzspruchs wie in Blase und Verlauf (phraseTier), sonst fehlt sie
      ...(v.phase !== 'lobby' && phraseTier(e.ph) ? { seltenheit: phraseTier(e.ph) } : {}),
    }));
}

function lobbyOf(v: View, me: string, host: boolean): BridgeLobby {
  const why = startWhy(v, host);
  return {
    seats: seatsOf(v, me),
    ...callOf(v),
    limit: seatLimit(v),
    min: MIN_SEATS,
    max: tableMax(v),
    canStart: !why,
    startWhy: why,
    fill: !!v.rules.fill,
    // Restzeit vom Gastgeber (v.next, autostart.ts), heruntergezählt wie in der Web-Lobby
    countdown: v.next != null ? nextSecs() : 0,
    chat: chatOf(v, me),
    votes: votesOf(v),
    myVote: v.votes?.[me] ?? null,
    // screenNow heißt erst lobby, wenn ihr Stück da ist (render/index.ts)
    sonder: (lobbyUI()?.deviationNotes(v.rules, v.game) ?? []).map((n) => n.title),
    evening: eveningOf(v, me),
  };
}

/**
 * W34: Gerätekennung zu einem Eintrag im Verlauf, leer wenn unbekannt, bei einer KI und wenn der Platz inzwischen
 * jemand anderem gehört (Name passt nicht mehr). Wer ging, behält `dh` am Platz, seine alten Zeilen tragen es weiter
 */
function devOf(v: View, e: LogEntry, bot = e.k === 'chat' && !!e.bot): string {
  const p = pById(v, e.p);
  return !p || bot || p.name !== e.name ? '' : (p.dh ?? '');
}

/** Ende der Frist der Show auf dieser Uhr, kleine Unterschiede zwischen zwei Ansichten verschieben sie nicht */
const SHOWN = { v: null as View | null, at: 0 };
function showSecs(v: View): number {
  if (SHOWN.v !== v) {
    const at = v.show == null ? 0 : Date.now() + v.show;
    if (!at || Math.abs(at - SHOWN.at) > 700) SHOWN.at = at;
    SHOWN.v = v;
  }
  return SHOWN.at ? Math.max(0, Math.ceil((SHOWN.at - Date.now()) / 1000)) : 0;
}

function showOut(v: View, ev: Evening, s: Show): BridgeShow {
  const { at, next, res } = s;
  const free = at === 'start' || at === 'wahl' || at === 'halt';
  // `ev` ist geprüft, die Ansicht nicht
  const wheel = free ? wheelOf({ ...v, evening: ev }, next) : (s.w ?? []);
  return {
    of: s.of,
    played: s.done,
    at,
    ...(v.show == null ? {} : { secs: showSecs(v) }),
    ...(next ? { next } : {}),
    wheel: wheel.map(([game, weight]) => ({ game, weight })),
    ...(s.pos === undefined ? {} : { pos: s.pos }),
    spin: s.dreh,
    canRespin: canRespin(s),
    off: s.off ?? [],
    few: at !== 'finale' && showFew(v),
    ki: !!s.ki,
    bonus: s.bonus ?? [],
    ...(res && (at === 'wahl' || at === 'finale') ? { result: { first: res[0], last: res[1] } } : {}),
    ...(s.win ? { winners: s.win } : {}),
  };
}

/** W33: Die Ansicht kommt vom Gastgeber, ungeprüft wie alles aus dem Netz */
function eveningOf(v: View, me: string): BridgeLobby['evening'] {
  const ev = asEvening(v.evening);
  const show = ev?.show;
  const rows = eveningRows(ev, v.players).map(({ id, name, bot, ...r }) => {
    const { s, sn = 0 } = (show && ev.rows.find((x) => x.id === id)) || {};
    const stars = s === undefined ? {} : { stars: s, ...(show?.at === 'start' ? {} : { newStars: sn }) };
    return { id, name: cleanName(name), bot, me: id === me, ...r, ...stars };
  });
  const heart = myHeart(ev, v.players, me);
  return {
    since: ev?.since ?? 0,
    games: ev?.games ?? 0,
    rows,
    ...(heart && rows.some((r) => r.id === heart) ? { myHeart: heart } : {}),
    ...(show ? { show: showOut(v, ev, show) } : {}),
  };
}

let device = '';

const pct = (x: number): number => Math.round(x * 100);

/** Alle Einstellungen für Swift (W22), Lautstärken als Prozent */
function prefsOf(p: Prefs): BridgePrefs {
  return {
    look: designOf(p),
    sound: !App.muted,
    haptic: p.haptic,
    soundboard: !App.sbOff,
    auto: p.auto,
    deck: p.deck,
    volume: pct(p.volume),
    turnTone: p.turnTone,
    music: p.music,
    musicVol: pct(p.musicVol),
    musicTable: p.musicTable,
    tableVol: pct(p.tableVol),
    calm: p.calm,
    drag: p.drag,
    dragSame: p.dragSame,
    hitZones: p.hitZones,
    zoom: p.zoom,
    shake: p.shake,
    dev: !!LS.get('dev', false),
  };
}

/** W94: gespeicherte Tische, der jüngste zuerst. Gastgeber 24 Stunden, Gast 12 wie die Karten der Startseite */
function savedTables(): BridgeSaved[] {
  const now = Date.now();
  const out: BridgeSaved[] = [];
  const hs = asSavedHost(LS.get<unknown>('host', null));
  if (hs) {
    const { game, rules } = hs.st;
    const at = seenAt(hs.code, hs.ts);
    if (now - at < HOST_RESUME_MS)
      out.push({
        role: 'host',
        code: hs.code,
        ...(isGame(game) ? { game } : {}),
        at,
        running: abortable(hs.st),
        ...(rules?.stake ? { stake: rules.stake } : {}),
      });
  }
  const gs = asSavedGuest(LS.get<unknown>('guest', null));
  if (gs) {
    const at = seenAt(gs.code, gs.ts);
    if (now - at < GUEST_RESUME_MS) out.push({ role: 'guest', code: gs.code, at });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Der gespeicherte Stand ist groß und der Takt kurz: einmal je Besuch des Startbildschirms lesen */
let savedMemo: BridgeSaved[] | null = null;
function savedNow(): BridgeSaved | undefined {
  if (screenNow !== 'start' || App.role) savedMemo = null;
  else savedMemo ??= savedTables();
  return savedMemo?.[0];
}

export function bridgeState(): BridgeState {
  const f = frameState();
  const p = prefs();
  const saved = savedNow();
  const listing = f.role === 'host' && H.st ? dirListing(H.st) : undefined;
  return {
    screen: screenNow,
    role: f.role,
    code: f.code,
    net: f.net,
    // Als Gastgeber nie: Der Merker bleibt nach einem gescheiterten Beitritt stehen
    ...(screenNow === 'wait' && f.role === 'guest' && G.oldAt ? { hostOld: true as const } : {}),
    name: cleanName(LS.get<string>('name', '')),
    version: APP_VERSION,
    game: f.view?.game ?? null,
    phase: f.view?.phase ?? null,
    seats: f.view?.players.length ?? 0,
    open: !!f.view?.rules.open,
    // W70: offen geboren (Gleich spielen, Spiel-Seite, host mit open), eine offen gestellte Party zählt nicht
    fixedGame: !!f.view?.rules.fixed,
    openLocked: !!f.view?.rules.locked,
    device,
    blocked: blockedList(),
    lastGame: lastGame(),
    prefs: prefsOf(p),
    games: offeredGames().map(gameInfo),
    ...(screenNow === 'lobby' && f.view ? { lobby: lobbyOf(f.view, f.me, f.role === 'host') } : {}),
    ...(screenNow !== 'lobby' && f.view && f.view.phase !== 'lobby' ? { party: partyOf(f.view, f.me) } : {}),
    ...(f.view?.rules.stake ? { stake: f.view.rules.stake } : {}),
    ...(f.view && f.view.phase !== 'lobby' && f.code
      ? {
          match: {
            ...matchOf(f.view, f.code),
            ...ownYes(f.view),
            ...(f.view.stakers && abortable(f.view) && f.view.phase !== 'pot' ? { stakers: f.view.stakers } : {}),
          },
        }
      : {}),
    ...(listing ? { listing } : {}),
    ...(saved ? { saved } : {}),
  };
}

/** Was Swift als Änderung sieht: alles außer Name und Version, die Lobby samt Countdown also auch */
export const bridgeSig = (s: BridgeState): string => JSON.stringify({ ...s, name: '', version: '' });

const DECKS: readonly string[] = ['vinyl', 'classic'];
const BOOL_PREFS = [
  'sound',
  'haptic',
  'soundboard',
  'auto',
  'music',
  'musicTable',
  'drag',
  'dragSame',
  'hitZones',
  'zoom',
  'shake',
  'dev',
] as const;

/** Einstellungen aus Swift, jedes Feld einzeln geprüft (W22). Falsche Werte fallen weg, der Rest gilt */
function prefsFields(o: Record<string, unknown>): Partial<BridgePrefs> {
  const out: Partial<BridgePrefs> = {};
  for (const k of BOOL_PREFS) if (typeof o[k] === 'boolean') out[k] = o[k];
  if (['sticker', 'dark', 'legacy'].includes(o.look as string)) out.look = o.look as Design;
  // Ältere Apps schicken noch Vinyl dunkel: das ist jetzt Vinyl, das dem Thema folgt
  const deck = o.deck === 'vinyl-dark' ? 'vinyl' : o.deck;
  if (DECKS.includes(deck as string)) out.deck = deck as Deck;
  if (['always', 'away', 'off'].includes(o.turnTone as string)) out.turnTone = o.turnTone as TurnTone;
  if (['auto', 'on', 'off'].includes(o.calm as string)) out.calm = o.calm as Calm;
  for (const k of ['volume', 'musicVol', 'tableVol'] as const) {
    const n = o[k];
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100) out[k] = Math.round(n);
  }
  return out;
}

/** Befehl aus Swift prüfen, ungeprüft wie alles von außen. Ungültige Wahlfelder fallen weg, sonst null. */
export function asCommand(x: unknown): BridgeCommand | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const str = (k: string): boolean => typeof o[k] === 'string';
  const bool = (k: string): Record<string, boolean> => (typeof o[k] === 'boolean' ? { [k]: o[k] } : {});
  const dh = typeof o.dh === 'string' && /^[0-9a-f]{16}$/.test(o.dh) ? o.dh : '';
  if (isTisch(o)) return { t: 'tisch', x: o };
  switch (o.t) {
    case 'host': {
      if (!str('name')) return null;
      const secs = Number(o.autostart);
      return {
        t: 'host',
        name: o.name as string,
        ...(isGame(o.game) ? { game: o.game } : {}),
        ...bool('open'),
        ...bool('bots'),
        // Der Countdown zählt höchstens 10 Sekunden (nextSecs in src/ui/nextround.ts)
        ...(secs > 0 ? { autostart: Math.min(10, Math.ceil(secs)) } : {}),
        // Geprüft beim Ausführen (auch ein Text wie "400"): ein falscher Einsatz macht nicht still ohne Einsatz auf
        ...(o.stake != null ? { stake: o.stake as number } : {}),
      };
    }
    case 'act': {
      // Geprüft wird wie bei jedem Zug eines Gastes vom Gastgeber (gateAct, act), hier nur die Form
      const a = o.a as { type?: unknown } | null;
      return a && typeof a === 'object' && typeof a.type === 'string' ? { t: 'act', a: a as Action } : null;
    }
    case 'join':
      return str('code') && str('name')
        ? { t: 'join', code: o.code as string, name: o.name as string, ...bool('fromList') }
        : null;
    case 'resume':
      return str('code') ? { t: 'resume', code: o.code as string } : null;
    case 'answer':
      return typeof o.yes === 'boolean' ? { t: 'answer', yes: o.yes } : null;
    case 'report':
      // Eine Chatmeldung ohne Nachricht ist keine
      if (o.kind === 'chat' && !str('text')) return null;
      return str('code') && str('name') && ['name', 'verhalten', 'spam'].includes(o.grund as string)
        ? {
            t: 'report',
            code: o.code as string,
            name: o.name as string,
            grund: o.grund as Grund,
            ...(str('gemeldet') ? { gemeldet: o.gemeldet as string } : {}),
            ...(o.kind === 'chat' ? { kind: 'chat' as const, text: o.text as string } : {}),
          }
        : null;
    case 'block':
      return dh ? { t: 'block', dh, ...(str('name') ? { name: o.name as string } : {}) } : null;
    case 'unblock':
      return dh ? { t: 'unblock', dh } : null;
    case 'frame':
      return typeof o.open === 'boolean' ? { t: 'frame', open: o.open } : null;
    case 'prefs':
      return { t: 'prefs', ...prefsFields(o) };
    case 'sheet':
      return str('name') ? { t: 'sheet', name: o.name as string } : null;
    case 'hallMusic':
      return typeof o.on === 'boolean' ? { t: 'hallMusic', on: o.on } : null;
    case 'musicPause':
      return typeof o.on === 'boolean' ? { t: 'musicPause', on: o.on } : null;
    case 'get':
      return ['rules', 'gamesettings', 'board', 'changelog', 'verlauf'].includes(o.what as string)
        ? { t: 'get', what: o.what as GetWhat, ...(isGame(o.game) ? { game: o.game } : {}) }
        : null;
    case 'lang':
      return typeof o.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(o.lang)
        ? { t: 'lang', lang: o.lang }
        : null;
    case 'leave':
      return o.why === 'stake' ? { t: 'leave', why: 'stake' } : { t: 'leave' };
    case 'open':
      // `stake` wie bei host erst beim Ausführen geprüft
      return typeof o.on === 'boolean'
        ? { t: 'open', on: o.on, ...(o.stake != null ? { stake: o.stake as number } : {}) }
        : null;
    case 'shake':
      if (o.phase === 'start') return { t: 'shake', phase: 'start', ...(o.finger === true ? { finger: true } : {}) };
      return o.phase === 'end' || o.phase === 'stop' ? { t: 'shake', phase: o.phase } : null;
    case 'nativeWait':
      return typeof o.on === 'boolean' ? { t: 'nativeWait', on: o.on } : null;
    case 'duck': {
      const sec = o.sec;
      if (typeof sec !== 'number' || !(sec === 0 || (sec >= 0.5 && sec <= 10))) return null;
      return { t: 'duck', sec, dim: o.dim === true };
    }
    case 'chat': {
      // W63: Phrasen kommen als Kennung (`phrase.oha`), am Tisch reist ihr Text
      const ph = str('phrase') && (o.phrase as string).startsWith('phrase.') ? (o.phrase as string).slice(7) : '';
      // Den Text schlägt der Befehl nach, wenn die Texte da sind (nachgeladen, nicht im Einstieg)
      if (ph) return /^[a-z]{1,24}$/.test(ph) ? { t: 'chat', text: '', phrase: ph } : null;
      return str('text') ? { t: 'chat', text: o.text as string } : null;
    }
    case 'vote':
      return o.game === null || isGame(o.game) ? { t: 'vote', game: o.game } : null;
    case 'emote':
      return str('id') ? { t: 'emote', id: o.id as string, ...(str('to') ? { to: o.to as string } : {}) } : null;
    case 'heart':
      return o.to === null || str('to') ? { t: 'heart', to: o.to as string | null } : null;
    case 'show':
    case 'showset': {
      // Ein Spiel, das es hier noch nicht gibt, steht auf keinem Rad und fällt aus der Liste
      if (o.off !== undefined && !Array.isArray(o.off)) return null;
      const off = o.off ? { off: o.off.filter(isGame) } : {};
      if (SHOW_OF.includes(o.of) || (o.t === 'show' && o.of === 0)) return { t: o.t, of: o.of as number, ...off };
      return o.t === 'showset' && o.of === undefined && o.off ? { t: 'showset', ...off } : null;
    }
    case 'spin':
    case 'finale':
      return { t: o.t };
    case 'knock':
      return str('id') && typeof o.ok === 'boolean' ? { t: 'knock', id: o.id as string, ok: o.ok } : null;
    case 'update':
      return { t: 'update' };
    case 'account':
      return o.id === null || str('id') ? { t: 'account', id: o.id as string | null } : null;
    case 'beleg':
      return str('beleg') && typeof o.ok === 'boolean' ? { t: 'beleg', beleg: o.beleg as string, ok: o.ok } : null;
    case 'canStake':
      return ['', 'stake.low', 'stake.locked', 'stake.refund'].includes(o.why as string)
        ? { t: 'canStake', why: o.why as typeof App.noStake }
        : null;
    case 'cosmetics': {
      const q = o.equip as Record<string, unknown> | null;
      if (!q || typeof q !== 'object' || Array.isArray(q) || typeof o.visible !== 'boolean') return null;
      const equip: CosmIn = {};
      for (const k of ['design', 'karten', 'wuerfel', 'avatar'] as const) if (typeof q[k] === 'string') equip[k] = q[k];
      for (const k of ['wurf', 'emote', 'klang', 'phrase'] as const) {
        const l = q[k];
        if (Array.isArray(l)) equip[k] = l.filter((x): x is string => typeof x === 'string');
      }
      // W64: Lieblingsstück nur für dieses Gerät, getrennt von der Ausrüstung, die an den Gastgeber geht
      const musik = typeof q.musik === 'string' ? { musik: q.musik } : {};
      // Leer heißt bewusst Standard, sonst meldet nichts Bekanntes cosm.unknown (frame.send)
      // W69: Premium-Abzeichen neben equip, nur true zählt (frame.send legt es in die Ausrüstung)
      const badge = typeof o.badge === 'boolean' ? { badge: o.badge } : {};
      return {
        t: 'cosmetics',
        equip,
        visible: o.visible,
        ...badge,
        ...musik,
        ...(Object.keys(q).length ? {} : { empty: true }),
      };
    }
    default:
      return null;
  }
}

/** W78: Tischsprache, die dieses Web senden kann und die App zeichnen kann (`schnautzNative.tisch`), sonst 0 */
const TISCH_V = 1;
const tischV = (): number => {
  const t = (globalThis as { schnautzNative?: { tisch?: unknown } }).schnautzNative?.tisch;
  return Array.isArray(t) && t.includes(TISCH_V) ? TISCH_V : 0;
};
/** Das Stück lädt erst mit `tisch an`, danach bekommt es jeden Tischbefehl */
let tisch: typeof import('./tisch/index') | null = null;
/** Letztes `tisch`, solange das Stück lädt: Ein `an:false` in der Zeit gilt */
let tischX: TischCmd | null = null;

/** Szenen gehen als JSON-Text (v1.md, Transport), alles andere als Objekt */
function post(m: Msg | string): void {
  (
    globalThis as { webkit?: { messageHandlers?: { schnautz?: { postMessage(m: unknown): void } } } }
  ).webkit?.messageHandlers?.schnautz?.postMessage(m);
}

/** Wofür ein Fehler gilt: der letzte Befehl, sonst die Rolle am Tisch (Rückkehr nach dem Laden) */
let op: Op = 'join';
let sig = '';
let queued = false;
/** Aufmachen kam aus der App: die nächste Rückfrage geht als ask an Swift (W12) */
let fromApp = false;
/** Was nach ja auf die Rückfrage weiterläuft */
let askGo: (() => void) | null = null;
/** Pause vor der zweiten Rückfrage (askOut), ab 5 ms erschien sie am Gerät (a0, 25.12.2026) */
const ASK_AGAIN_MS = 700;
let askWait: ReturnType<typeof setTimeout> | undefined;
/** Spiel, KI, offen und Countdown, sobald der neue Tisch in der Lobby steht (W13) */
let setup: HostCmd | null = null;
/** Tisch, der beim Befehl host noch stand. Er bekommt die Einrichtung nie: Wächter, Rückfrage und Sperre brauchen Zeit */
let setupAt = '';
/** Zug aus der App (W21): Befehl, Typ und Zeitpunkt, damit nur dessen Ablehnung als error an Swift geht */
let actOp: Op = 'act';
let actType = '';
let actAt = 0;

function mine(o: Op, type: string): void {
  actOp = o;
  actType = type;
  actAt = Date.now();
}

/** Wie ein Tipp am Tisch: der Gastgeber rechnet selbst, ein Gast schickt den Zug zum Gastgeber. Ablehnung kommt als error zu `o` */
function move(o: Op, a: Action): void {
  mine(o, a.type);
  send({ t: 'act', a });
}

/** Zahlen einer Ablehnung (open.turn, open.rules) für die Texte der App in ihrer Sprache */
const nums = (a?: Record<string, string | number>): { min?: number; max?: number } => ({
  ...(typeof a?.min === 'number' ? { min: a.min } : {}),
  ...(typeof a?.max === 'number' ? { max: a.max } : {}),
});

function fail(o: Op, code: string, text: string, args?: Record<string, string | number>): void {
  // Nur ein Fehler beim Aufmachen oder Beitreten beendet es, keine gescheiterte Meldung nebenher
  if (o === 'host' || o === 'join' || o === 'resume') [fromApp, setup] = [false, null];
  post({ e: 'error', op: o, code, text, ...nums(args) });
}

/** Liest den Stand und merkt ihn. Liefert ihn nur, wenn sich die Signatur geändert hat */
function fresh(): BridgeState | null {
  const s = bridgeState();
  if (s.role) op = s.role === 'host' ? 'host' : 'join';
  const next = bridgeSig(s);
  if (next === sig) return null;
  sig = next;
  return s;
}

/** Den neuen Tisch einrichten wie startVsBots in src/net/host.ts, mit denselben Aktionen wie in der Lobby */
function applySetup(): void {
  const c = setup;
  const st = H.st;
  if (!c || App.role !== 'host' || !H.live || st?.phase !== 'lobby') return;
  if (setupAt && App.code === setupAt) return;
  const game = c.game ?? (c.bots ? lastGame() : undefined);
  // Pasch lädt nach: erst das Stück holen wie der Tipp in der Lobby, sonst lehnt act() mit net.loading ab
  if (game && gameMissing(game)) {
    void loadGame(game).then(poke, () => setup === c && fail('host', 'net.unavailable', AGAIN));
    return;
  }
  setup = null;
  // Ausrüstung zuerst an den eigenen Platz: Sonderregeln am offenen Tisch brauchen vis (W62), sonst käme rules davor an
  const steps: Action[] = sync.cosmetics ? [sync.cosmetics.a] : [];
  if (game) steps.push({ type: 'game', game });
  if (c.bots)
    steps.push(
      { type: 'rules', rules: { fill: true, seats: 4 } },
      { type: 'addbot' },
      { type: 'addbot' },
      { type: 'addbot' },
    );
  // Ein offener Tisch von einer Spiel-Seite bleibt bei seinem Spiel (W14). Seit W66 wechselt kein offener Tisch das Spiel,
  // fixed sagt nur noch, ob er von einer Spiel-Seite kam
  // Der Einsatz gehört in dieselbe Aktion wie open, danach steht er fest (stake.fixed)
  if (c.open)
    steps.push({ type: 'rules', rules: { open: true, fixed: !!c.game, ...(c.stake ? { stake: c.stake } : {}) } });
  for (const a of steps) {
    const e = act(st, App.me, a);
    if (e) {
      hostCommit();
      return fail('host', e.e, rejectText(e, ctxOfState(st, App.me)), e.a);
    }
  }
  if (steps.length) hostCommit();
  if (c.autostart) autoStart(c.autostart * 1000);
}

/** Wasserstand im Verlauf für die Ereignisse host und emote, -1 heißt: beim nächsten Stand nur abgleichen */
let logN = -1;
/** Tisch des Wasserstands. Fehlt die Ansicht kurz (Suche nach dem Gastgeber), bleibt er für denselben Tisch stehen */
let logCode = '';
/** Nach so einer Lücke meldet die Brücke nur Wechsel des Gastgebers und Abbrüche nach, keine alten Emotes */
let gap = false;
/**
 * W36: Die zuletzt gesehene Ansicht stand am Partieende, das Ergebnis ging schon raus oder gilt als gesehen. Gemerkt sind die
 * beendeten Partien des Abends, -1 ohne: So fällt eine ganz verpasste Partie auf, und die Rückkehr des Gastgebers
 * (lateReturn zählt nur `starts` weiter) ist keine neue
 */
let overSeen = -1;
/** W36: Ergebnis der eben beendeten Partie. Es wartet, bis die Zeremonie den Verlierer enthüllt hat (App.zerHide) */
type Ended = GameResult & { late?: true };
let result: Ended | null = null;
/** Frage 106: Dieses Ergebnis wartet noch darauf, ob der Tisch wirklich diesem Gastgeber gehört (outage.ts) */
let unsure: Ended | null = null;
/** Jemand anderes hat den Tisch, seine Wertung zu dieser Partie steht noch aus. Kommt sie nicht mehr, geht `ohne` hinaus */
let turned: Ended | null = null;

/**
 * W97: Die Partie, die dieses Gerät gerade mitspielt, bis ihr Ergebnis gemeldet ist (Schlüssel wie matchOf, eigener
 * Platz). Ohne den Merker bekäme, wer eben einen KI-Platz übernommen hat, das Ergebnis der KI. Er steht im Speicher,
 * weil iOS die App im Hintergrund beenden kann
 */
interface Played {
  table: string;
  n: number;
  id: string;
  /** Der Gastgeber ist gegangen und wartet auf einen Nachfolger (watch.leaving). Endet die App vorher, gilt es als `left` */
  left?: true;
}
let played: Played | null | undefined;

function playing(): Played | null {
  if (played !== undefined) return played;
  const p = LS.get<Partial<Played> | null>('played', null);
  const ok = typeof p?.table === 'string' && Number.isSafeInteger(p.n) && typeof p.id === 'string';
  return (played = ok ? (p as Played) : null);
}

function setPlaying(p: Played | null): void {
  if (JSON.stringify(p) === JSON.stringify(playing())) return;
  played = p;
  if (p) LS.set('played', p);
  else LS.del('played');
}

function postLeft(key: { table: string; n: number }): void {
  post({ e: 'left', ...key });
  setPlaying(null);
}

/** Jede Wertung geht hier hinaus, danach ist die Partie für das Gerät erledigt */
function postResult(r: GameResult & { abort?: true; late?: true }): void {
  const no = LS.get<{ table?: string; n?: number } | null>('ohne', null);
  if (no?.table === r.table && no.n === r.n) return;
  post({ e: 'result', ...r });
  const p = playing();
  if (p?.table === r.table && p.n === r.n) setPlaying(null);
}

/** Das letzte Wort zu dieser Partie, auch nach einem Neustart der App */
function postNone({ table, n }: { table: string; n: number }): void {
  LS.set('ohne', { table, n });
  setPlaying(null);
  post({ e: 'ohne', table, n });
}

/**
 * Wertung einer abgebrochenen Partie für dieses Gerät. 2.30: Spielte dort am Ende die KI und niemand war gegangen, hatte
 * die Person nicht gesetzt (unpaid.ts), dann ist es nicht ihr Ergebnis (nach dem Partieende regelt das takeSeat)
 */
function abortOf(
  v: View,
  e: Extract<LogEntry, { k: 'abort' }>,
  code = App.code,
): (GameResult & { abort: true }) | null {
  return e.rk?.some(([id, , f]) => id === v.me && f === 2) ? null : abortResultOf(v, e, code);
}

/** W97: Wertung der gemerkten Partie, wenn dieses Gerät ihr Ende verpasst hat */
function lateResult(v: View): (GameResult & { abort?: true }) | null {
  const p = playing();
  if (!p || p.id !== v.me) return null;
  for (const e of v.log) {
    const r = e.k === 'abort' && abortOf(v, e);
    if (r && r.table === p.table && r.n === p.n) return r;
  }
  // Nur die letzte Partie steht noch da. Wer ging, bekommt nichts (den Platz hat die KI zu Ende gespielt)
  const r = lastResultOf(v, App.code);
  const own = r?.ranking.find((x) => x.id === v.me);
  return r && own && !own.left && r.table === p.table && r.n >= p.n ? r : null;
}

/** Emote (`to` null) oder Wurf an die App, in der Lobby und an einem Tisch, den sie als Szene zeigt. `p.bot` sagt, ob es eine KI war */
function postEmote(v: View, e: Extract<LogEntry, { k: 'emote' | 'toss' }>): void {
  const what = e.k === 'toss' ? { to: e.to, id: e.item } : { to: null, id: e.e };
  post({ e: 'emote', from: e.p ?? '', ...what, dev: devOf(v, e, pById(v, e.p)?.bot) });
}

/** Neues aus dem Verlauf als Ereignis (W27, W28, W36). Nach Laden, Beitritt oder neuem Tisch wird nichts nachgespielt */
function events(v = App.view): void {
  // W37 Fall 12: Beim Absturz des Gastgebers ist die Ansicht leer, bis der Nachfolger da ist. Sein abort-Eintrag
  // muss trotzdem als result raus, deshalb zählt der Wasserstand je Tisch weiter
  if (!v && logN >= 0 && App.code === logCode) {
    gap = true;
    return;
  }
  if (App.code !== logCode) [logCode, logN, gap] = [App.code, -1, false];
  const top = v ? v.log.reduce((m, e) => Math.max(m, e.n), 0) : -1;
  const from = logN;
  const late = gap;
  gap = false;
  const wasOver = overSeen;
  logN = top;
  overSeen = v?.phase === 'over' ? (v.eve?.[1] ?? 0) : -1;
  if (v && from >= 0 && top >= from) {
    for (const e of v.log) {
      if (e.n <= from) continue;
      // W37 Fall 12: Abbruch einer Partie mit Einsatz, die Wertung steht im Eintrag (Gastgeber oder Nachfolger). Auch
      // wer den Gastgeber blockiert hat, meldet sie, sonst widersprechen sich die Meldungen am Server
      if (e.k === 'abort') {
        const r = abortOf(v, e);
        // Ist der Tisch danach schon privat, nennt der Stand keinen Einsatz mehr. `late` sagt der App, dass es darum ging
        if (r) postResult(v.rules.stake ? r : { ...r, late: true });
        continue;
      }
      if (muted(v, e)) continue;
      if (e.k === 'host') post({ e: 'host', name: e.name ?? '' });
      else if (late) continue;
      // Am Tisch spielt der Web-Teil Emotes und Würfe selbst ab, für Szenen der App läuft es über watch.fx
      else if (screenNow === 'lobby' && (e.k === 'emote' || e.k === 'toss')) postEmote(v, e);
    }
    // Wer zwischendurch weg war, saß nur in der Partie, wenn ihm der Gastgeber ihre Wertung schickt (viewFor)
    if (overSeen >= 0 && overSeen !== wasOver) result = late ? lastResultOf(v, App.code) : resultOf(v, App.code);
  }
  if (v && !result) {
    const r = lateResult(v);
    if (r) result = { ...r, late: true };
  }
  holdResult();
  sendResult();
  // Wer selbst ohne Netz war, hat den Abbruch ohne Wertung geschrieben (lateReturn, lobbyFromView)
  const open = v && !result && playing();
  if (
    open &&
    open.table === matchOf(v, App.code).table &&
    v.log.some((e) => e.k === 'abort' && !e.rk && e.m === open.n)
  )
    postNone(open);
  // Erst danach merken: Läuft schon die nächste Partie, gälte sonst sie
  if (!v || !abortable(v) || !playedSeats(v).some((p) => p.id === v.me && !p.joined)) return;
  const key = matchOf(v, App.code);
  const p = playing();
  if (!p?.left || p.table !== key.table || p.n !== key.n) setPlaying({ ...key, id: v.me });
}

function sendResult(): void {
  if (!result || result === unsure || App.zerHide) return;
  postResult(result);
  result = unsure = null;
}

/**
 * Frage 106: War der Gastgeber selbst lange ohne Netz, hat vielleicht jemand den Tisch übernommen und die Partie anders
 * gewertet. Sein Ergebnis geht erst hinaus, wenn das geklärt ist, sonst widersprächen sich die Meldungen und alle
 * bekämen nur ihren Einsatz zurück. Mit Netz dauert das einen Augenblick.
 */
function holdResult(): void {
  const r = result;
  if (!r || r === unsure || App.role !== 'host' || !H.live || !H.st?.rules.stake) return;
  unsure = r;
  // Jetzt festhalten: Wer im Schlussablauf geht, hat den Tisch schon geschlossen, bis das Stück da ist
  const { st, conns } = H;
  void import('../net/handover')
    .then((h) => h.resultSure(st, conns))
    .catch(() => 'yes' as const)
    .then((sure) => {
      if (result !== r) return;
      // `guest`: Der andere Gastgeber hat die Wertung, sie kommt über lateResult
      if (sure !== 'yes') result = null;
      if (sure === 'guest') turned = r;
      unsure = null;
      if (sure === 'no') postNone(r);
      // Inzwischen in der Halle, der Stand nennt der App keinen Einsatz mehr
      if (result && !App.view) result = { ...r, late: true };
      sendResult();
    });
}

/**
 * W37, W38: Konto und Ausrüstung aus der App. `want` ist, was am eigenen Platz stehen soll, so wie die eigene Ansicht
 * es zeigt (`acc` klein, `cosm` in kurzer Form, null heißt keins). `try` merkt Lage, Zeitpunkt und Zahl der Versuche
 */
type Sync = { a: Action; want: string; try?: { sig: string; at: number; n: number; no?: true } };
const sync: { account: Sync | null; cosmetics: Sync | null } = { account: null, cosmetics: null };
/** Abstand und Zahl der Versuche je Lage, eine Ablehnung (acc.locked, acc.taken) beendet sie */
const SYNC_MS = 3000;
const SYNC_TRIES = 3;

/** 2.30: Anmeldung des eigenen Kontos beim Server, gilt für diese Verbindung (`n`, ihr Einmalwert) und dieses Konto */
const beleg = { n: '', id: '', ok: false, at: 0, asked: 0, no: 0 };
/** Ohne Antwort oder bei nein bittet die Brücke die App nach dieser Zeit neu, nach drei Bitten seltener */
const BELEG_MS = 5000;
const BELEG_SLOW_MS = 30_000;

/** Darf das Konto an den Platz? Sonst die App bitten, es beim Server anzumelden */
function belegt(v: View, id: string): boolean {
  if (App.role !== 'guest' || !v.rules.stake) return true;
  // Ein Testbau schreibt nichts Echtes, dort fragt auch der Gastgeber nicht (dirAllowed)
  if (noLive() || import.meta.env.VITE_UPDATE_BASE) return true;
  const n = G.nonce;
  if (beleg.n !== n || beleg.id !== id) Object.assign(beleg, { n, id, ok: false, at: 0, asked: 0, no: 0 });
  if (beleg.ok) return true;
  // Der Wert kommt vom Gastgeber: einen krummen bekommt die App nie. Nach drei Absagen ist Schluss
  if (!/^[\w-]{8,64}$/.test(n) || beleg.no >= SYNC_TRIES) return false;
  const now = Date.now();
  if (now - beleg.at < (beleg.asked < SYNC_TRIES ? BELEG_MS : BELEG_SLOW_MS)) return false;
  beleg.at = now;
  beleg.asked++;
  post({ e: 'beleg', beleg: n });
  return false;
}

/**
 * Steht am eigenen Platz nicht, was die App will, schickt die Brücke es nach: nach einem neuen Tisch oder Platz, nach
 * einem Absturz des Gastgebers (lobbyFromView kennt fremde Konten nicht), nach einer Übernahme (takeSeat räumt) und
 * wenn eine Nachricht verloren ging. Die Lage (Tisch, Platz, Gastgeber, Abschnitt der Partie) begrenzt die Versuche,
 * damit eine Ablehnung nicht im Takt der Ansichten wiederkommt. Erst mit Platz und Verbindung, vorher lehnt der
 * Gastgeber ab
 */
function seatSync(): void {
  const v = App.view;
  const me = v?.players.find((p) => p.id === v.me);
  if (!v || !me || me.bot || (App.role === 'guest' && App.net !== 'online')) return;
  const part = v.phase === 'lobby' || v.phase === 'over' ? v.phase : 'game';
  const now = Date.now();
  for (const o of ['account', 'cosmetics'] as const) {
    const w = sync[o];
    if (!w) continue;
    const has = o === 'account' ? JSON.stringify(me.acc ?? null) : JSON.stringify(me.cosm ?? null);
    if (has === w.want) {
      // Angekommen: Fehlt es später wieder (Tisch zu und neu um Coins auf), zählen die Versuche von vorn
      if (w.try) w.try.n = 0;
      continue;
    }
    // Das Konto geht nur an einen Tisch um Coins, sonst sähe es der ganze Tisch, ohne dass es jemand braucht
    if (w.a.type === 'acc' && !v.rules.stake) continue;
    if (w.a.type === 'acc' && w.a.id && !belegt(v, w.a.id)) continue;
    // Um Coins ist auch eine neue Verbindung eine neue Lage, denn dem Gastgeber fehlt dann ein neuer Beweis
    const coins = o === 'account' && v.rules.stake ? `|${v.rules.stake}|${G.nonce}|${beleg.no}` : '';
    const sig = `${App.code}|${v.me}|${v.host}|${part}${coins}`;
    const t = w.try;
    if (t?.sig === sig && (t.no || t.n >= SYNC_TRIES || now - t.at < SYNC_MS)) continue;
    w.try = { sig, at: now, n: t?.sig === sig ? t.n + 1 : 1 };
    move(o, w.a);
  }
}

/**
 * W100: Wofür dieses Gerät zuletzt selbst zugesagt hat (Bereit, Revanche, Start, auch wenn die App es nach „Gleich
 * spielen“ schickt): genau eine Partie (`table` samt Beginn des Abends und `n`, danach bucht der Server) mit Spiel und
 * Einsatz. Die Zusage kommt nie aus der Ansicht, denn die schreibt der Gastgeber. Gespeichert, damit sie ein Neuladen
 * in der Lobby übersteht.
 */
interface Yes {
  table: string;
  n: number;
  game: GameKind;
  stake: number;
  /**
   * R1: Platz, an dem zugesagt wurde. Wer rausfiel und mitten in einer Partie ohne Einsatz auf einen KI-Platz kommt, hat
   * für die nicht zugesagt. Fehlt in Zusagen von vor 2.45
   */
  id?: string;
  /** Der Gastgeber hat den Platz seitdem bereit gezeigt. Erst dann heißt „nicht bereit“, dass es weggefallen ist */
  on?: true;
}
const YES_KEY = 'zusage';
const yesNow = (): Yes | null => LS.get<Yes | null>(YES_KEY, null);

/** Nummer der nächsten Partie. Vor der ersten des Abends nennt matchOf sie schon */
const nextN = (v: View): number => matchOf(v, App.code).n + (v.eve?.[2] == null ? 0 : 1);
const sameYes = (y: Yes, v: View): boolean =>
  y.table === matchOf(v, App.code).table && y.game === v.game && y.stake === v.rules.stake && (y.id ?? v.me) === v.me;
const isYes = (v: View, n: number): boolean => {
  const y = yesNow();
  return !!y && y.n === n && sameYes(y, v);
};
/**
 * Begann die Partie `n` mit nur einem Menschen, setzt niemand, die App sagt dann „ohne Einsatz“. Das zählt nur am eigenen
 * Tisch: Dieser Mensch ist der Gastgeber, einem Gast könnte es ein umgebauter Gastgeber nur vorgaukeln
 */
const soloAt = (v: View, n: number): boolean => App.role === 'host' && v.solo === n;
function ownYes(v: View): { own?: boolean; solo?: true } {
  const { n } = matchOf(v, App.code);
  if (!v.rules.stake) return {};
  const own = !soloAt(v, n) && isYes(v, n);
  // Wer selbst zugesagt hat, dem sagt es der Gastgeber nicht
  return { own, ...(!own && v.solo === n ? { solo: true } : {}) };
}

/** Jeder eigene Tipp, bevor er hinausgeht. „Neu starten“ mitten in der Partie sagt schon für die nächste zu */
function noteYes(a: Action): void {
  const v = App.view;
  if (!v?.rules.stake || !SETS.includes(a.type) || !(between(v) || a.type === 'restart')) return;
  if (a.type === 'ready' && a.off) LS.del(YES_KEY);
  else
    LS.set(YES_KEY, {
      table: matchOf(v, App.code).table,
      n: nextN(v),
      game: v.game,
      stake: v.rules.stake,
      id: v.me,
    } satisfies Yes);
}

/** Saß dieses Gerät seit dem Laden der Seite an einem Tisch? */
let sat = false;

/**
 * Anderer Tisch, anderes Spiel oder anderer Einsatz: Die Zusage ist weg, auch wenn danach wieder das Alte dasteht.
 * Ebenso, wenn das „Bereit“ am Platz wegfällt (zurück in die Lobby) und wer den Tisch verlässt und unter demselben Code
 * wiederkommt. Ein Neuladen ist kein Verlassen
 */
function dropYes(): void {
  const v = App.view;
  const y = yesNow();
  if (v) {
    sat = true;
    if (!y) return;
    // Beginnt die zugesagte Partie, räumt der Gastgeber „Bereit“ ebenso, dann steht die nächste Nummer schon weiter
    const open = between(v) && y.n === nextN(v);
    const ready = !!v.players.find((p) => p.id === v.me)?.ready;
    // Allein begonnen heißt ohne Einsatz, auch wenn er den Tisch später abgibt und als Gast weiterspielt
    if (!sameYes(y, v) || soloAt(v, y.n) || (open && y.on && !ready)) LS.del(YES_KEY);
    else if (open && ready && !y.on) LS.set(YES_KEY, { ...y, on: true } satisfies Yes);
  } else if (sat && !App.role) {
    sat = false;
    LS.del(YES_KEY);
  }
}

/**
 * W100: „Bereit“ zurücknehmen, wenn die Coins nicht mehr reichen (Pack gekauft) oder es nicht von diesem Gerät kommt.
 * Ohne eigene Zusage setzt die App nicht, die Person spielte sonst ohne Coins mit
 */
let unreadyAt = 0;
function unready(): void {
  const v = App.view;
  const me = v?.players.find((p) => p.id === v.me);
  if (!v?.rules.stake || !between(v) || !me?.ready || Date.now() - unreadyAt < SYNC_MS) return;
  if (!App.noStake && isYes(v, nextN(v))) return;
  unreadyAt = Date.now();
  send({ t: 'act', a: { type: 'ready', off: true } });
}

function check(): void {
  queued = false;
  applySetup();
  seatSync();
  dropYes();
  unready();
  // Läuft die Partie (auch von Hand gestartet), endet der Countdown
  if (H.goAt && H.st?.phase !== 'lobby') stopAutoStart();
  // Wer noch vor der Enthüllung geht: das Ergebnis vor dem Stand ohne Tisch, denn der nimmt der App den Einsatz weg
  if (!App.view) sendResult();
  if (turned && App.role !== 'guest') {
    const p = playing();
    if (p?.table === turned.table && p.n === turned.n) postNone(turned);
    turned = null;
  }
  const s = fresh();
  if (s) post({ e: 'state', state: s });
  arrive();
  events();
}

/** W68: zuletzt gemeldete Ankunft (Code, Rolle, Gastgeber), leer, solange kein Tisch zu sehen ist */
let arrived = '';

function arrive(): void {
  const role = App.role;
  const at = (screenNow === 'lobby' || screenNow === 'game') && !!App.code && !!role && !!App.view;
  const key = at ? `${App.code}|${role}|${App.view?.host ?? ''}` : '';
  if (key === arrived) return;
  arrived = key;
  if (at) post({ e: 'connected', code: App.code, role });
}

function poke(): void {
  if (!queued) queueMicrotask(check);
  queued = true;
}

/** W94: Zurück an den gespeicherten Tisch, auf dem Weg der Karten „Fortsetzen“ und „Zurück an den Tisch“ */
function resume(code: string): void {
  // Der Merker aus src/ui/update.ts war schneller: kein Fehler, nur die Ankunft noch einmal melden
  if (App.role && App.code === code) {
    arrived = '';
    return poke();
  }
  const t = App.role ? undefined : savedTables().find((x) => x.code === code);
  op = 'resume';
  fromApp = false;
  setup = null;
  if (t) post({ e: 'busy', op });
  if (t?.role === 'host') return void resumeHostHere(code);
  if (t && resumeGuest(code, '')) return;
  savedMemo = null;
  fail('resume', 'resume.gone', BRIDGE_TEXT.resumeGone);
  poke();
}

/**
 * Dieselbe Rückfrage wie im Menü, nur nativ (W12). Fragt askLeave nach dem Ja noch einmal (W117), wartet das: iOS zeigt kein
 * Fenster, solange das erste noch schließt, und App 0.15.0 hielte die Frage dann für immer offen. Danach zählt der neue Stand
 */
function askOut(): void {
  clearTimeout(askWait);
  const code = App.code;
  let first = true;
  askLeave((text, yes, go) => {
    if (!first) {
      askWait = setTimeout(() => App.role && App.code === code && askOut(), ASK_AGAIN_MS);
      return;
    }
    first = false;
    askGo = go;
    post({ e: 'ask', op: 'leave', text, yes, no: BRIDGE_TEXT.cancel });
  }, leaveTable);
}

function host(c: HostCmd): void {
  setup = c;
  setupAt = App.code;
  fromApp = true;
  askGo = null;
  $<HTMLInputElement>('#name').value = c.name;
  // Offen schalten braucht vorher den Wächter, sonst lehnt rules mit open.names ab
  if (!c.open) return startHost();
  void loadGuard().then((ok) => (ok ? startHost() : fail('host', 'net.unavailable', AGAIN)));
}

/** Wendet jede Einstellung auf demselben Weg an wie die Schalter in den Bögen Ton, Bedienung und Design */
function setPrefs(c: PrefsCmd): void {
  const p = prefs();
  if (c.auto === true && !p.auto) void setLook('auto').then(poke);
  else if (c.look && (c.look !== designOf(p) || c.auto === false)) void setLook(c.look).then(poke);
  else if (c.auto === false && p.auto) void setLook(designOf(p)).then(poke);
  if (c.deck && c.deck !== p.deck) setDeck(c.deck);
  if (c.sound === App.muted) toggleSound();
  if (c.soundboard === App.sbOff) toggleSb();
  for (const k of ['haptic', 'drag', 'dragSame', 'hitZones', 'zoom', 'shake'] as const)
    if (c[k] !== undefined) setPref(k, c[k]);
  if (c.turnTone) setPref('turnTone', c.turnTone);
  if (c.calm) {
    setPref('calm', c.calm);
    applyCalm();
  }
  let vol = false;
  for (const k of ['volume', 'musicVol', 'tableVol'] as const)
    if (c[k] !== undefined) {
      setPref(k, c[k] / 100);
      vol = true;
    }
  // setSbVolume führt auch die Musik nach (wie der Regler im Bogen Ton)
  if (vol) setSbVolume();
  if (c.music !== undefined || c.musicTable !== undefined) {
    if ((c.music && !p.music) || (c.musicTable && !p.musicTable)) restartAudio();
    if (c.music !== undefined) setPref('music', c.music);
    if (c.musicTable !== undefined) setPref('musicTable', c.musicTable);
    musicSync();
    renderSoundBtn();
  }
  if (c.dev !== undefined) LS.set('dev', c.dev);
}

/** Bogen aus der App (W23): Nur das Dev-Menü, und nur freigeschaltet. Solange er offen ist, verdeckt der Grund die Seiten */
let sheetOpen = false;
const SHEET_CSS = 'body.appsheet .screen{visibility:hidden!important}';

function sheetClosed(): void {
  if (!sheetOpen) return;
  sheetOpen = false;
  document.body.classList.remove('appsheet');
  post({ e: 'sheet', open: false });
}

function openSheet(name: string): void {
  if (name !== 'dev') return fail('sheet', 'sheet.unknown', BRIDGE_TEXT.sheetUnknown);
  if (!LS.get('dev', false)) return fail('sheet', 'sheet.locked', BRIDGE_TEXT.sheetLocked);
  if (!document.getElementById('appsheet-css')) {
    const st = document.createElement('style');
    st.id = 'appsheet-css';
    st.textContent = SHEET_CSS;
    document.head.append(st);
  }
  void import('../dev/menu').then(
    (m) => {
      document.body.classList.add('appsheet');
      m.openDev();
      sheetOpen = true;
      post({ e: 'sheet', name: 'dev', open: true });
      // Zu auf jedem Weg (Kreuz, Escape, daneben, neuer Bogen): sobald das Dev-Menü aus #modal verschwindet
      const box = document.getElementById('modal');
      if (!box) return;
      const mo = new MutationObserver(() => {
        if (box.querySelector('.devm')) return;
        mo.disconnect();
        sheetClosed();
      });
      mo.observe(box, { childList: true, subtree: true });
    },
    () => fail('sheet', 'net.unavailable', AGAIN),
  );
}

/** Lobby-Musik auf der Startseite der App (W24). Ohne Tipp nur, wenn das WebView Wiedergabe ohne Geste erlaubt */
function hallMusic(on: boolean): void {
  MUSIC_HALL.on = on;
  if (on) unlockAudio();
  musicSync();
}

/** Punkt-Pfade aus den nativen Einstellungen (gamesettings, key wie `pa.call`) wieder in Unterobjekte aufklappen */
export function nestRules(r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    const [a, b] = k.split('.', 2);
    if (!b) out[a] = v;
    else if (a && !['__proto__', 'constructor', 'prototype'].includes(a) && b !== '__proto__')
      out[a] = { ...(out[a] && typeof out[a] === 'object' ? (out[a] as object) : {}), [b]: v };
  }
  return out;
}

/** Inhalte für native Bögen (W25), aus denselben Quellen wie die Bögen im Web. Am Tisch mit dessen Regeln */
function get(c: GetCmd): void {
  const v = App.view;
  const done = (data: unknown, game?: GameKind): void =>
    post({ e: 'data', what: c.what, ...(game ? { game } : {}), data });
  const broken = (): void => fail('get', 'net.unavailable', AGAIN);
  switch (c.what) {
    case 'changelog':
      return void import('../content/changelog').then((m) => done(m.CHANGELOG), broken);
    case 'rules': {
      const game = c.game ?? v?.game;
      if (!game) return fail('get', 'get.noGame', BRIDGE_TEXT.noGame);
      return void import('../ui/render/rules-doc').then(
        (m) => done(m.rulesDoc(game, v?.game === game ? v : null), game),
        broken,
      );
    }
    case 'gamesettings': {
      // W67: Mit einem anderen Spiel oder ohne Tisch die Standardregeln dieses Spiels
      const g = c.game && c.game !== v?.game ? c.game : null;
      if (!v && !g) return fail('get', 'get.noTable', BRIDGE_TEXT.noTable);
      return void import('../ui/render/gamesettings-doc').then(
        (m) => (g ? done(m.gameSettingsDocFor(g), g) : v && done(m.gameSettingsDoc(v), v.game)),
        broken,
      );
    }
    case 'board':
      if (!v) return fail('get', 'get.noTable', BRIDGE_TEXT.noTable);
      return void import('../ui/render/board-doc').then((m) => done(m.boardDoc(boardView() ?? v), v.game), broken);
    case 'verlauf':
      // W85: nur zur Szene am nativen Tisch, ohne sie leer
      return done(tisch?.verlauf() ?? { zeilen: [] });
  }
}

export const frame = {
  send(x: unknown): void {
    const c = asCommand(x);
    if (!c) return;
    // W103: Wer aus der App wirft, reagiert, schreibt oder etwas abspielt, schaut hin (Zug-Ton „Wenn weg“)
    if (c.t === 'emote' || c.t === 'chat' || (c.t === 'act' && c.a.type === 'sound')) noteInput();
    switch (c.t) {
      case 'act': {
        // Einstellungen aus dem nativen Bogen tragen Punkt-Pfade (W25), act() kennt Unterobjekte
        const a: Action =
          c.a.type === 'rules' && c.a.rules && typeof c.a.rules === 'object'
            ? ({ ...c.a, rules: nestRules(c.a.rules as Record<string, unknown>) } as Action)
            : c.a;
        const go = () => move('act', a);
        // Pasch lädt nach: erst das Stück holen wie der Tipp in der Lobby (case 'game' in src/ui/events.ts)
        // In der Show hat das Rad gewählt, ihr Start holt das Stück nach, wenn es beim Drehen nicht kam
        const g = c.a.type === 'game' ? c.a.game : c.a.type === 'start' ? H.st?.game : null;
        if (g && isGame(g) && gameMissing(g))
          return void loadGame(g).then(go, () => fail('act', 'net.unavailable', AGAIN));
        return go();
      }
      case 'host':
        if (c.stake !== undefined && (!c.open || !STAKES.includes(c.stake)))
          return post({ e: 'error', op: 'host', code: 'stake.invalid', text: BRIDGE_TEXT.stakeInvalid });
        op = c.t;
        post({ e: 'busy', op });
        return host(c);
      case 'join':
        op = c.t;
        fromApp = false;
        setup = null;
        post({ e: 'busy', op });
        $<HTMLInputElement>('#name').value = c.name;
        $<HTMLInputElement>('#joincode').value = c.code;
        // Wie ein Tipp in der Liste offener Tische (src/open/tables.ts). Mit Code oder Einladung darf man auch an private
        SS.set('otcode', c.fromList ? cleanCode(c.code) : '');
        return startJoin();
      case 'resume':
        return resume(c.code);
      case 'answer': {
        const go = askGo;
        askGo = null;
        if (c.yes) go?.();
        else if (go) setup = null;
        return;
      }
      case 'report':
        if (noLive()) return fail('report', 'test.nolive', BRIDGE_TEXT.testNoLive);
        void report(c.code, c.name, c.grund, c.gemeldet, c.text).then(
          (ok) =>
            ok ||
            (ok === null
              ? fail('report', 'report.many', BRIDGE_TEXT.reportMany)
              : fail('report', 'net.unavailable', AGAIN)),
        );
        return;
      case 'block':
        blockDh(c.dh, c.name ?? App.view?.players.find((p) => p.dh === c.dh)?.name);
        return poke();
      case 'unblock':
        unblockDh(c.dh);
        return poke();
      case 'prefs':
        setPrefs(c);
        return poke();
      case 'lang':
        // Gemerkt für die Englisch-Fassung des Web-Teils (W15), bis dahin bleibt alles Deutsch
        return LS.set('lang', c.lang);
      case 'leave': {
        // W94: Beim Verbinden heißt es abbrechen, ohne Rückfrage. Der gespeicherte Tisch bleibt
        if (screenNow === 'wait' && !App.view) {
          fromApp = false;
          setup = null;
          cancelConnect();
          return poke();
        }
        if (!App.role) return;
        // Der Server hat das Setzen abgelehnt, die Person geht nicht von selbst
        if (c.why) return leaveTable(undefined, false);
        return askOut();
      }
      case 'open':
        if (c.stake !== undefined && (!c.on || !STAKES.includes(c.stake)))
          return post({ e: 'error', op: 'open', code: 'stake.invalid', text: BRIDGE_TEXT.stakeInvalid });
        if (c.on === !!App.view?.rules.open) return poke();
        // Wie der Knopf „Offener Tisch“ in der Lobby: Wächter anmelden, dann rules, Ablehnungen kommen als error
        mine('open', 'rules');
        return openCmd('toggle', c.stake);
      case 'sheet':
        return openSheet(c.name);
      case 'duck':
        // Ohne laufende Musik ändert sich nichts, ein Fehler kommt nie
        return musicDuck(c.sec, c.dim);
      case 'nativeWait':
        // Nur die Karte verschwinden lassen, der Bildschirm selbst wechselt weiter wie immer (showScreen)
        $('#scr-wait').style.visibility = c.on ? 'hidden' : '';
        return;
      case 'hallMusic':
        return hallMusic(c.on);
      case 'musicPause':
        MUSIC_PAUSE.on = c.on;
        return musicSync();
      case 'get':
        return get(c);
      case 'shake': {
        // Dieselben Sperren wie die Geste im Browser (paShake in src/ui/pasch/throw.ts), sonst ein Fehler
        const g = App.view?.game;
        // stop ohne laufendes Klappern ist kein Fehler, auch nicht vor dem Laden von Pasch
        const done = g && lazyUI(g)?.shake?.(c.phase, c.finger);
        if (typeof done === 'string' && done) return post({ e: 'error', op: 'shake', code: 'shake.lock', text: done });
        if (done || c.phase === 'stop') return;
        return post({ e: 'error', op: 'shake', code: 'shake.none', text: BRIDGE_TEXT.shakeNone });
      }
      case 'chat': {
        const ph = c.phrase;
        if (!ph) return move('chat', { type: 'chat', text: c.text });
        // Unbekannte Kennung fällt still weg wie jeder krumme Befehl
        return void import('../content/texts/quick').then(
          (m) => Object.hasOwn(m.PHRASES, ph) && move('chat', { type: 'chat', text: m.PHRASES[ph], phrase: ph }),
          () => fail('chat', 'net.unavailable', AGAIN),
        );
      }
      case 'vote':
        return move('vote', { type: 'vote', game: c.game });
      case 'emote': {
        // W81: dieselbe Drossel wie am Web-Tisch. Was sie schluckt, meldet sie mit Restzeit, der Gastgeber täte es still
        const r = c.to ? burst('toss', TOSS_GAP_MS) : burst('emote', EMOTE_GAP_MS);
        if (!r.ok) {
          const [code, text] = c.to ? ['toss.cool', BRIDGE_TEXT.tossCool] : ['emote.cool', BRIDGE_TEXT.emoteCool];
          return post({ e: 'error', op: 'emote', code, text, ms: r.cool });
        }
        return move('emote', c.to ? ({ type: 'toss', item: c.id, to: c.to } as Action) : { type: 'emote', e: c.id });
      }
      case 'heart':
        return move('heart', { type: 'heart', to: c.to });
      case 'show':
        return move('show', { type: 'show', of: c.of, off: c.off });
      case 'showset':
        return move('showset', { type: 'showset', of: c.of, off: c.off });
      case 'spin':
      case 'finale':
        // Ein Doppeltipp verbrauchte sonst das Neudrehen, solange sich das Rad noch dreht
        if (c.t === 'spin' && H.st?.evening?.show?.at === 'rad' && H.show - Date.now() > SHOW_MS.wheel - SHOW_MS.spin)
          return;
        noteInput();
        return move(c.t, { type: c.t });
      case 'tisch': {
        if (tisch) return tisch.command(c.x);
        // Vor `tisch an` gibt es keine Szene, also auch nichts anzutippen
        if (c.x.t !== 'tisch') return;
        tischX = c.x.an === true ? c.x : null;
        if (!tischX) return;
        return void import('./tisch/index').then(
          (m) => {
            tisch ??= m;
            m.start({ post, mine, v: tischV(), chat: chatOf, emote: postEmote });
            if (tischX) m.command(tischX);
          },
          () => post({ e: 'tisch', an: false, grund: 'fehler' }),
        );
      }
      case 'knock':
        return void import('../net/knock').then(
          (k) => k.knockAnswer(c.id, c.ok) || fail('knock', 'knock.gone', BRIDGE_TEXT.knockGone),
        );
      case 'update':
        return reloadApp();
      case 'frame':
        return setFrameOpen(c.open);
      case 'account': {
        if (c.id !== null && !isAcc(c.id))
          return post({ e: 'error', op: 'account', code: 'acc.invalid', text: BRIDGE_TEXT.accInvalid });
        // Ein neuer Befehl bekommt neue Versuche, auch mit gleicher Kennung
        sync.account = { a: { type: 'acc', id: c.id }, want: JSON.stringify(c.id?.toLowerCase() ?? null) };
        App.coins = c.id !== null;
        beleg.no = 0;
        return poke();
      }
      case 'beleg':
        // Eine späte Antwort zur vorigen Verbindung zählt nicht
        if (c.beleg === beleg.n) beleg.ok = c.ok;
        return poke();
      case 'canStake':
        App.noStake = c.why;
        return poke();
      case 'cosmetics': {
        const equip: CosmIn = c.badge === true ? { ...c.equip, badge: true } : c.equip;
        const short = cosmOf(equip, c.visible);
        // W64: Lieblingsstück am Tisch (`musik.<stück>`), alles andere heißt Standard. Geht nie ins Netz
        // Jeder Befehl trägt die ganze Ausrüstung, ohne musik gilt also wieder der Standard
        const fav = c.musik?.startsWith('musik.') ? c.musik.slice(6) : '';
        if (fav !== MUSIC_FAV.piece) {
          MUSIC_FAV.piece = fav;
          musicSync();
        }
        // Nichts Bekanntes (etwa englische Arten): melden und alles lassen, wie es ist. Leer heißt bewusst Standard
        const parts = !!short && Object.keys(short).some((k) => k !== 'vis' && k !== 'badge');
        if (!parts && !c.empty && c.musik === undefined)
          return post({
            e: 'error',
            op: 'cosmetics',
            code: 'cosm.unknown',
            text: BRIDGE_TEXT.cosmUnknown,
          });
        // Der eigene Look folgt der Ausrüstung wie die Wahl im Bogen Design, auch ohne Tisch
        setCosmLook(c.equip.design, c.equip.karten);
        sync.cosmetics = { a: { type: 'cosm', c: equip, vis: c.visible }, want: JSON.stringify(short ?? null) };
        return poke();
      }
    }
  },
  state: bridgeState,
};

/**
 * W35: Passt dieser Stand zur App? Ohne `window.schnautzNative.bridge` ja (ältere App). Sonst nur, wenn die Liste die
 * eigene Version enthält, dann meldet die Brücke `bridge.mismatch` und der Updater bestätigt Capgo nichts.
 */
export function bridgeFits(): boolean {
  const b = (globalThis as { schnautzNative?: { bridge?: unknown } }).schnautzNative?.bridge;
  if (b === undefined || (Array.isArray(b) && b.includes(BRIDGE_VERSION))) return true;
  post({ e: 'error', op: 'bridge', code: 'bridge.mismatch', text: BRIDGE_TEXT.mismatch });
  return false;
}

/** Einmal, sobald der erste Bildschirm feststeht (auch nach der Rückkehr an einen Tisch) */
const NOOP_PHR = (): void => undefined;

export function initBridge(): void {
  (globalThis as { schnautzFrame?: typeof frame }).schnautzFrame = frame;
  // Haken in showScreen, setNet und applyView: erst nach dem laufenden Block lesen, dann steht alles
  watch.fn = poke;
  void import('../content/texts/quick').then((m) => {
    phr = m;
    poke();
  }, NOOP_PHR);
  watch.err = (text, code) => fail(op, code ?? 'start.other', text);
  watch.act = noteYes;
  watch.own = (v) => !!ownYes(v).own;
  watch.last = events;
  watch.left = (v) => postLeft(matchOf(v, App.code));
  watch.leaving = (v) => {
    const code = App.code;
    const key = matchOf(v, code);
    setPlaying({ ...key, id: v.me, left: true });
    return (end) => {
      const e = end?.log.filter((x) => x.k === 'abort').at(-1);
      const r = end && e && abortOf(end, e, code);
      // Die Person ist längst in der Halle, der Stand nennt der App keinen Einsatz mehr
      if (r) postResult({ ...r, late: true });
      else postLeft(key);
    };
  };
  const p = playing();
  if (p?.left) postLeft({ table: p.table, n: p.n });
  // Die Ablehnung zeigt der Tisch wie immer, Swift bekommt sie nur für den eigenen Zug aus der App
  watch.rej = (code, a, text, args) => {
    // W118: Ein „Bereit“ am Rundenende gilt der laufenden Partie, ihre Zusage bleibt. „Neu starten“ galt schon der nächsten
    if (a && SETS.includes(a) && (a === 'restart' || !App.view || between(App.view))) LS.del(YES_KEY);
    // 2.30: Kommt erst mit der Antwort des Servers, oft nach ACT_MS. Dann neu anmelden, die App hört es beim letzten Mal
    if (code === 'stake.proof') {
      Object.assign(beleg, { ok: false, at: Date.now(), asked: 0, no: beleg.no + 1 });
      if (beleg.no === SYNC_TRIES) post({ e: 'error', op: 'account', code, text });
      return;
    }
    const mineNow = !!actType && a === actType && Date.now() - actAt <= ACT_MS;
    // W100: Um Coins gehört jede Ablehnung der App, auch die zum Knopf am Ergebnisblatt und die späte aus der Uhr
    if (!mineNow && !code.startsWith('stake.')) return;
    if (!mineNow) return post({ e: 'error', op: 'act', code, text, ...nums(args) });
    actType = '';
    // Abgelehnt ist eine Antwort: in dieser Lage nicht noch einmal nachschicken (seatSync)
    const w = a === 'acc' ? sync.account : a === 'cosm' ? sync.cosmetics : null;
    // Ohne Verbindung (W93) hat ihn niemand abgelehnt, dann darf er es wieder versuchen
    if (w?.try && code !== 'net.noConn') w.try.no = true;
    post({ e: 'error', op: actOp, code, text, ...nums(args) });
  };
  // W51: Anklopfen immer melden, auch wenn der Gastgeber gerade in der Halle ist
  watch.knock = (k) => post({ e: 'knock', ...k });
  watch.knocking = () => post({ e: 'knocking', secs: KNOCK_MS / 1000 });
  watch.knockEnd = (id, why) => post({ e: 'knockEnd', id, why });
  watch.update = (build) =>
    post(
      build
        ? { e: 'update', build }
        : { e: 'error', op: 'update', code: 'update.failed', text: BRIDGE_TEXT.updateFail },
    );
  watch.ask = (text, yes, go) => {
    if (!fromApp) return false;
    fromApp = false;
    askGo = go;
    post({ e: 'ask', op: 'host', text, yes, no: BRIDGE_TEXT.cancel });
    return true;
  };
  // Zur Spielhalle (W20): Swift blendet den Tisch aus, der Tisch läuft weiter. Nur hier, im Browser bleibt es versteckt
  const halle = $<HTMLButtonElement>('#menu-halle');
  halle.hidden = false;
  halle.onclick = () => {
    $('#menu').hidden = true;
    post({ e: 'halle' });
  };
  // W10: Haptik und Klang am Rahmen spielen bei jeder Meldung am Tisch mit
  onCue((c) => post({ e: 'cue', ...c }));
  const tv = tischV();
  post({ e: 'ready', state: fresh() ?? bridgeState(), bridge: BRIDGE_VERSION, ...(tv ? { tisch: tv } : {}) });
  checkApp();
  // W51: Eine noch offene Anfrage nach einem neuen WebView einmal neu melden, mit der Restzeit
  if (H.knock)
    void import('../net/knock').then((k) => {
      const o = k.knockOpen();
      if (o) post({ e: 'knock', ...o });
    });
  void deviceHash().then((d) => {
    device = d;
    poke();
  });
  setInterval(check, TICK_MS);
  // Frage 90: Klemmt der Tisch, erfährt es die App, wenn sie es ansagt
  if ((globalThis as { schnautzNative?: { klemmt?: unknown } }).schnautzNative?.klemmt === true)
    void import('./klemmt').then((k) => k.wache(post)).catch(() => undefined);
}
