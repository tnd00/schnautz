/* Countdown im Ergebnisfenster bis zur nächsten Schnautz-Runde, in der Lobby bis zum Start (W16). Die Restzeit kommt vom Host. */
import type { View } from '../game/types';

const NR = { at: 0, call: 0, iv: null as ReturnType<typeof setInterval> | null };

/** Sekunden bis zur nächsten Runde, höchstens 10, oder 0 ohne Countdown. */
export function nextSecs(): number {
  return NR.at ? Math.min(10, Math.max(0, Math.ceil((NR.at - Date.now()) / 1000))) : 0;
}

/** Dasselbe in Millisekunden, für die Szene der App (src/native/tisch) */
export const nextMs = (): number => (NR.at ? Math.max(0, NR.at - Date.now()) : 0);

/** W100: Sekunden, bis die Uhr um den Einsatz abläuft (`v.call`), 0 ohne */
export const callSecs = (): number => (NR.call ? Math.max(0, Math.ceil((NR.call - Date.now()) / 1000)) : 0);

function tick(): void {
  const s = nextSecs();
  document.querySelectorAll('.nextcd').forEach((e) => (e.textContent = String(s)));
  const c = callSecs();
  document.querySelectorAll('.callcd').forEach((e) => (e.textContent = String(c)));
  if (!NR.at && !NR.call && NR.iv) {
    clearInterval(NR.iv);
    NR.iv = null;
  }
}

export function syncNext(v: View): void {
  NR.call = v.call?.ms ? Date.now() + v.call.ms : 0;
  if (NR.call) NR.iv ??= setInterval(tick, 250);
  if (v.next == null || (v.phase !== 'end' && v.phase !== 'lobby')) {
    NR.at = 0;
    tick();
    return;
  }
  const at = Date.now() + v.next;
  if (!NR.at || Math.abs(at - NR.at) > 700) NR.at = at;
  NR.iv ??= setInterval(tick, 250);
  tick();
}
