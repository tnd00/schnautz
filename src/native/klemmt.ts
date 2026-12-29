/*
 * Klemmt der Tisch? (Frage 90, docs/plans/2026-12-24-fehlerberichte.md im Swift-Projekt) Erkennt `ki` (eine KI ist dran
 * und nichts passiert), `zug` (der eigene Zug bekommt keine Antwort) und `fehler` (unbehandelter Fehler am Tisch). Lädt
 * nur in der App nach (bridge.ts). Ob gefragt und gesendet wird, entscheidet die App. Im Zweifel meldet es nichts:
 * Langsame Leute, gesperrte Handys und Abrisse sind kein Fehler.
 */
import { logicOf } from '../game/lazy-games';
import { cbWaiting } from '../game/cabo';
import { dkWaiting } from '../game/durak';
import { unreachable } from '../game/games';
import type { Action, State } from '../game/types';
import { BOTS } from '../net/bots';
import { G } from '../net/guest';
import { H } from '../net/host';
import { App, watch } from '../ui/app';
import { TABLE_ACT } from '../ui/reject-show';

export type KlemmtArt = 'ki' | 'zug' | 'fehler';
/** Ereignis der Brücke. `fehler` nur bei dieser Art, ohne Namen und Karten */
export interface Klemmt {
  e: 'klemmt';
  art: KlemmtArt;
  sekunden: number;
  fehler?: string;
}

export const KI_MS = 30_000;
export const ZUG_MS = 15_000;
const TAKT_MS = 1000;
/** Kam so lange kein Takt, stand das Gerät still (gesperrt, Anruf). Dann zählt alles neu */
const STILL_MS = 5000;

/** Auf wen die Partie wartet, je Spiel. Leer, solange der Gastgeber etwas abwartet (4er-Sperre, letzter Blick) */
function wartetAuf(st: State): string[] {
  const { phase, game } = st;
  if (phase !== 'play' && phase !== 'swap' && phase !== 'peek' && phase !== 'choose') return [];
  const am = (i: number): string[] => (st.players[i] ? [st.players[i].id] : []);
  switch (game) {
    case 'durak':
      return dkWaiting(st);
    case 'cabo':
      return cbWaiting(st);
    case 'shithead':
      if (phase === 'swap') return st.players.filter((p) => !p.out && !p.ready).map((p) => p.id);
      return st.sh?.win?.lock ? [] : am(st.turn);
    case 'schnautz':
      return am(phase === 'choose' ? st.dealer : st.turn);
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return logicOf(game)?.waiting(st) ?? [];
    default:
      return unreachable(game);
  }
}

/**
 * Lage, solange nur KIs dran sind, sonst null. Verlauf, Stimmen und Herzen bleiben draußen: Chat und Würfe heißen nicht,
 * dass es weitergeht
 */
export function kiLage(st: State): string | null {
  const ids = wartetAuf(st);
  if (!ids.length || !ids.every((id) => st.players.find((p) => p.id === id)?.bot)) return null;
  const { phase, turn, round, games, passes, hands, middle, sh, dk, cb, pa, sc, ro, mm, gi, gl, ra, bu } = st;
  return JSON.stringify([
    ids,
    phase,
    turn,
    round,
    games,
    passes,
    hands,
    middle,
    sh,
    dk,
    cb,
    pa,
    sc,
    ro,
    mm,
    gi,
    gl,
    ra,
    bu,
  ]);
}

/** Zählt, wie lange eine Lage unverändert steht. Meldet sie einmal, dann erst wieder nach einer Änderung */
export class Stand {
  private lage: unknown = null;
  private seit = 0;
  private gemeldet = false;

  constructor(private readonly ms: number) {}

  /** `dt` ms seit dem letzten Takt. Liefert die Sekunden, wenn die Lage gerade zu lange steht */
  takt(lage: unknown, dt: number): number | null {
    if (lage === null || lage !== this.lage || dt > STILL_MS) {
      if (lage !== this.lage) this.gemeldet = false;
      this.lage = lage;
      this.seit = 0;
      return null;
    }
    this.seit += dt;
    if (this.gemeldet || this.seit < this.ms) return null;
    this.gemeldet = true;
    return Math.round(this.seit / 1000);
  }
}

