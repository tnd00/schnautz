/*
 * Brücke zur Swift-Hülle (web-wuensche.md W1 bis W5): Swift ruft window.schnautzFrame per evaluateJavaScript und hört
 * über den Message-Handler `schnautz` auf Ereignisse. Befehle nehmen denselben Weg wie die Knöpfe der Startseite
 * (Name ins Feld, startHost oder startJoin), nie am Kern vorbei. Lädt nur in der App nach (src/main.ts).
 */
import { APP_VERSION } from '../content/version';
import { frameState } from '../core/api';
import { cleanCode } from '../net/ids';
import { watch, type NetState, type Role } from '../ui/app';
import { $ } from '../ui/dom';
import { startHost, startJoin } from '../ui/events';
import { screenNow, type Screen } from '../ui/screens';
import { LS, SS } from '../ui/storage';

export type BridgeCommand = { t: 'host'; name: string } | { t: 'join'; code: string; name: string; fromList?: boolean };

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
}

type Op = 'host' | 'join';
type Msg = { e: 'ready' | 'state'; state: BridgeState } | { e: 'busy'; op: Op } | { e: 'error'; op: Op; text: string };

/** Den Takt als Netz für Änderungen ohne Haken (etwa eine Ansicht, die ein Shithead-Ablauf zurückhält) */
const TICK_MS = 250;

export function bridgeState(): BridgeState {
  const f = frameState();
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
  };
}

/** Was Swift als Änderung sieht: alles außer Name und Version */
export const bridgeSig = (s: BridgeState): string =>
  JSON.stringify([s.screen, s.role, s.code, s.net, s.game, s.phase, s.seats]);

function post(m: Msg): void {
  (
    globalThis as { webkit?: { messageHandlers?: { schnautz?: { postMessage(m: unknown): void } } } }
  ).webkit?.messageHandlers?.schnautz?.postMessage(m);
}

/** Wofür ein Fehler gilt: der letzte Befehl, sonst die Rolle am Tisch (Rückkehr nach dem Laden) */
let op: Op = 'join';
let sig = '';
let queued = false;

/** Liest den Stand und merkt ihn. Liefert ihn nur, wenn sich die Signatur geändert hat */
function fresh(): BridgeState | null {
  const s = bridgeState();
  if (s.role) op = s.role === 'host' ? 'host' : 'join';
  const next = bridgeSig(s);
  if (next === sig) return null;
  sig = next;
  return s;
}

function check(): void {
  queued = false;
  const s = fresh();
  if (s) post({ e: 'state', state: s });
}

export const frame = {
  send(c: BridgeCommand): void {
    if (c?.t !== 'host' && c?.t !== 'join') return;
    op = c.t;
    post({ e: 'busy', op });
    $<HTMLInputElement>('#name').value = String(c.name ?? '');
    if (c.t === 'host') return startHost();
    $<HTMLInputElement>('#joincode').value = String(c.code ?? '');
    // Wie ein Tipp in der Liste offener Tische (src/open/tables.ts)
    if (c.fromList) SS.set('otcode', cleanCode(String(c.code ?? '')));
    startJoin();
  },
  state: bridgeState,
};

/** Einmal, sobald der erste Bildschirm feststeht (auch nach der Rückkehr an einen Tisch) */
export function initBridge(): void {
  (globalThis as { schnautzFrame?: typeof frame }).schnautzFrame = frame;
  // Haken in showScreen, setNet und applyView: erst nach dem laufenden Block lesen, dann steht alles
  watch.fn = () => {
    if (!queued) queueMicrotask(check);
    queued = true;
  };
  watch.err = (text) => post({ e: 'error', op, text });
  post({ e: 'ready', state: fresh() ?? bridgeState() });
  setInterval(check, TICK_MS);
}
