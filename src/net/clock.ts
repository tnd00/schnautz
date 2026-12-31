/*
 * Zeitlimit beim Host: Für jeden Menschen am Zug läuft eine Uhr. Sie steht, solange Animation oder 4er-Sperre laufen.
 * Ist sie abgelaufen, macht die normale KI genau einen Zug (in der Tauschrunde: tauschen und fertig, bei Cabo und
 * Pasch den ganzen Zug).
 * Das gilt auch für den Host selbst und für alle, die gerade offline sind.
 * AFK (2.9): Nach drei Abläufen hintereinander ist jemand weg, dann läuft die Uhr nur so lange, wie die KI nachdenkt.
 */
import { botDecide } from '../bots/index';
import { act, fallbackMove } from '../game/actions';
import { cbMemoMs } from '../game/cabo-show';
import { clockTurn, countTimeout, giShowMs, noteTimeout, raShowMs, scShowMs, turnSecsOf } from '../game/clock';
import { rj } from '../game/reject';
import { pIdx } from '../game/state';
import type { ActResult, LogEntry, State, View } from '../game/types';
import { viewFor } from '../game/view';
import { App } from '../ui/app';
import type { Timer } from '../ui/dom';
import { H, hostCommit } from './host';
import { botNet, ffwdInLog } from './pace';

export const CLOCK = {
  key: '',
  until: 0,
  total: 0,
  /** Cabo: Zusatzzeit für eine offene Fähigkeit, die schon draufgerechnet ist (ClockTurn.extra) */
  extra: 0,
  ids: [] as string[],
  t: null as Timer | null,
};

/**
 * „Nicht warten“ zählt erst wieder ab `skipFree`, sonst träfe ein zweiter Tipp oder einer genau beim Ablauf der Uhr schon
 * die Nächsten. `moved`: Die KI hat gezogen, der nächste Zug beginnt erst, wenn dieser zu sehen war
 */
let skipFree = 0;
let moved = false;
const SKIP_GUARD_MS = 600;

/** Uhr eines Zugs, den gerade die KI hat: Wer geht und im selben Zug wiederkommt, bekommt nur die Restzeit */
let held = { key: '', until: 0, total: 0, extra: 0 };

export function resetClock(): void {
  held = { key: '', until: 0, total: 0, extra: 0 };
  skipFree = 0;
  moved = false;
  if (CLOCK.t) clearTimeout(CLOCK.t);
  Object.assign(CLOCK, { key: '', until: 0, total: 0, extra: 0, ids: [], t: null });
}

/**
 * Cabo-Merkpause (2.10): Nach jeder Änderung beim Host, vor `hostClock`, die Merkpause dieses Schubs vormerken
 * (`cbMemoMs`, `scShowMs`, `giShowMs`, `H.memoUntil`). Gibt die Restzeit zurück, die KI-Taktung (src/net/bots.ts) wartet sie ebenso ab.
 */
export function noteMemo(st: State, fresh: readonly LogEntry[]): number {
  // Schocken: solange die Becher hochgehen. Gier: solange die Zwischenbilder laufen. Rausschmiss:
  // solange der Würfel rollt und Figuren laufen. Beim Vorspulen wartet animFloor
  const ms = Math.max(
    cbMemoMs(st, fresh),
    ffwdInLog(st.log) ? 0 : scShowMs(fresh, false) + giShowMs(fresh) + raShowMs(fresh),
  );
  if (ms) H.memoUntil = Math.max(H.memoUntil, Date.now() + ms);
  return Math.max(0, H.memoUntil - Date.now());
}

