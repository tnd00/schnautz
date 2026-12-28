// Deutsches Original: tisch-sc.ts
/*
 * Schocken scene sentences for the native table (src/native/tisch/schocken.ts) that the web table does not have. Plain
 * text without HTML, only the lazy chunk imports this file. Names are already plain text.
 */
export const TISCH_SC = {
  /** Three slots in front of a seat without a roll */
  empty: 'no roll yet',
  /** Label at the seat while something is under the cup. Short, there is little room with eight people */
  hidden: 'hidden',
  /** Label for „General of threes“, with seven people a seat is only 50 pt wide */
  general: (n: number): string => `General ${n}s`,
  /** Line at the seat when there is no room for the dice */
  short: (caps: string, cup: string): string => (cup ? `${caps} · ${cup}` : caps),
};
