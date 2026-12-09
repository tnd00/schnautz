/*
 * Brücke zur Swift-Hülle (web-wuensche.md W1 bis W5, Stufe 2 dazu W5, W9, W12 bis W17, W19 bis W21): Swift ruft
 * window.schnautzFrame per evaluateJavaScript und hört über den Message-Handler `schnautz` auf Ereignisse. Befehle
 * nehmen denselben Weg wie die Knöpfe der Startseite (Name ins Feld, startHost oder startJoin), Spiel, KI und offen
 * danach über dieselben Aktionen wie die Lobby, nie am Kern vorbei. Lädt nur in der App nach (src/main.ts). Vertrag:
 * Abschnitt „Schnittstelle Stufe 2“ im Plan des Swift-Projekts, für die native Lobby (Stufe 3, lobby, leave, open)
 * „Schnittstelle“ in docs/plans/2026-12-09-lobby.md dort, JSON-Beispiele in tests/fixtures/bridge.
 */
import { APP_VERSION } from '../content/version';
import { ctxOfState, rejectText } from '../content/texts';
import { frameState, send } from '../core/api';
import { act } from '../game/actions';
import { MIN_SEATS } from '../game/constants';
import { GAME_INFO, isGame } from '../game/games';
import { startPlan } from '../game/seats';
import { maxSeats, seatLimit } from '../game/state';
import type { Action, GameKind, View } from '../game/types';
import { autoStart, stopAutoStart } from '../net/autostart';
import { deviceHash } from '../net/device';
import { report } from '../net/directory';
import { H, hostCommit } from '../net/host';
import { noLive } from '../net/nolive';
import { cleanCode } from '../net/ids';
import { blockDh, blockedList, unblockDh } from '../open/blocked';
import { App, watch, type NetState, type Role } from '../ui/app';
import { offeredGames } from '../ui/app-games';
import { $ } from '../ui/dom';
import { gameMissing, loadGame } from '../ui/game-ui';
import { leaveAsk, leaveTable, startHost, startJoin, toggleSb, toggleSound } from '../ui/events';
import { designOf, setLook, type Design } from '../ui/look';
import { nextSecs } from '../ui/nextround';
import { loadGuard, openCmd } from '../ui/open';
import { prefs, setPref } from '../ui/prefs';
import { screenNow, type Screen } from '../ui/screens';
import { lastGame } from '../ui/start';
import { LS, SS } from '../ui/storage';

type Grund = 'name' | 'verhalten' | 'spam';
type HostCmd = { t: 'host'; name: string; game?: GameKind; open?: boolean; bots?: boolean; autostart?: number };
type PrefsCmd = { t: 'prefs'; look?: Design; sound?: boolean; haptic?: boolean; soundboard?: boolean };

export type BridgeCommand =
  | HostCmd
  | { t: 'act'; a: Action }
  | { t: 'join'; code: string; name: string; fromList?: boolean }
  | { t: 'answer'; yes: boolean }
  | { t: 'report'; code: string; name: string; grund: Grund; gemeldet?: string }
  | { t: 'block'; dh: string }
  | { t: 'unblock'; dh: string }
  | PrefsCmd
  | { t: 'lang'; lang: string }
  | { t: 'leave' }
  | { t: 'open'; on: boolean };

export interface BridgeGame {
  id: string;
  name: string;
  aka: string;
  tag: string;
  mark: string;
  category: string;
  color: string;
  min: number;
  max: number;
}

export interface BridgeLobby {
  seats: { id: string; name: string; bot: boolean; host: boolean; me: boolean; online: boolean; ready: boolean }[];
  /** seatLimit: so viele Plätze hat der Tisch gerade */
  limit: number;
  /** Leute von bis für das gewählte Spiel */
  min: number;
  max: number;
  /** Gastgeber darf jetzt starten, sonst der Grund als Ablehnungscode ('' wenn canStart) */
  canStart: boolean;
  startWhy: string;
  /** Freie Plätze beim Start mit KI füllen */
  fill: boolean;
  /** Sekunden bis zum Autostart, 0 wenn keiner läuft */
  countdown: number;
}