/** Nach jeder Änderung: neuer Zug, neue Uhr. `pauseMs`: so lange laufen noch Animation oder Sperre. */
export function hostClock(st: State, pauseMs: number): void {
  const turn = clockTurn(st);
  if (!turn.ids.length) {
    const old = CLOCK.key ? { key: CLOCK.key, until: CLOCK.until, total: CLOCK.total, extra: CLOCK.extra } : held;
    resetClock();
    held = old;
    return;
  }
  if (turn.key !== CLOCK.key) {
    if (CLOCK.t) clearTimeout(CLOCK.t);
    CLOCK.key = turn.key;
    CLOCK.total = turn.away
      ? (botNet.on?.awayMs(st, turn.ids[0]) ?? 1500)
      : turnSecsOf(st) * 1000 * (turn.swap ? 2 : 1);
    CLOCK.until = Date.now() + Math.max(0, pauseMs) + CLOCK.total;
    CLOCK.extra = 0;
    if (turn.key === held.key) Object.assign(CLOCK, held);
    if (moved) skipFree = Math.max(skipFree, Date.now() + pauseMs);
    moved = false;
    const key = turn.key;
    CLOCK.t = setTimeout(() => timeUp(key), CLOCK.until - Date.now());
  }
  // Cabo: Fähigkeit abgelegt, die Uhr bekommt Zeit dazu statt neu zu beginnen (src/game/clock.ts)
  const extra = turn.extra ?? 0;
  if (extra > CLOCK.extra) {
    const d = extra - CLOCK.extra;
    CLOCK.extra = extra;
    CLOCK.total += d;
    CLOCK.until += d;
    if (CLOCK.t) clearTimeout(CLOCK.t);
    const key = turn.key;
    CLOCK.t = setTimeout(() => timeUp(key), CLOCK.until - Date.now());
  }
  // In der Tauschrunde werden es weniger, sobald jemand fertig ist. Wer weg ist, bekommt keine Anzeige
  CLOCK.ids = turn.ids.filter((id) => !st.players[pIdx(st, id)]?.away);
}

/** Restzeit für eine Ansicht. Der Host bekommt zusätzlich das Ende, damit seine Anzeige nicht springt. */
export function clockFor(v: View, own: boolean): void {
  if (!CLOCK.ids.length) {
    v.clock = null;
    return;
  }
  v.clock = { ids: CLOCK.ids.slice(), left: Math.max(0, CLOCK.until - Date.now()), total: CLOCK.total };
  if (own) v.clock.at = CLOCK.until;
}

/** Dev-Menü: Die laufende Uhr sofort ablaufen lassen. Ohne Uhr false. */
export function expireClock(): boolean {
  if (!CLOCK.key) return false;
  if (CLOCK.t) clearTimeout(CLOCK.t);
  timeUp(CLOCK.key);
  return true;
}

function timeUp(key: string): void {
  CLOCK.t = null;
  const st = H.st;
  if (App.role !== 'host' || !st) return;
  const turn = clockTurn(st);
  if (turn.key !== key) return;
  // Klingelstreich: Erst das Urteil, dann dreht jemand um
  if (H.gl?.hot()) {
    CLOCK.t = setTimeout(() => timeUp(key), 300);
    return;
  }
  moveAll(st, turn.ids, turn.swap, autoMove);
  hostCommit();
}

function moveAll(st: State, ids: string[], swap: boolean, one: typeof playFor): void {
  skipFree = Date.now() + SKIP_GUARD_MS;
  moved = true;
  // Endet durch einen Ersatzzug der Angriff (Durak), haben die anderen im neuen Angriff wieder volle Zeit
  const bout = st.dk?.bout;
  ids.forEach((id) => {
    if (st.dk?.bout !== bout || !clockTurn(st).ids.includes(id)) return;
    one(st, id, swap);
  });
}

/**
 * „Nicht warten“ beim Gastgeber, nur mit Zugzeit: Wer offline ist und gerade aufhält, bekommt sofort genau den Zug, den
 * die KI nach Ablauf der Uhr machte, nie einen schlechteren. Die Zeit war dabei nicht um, deshalb gibt es weder eine
 * Meldung dazu noch einen Schritt zu „weg“. false heißt, dass der Tipp nicht zählt.
 */
