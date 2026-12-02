/*
 * Cabo-Kino (2.10): Texte, die nur das nachgeladene src/ui/cabo/kino.ts braucht, damit sie nicht im Einstiegsstück
 * liegen. Reiner Text ohne HTML.
 */
export const CB_KINO = {
  /** Kleine Meldung, wenn die Zählshow beginnt */
  show: 'Aufdecken …',
  /** Stempel am Rufer */
  stampOk: 'Geschafft!',
  stampFail: (n: number): string => `Daneben! +${n}`,
  /** Große Kopie der spionierten Karte, etwa „Rudis 3. Karte · 6“ */
  spyBig: (name: string, i: number, val: string): string =>
    `${/[sßxz]$/i.test(name) ? `${name}'` : `${name}s`} ${i + 1}. Karte · ${val}`,
  /** Dazu beim schwarzen König (Hausregel) die eigene, etwa „Deine 2. Karte · 5“ */
  ownBig: (i: number, val: string): string => `Deine ${i + 1}. Karte · ${val}`,
  /** Vor dem allerletzten Zug nach dem Ruf */
  lastChance: (name: string): string => `Letzte Chance für ${name}`,
} as const;