export interface BridgeState {
  screen: Screen;
  role: Role;
  code: string;
  net: NetState;
  /** Gemerkter Name, leer wenn keiner */
  name: string;
  version: string;
  game: string | null;
  phase: string | null;
  /** Zahl der Plätze in der Ansicht, 0 ohne Ansicht */
  seats: number;
  /** rules.open des aktuellen Tisches, false ohne Tisch */
  open: boolean;
  /** Offener Tisch, der bei seinem Spiel bleibt (W14) */
  fixedGame: boolean;
  /** Gerätekennung (deviceHash), leer bis bekannt */
  device: string;
  blocked: string[];
  lastGame: string;
  prefs: { look: Design; sound: boolean; haptic: boolean; soundboard: boolean };
  /** Angebotene Spiele mit Steckbrief und Leute von bis */
  games: BridgeGame[];
  /** Nur in der Lobby (native Lobby, Stufe 3), sonst fehlt das Feld */
  lobby?: BridgeLobby;
}

type Op = 'host' | 'join' | 'report' | 'act' | 'leave' | 'open';
type Msg =
  | { e: 'ready' | 'state'; state: BridgeState }
  | { e: 'busy'; op: Op }
  | { e: 'error'; op: Op; code: string; text: string }
  | { e: 'ask'; op: Op; text: string; yes: string; no: string }
  | { e: 'halle' };

/** Den Takt als Netz für Änderungen ohne Haken (etwa eine Ansicht, die ein Shithead-Ablauf zurückhält) */
const TICK_MS = 250;
const AGAIN = 'Das hat gerade nicht geklappt. Versuch es gleich nochmal.';
/** So lange gilt eine Ablehnung als Antwort auf den Zug aus der App (W21), beim Gast samt Weg zum Gastgeber */
const ACT_MS = 5000;

/** Steckbrief aus src/content/games.json (seit Hub Stufe 0), dieselben Felder wie auf Startseite und in der Lobby */
const gameInfo = (g: GameKind): BridgeGame => {
  const { name, aka, tag, mark, category, color } = GAME_INFO[g];
  return { id: g, name, aka, tag, mark, category, color, min: MIN_SEATS, max: maxSeats(g) };
};

/** Warum der Startknopf der Lobby nicht geht, wie startBar in src/ui/render/lobby.ts und case 'start' in act() */
function startWhy(v: View, host: boolean): string {
  if (!host) return 'any.hostOnly';
  if (v.phase !== 'lobby') return 'any.running';
  if (v.players.length > maxSeats(v.game)) return 'seat.tooMany';
  return startPlan(v).n < MIN_SEATS ? 'seat.tooFew' : '';
}

function lobbyOf(v: View, me: string, host: boolean): BridgeLobby {
  const why = startWhy(v, host);
  return {
    seats: v.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: !!p.bot,
      host: p.id === v.host,
      me: p.id === me,
      online: p.online,
      ready: p.ready,
    })),
    limit: seatLimit(v),
    min: MIN_SEATS,
    max: maxSeats(v.game),
    canStart: !why,
    startWhy: why,
    fill: !!v.rules.fill,
    // Restzeit vom Gastgeber (v.next, autostart.ts), heruntergezählt wie in der Web-Lobby
    countdown: v.next != null ? nextSecs() : 0,
  };
}

let device = '';

export function bridgeState(): BridgeState {
  const f = frameState();
  const p = prefs();
  return {
    screen: screenNow,
    role: f.role,
    code: f.code,
    net: f.net,
    name: LS.get<string>('name', ''),
    version: APP_VERSION,
    game: f.view?.game ?? null,
    phase: f.view?.phase ?? null,
    seats: f.view?.players.length ?? 0,
    open: !!f.view?.rules.open,
    fixedGame: !!(f.view?.rules.open && f.view.rules.fixed),
    device,
    blocked: blockedList(),
    lastGame: lastGame(),
    prefs: { look: designOf(p), sound: !App.muted, haptic: p.haptic, soundboard: !App.sbOff },
    games: offeredGames().map(gameInfo),
    ...(screenNow === 'lobby' && f.view ? { lobby: lobbyOf(f.view, f.me, f.role === 'host') } : {}),
  };
}

