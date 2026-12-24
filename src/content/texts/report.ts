/* Bogen „Melden oder blockieren“ (src/open/report.ts, W108). Lädt mit ihm nach, nie aus dem Einstieg importieren. */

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
  kickLater: 'Rauswerfen geht erst wieder in der Lobby.',
  github: 'Problem melden auf GitHub',
} as const;
