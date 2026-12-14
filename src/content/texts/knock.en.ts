/* English twin of knock.ts: knocking at a private table during a game. */

export const KNOCK_TEXT = {
  late: (name: string) => `${name} waited outside too long and left.`,
  label: 'Someone is knocking',
  ask: (name: string) => `${name} is knocking and wants to play.`,
  yes: 'Let in',
  no: 'Keep out',
} as const;