const JS_FEHLER = ['TypeError', 'ReferenceError', 'RangeError'];
/**
 * Netz und Nachladen: Safari meldet beides als TypeError, ein Fehler im Code ist es nicht. „nur JSON“ weist eine fremde
 * Verbindung ab (net/ids.ts), das ist Absicht
 */
const NETZ =
  /module script|dynamically imported|load failed|failed to fetch|networkerror|network connection|preload css|nur JSON/i;

/**
 * Text zu einem unbehandelten Fehler, null, wenn er nicht zählt. Den Wortlaut gibt es nur bei JS_FEHLER, andere können
 * Inhalte tragen, von ihnen bleiben Name und Stelle. Eine DOMException (Ton, Speicher, Vollbild) zählt nie
 */
export function fehlerText(e: unknown): string | null {
  if (!(e instanceof Error) || (typeof DOMException !== 'undefined' && e instanceof DOMException)) return null;
  if (NETZ.test(e.message)) return null;
  const stelle = /([\w.-]+\.[jt]s)[^\s:]*:(\d+)(?::(\d+))?/.exec(e.stack ?? '');
  const wo = stelle ? ` (${stelle.slice(1).filter(Boolean).join(':')})` : '';
  const was = JS_FEHLER.includes(e.name) ? `${e.name}: ${e.message}` : e.name.slice(0, 40);
  return was.slice(0, 300 - wo.length) + wo;
}

/** Beginnt zu wachen. `melde` bekommt jedes Ereignis, in der Konsole steht es in jedem Fall */
export function wache(melde: (k: Klemmt) => void): void {
  const ki = new Stand(KI_MS);
  const zug = new Stand(ZUG_MS);
  let offen: { conn: unknown; last: unknown; at: number } | null = null;
  let letzter = Date.now();
  let fehler = false;

  const sag = (art: KlemmtArt, sekunden: number, text?: string): void => {
    // Landet auch im Protokoll des Dev-Menüs (devlog.ts)
    console.warn(`Klemmt: ${art}, ${sekunden} s${text ? `, ${text}` : ''}`);
    melde({ e: 'klemmt', art, sekunden, ...(text ? { fehler: text } : {}) });
  };

  const { act, rej } = watch;
  watch.act = (a: Action) => {
    act?.(a);
    // Nur Spielzüge: Chat, Würfe, Konto und Ausrüstung darf der Gastgeber still verwerfen
    offen =
      App.role === 'guest' && App.view && TABLE_ACT.test(a.type)
        ? { conn: G.conn, last: G.last, at: Date.now() }
        : offen;
  };
  watch.rej = (...x) => {
    offen = null;
    rej?.(...x);
  };

  const zugLage = (): unknown => {
    // Eine neue Ansicht oder eine andere Verbindung: erledigt
    if (offen && (G.last !== offen.last || G.conn !== offen.conn || App.role !== 'guest')) offen = null;
    // Der Gastgeber muss seit dem Zug geantwortet haben (Herzschlag), sonst ist nur die Leitung weg
    return offen && App.net === 'online' && G.conn?.open && G.lastPong > offen.at ? offen : null;
  };

  setInterval(() => {
    const now = Date.now();
    const dt = document.visibilityState === 'visible' ? now - letzter : Infinity;
    letzter = now;
    const st = App.role === 'host' && H.live && !BOTS.hold ? H.st : null;
    const k = ki.takt(st && kiLage(st), dt);
    if (k !== null) sag('ki', k);
    const z = zug.takt(zugLage(), dt);
    if (z !== null) sag('zug', z);
  }, TAKT_MS);

  const auf = (e: unknown): void => {
    if (fehler || !App.role || !App.view) return;
    const text = fehlerText(e);
    if (!text) return;
    fehler = true;
    sag('fehler', 0, text);
  };
  window.addEventListener('error', (e) => auf(e.error));
  window.addEventListener('unhandledrejection', (e) => auf(e.reason));
}
