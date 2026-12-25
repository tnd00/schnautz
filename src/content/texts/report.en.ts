/* English twin of report.ts: open table switch and the “Report or block” sheet, same wording as the app. */

export const OPEN_TEXT = {
  hostOnly: 'The host decides whether the table is open.',
  on: 'Your table is open. The chat only allows quick phrases now.',
} as const;

export const REPORT_TEXT = {
  title: 'Report or block',
  report: 'Report',
  reportWho: (name: string) => `Report ${name}`,
  whyLabel: 'Reason for the report',
  why: { name: 'Name', verhalten: 'Behavior', spam: 'Spam' },
  thanks: "Thanks, we'll look into it.",
  block: 'Block',
  blocked: 'Blocked',
  already: (name: string) => `${name} is already blocked.`,
  noDevice: (name: string) => `${name} can't be blocked here, the device is unknown.`,
  muted: (name: string) => `You won't see phrases and reactions from ${name} anymore.`,
  onlyBots: 'Only AIs are sitting here besides you.',
  kickLater: 'Kicking someone out only works before the next game.',
  github: 'Report a problem on GitHub',
} as const;