/** Was Swift als Änderung sieht: alles außer Name und Version, die Lobby samt Countdown also auch */
export const bridgeSig = (s: BridgeState): string => JSON.stringify({ ...s, name: '', version: '' });

/** Befehl aus Swift prüfen, ungeprüft wie alles von außen. Ungültige Wahlfelder fallen weg, sonst null. */
export function asCommand(x: unknown): BridgeCommand | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const str = (k: string): boolean => typeof o[k] === 'string';
  const bool = (k: string): Record<string, boolean> => (typeof o[k] === 'boolean' ? { [k]: o[k] } : {});
  const dh = typeof o.dh === 'string' && /^[0-9a-f]{16}$/.test(o.dh) ? o.dh : '';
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
    case 'answer':
      return typeof o.yes === 'boolean' ? { t: 'answer', yes: o.yes } : null;
    case 'report':
      return str('code') && str('name') && ['name', 'verhalten', 'spam'].includes(o.grund as string)
        ? {
            t: 'report',
            code: o.code as string,
            name: o.name as string,
            grund: o.grund as Grund,
            ...(str('gemeldet') ? { gemeldet: o.gemeldet as string } : {}),
          }
        : null;
    case 'block':
    case 'unblock':
      return dh ? { t: o.t, dh } : null;
    case 'prefs':
      if (o.look !== undefined && !['sticker', 'dark', 'legacy'].includes(o.look as string)) return null;
      return {
        t: 'prefs',
        ...(o.look ? { look: o.look as Design } : {}),
        ...bool('sound'),
        ...bool('haptic'),
        ...bool('soundboard'),
      };
    case 'lang':
      return typeof o.lang === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(o.lang)
        ? { t: 'lang', lang: o.lang }
        : null;
    case 'leave':
      return { t: 'leave' };
    case 'open':
      return typeof o.on === 'boolean' ? { t: 'open', on: o.on } : null;
    default:
      return null;
  }
}