export function skipTurn(st: State): ActResult | false {
  if (Date.now() < skipFree || st.sh?.win?.lock || H.gl?.shut()) return false;
  const { ids, swap } = clockTurn(st);
  const off = ids.filter((id) => !st.players[pIdx(st, id)]?.online);
  if (!off.length) return ids.length ? rj('any.allHere', { p: ids[0] }) : false;
  moveAll(st, off, swap, playFor);
  return null;
}

/**
 * Die normale KI zieht für jemanden. Klappt ihr Zug nicht, gibt es einen einfachen Ersatzzug. Bei Cabo und Pasch spielt
 * sie den ganzen Zug zu Ende (Cabo hat eine Uhr pro Zug, Pasch eine pro Wurf, src/game/clock.ts), damit nach einem
 * Ablauf nicht gleich die nächste Uhr derselben Person läuft.
 */
function autoMove(st: State, id: string, swap: boolean): void {
  const from = st.n;
  noteTimeout(st, id);
  playFor(st, id, swap);
  countTimeout(st, id, from, swap);
}

function playFor(st: State, id: string, swap: boolean): void {
  // Rommé, Mau-Mau und Bunt: Die KI legt für niemanden, was jemand vielleicht behalten will (auto im Kern). Bei Mau-Mau
  // und Bunt ist der Zug danach immer vorbei
  if (st.game === 'romme' || st.game === 'maumau' || st.game === 'bunt') {
    fallbackMove(st, id);
    return;
  }
  // Gier: `auto` trifft genau eine Entscheidung. Eine offene Wahl und Pflichtkarten gehören zum selben Ablauf, vor der
  // nächsten freien Entscheidung ist Schluss. Bleibt `t` stehen, ging der Ersatzzug nicht
  if (st.game === 'gier') {
    let t: number | undefined;
    do {
      t = st.gi?.t;
      fallbackMove(st, id);
    } while (
      st.gi &&
      st.gi.t !== t &&
      st.phase === 'play' &&
      st.players[st.turn]?.id === id &&
      (st.gi.ask || st.gi.todo[0]?.k === 'take')
    );
    return;
  }
  // Cabo, Pasch und Schocken: Die KI spielt den Zug (Zugnummer t) zu Ende, auch wenn die Uhr nur für einen Wurf galt
  const turnNo = () =>
    st.game === 'cabo' ? st.cb?.t : st.game === 'pasch' ? st.pa?.t : st.game === 'schocken' ? st.sc?.t : undefined;
  const t0 = turnNo();
  const sameTurn = () => t0 !== undefined && st.phase === 'play' && turnNo() === t0 && st.players[st.turn]?.id === id;
  for (let i = 0; i < 12; i++) {
    // Mit dem eigenen Wissen der Person, sonst würfe die KI gemerkte gute Karten weg
    const a = botDecide(viewFor(st, id, true), undefined, 'normal');
    if (!a) {
      if (!swap) break;
      // Fehlt das Stück mit der KI noch, stünde die Tauschrunde sonst ohne Uhr. Beginnt damit die Runde, ist der erste
      // Zug noch offen
      fallbackMove(st, id);
      return;
    }
    const err = act(st, id, a, undefined, true);
    if (err) {
      fallbackMove(st, id);
      if (!sameTurn()) return;
      continue;
    }
    // Ein Zug reicht, nur die Tauschrunde geht bis "fertig". Bei Cabo ist nach dem Ansehen Schluss, auch wenn
    // dadurch die Runde beginnt und dieselbe Person als Erste dran ist
    if (swap) {
      if (a.type === 'shready' || a.type === 'cblook') return;
      continue;
    }
    if (!sameTurn()) return;
  }
  // Notfalls einfache Ersatzzüge, bis der Cabo- oder Pasch-Zug wirklich vorbei ist, sonst liefe keine Uhr mehr
  for (let i = 0; i < 4 && sameTurn(); i++) fallbackMove(st, id);
}
