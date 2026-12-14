/* Englischer Zwilling von table-sh-kino.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
export const SH_KINO = {
  finale: 'Final!',
  finaleSub: (a: string, b: string): string => `${a} vs ${b}`,
  you: 'You',
  open: (name: string): string => `Open for 4s until ${name} plays`,
} as const;
