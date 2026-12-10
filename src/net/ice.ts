/*
 * TURN-Zugang für Verbindungen, die nicht direkt zustande kommen (etwa iCloud Privat-Relay oder mobile Netze). Die
 * freien TURN-Server von PeerJS gibt es seit November 2026 nicht mehr. Ein kleiner Worker gibt kurzlebige Zugangsdaten
 * aus, die App holt sie beim Start im Hintergrund und merkt sie sich, damit sie auch nach dem Neuladen sofort da sind.
 * Ohne Adresse oder bei einem Fehler bleibt alles wie vorher (nur STUN).
 */

/** Adresse des Workers, der `{ iceServers }` oder ein Array von RTCIceServer liefert. Leer heißt aus. */
export const ICE_URL = 'https://schnautz.tahnadoetsch.workers.dev/';

const KEY = 'schnautz:ice';
/** Zugangsdaten gelten 6 h (Worker, Entscheidung des Users 10.12.), gemerkt werden 2 h, damit eine Verbindung nie mit abgelaufenen startet */
const KEEP_MS = 2 * 3_600_000;

let cached: { s: RTCIceServer[]; until: number } | null = null;
let busy = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const isUrl = (u: unknown): u is string => typeof u === 'string' && /^(stun|turns?):/.test(u) && u.length < 300;

/** Prüft Daten aus dem Netz oder aus localStorage. Port 53 blockieren Browser, er kostet nur Wartezeit. */
export function asIce(x: unknown): RTCIceServer[] | null {
  if (!Array.isArray(x)) return null;
  const out: RTCIceServer[] = [];
  for (const s of x.slice(0, 8)) {
    if (!s || typeof s !== 'object') continue;
    const o = s as Record<string, unknown>;
    const urls = (Array.isArray(o.urls) ? o.urls : [o.urls]).filter(isUrl).filter((u) => !/:53(\?|$)/.test(u));
    if (!urls.length) continue;
    const e: RTCIceServer = { urls };
    if (typeof o.username === 'string' && typeof o.credential === 'string') {
      e.username = o.username;
      e.credential = o.credential;
    }
    out.push(e);
  }
  return out.length ? out : null;
}

function fromStore(now: number): { s: RTCIceServer[]; until: number } | null {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null') as { s?: unknown; until?: unknown } | null;
    // Weiter als KEEP_MS voraus stammt der Eintrag von der alten Merkdauer (20 h) und gilt nicht mehr
    const ok = o && typeof o.until === 'number' && o.until > now && o.until <= now + KEEP_MS;
    const s = ok ? asIce(o.s) : null;
    if (s) return { s, until: o!.until as number };
  } catch {
    // ohne Speicher oder kaputter Eintrag: neu holen
  }
  return null;
}

/** Gemerkte, noch gültige Zugangsdaten oder null. Abgelaufene holt sie im Hintergrund neu (lange offene Seiten). */
export function iceServers(now = Date.now()): RTCIceServer[] | null {
  if (!cached || cached.until <= now) cached = fromStore(now);
  if (!cached) loadIce();
  return cached?.s ?? null;
}

/** Holt neue Zugangsdaten im Hintergrund, wenn keine gültigen da sind. Wirft nie. */
export function loadIce(url = ICE_URL): void {
  // Ohne ICE (?noice=1, E2E mit eigenem PeerServer) braucht es keinen TURN, sonst trifft jeder Testbrowser die
  // Begrenzung des Workers (20 je Minute und IP) und meldet 429 in der Konsole
  const noIce = typeof location !== 'undefined' && new URLSearchParams(location.search).has('noice');
  if (!url || noIce || busy || (cached && cached.until > Date.now()) || (cached = fromStore(Date.now()))) return;
  busy = true;
  fetch(url, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: unknown) => {
      const s = asIce(Array.isArray(j) ? j : (j as { iceServers?: unknown } | null)?.iceServers);
      if (!s) return;
      cached = { s, until: Date.now() + KEEP_MS };
      try {
        localStorage.setItem(KEY, JSON.stringify(cached));
      } catch {
        // nur gemerkt, solange die Seite offen ist
      }
      // Frisch halten, damit ein Neuaufbau der Verbindung nach einer Stunde noch TURN hat
      clearTimeout(timer);
      timer = setTimeout(() => loadIce(url), KEEP_MS + 1000);
    })
    .catch(() => {})
    .finally(() => (busy = false));
}

/** Nur für Tests */
export function resetIce(): void {
  cached = null;
  busy = false;
  clearTimeout(timer);
}
