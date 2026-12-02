/*
 * Gemeinsamer Teil des Textkatalogs: die Fähigkeiten bei Cabo. Nur Konstanten, ohne DOM und ohne Import aus ui, net
 * oder bots. Die Wortregeln (Glossar) prüft tests/unit/texts.test.ts.
 */
/** Die Fähigkeiten bei Cabo, Zeichen, Name und was sie erlauben (nach „darf“). König nur mit Hausregel */
export const CB_POWER = {
  peek: { sign: '👁️', name: 'Ansehen', may: 'eine eigene Karte ansehen' },
  spy: { sign: '🔍', name: 'Spionieren', may: 'spionieren' },
  swap: { sign: '🔀', name: 'Blindtausch', may: 'blind tauschen' },
  king: { sign: '👑', name: 'Königstausch', may: 'zwei Karten ansehen und tauschen' },
} as const;
