/* Englischer Zwilling von tisch-cb.ts, Logik dort gleich halten. */
export const TISCH_CB = {
  row: (name: string): string => `Cards of ${name}`,
  cards: (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`,
  snapHow: 'To snap, hold the card for a moment or drag it onto the discard pile.',
  held: (card: string): string => `Your drawn card, ${card}`,
  heldBy: (name: string): string => `Card drawn by ${name}`,
  holdEmpty: 'Space for the drawn card',
  power: (name: string): string => `Power ${name}`,
  deck: (n: number): string => (n ? `Deck, ${TISCH_CB.cards(n)}` : 'Deck, empty'),
};
