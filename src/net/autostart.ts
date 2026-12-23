/*
 * Start nach Countdown (web-wuensche.md W16, „Gleich spielen“ in der App): Die Uhr läuft beim Gastgeber wie in
 * autonext.ts, die Restzeit geht in der Lobby als `v.next` an alle (nextFor), Gäste zählen sie selbst herunter
 * (src/ui/nextround.ts). Läuft sie ab und steht derselbe Tisch noch vor derselben Partie in der Lobby, startet der
 * Gastgeber wie mit „Jetzt starten“. Lädt nur mit der Brücke nach (src/native/bridge.ts).
 */
import { act } from '../game/actions';
import { App, watch } from '../ui/app';
import type { Timer } from '../ui/dom';
import { showReject } from '../ui/feedback';
import { stakeNo } from './dispatch';
import { H, hostCommit } from './host';

let t: Timer | null = null;

export function stopAutoStart(): void {
  if (t) clearTimeout(t);
  t = null;
  H.goAt = 0;
}

/** Countdown von `ms` starten. Ohne Tisch in der Lobby passiert nichts. */
export function autoStart(ms: number): void {
  stopAutoStart();
  const st = H.st;
  if (!st || st.phase !== 'lobby') return;
  const games = st.games;
  H.goAt = Date.now() + ms;
  t = setTimeout(() => {
    t = null;
    H.goAt = 0;
    // Von Hand gestartet, neuer Tisch oder nicht mehr Gastgeber: nichts tun
    if (App.role !== 'host' || H.st !== st || st.phase !== 'lobby' || st.games !== games) return;
    // Mit Einsatz ist damit nur der Gastgeber bereit (W100), ohne Konto nicht einmal das
    watch.act?.({ type: 'start' });
    const e = stakeNo(st, { type: 'start' }) ?? act(st, st.host, { type: 'start' });
    if (e) showReject(e, 'start');
    hostCommit();
  }, ms);
  hostCommit();
}
