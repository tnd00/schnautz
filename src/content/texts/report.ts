/* Texte des Stücks src/open (W108), laden mit ihm nach, nie aus dem Einstieg importieren. */

/** Offener Tisch an oder aus (src/open/index.ts) */
export const OPEN_TEXT = {
  hostOnly: 'Ob der Tisch offen ist, entscheidet der Gastgeber.',
  on: 'Dein Tisch ist offen. Im Chat gibt es jetzt nur Kurzsprüche.',
} as const;

/** Bogen „Melden oder blockieren“ (src/open/report.ts) */
export const REPORT_TEXT = {
  title: 'Melden oder blockieren',
  report: 'Melden',
  reportWho: (name: string) => `${name} melden`,
  whyLabel: 'Grund der Meldung',
  why: { name: 'Name', verhalten: 'Verhalten', spam: 'Spam' },
  thanks: 'Danke, wir schauen es uns an.',
  block: 'Blockieren',
  blocked: 'Blockiert',
  already: (name: string) => `${name} ist schon blockiert.`,
  noDevice: (name: string) => `${name} lässt sich hier nicht blockieren, das Gerät ist unbekannt.`,
  muted: (name: string) => `Von ${name} siehst du keine Sprüche und Reaktionen mehr.`,
  onlyBots: 'Außer dir sitzen hier nur KIs.',
  kickLater: 'Rauswerfen geht erst wieder vor der nächsten Partie.',
  github: 'Problem melden auf GitHub',
} as const;
