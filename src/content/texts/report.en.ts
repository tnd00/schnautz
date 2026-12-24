/* English twin of report.ts: sheet “Report or block” at the table, same wording as the app. */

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
  kickLater: 'Kicking someone out only works back in the lobby.',
  github: 'Report a problem on GitHub',
} as const;