function post(m: Msg): void {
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
/** Spiel, KI, offen und Countdown, sobald der neue Tisch in der Lobby steht (W13) */
let setup: HostCmd | null = null;
/** Zug aus der App (W21): Befehl, Typ und Zeitpunkt, damit nur dessen Ablehnung als error an Swift geht */
let actOp: Op = 'act';
let actType = '';
let actAt = 0;

function mine(o: Op, type: string): void {
  actOp = o;
  actType = type;
  actAt = Date.now();
}

function fail(o: Op, code: string, text: string): void {
  fromApp = false;
  setup = null;
  post({ e: 'error', op: o, code, text });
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
  const game = c.game ?? (c.bots ? lastGame() : undefined);
  // Pasch lädt nach: erst das Stück holen wie der Tipp in der Lobby, sonst lehnt act() mit net.loading ab
  if (game && gameMissing(game)) {
    void loadGame(game).then(poke, () => setup === c && fail('host', 'net.unavailable', AGAIN));
    return;
  }
  setup = null;
  const steps: Action[] = [];
  if (game) steps.push({ type: 'game', game });
  if (c.bots)
    steps.push(
      { type: 'rules', rules: { fill: true, seats: 4 } },
      { type: 'addbot' },
      { type: 'addbot' },
      { type: 'addbot' },
    );
  // Ein offener Tisch von einer Spiel-Seite bleibt bei seinem Spiel (W14), die Party wechselt frei
  if (c.open) steps.push({ type: 'rules', rules: { open: true, fixed: !!c.game } });
  for (const a of steps) {
    const e = act(st, App.me, a);
    if (e) {
      hostCommit();
      return fail('host', e.e, rejectText(e, ctxOfState(st, App.me)));
    }
  }
  if (steps.length) hostCommit();
  if (c.autostart) autoStart(c.autostart * 1000);
}

function check(): void {
  queued = false;
  applySetup();
  // Läuft die Partie (auch von Hand gestartet), endet der Countdown
  if (H.goAt && H.st?.phase !== 'lobby') stopAutoStart();
  const s = fresh();
  if (s) post({ e: 'state', state: s });
}

function poke(): void {
  if (!queued) queueMicrotask(check);
  queued = true;
}

function host(c: HostCmd): void {
  setup = c;
  fromApp = true;
  askGo = null;
  $<HTMLInputElement>('#name').value = c.name;
  // Offen schalten braucht vorher den Wächter, sonst lehnt rules mit open.names ab
  if (!c.open) return startHost();
  void loadGuard().then((ok) => (ok ? startHost() : fail('host', 'net.unavailable', AGAIN)));
}

function setPrefs(c: PrefsCmd): void {
  if (c.look && c.look !== designOf(prefs())) void setLook(c.look).then(poke);
  if (c.sound === App.muted) toggleSound();
  if (c.soundboard === App.sbOff) toggleSb();
  if (c.haptic !== undefined) setPref('haptic', c.haptic);
}

export const frame = {
  send(x: unknown): void {
    const c = asCommand(x);
    if (!c) return;
    switch (c.t) {
      case 'act': {
        const go = () => {
          mine('act', c.a.type);
          // Wie ein Tipp am Tisch: der Gastgeber rechnet selbst, ein Gast schickt den Zug zum Gastgeber
          send(c);
        };
        // Pasch lädt nach: erst das Stück holen wie der Tipp in der Lobby (case 'game' in src/ui/events.ts)
        const g = c.a.type === 'game' ? c.a.game : null;
        if (g && isGame(g) && gameMissing(g))
          return void loadGame(g).then(go, () => fail('act', 'net.unavailable', AGAIN));
        return go();
      }
      case 'host':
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
        // Wie ein Tipp in der Liste offener Tische (src/open/tables.ts)
        if (c.fromList) SS.set('otcode', cleanCode(c.code));
        return startJoin();
      case 'answer': {
        const go = askGo;
        askGo = null;
        if (c.yes) go?.();
        else if (go) setup = null;
        return;
      }
      case 'report':
        if (noLive()) return fail('report', 'test.nolive', 'Im Testmodus geht keine Meldung raus.');
        void report(c.code, c.name, c.grund, c.gemeldet).then((ok) => ok || fail('report', 'net.unavailable', AGAIN));
        return;
      case 'block':
        blockDh(c.dh);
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
        if (!App.role) return;
        // Dieselbe Rückfrage wie im Menü, nur nativ (W12)
        const [text, yes] = leaveAsk();
        askGo = leaveTable;
        return post({ e: 'ask', op: 'leave', text, yes, no: 'Abbrechen' });
      }
      case 'open':
        if (c.on === !!App.view?.rules.open) return poke();
        // Wie der Knopf „Offener Tisch“ in der Lobby: Wächter anmelden, dann rules, Ablehnungen kommen als error
        mine('open', 'rules');
        return openCmd('toggle');
    }
  },
  state: bridgeState,
};

/** Einmal, sobald der erste Bildschirm feststeht (auch nach der Rückkehr an einen Tisch) */
export function initBridge(): void {
  (globalThis as { schnautzFrame?: typeof frame }).schnautzFrame = frame;
  // Haken in showScreen, setNet und applyView: erst nach dem laufenden Block lesen, dann steht alles
  watch.fn = poke;
  watch.err = (text, code) => fail(op, code ?? 'start.other', text);
  // Die Ablehnung zeigt der Tisch wie immer, Swift bekommt sie nur für den eigenen Zug aus der App
  watch.rej = (code, a, text) => {
    if (!actType || a !== actType || Date.now() - actAt > ACT_MS) return;
    actType = '';
    post({ e: 'error', op: actOp, code, text });
  };
  watch.ask = (text, yes, go) => {
    if (!fromApp) return false;
    fromApp = false;
    askGo = go;
    post({ e: 'ask', op: 'host', text, yes, no: 'Abbrechen' });
    return true;
  };
  // Zur Spielhalle (W20): Swift blendet den Tisch aus, der Tisch läuft weiter. Nur hier, im Browser bleibt es versteckt
  const halle = $<HTMLButtonElement>('#menu-halle');
  halle.hidden = false;
  halle.onclick = () => {
    $('#menu').hidden = true;
    post({ e: 'halle' });
  };
  post({ e: 'ready', state: fresh() ?? bridgeState() });
  void deviceHash().then((d) => {
    device = d;
    poke();
  });
  setInterval(check, TICK_MS);
}
