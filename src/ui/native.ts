/*
 * App oder Browser: In der iOS- und Android-App (Capacitor) läuft dieselbe Seite, nur ohne eigene Webadresse. Was
 * Native braucht, lädt hinter isApp() per import() nach, nie ins Einstiegsstück.
 */

/** Öffentliche Adresse der Webseite. Links aus der App zeigen hierher, damit sie auch ohne App funktionieren. */
export const WEB_URL = 'https://tnd00.github.io/schnautz/';

/** Läuft die Seite in der App? Capacitor setzt sein globales Objekt vor dem ersten Skript. */
export function isApp(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

/** Einladungslink zum Tisch. In der App gibt es nur capacitor://, das öffnet bei anderen nichts. */
export const inviteUrl = (code: string, href: string, app: boolean): string =>
  `${app ? WEB_URL : href.split('#')[0]}#${code}`;

/** Datenschutzseite: In der App öffnet nur die Webadresse etwas, capacitor:// kennt das System nicht. */
export const privacyUrl = (app: boolean): string => `${app ? WEB_URL : './'}datenschutz.html`;
