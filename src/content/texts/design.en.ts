/* Englischer Zwilling von design.ts (Weg A). */

export const DESIGN_TEXT = {
  title: 'Design',
  lead: 'Applies at the table and only on this device.',
  look: 'Design',
  looks: [
    ['auto', 'Automatic', 'Light or dark like your phone, the cards follow along.'],
    ['sticker', 'Sticker', 'Colorful and cheeky. This is how the table looks now.'],
    ['dark', 'Sticker dark', 'Just as cheeky, made for the round after midnight.'],
    ['legacy', 'Legacy', 'Green felt and brass. For everyone who thinks it was all better back then.'],
  ],
  deck: 'Card deck',
  decks: [
    ['vinyl', 'Vinyl', 'Bold symbols, readable even from the far end of the sofa.'],
    ['vinyl-dark', 'Vinyl dark', 'Vinyl on dimmed paper. No glare, not even at three in the morning.'],
    ['classic', 'Classic', 'The good old deck with face cards.'],
  ],
  legacyFail: "Legacy won't load right now. The table stays Sticker, try again in a moment.",
  darkFail: "Sticker dark won't load right now. The table stays as it is, try again in a moment.",
} as const;
