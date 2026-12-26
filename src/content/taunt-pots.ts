/*
 * Spruchtöpfe zum Nachschlagen, gefüllt aus dem nachgeladenen Stück src/content/taunts.ts (die JSON-Töpfe gehören
 * nicht ins Einstiegsstück, tests/unit/einstieg.test.ts). ui/lazy.ts lädt es im Leerlauf nach dem Start vor, danach
 * ist alles synchron da. Bis dahin sind die Töpfe leer, ein Spruch fällt dann aus und der Zugriff stößt das Laden an.
 */

type Pots = Record<string, readonly string[]>;

/** `screen` für Meldungen und Ergebnisfenster, `bot` für den Chat der KI. Platzhalter {name}, {n} und {what} */
export const TAUNTS: { screen: Pots; bot: Pots } = { screen: {}, bot: {} };

let wait: Promise<void> | null = null;
let quiet = false;

/** Lädt die Töpfe höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadTaunts(): Promise<void> {
  if (!wait) quiet = true;
  wait ??= import('./taunts')
    .then((m) => {
      // Was andere schon eingetragen haben (Kino-Töpfe von Schnautz), bleibt stehen
      Object.assign(TAUNTS.screen, m.TAUNT_SCREEN, { ...TAUNTS.screen });
      Object.assign(TAUNTS.bot, m.TAUNT_BOT, { ...TAUNTS.bot });
    })
    .catch((e: unknown) => {
      wait = null;
      throw e;
    })
    .finally(() => (quiet = false));
  return wait;
}

/** Lädt das Stück gerade still? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const tauntsLoading = (): boolean => quiet;

/** Leere Töpfe stoßen das Laden an, falls Vorladen im Leerlauf noch nicht lief oder scheiterte */
export const tauntsWanted = (): void => {
  if (!wait) void loadTaunts().catch(() => {});
};
