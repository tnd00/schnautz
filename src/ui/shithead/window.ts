/*
 * Shithead: Countdown der kurzen Sperre bei einem neuen Stapel als Ring am Stapel. Danach bleibt das 4er-Fenster
 * offen, bis die Person am Zug legt, das sagt eine kleine Meldung allen, die selbst reinwerfen könnten.
 */
import { SH_WIN_MS, shWinMs } from '../../game/constants';
import { shCanThrow } from '../../game/shithead';
import type { View } from '../../game/types';
import { App } from '../app';
import { $opt, num } from '../dom';
import { pById, turnId } from '../helpers';
import { shKino } from '../table/hand';

export const WIN = {
  id: null as number | null,
  until: 0,
  /** So lange steht das Fenster an diesem Tisch offen (shWinMs) */
  ms: SH_WIN_MS,
  iv: null as ReturnType<typeof setInterval> | null,
};

function stopTicker(): void {
  if (WIN.iv) clearInterval(WIN.iv);
  WIN.iv = null;
}

/** Übernimmt Fenster und Restzeit aus der Ansicht und startet die Anzeige. */
export function syncWin(v: View | null): void {
  const w = v?.game === 'shithead' && v.phase === 'play' ? v.sh?.win : null;
  // Sperre vorbei, das Fenster bleibt offen: Wer selbst 4er reinwerfen kann, liest
  // einmal klein, bis wann. Nicht bei KIs am Zug, die legen gleich
  const t = v && turnId(v);
  if (v && w && !w.lock && WIN.id === w.id && t && t !== App.me && !pById(v, t)?.bot && shCanThrow(v, App.me))
    shKino().then(
      (m) => m.openNote(v, t),
      () => undefined,
    );
  if (!w?.lock) {
    WIN.id = null;
    stopTicker();
    return;
  }
  WIN.ms = shWinMs(v!.rules);
  const until = w.at ? num(w.at) : Date.now() + (w.left != null ? num(w.left) : WIN.ms);
  if (WIN.id !== w.id || w.at || Math.abs(until - WIN.until) > 600) WIN.until = until;
  WIN.id = w.id;
  WIN.iv ??= setInterval(tickWin, 100);
}

export const winLeft = (): number => Math.max(0, WIN.until - Date.now());

/** Angezeigte Sekunden: Während die Animation noch läuft, bleibt die Uhr voll stehen. */
export const winSecs = (left: number): number => Math.ceil(Math.min(left, WIN.ms) / 1000);

export function resetWin(): void {
  WIN.id = null;
  stopTicker();
}

function tickWin(): void {
  if (!WIN.id) {
    stopTicker();
    return;
  }
  const el = $opt('#wincd');
  if (!el) return;
  const left = winLeft();
  el.style.setProperty('--p', Math.min(1, left / WIN.ms).toFixed(2));
  const b = el.querySelector('b');
  if (b) b.textContent = String(winSecs(left));
}
