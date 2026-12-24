/*
 * 2.30: Um Coins kommt das Konto eines Gasts erst an seinen Platz, wenn der Server sagt, dass sich genau dieses Konto
 * mit dem Einmalwert dieser Verbindung an diesem Tisch angemeldet hat (`konto_platz` ruft die App des Gasts selbst,
 * angemeldet mit ihrem Konto). Sonst könnte ein umgebautes Gerät ein fremdes Konto nennen. Bis dahin steht es nur hier,
 * nie in einer Ansicht. Wer mit Schlüssel oder Siegel zurückkommt und sein Konto noch am Platz hat, braucht nichts
 * Neues, der Gastgeber selbst auch nicht. Lädt nach (hostMsg), nie statisch importieren (einstieg.test.ts).
 */
import type { DataConnection } from 'peerjs';
import { act } from '../game/actions';
import { rj } from '../game/reject';
import { between } from '../game/seats';
import { isAcc, pIdx } from '../game/state';
import type { Action, State } from '../game/types';
import { App } from '../ui/app';
import { dlog } from '../ui/devlog';
import { belege, dirAllowed, testMs } from './directory';
import { guestAct, H, hostCommit, hostReject } from './host';
import { noLive } from './nolive';

/** Ohne klare Antwort (Netz weg, nach einem Wechsel noch zu früh) so oft neu fragen */
const AGAIN_MS = 5000;
/** So lange darf eine Antwort dauern */
const WAIT_MS = 8000;
/** Nie öfter, auch wenn jemand ständig ein anderes Konto nennt */
const MIN_MS = 1000;

/** Wartende Konten je Verbindung, `n` ist der Einmalwert */
const asks = new Map<DataConnection, { pid: string; id: string; n: string }>();
/** Verbindungen, auf denen die Frage nach dem Konto beantwortet ist, auch mit nein */
const said = new WeakSet<DataConnection>();
let timer: ReturnType<typeof setTimeout> | undefined;
let busy = false;
let last = 0;

/** Dieses Gerät ist noch Gastgeber und die Person sitzt noch auf dieser Verbindung */
const live = (conn: DataConnection, pid: string): boolean =>
  App.role === 'host' && conn.open && H.conns.get(pid) === conn;

/**
 * Ein bewiesenes Konto geht vor einem, das der vorige Gastgeber einer KI gelassen hat und das noch niemand geprüft hat,
 * sonst könnte er so jemanden aussperren, der ehrlich am Tisch sitzt
 */
function freeBot(st: State, id: string): State {
  if (between(st)) st.players.forEach((p) => p.bot && p.acc === id && H.recheck.has(p.id) && delete p.acc);
  return st;
}

/** Weiß dieser Gast schon, woran er mit seinem Konto ist? Vorher läuft seine Frist nicht (call.ts) */
export function accSaid(pid: string): boolean {
  const c = H.conns.get(pid);
  return !!c && said.has(c);
}

/** Ein Gast nennt sein Konto (oder keins) an einem Tisch mit Einsatz */
export function proveAcc(conn: DataConnection, pid: string, a: Extract<Action, { type: 'acc' }>): void {
  const st = H.st;
  // Während das Stück lud, kann alles anders sein
  if (!st || !live(conn, pid)) return;
  const id = isAcc(a.id) ? a.id.toLowerCase() : null;
  const has = st.players[pIdx(st, pid)]?.acc;
  // Kein Konto, dasselbe noch einmal oder etwas, das act ohnehin ablehnt (Partie läuft, sitzt schon woanders)
  const free = !st.rules.stake || !dirAllowed() || noLive();
  if (!id || id === has || free || act(freeBot(structuredClone(st), id), pid, a)) {
    asks.delete(conn);
    said.add(conn);
    return guestAct(conn, st, pid, a);
  }
  if (asks.get(conn)?.id === id) return;
  // Das alte Konto gilt ab jetzt nicht mehr und mit ihm auch nicht sein „Bereit“
  if (has && !act(st, pid, { type: 'acc', id: null })) hostCommit();
  asks.set(conn, { pid, id, n: H.info.get(conn)?.nonce ?? '' });
  plan(0);
}

function plan(ms: number): void {
  if (busy) return;
  clearTimeout(timer);
  timer = setTimeout(() => void ask(), Math.max(testMs(ms), last + MIN_MS - Date.now()));
}

/** Alle Wartenden in einer Frage, höchstens eine zugleich */
async function ask(): Promise<void> {
  // Ohne Einsatz schickt der Gast sein Konto von selbst noch einmal (seatSync in bridge.ts)
  for (const [conn, { pid }] of asks) if (!H.st?.rules.stake || !live(conn, pid)) asks.delete(conn);
  const list = [...asks].slice(0, 8);
  if (!list.length) return;
  busy = true;
  last = Date.now();
  const res = await Promise.race([
    belege(
      App.code,
      list.map(([, q]) => q.id),
      { belege: list.map(([, q]) => q.n) },
    ),
    // Eine Anfrage, die hängt, hielte sonst alle auf
    new Promise<null>((go) => setTimeout(go, WAIT_MS, null)),
  ]);
  busy = false;
  const st = H.st;
  if (st?.rules.stake)
    list.forEach(([conn, q], i) => {
      const ok = Array.isArray(res) ? res[i] : null;
      // Inzwischen neu verbunden, gegangen, ein anderes Konto genannt oder keine klare Antwort
      if (ok === null || asks.get(conn) !== q || !live(conn, q.pid)) return;
      asks.delete(conn);
      said.add(conn);
      if (ok) return guestAct(conn, freeBot(st, q.id), q.pid, { type: 'acc', id: q.id });
      dlog('net', `${st.players[pIdx(st, q.pid)]?.name ?? q.pid}: Konto am Platz nicht bestätigt`);
      hostReject(conn, rj('stake.proof'), 'acc');
    });
  if (asks.size) plan([...asks].some(([c, q]) => !list.some((x) => x[0] === c && x[1] === q)) ? 0 : AGAIN_MS);
}
