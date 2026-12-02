/*
 * Gemeinsamer Teil des Textkatalogs: die Fähigkeiten bei Cabo. Nur Konstanten, ohne DOM und ohne Import aus ui, net
 * oder bots. Die Wortregeln (Glossar) prüft tests/unit/texts.test.ts.
 */
/** Die Fähigkeiten bei Cabo, Zeichen und Name (König nur mit Hausregel) */
export const CB_POWER = {
  peek: { sign: '👁️', name: 'Ansehen' },
  spy: { sign: '🔍', name: 'Spionieren' },
  swap: { sign: '🔀', name: 'Blindtausch' },
  king: { sign: '👀', name: 'Königstausch' },
} as const;
