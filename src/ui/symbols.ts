/*
 * Symbole statt Emojis (2.24): Bilder für Soundboard und große Meldungen. Zuordnung und Bild-URLs stehen im
 * nachgeladenen Stück ./symbols-map.ts, damit das Einstiegsstück klein bleibt (tests/unit/einstieg.test.ts). ui/lazy.ts
 * lädt es im Leerlauf vor, bis dahin bleibt das Emoji stehen.
 */

let MAP: Readonly<Record<string, string>> = {};
let wait: Promise<void> | null = null;
let quiet = false;

/** Lädt die Zuordnung höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadSymbols(): Promise<void> {
  if (!wait) quiet = true;
  wait ??= import('./symbols-map')
    .then((m) => {
      MAP = m.SYMBOLS;
      // Bilder gleich mitholen, sonst bleibt beim ersten Zeigen kurz eine Lücke
      if (typeof Image !== 'undefined') for (const url of Object.values(MAP)) new Image().src = url;
    })
    .catch((e: unknown) => {
      wait = null;
      throw e;
    })
    .finally(() => (quiet = false));
  return wait;
}

/** Lädt das Stück gerade still? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const symbolsLoading = (): boolean => quiet;

/**
 * Bild zu einem Emoji, sonst das Emoji selbst. Nur Schmuck: alt leer und aria-hidden, der Text daneben sagt, was
 * passiert. Der Variantenwähler FE0F zählt nicht (⚔️ und ⚔ sind dasselbe Symbol)
 */
export function sym(emoji: string): string {
  const key = emoji.replace(/\uFE0F/g, '');
  const url = Object.hasOwn(MAP, key) ? MAP[key] : undefined;
  if (url) return `<img class="sym" src="${url}" alt="" aria-hidden="true" draggable="false">`;
  if (!wait) void loadSymbols().catch(() => {});
  return emoji;
}

/** Jedes bekannte Emoji in einem schon maskierten Text als Bild (Kurzsprüche) */
export const symText = (html: string): string =>
  Object.keys(MAP).reduce((s, e) => s.replace(new RegExp(`${e}\\uFE0F?`, 'gu'), sym(e)), html);
