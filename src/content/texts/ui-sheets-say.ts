/*
 * Ansagen zur Kosmetik anderer (src/ui/a11y/cosm-say.ts). Lädt mit cosm-say nach, nie ins Einstiegsstück importieren.
 * Englischer Zwilling: ui-sheets-say.en.ts
 */

export const COSM_SAY = {
  emote: (name: string, what: string) => `${name} reagiert mit ${what}`,
  firework: (name: string) => `${name} zündet ein Feuerwerk`,
  sound: (name: string, what: string) => `${name} spielt ${what}`,
} as const;

/** Sprechende Namen der Emotes (EMOTES_ALL) für die Ansage, „reagiert mit Lachtränen“ statt eines Zeichens */
export const EMOTE_NAME: Readonly<Record<string, string>> = {
  '😂': 'Lachtränen',
  '🫵': 'Fingerzeig',
  '🤡': 'Clown',
  '💩': 'Kackhaufen',
  '🔥': 'Feuer',
  '😭': 'Heulen',
  '👏': 'Applaus',
  '🙈': 'Nicht hinsehen',
  '🤝': 'Handschlag',
  '🙏': 'Bitte',
  '🥳': 'Party',
  '😎': 'Cool',
  '🫠': 'Dahinschmelzen',
  '🤯': 'Kopf explodiert',
  '🦄': 'Einhorn',
  '😱': 'Schrei',
  '👻': 'Gespenst',
  '🍿': 'Popcorn',
  '😈': 'Teufelchen',
  '🐐': 'Ziege',
  '🫢': 'Ups',
  feuerwerk: 'Feuerwerk',
  asse: 'brennenden Assen',
  joker: 'einem Joker',
};

/** Treffer-Satz für jemand anderen: „wirft eine Tomate auf dich“ wird „wirft eine Tomate auf Kalle“. Der Name als
 * Funktion, sonst läse replace ein $& oder $' im Namen als Ersatzmuster */
export const hitOn = (hit: string, name: string): string => hit.replace(/\b(dich|dir)\b/, () => name);
