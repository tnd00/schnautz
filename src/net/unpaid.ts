/*
 * 2.30: Die KI übernimmt, wer nicht gesetzt hat. Den Einsatz bucht die App jedes Kontos selbst, nach dem Start der
 * Partie. Der Gastgeber fragt den Server 30 Sekunden danach, wer gesetzt hat, und 45 Sekunden danach noch einmal
 * endgültig. Nur wer beide Male ein klares Nein bekommt, verliert den Platz an die KI, ohne Sperre und ohne Abzug. Ein
 * Fehler, keine Antwort oder eine unklare ist nie ein Nein. Je Partie läuft das einmal zu Ende (`st.paid`), auch über
 * einen Gastgeberwechsel. Ja des Users vom 23. und 24.12.2026, die einzige Ausnahme davon, dass in einer Partie niemand
 * hinausgeworfen wird. Lädt mit call.ts nach, nie statisch ins Einstiegsstück (einstieg.test.ts).
 */
import { unpaidSeat } from '../game/flow';
import { rj } from '../game/reject';
import { between } from '../game/seats';
import { isAcc } from '../game/state';
import type { Player, State } from '../game/types';
import { App } from '../ui/app';
import { dlog } from '../ui/devlog';
import { leaveDone } from '../ui/events';
import { belege, dirAllowed, testMs } from './directory';
import { H, hostCommit, rejectConn } from './host';
import { noLive } from './nolive';

/** In ms */
export const PAY = {
  /** Erste Frage nach dem Start (oder nachdem dieser Gastgeber die laufende Partie übernommen hat) */
  ask: 30_000,
  /** Von der ersten klaren Antwort bis zur endgültigen Frage */
  gap: 15_000,
  /** Ohne klare Antwort neu fragen, jedes Mal nach doppelt so langer Zeit, höchstens so selten */
  again: 5000,
  max: 60_000,
  /** So lange darf eine Antwort dauern */
  wait: 8000,
};

/** Partie, deren Einsätze gerade geprüft werden, leer heißt keine */
const C = { key: '', timer: undefined as ReturnType<typeof setTimeout> | undefined };

function keyNow(): string {
  const st = H.st;
  const ev = st?.evening;
  if (App.role !== 'host' || !st || !ev || !H.live || st.host !== App.me || !st.rules.stake || between(st)) return '';
  // Begann die Partie mit nur einem Menschen, bezahlt mit Absicht niemand (goStake)
  if (st.solo === ev.starts) return '';
  return st.paid === ev.starts || !dirAllowed() || noLive() ? '' : `${App.code}-${ev.since}-${ev.starts}`;
}

/** Nach jedem hostCommit an einem Tisch mit Einsatz (call.ts) */
export function paySync(): void {
  const key = keyNow();
  if (key === C.key) return;
  clearTimeout(C.timer);
  C.key = key;
  if (key) plan(PAY.ask, null);
}

/** `no`: Plätze mit ihrem Konto, für die der Server schon einmal nein gesagt hat, dann ist es die endgültige Frage */
function plan(ms: number, no: ReadonlyMap<string, string> | null, again = PAY.again): void {
  C.timer = setTimeout(() => void ask(no, again), testMs(ms));
}

async function ask(no: ReadonlyMap<string, string> | null, again: number): Promise<void> {
  const key = C.key;
  const st = H.st;
  if (!st || keyNow() !== key) return paySync();
  const { since, starts: n } = st.evening!;
  // Auch wer schon gegangen ist: Ohne Einsatz holt sich niemand den Platz von der KI zurück
  const seats = st.players.filter((p) => isAcc(p.acc) && (!no || no.get(p.id) === p.acc));
  const res = seats.length
    ? await Promise.race([
        belege(
          App.code,
          seats.map((p) => p.acc!),
          { since, n, ...(no && { end: true as const }) },
        ),
        new Promise<null>((go) => setTimeout(go, testMs(PAY.wait), null)),
      ])
    : [];
  // Inzwischen eine andere Partie, vorbei, übergeben oder neu geladen
  if (C.key !== key) return;
  if (H.st !== st || keyNow() !== key) {
    C.key = '';
    return paySync();
  }
  const out = Array.isArray(res) ? seats.filter((_, i) => res[i] === false) : [];
  if (!Array.isArray(res) || (!out.length && res.includes(null))) return plan(again, no, Math.min(again * 2, PAY.max));
  if (!no && out.length) return plan(PAY.gap, new Map(out.map((p) => [p.id, p.acc!])));
  st.paid = n;
  takeOver(st, out);
}

/** Erst alle anderen, zuletzt der Gastgeber selbst: Er geht erst, wenn ein Nachfolger übernommen hat, sonst bleibt er */
function takeOver(st: State, out: readonly Player[]): void {
  for (const p of out) {
    if (p.id === st.host) continue;
    dlog('net', `${p.name} hat nicht gesetzt, die KI übernimmt`);
    unpaidSeat(st, p.id);
    delete H.keys[p.id];
    const conn = H.conns.get(p.id);
    // Ohne Eintrag in conns ist das Schließen für hostClosed kein Verbindungsabbruch mehr (wie hostKick)
    H.conns.delete(p.id);
    if (conn) rejectConn(conn, st, p.id, rj('stake.unpaid'));
  }
  hostCommit();
  if (!out.some((p) => p.id === st.host)) return;
  dlog('net', 'Der Gastgeber hat nicht gesetzt');
  const n = st.paid;
  void import('./handover').then(
    // Bis das Stück da ist, kann die Partie vorbei sein
    (m) => H.st === st && !between(st) && st.evening?.starts === n && m.hostUnpaid(() => leaveDone('unpaid')),
    () => undefined,
  );
}
