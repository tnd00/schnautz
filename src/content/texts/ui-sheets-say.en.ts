/* Englischer Zwilling von ui-sheets-say.ts (Weg A). */

export const COSM_SAY = {
  emote: (name: string, what: string) => `${name} reacts with ${what}`,
  firework: (name: string) => `${name} sets off fireworks`,
  sound: (name: string, what: string) => `${name} plays ${what}`,
} as const;

export const EMOTE_NAME: Readonly<Record<string, string>> = {
  '😂': 'Tears of joy',
  '🫵': 'Pointing',
  '🤡': 'Clown',
  '💩': 'Poo',
  '🔥': 'Fire',
  '😭': 'Sobbing',
  '👏': 'Applause',
  '🙈': 'See no evil',
  '🤝': 'Handshake',
  '🙏': 'Please',
  '🥳': 'Party',
  '😎': 'Cool',
  '🫠': 'Melting',
  '🤯': 'Mind blown',
  '🦄': 'Unicorn',
  '😱': 'Scream',
  '👻': 'Ghost',
  '🍿': 'Popcorn',
  '😈': 'Little devil',
  '🐐': 'GOAT',
  '🫢': 'Oops',
  feuerwerk: 'Fireworks',
  asse: 'burning aces',
  joker: 'a joker',
};

/** "throws a tomato at you" becomes "throws a tomato at Kalle". Name as a function so $& in it stays literal */
export const hitOn = (hit: string, name: string): string => hit.replace(/\byou\b/, () => name);
