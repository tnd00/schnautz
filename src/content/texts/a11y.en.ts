/* Englischer Zwilling von a11y.ts (Weg A). */

export const SAY_TEXT = {
  clock5: '5 seconds left.',
  chat: (name: string, text: string) => `${name} writes, ${text}`,
} as const;
