/*
 * Neue Stände für die App (Capgo im Handbetrieb, autoUpdate aus). Die Webseite lädt einfach neu, die App holt dafür das
 * Zip, das der Deploy neben version.json ablegt, und schaltet darauf um. Scheitert etwas, bleibt der laufende Stand.
 */
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { appBundleUrl } from './bundle';

/** Der Stand läuft: sonst kehrt Capgo nach kurzer Frist zum vorigen zurück. */
export function ready(): void {
  CapacitorUpdater.notifyAppReady().catch(() => {});
}

/** Holt den aktuellen Stand von `base` und schaltet um (die Seite lädt dabei neu). Falsch, wenn es nicht klappte. */
export async function applyAppUpdate(base: string): Promise<boolean> {
  try {
    const r = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    const b = r.ok ? appBundleUrl(await r.json(), base) : null;
    if (!b) return false;
    const info = await CapacitorUpdater.download({ url: b.url, version: b.build, checksum: b.sum });
    await CapacitorUpdater.set({ id: info.id });
    return true;
  } catch {
    return false;
  }
}
