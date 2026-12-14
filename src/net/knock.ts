/*
 * W51 Anklopfen (Entscheidung des Users 10.12.): Wer an einem privaten Tisch mitten in der Partie einen KI-Platz
 * übernehmen will, klopft an. Der Gastgeber sagt Ja oder Nein, ohne Antwort verfällt die Anfrage nach KNOCK_MS.
 * Höchstens eine Anfrage zugleich, nach drei Nein oder Verfallen in zehn Minuten lehnt der Tisch fünf Minuten lang
 * selbst ab. Alles bleibt beim Gastgeber (nie in State oder View). Nachgeladen aus host.ts, nie statisch importieren.
 */
import type { DataConnection } from 'peerjs';
import { KNOCK_MS } from '../game/constants';
import { KNOCK_TEXT } from '../content/texts/ui-core';
import { rj } from '../game/reject';
import { App, watch } from '../ui/app';
import { $opt, esc } from '../ui/dom';
import { toast } from '../ui/feedback';
import { sfx } from '../ui/sound';
import { genId } from './ids';
import { H, hostHello, hostSend, rejectConn } from './host';
import type { GuestMessage } from './protocol';

type Hello = Extract<GuestMessage, { t: 'hello' }>;
export type KnockEnd = 'yes' | 'no' | 'late' | 'gone';

const STRIKE_MS = 10 * 60_000;
const STRIKES = 3;
const PAUSE_MS = 5 * 60_000;

let cur: {
  id: string;
  conn: DataConnection;
  m: Hello;
  name: string;
  until: number;
  timer: ReturnType<typeof setTimeout>;
} | null = null;
/** Zeitpunkte der letzten Nein und Verfallen, nur für den Tisch `strikeCode` */
let strikes: number[] = [];
let strikeCode = '';

/** Tisch macht gerade selbst zu? Nach STRIKES Nein oder Verfallen in STRIKE_MS für PAUSE_MS */
export function knockPaused(now = Date.now()): boolean {
  if (strikeCode !== App.code) [strikes, strikeCode] = [[], App.code];
  strikes = strikes.filter((t) => now - t < STRIKE_MS);
  return strikes.length >= STRIKES && now - strikes[strikes.length - 1] < PAUSE_MS;
}

/** Ein Gast klopft an (aus hostHello). Die Verbindung bleibt offen, bis der Gastgeber antwortet. */
export function knockIn(conn: DataConnection, m: Hello, name: string): void {
  const st = H.st;
  if (!st || !conn.open) return;
  const host = st.players.find((p) => p.id === st.host);
  if (cur) return rejectConn(conn, st, '', rj('seat.knockBusy'));
  if (knockPaused()) return rejectConn(conn, st, '', rj('seat.knockNo'));
  // Gastgeber gerade weg (AFK): niemand könnte antworten
  if (host?.away) return rejectConn(conn, st, '', rj('seat.knockLate'));
  const id = genId('k');
  cur = { id, conn, m, name, until: Date.now() + KNOCK_MS, timer: setTimeout(() => knockEnd(conn, 'late'), KNOCK_MS) };
  H.knock = true;
  hostSend(conn, { t: 'knock' });
  showBar(id, name);
  sfx('msg');
  watch.knock?.({ id, name, secs: Math.round(KNOCK_MS / 1000) });
}

/** Antwort des Gastgebers (Leiste am Tisch oder Befehl der App). Die erste zählt, false heißt: keine solche Anfrage. */
export function knockAnswer(id: string, ok: boolean): boolean {
  if (!cur || cur.id !== id) return false;
  knockEnd(cur.conn, ok ? 'yes' : 'no');
  return true;
}

/** Anfrage beenden. Bei `yes` geht das gemerkte hello noch einmal durch alle Prüfungen, nur ohne Anklopfen. */
export function knockEnd(conn: DataConnection, why: KnockEnd): void {
  if (!cur || cur.conn !== conn) return;
  const { id, m, name, timer } = cur;
  cur = null;
  H.knock = false;
  clearTimeout(timer);
  $opt('#knockbar')?.remove();
  watch.knockEnd?.(id, why);
  const st = H.st;
  if (!st || why === 'gone') return;
  if (why === 'yes') {
    if (conn.open) hostHello(conn, st, m, true);
    return;
  }
  strikes.push(Date.now());
  rejectConn(conn, st, '', rj(why === 'no' ? 'seat.knockNo' : 'seat.knockLate'));
  if (why === 'late') toast(KNOCK_TEXT.late(name));
}

/** Der Tisch geht beim Gastgeber zu (Verlassen, Schließen, anderer Tab, Übergabe): Anfrage endet mit gone */
export function knockDrop(): void {
  if (cur) knockEnd(cur.conn, 'gone');
}

/** Offene Anfrage mit Restzeit, für die App nach einem neuen ready (src/native/bridge.ts) */
export function knockOpen(): { id: string; name: string; secs: number } | null {
  return cur ? { id: cur.id, name: cur.name, secs: Math.max(1, Math.round((cur.until - Date.now()) / 1000)) } : null;
}

/** Kleine Frage oben am Tisch, im Stil des Hinweises auf eine neue Version */
function showBar(id: string, name: string): void {
  $opt('#knockbar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'knockbar';
  bar.setAttribute('role', 'alertdialog');
  bar.setAttribute('aria-label', KNOCK_TEXT.label);
  bar.innerHTML =
    `<span>${KNOCK_TEXT.ask(esc(name))}</span>` +
    `<button type="button" class="btn primary small" data-k="1">${KNOCK_TEXT.yes}</button>` +
    `<button type="button" class="btn ghost small" data-k="0">${KNOCK_TEXT.no}</button>`;
  bar.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-k]');
    if (b && App.role === 'host') knockAnswer(id, b.dataset.k === '1');
  };
  document.body.appendChild(bar);
}
