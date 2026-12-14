/*
 * Wörter für src/ui/helpers.ts (nameOf, CABO_KING_HTML). Eigenes Modul, weil helpers.ts in einem geteilten Stück
 * liegt: Ein Import aus table.ts oder ui-core.ts spaltete den Textkatalog vom Einstieg ab und machte ihn größer.
 * Englischer Zwilling: who.en.ts.
 */
export const WHO = {
  /** Der eigene Name aus Sicht dieses Browsers */
  me: 'Du',
  /** Rückfall, wenn ein Name fehlt */
  someone: 'Jemand',
  /** Titel bei Spicker, gleich wie ZER_UI.what.cabo */
  cbKing: 'Spicker-König',
} as const;
