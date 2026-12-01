/*
 * Texte zum Shithead-Kino (2.11), nachgeladen mit src/ui/shithead/kino.ts. Reiner Text ohne HTML.
 */
export const SH_KINO = {
  /** Finale-Band, wenn bei Shithead oder Durak nur noch zwei spielen */
  finale: 'Finale!',
  finaleSub: (a: string, b: string): string => `${a} gegen ${b}`,
  /** Man selbst im Finale */
  you: 'Du',
  /** Nach der kurzen Sperre bleibt das 4er-Fenster offen, bis die Person am Zug legt */
  open: (name: string): string => `Offen für 4er, bis ${name} legt`,
} as const;
