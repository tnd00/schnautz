/*
 * Gemeinsamer Teil des Textkatalogs: die Fähigkeiten bei Cabo. Nur Konstanten, ohne DOM und ohne Import aus ui, net
 * oder bots. Die Wortregeln (Glossar) prüft tests/unit/texts.test.ts.
 */
/** Die drei festen Fähigkeiten bei Cabo, Zeichen und Name */
export const CB_POWER = {
  peek: { sign: '👁️', name: 'Ansehen' },
  spy: { sign: '🔍', name: 'Spionieren' },
  swap: { sign: '🔀', name: 'Blindtausch' },
} as const;
