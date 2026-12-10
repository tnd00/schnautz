/*
 * Gerätekennung für offene Tische (2.16): einmal zufällig erzeugt und gemerkt. An andere am Tisch geht nur ihr Hash
 * `dh` (16 Hex-Zeichen von SHA-256), mit ihm wird blockiert. Die Kennung selbst bekommt nur das Verzeichnis, damit der
 * Server `dh` nachrechnen kann (W45). Ohne crypto.subtle (alter Browser, kein HTTPS) gibt es keinen Hash.
 * Lädt nach (guest.ts, directory.ts), nie statisch ins Einstiegsstück importieren.
 */
import { LS } from '../ui/storage';

let dh = '';
/** Gemerkt, damit Hash und Kennung auch ohne Speicher (privates Fenster) zusammenpassen */
let id = '';

const hex = (a: Uint8Array): string => [...a].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Die Kennung selbst, nur für das Verzeichnis. Neue sind 128 Bit lang, alte (48 Bit) bleiben, sonst gingen Sperren verloren. */
export function deviceId(): string {
  if (id) return id;
  const old = LS.get<unknown>('device', '');
  if (typeof old === 'string' && old.length >= 8) return (id = old);
  LS.set('device', (id = `d-${hex(crypto.getRandomValues(new Uint8Array(16)))}`));
  return id;
}

export async function deviceHash(): Promise<string> {
  if (dh || !globalThis.crypto?.subtle) return dh;
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(deviceId()));
  return (dh = hex(new Uint8Array(h).slice(0, 8)));
}
