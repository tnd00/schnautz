// Englischer Zwilling: tisch-sc.en.ts
/*
 * Sätze der Schocken-Szene für den nativen Tisch (src/native/tisch/schocken.ts), die es am Web-Tisch so nicht gibt.
 * Reiner Text ohne HTML, nur das nachgeladene Stück importiert diese Datei. Namen sind schon Klartext.
 */
export const TISCH_SC = {
  /** Drei Felder vor einem Platz ohne Wurf */
  empty: 'noch kein Wurf',
  /** Etikett am Platz, solange etwas unter dem Becher liegt. Kurz, denn zu acht ist wenig Platz und den Becher sieht man */
  hidden: 'verdeckt',
  /** Etikett für „Dreier-General“, zu siebt hat ein Platz nur 50 pt */
  general: (n: number): string => `${n}er-General`,
  /** Zeile am Platz, wenn für die Würfel kein Platz ist */
  short: (caps: string, cup: string): string => (cup ? `${caps} · ${cup}` : caps),
};
