// Deutsches Original: tisch-sc.ts
/*
 * Schocken scene sentences for the native table (src/native/tisch/schocken.ts) that the web table does not have. Plain
 * text without HTML, only the lazy chunk imports this file. Names are already plain text.
 */
export const TISCH_SC = {
  /** Three slots in front of a seat without a roll */
  empty: 'no roll yet',
  /** Line at the seat when there is no room for the dice */
  short: (caps: string, cup: string): string => (cup ? `${caps} · ${cup}` : caps),
};
