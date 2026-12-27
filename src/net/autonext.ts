/*
 * Alle Spiele mit Runden: Nach einer Runde oder Hälfte startet der Host die nächste von selbst, wenn nach 10 Sekunden (Gier 5) noch nicht
 * alle bereit sind, beim Vorspulen gleich nach den Meldungen. Am Ende der Partie nicht, dann wartet das Ergebnisfenster.
 */
import { act } from '../game/actions';
import { cbShowMs } from '../game/cabo-show';
import { giShowMs, scShowMs } from '../game/clock';
import { szShowMs } from '../game/schnautz-show';
import { autoNextMs } from '../game/constants';
import type { LogEntry, State, View } from '../game/types';
import { App } from '../ui/app';
import { revealDelayOf } from '../ui/ceremony-plan';
import type { Timer } from '../ui/dom';
import { annLeft } from '../ui/feedback';
import { seqMsOf } from '../ui/shithead/sequence';
import { H, hostCommit } from './host';
import { ffwdInLog } from './pace';

/** So lange laufen ungefähr die Meldungen zur Runde, bevor das Ergebnisfenster steht */
const LEAD_MS = 2500;

const NEXT = { key: '', at: 0, t: null as Timer | null };

export function stopAutoNext(): void {
  if (NEXT.t) clearTimeout(NEXT.t);
  Object.assign(NEXT, { key: '', at: 0, t: null });
  H.showUntil = 0;
}

/**
 * Wie lange der Gastgeber nach diesem Schub noch Meldungen zeigt. Läuft eine Zeremonie, zählt sie mit,
 * damit der Countdown nie in die Show fällt. Der Countdown läuft nur bei `end`, `revealDelayOf` nur bei `over`,
 * die Show zählt also nie doppelt.
 */
function pauseOf(st: State, fresh: LogEntry[], show: number): number {
  const seq = seqMsOf(fresh);
  return Math.max(seq + annLeft() + 400, show + revealDelayOf(st.game, fresh, seq));
}

/**
 * Nach jeder Änderung: Steht eine Runde oder eine Hälfte Schocken am Ende, läuft der Countdown zur nächsten. Er beginnt
 * erst, wenn die Meldungen zur Runde und die Show (Cabo-Zählshow, Schnautz-Aufdecken) durch sind. Gibt true zurück, wenn gerade ein neuer
 * Countdown beginnt.
 */
export function hostAutoNext(st: State, fresh: LogEntry[]): boolean {
  // Alle Spiele mit Runden, nur sie kennen die Phase `end`
  if (st.phase !== 'end') {
    stopAutoNext();
    return false;
  }
  const key = `${st.games}|${st.round}`;
  if (key === NEXT.key) return false;
  stopAutoNext();
  NEXT.key = key;
  // Der Countdown beginnt erst nach der Show, Gäste rechnen dieselbe Dauer
  // (src/game/cabo-show.ts, schnautz-show.ts, scShow und giShowMs in clock.ts). Je Spiel ist höchstens eine davon nicht 0
  const ffwd = ffwdInLog(st.log);
  const show =
    cbShowMs(fresh, st.result, ffwd) + szShowMs(fresh, st.result, ffwd) + scShowMs(fresh, ffwd) + giShowMs(fresh);
  H.showUntil = Date.now() + show;
  // Beim Vorspulen geht es nach den Meldungen gleich weiter, ohne Blatt und ohne Countdown
  NEXT.at = ffwd
    ? Date.now() + pauseOf(st, fresh, show)
    : Date.now() + Math.max(LEAD_MS, pauseOf(st, fresh, show)) + autoNextMs(st.game);
  NEXT.t = setTimeout(() => {
    NEXT.t = null;
    const s = H.st;
    if (App.role !== 'host' || !s || s.phase !== 'end' || `${s.games}|${s.round}` !== key) return;
    if (!act(s, s.host, { type: 'force' })) hostCommit();
  }, NEXT.at - Date.now());
  return true;
}

/** Restzeit bis zur nächsten Runde für eine Ansicht, in der Lobby bis zum Start nach Countdown (W16, autostart.ts). */
export function nextFor(v: View): void {
  const at = NEXT.t ? NEXT.at : v.phase === 'lobby' && H.goAt;
  v.next = at ? Math.max(0, at - Date.now()) : null;
}
