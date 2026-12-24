/* Texte zur neuen Version (src/ui/update.ts): Hinweis oben, Neuladen von selbst und Rückkehr an den Tisch. */

/** Wer liest: niemand am Tisch, Gastgeber oder Gast */
export type UpdWho = 'none' | 'host' | 'guest';

export const UPD = {
  /** Mit Knopf, ohne Neuladen von selbst (etwa wenn es gerade schon einmal neu geladen hat) */
  now: {
    none: 'Neue Version verfügbar. Lade kurz neu.',
    host: 'Neue Version verfügbar. Lade neu, der Tisch läuft danach weiter.',
    guest: 'Neue Version verfügbar. Lade neu, dein Platz bleibt.',
  } satisfies Record<UpdWho, string>,
  /** Die Seite lädt gleich von selbst neu, sobald es ruhig ist */
  soon: {
    none: 'Neue Version da. Die Seite lädt gleich von selbst neu.',
    host: 'Neue Version da. Die Seite lädt gleich von selbst neu, der Tisch läuft danach weiter.',
    guest: 'Neue Version da. Die Seite lädt gleich von selbst neu, dein Platz bleibt.',
  } satisfies Record<UpdWho, string>,
  /** Gast in laufender Partie: Ein Stück der alten Seite fehlt, neu geladen wird erst nach der Partie */
  held: 'Neue Version da. Manches öffnet sich erst nach der Partie wieder.',
  /** Gastgeber: Ein Gast hat schon eine neuere Version, die Prüfung fand aber keinen neuen Build */
  guestNewer: (name: string): string =>
    `${name} hat schon eine neuere Version. Lade neu, der Tisch läuft danach weiter.`,
  back: 'Zurück an deinem Tisch.',
  /**
   * Gast: Der Tisch hat noch eine ältere Version. Im Browser lädt der Gastgeber gleich neu, in der App nach der Partie,
   * eine zu alte App nie
   */
  hostReload: 'Warte auf den Gastgeber…',
  hostReloadSub:
    'Sein Tisch hat noch eine ältere Version. Meist lädt er spätestens nach der Partie neu, dann kommst du wieder hinein. Sonst braucht seine App ein Update.',
  reload: 'Neu laden',
  close: 'Schließen',
};
