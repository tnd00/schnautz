/*
 * Englischer Zwilling von table-cb-kino.ts (Weg A): Texte, die nur das nachgeladene src/ui/cabo/kino.ts braucht.
 */
export const CB_KINO = {
  /** Kleine Meldung, wenn die Zählshow beginnt */
  show: 'Revealing …',
  /** Stempel am Rufer */
  stampOk: 'Nailed it!',
  stampFail: (n: number): string => `Missed! +${n}`,
  /** Große Kopie der spionierten Karte, etwa „Rudi's card 3 · 6“ */
  spyBig: (name: string, i: number, val: string): string =>
    `${/s$/i.test(name) ? `${name}'` : `${name}'s`} card ${i + 1} · ${val}`,
  /** Dazu beim schwarzen König (Hausregel) die eigene, etwa „Your card 2 · 5“ */
  ownBig: (i: number, val: string): string => `Your card ${i + 1} · ${val}`,
  /** Vor dem allerletzten Zug nach dem Ruf */
  lastChance: (name: string): string => `Last chance for ${name}`,
} as const;
