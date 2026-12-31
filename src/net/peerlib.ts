/*
 * PeerJS lädt nach, samt webrtc-adapter, sdp und binarypack (rund 20 kB gzip weniger im Einstiegsstück, Plan Hub
 * Stufe 0). Gebraucht wird es erst beim Tisch aufmachen oder Beitreten. Vorgeladen wird still im Leerlauf nach dem
 * Start (src/ui/lazy.ts), Gastgeber und Gast warten notfalls darauf, bevor sie ihren Peer bauen.
 *
 * Ladefehler: Beim stillen Vorladen passiert nichts (main.ts lädt nicht neu), der nächste Versuch lädt neu. Wartet
 * jemand darauf, lädt main.ts die Seite einmal neu wie bei jedem fehlenden Stück.
 */
type Lib = typeof import('peerjs');

let lib: Lib | null = null;
let wait: Promise<Lib> | null = null;
let quiet = false;

/** PeerJS, wenn schon geladen, sonst null */
export const peerLib = (): Lib | null => lib;

/** Läuft gerade nur das stille Vorladen? Dann soll main.ts bei einem Ladefehler nicht neu laden. */
export const peerLoading = (): boolean => quiet;

export function loadPeer(silent = false): Promise<Lib> {
  if (lib) return Promise.resolve(lib);
  // Wartet jemand, zählt ein Fehler nicht mehr als still
  quiet = silent && (quiet || !wait);
  // Das Zählwerk der Momente und die KI-Taktung kommen mit: Ohne PeerJS geht kein Tisch auf, also sind beide vor dem
  // ersten Zug da, auch beim Nachfolger und auch, wenn das Netz danach ausfällt
  wait ??= Promise.all([import('peerjs'), import('../game/momente'), import('./bots')])
    .then(([m, z, b]) => {
      // Hat main.ts den Ladefehler abgefangen, kommt statt des Stücks nichts an
      if (!m || !z || !b) throw new Error('PeerJS fehlt');
      return (lib = m);
    })
    .catch((e: unknown) => {
      wait = null;
      throw e;
    })
    .finally(() => {
      quiet = false;
    });
  return wait;
}
