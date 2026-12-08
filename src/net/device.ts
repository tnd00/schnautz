/*
 * Gerätekennung für offene Tische (2.16): einmal zufällig erzeugt und gemerkt. Das Gerät verlässt nur ihr Hash `dh`
 * (16 Hex-Zeichen von SHA-256), mit ihm wird blockiert. Ohne crypto.subtle (alter Browser, kein HTTPS) gibt es keinen.
 * Lädt nach (guest.ts, directory.ts), nie statisch ins Einstiegsstück importieren.
 */
import { LS } from '../ui/storage';
import { genId } from './ids';

let dh = '';

export async function deviceHash(): Promise<string> {
  if (dh || !globalThis.crypto?.subtle) return dh;
  let id = LS.get<unknown>('device', '');
  if (typeof id !== 'string' || id.length < 8) LS.set('device', (id = genId('d')));
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id as string));
  return (dh = [...new Uint8Array(h).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join(''));
}
