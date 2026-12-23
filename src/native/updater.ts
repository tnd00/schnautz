/*
 * Neue Stände für die App (Capgo im Handbetrieb, autoUpdate aus). Die Webseite lädt einfach neu, die App holt dafür das
 * Zip, das der Deploy neben version.json ablegt. Geladen wird gleich beim Erkennen, umgeschaltet erst, wenn die App es
 * sagt (W102, src/ui/update.ts). Nur neuere Stände zählen, scheitert etwas, bleibt der laufende.
 */
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { appBundleUrl, bundleSigned, isNewerBuild } from './bundle';

/**
 * Der Stand läuft: sonst kehrt Capgo nach kurzer Frist zum vorigen zurück. W35: Nur wenn die Brücke zur App passt,
 * sonst bleibt die Bestätigung aus und Capgo rollt zurück (bridgeFits meldet bridge.mismatch).
 */
export function ready(): void {
  // Ohne Capgo (Swift-App) lehnt notifyAppReady ab: das darf nie als Ladefehler eines Stücks gelten (main.ts lädt sonst neu)
  void import('./bridge')
    .then((b) => (b.bridgeFits() ? CapacitorUpdater.notifyAppReady().catch(() => {}) : null))
    .catch(() => {});
}

/** Version der installierten App (aus dem Store), nicht die des nachgeladenen Stands. Leer, wenn unbekannt. */
export async function nativeVersion(): Promise<string> {
  try {
    return (await CapacitorUpdater.getBuiltinVersion()).version;
  } catch {
    return '';
  }
}

/**
 * Lädt den Stand von `base` herunter, wenn er neuer ist als `current` und signiert (W53). Gibt Capgos Kennung und
 * den Build zurück oder null. `sig` bindet den Build an Capgos signierte Prüfsumme, so passt die Version im Bündel zur erwarteten,
 * bevor switchTo umschaltet. Capgo prüft dann Signatur und Inhalt des Zips selbst.
 */
export async function fetchAppUpdate(base: string, current: string): Promise<{ id: string; build: string } | null> {
  try {
    const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    const b = r.ok ? appBundleUrl(await r.json(), base) : null;
    if (!b || !isNewerBuild(b.build, current) || !(await bundleSigned(b))) return null;
    // Vor einem Neuladen der Seite schon geholt: nicht noch einmal laden
    const { bundles } = await CapacitorUpdater.list();
    const old = bundles.find((x) => x.version === b.build && (x.status === 'pending' || x.status === 'success'));
    if (old) return { id: old.id, build: b.build };
    const { sessionKey, checksum } = b;
    const got = await CapacitorUpdater.download({ url: b.url, version: b.build, sessionKey, checksum });
    return got.version === b.build ? { id: got.id, build: b.build } : null;
  } catch {
    return null;
  }
}

/** Schaltet auf einen geladenen Stand um, die Seite lädt dabei neu. Falsch, wenn es nicht klappte. */
export async function switchTo(id: string): Promise<boolean> {
  try {
    await CapacitorUpdater.set({ id });
    return true;
  } catch {
    return false;
  }
}
