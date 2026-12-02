/*
 * Nachweis für einen Platzschlüssel, ohne ihn zu verraten: SHA-256 aus Schlüssel und dem Einmalwert, den der
 * Gastgeber beim Öffnen jeder Verbindung schickt. Wer sich in der Lücke beim Neuladen als Gastgeber ausgibt, bekommt
 * so nie den Schlüssel eines zurückkehrenden Gasts. Lädt nach (import()), nie statisch importieren.
 * Ohne crypto.subtle (nur bei http im WLAN beim Entwickeln) gibt es null.
 * shortcut: Schlüssel haben 48 Bit, ein abgefangener Nachweis ließe sich mit sehr viel Rechenzeit knacken; wenn das
 * je zählt, in guestStart längere Schlüssel erzeugen.
 */
export async function proof(key: string, nonce: string): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key}:${nonce}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
