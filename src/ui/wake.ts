/*
 * Bildschirm bleibt an (nachgeladen): Beim Gastgeber, solange sein Tisch offen ist, sonst während einer Partie.
 * Der Browser gibt die Sperre beim Tab-Wechsel selbst frei, beim Zurückkehren holen wir sie neu.
 */
let want = false;
let lock: WakeLockSentinel | null = null;
let asking = false;

async function grab(): Promise<void> {
  if (!want || lock || asking || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    l.addEventListener('release', () => {
      if (lock === l) lock = null;
    });
    // Inzwischen abgewählt: gleich wieder freigeben
    if (want) lock = l;
    else void l.release();
  } catch {
    // Akku-Sparmodus oder Richtlinie: dann eben nicht, das Spiel läuft trotzdem
  } finally {
    asking = false;
  }
}

document.addEventListener('visibilitychange', () => void grab());

export function sync(on: boolean): void {
  want = on;
  if (on) void grab();
  else if (lock) {
    const l = lock;
    lock = null;
    void l.release();
  }
}
