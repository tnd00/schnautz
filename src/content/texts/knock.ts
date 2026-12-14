/*
 * Texte zum Anklopfen (src/net/knock.ts). Eigenes Modul, damit sie mit dem nachgeladenen Stück kommen und nicht im
 * Einstieg liegen. Englischer Zwilling: knock.en.ts.
 */

/** Anklopfen (src/net/knock.ts), `ask` bekommt den Namen schon maskiert */
export const KNOCK_TEXT = {
  late: (name: string) => `${name} stand zu lange vor der Tür und ist wieder weg.`,
  label: 'Jemand klopft an',
  ask: (name: string) => `${name} klopft an und will mitspielen.`,
  yes: 'Reinlassen',
  no: 'Draußen lassen',
} as const;
