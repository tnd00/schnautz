/* English twin of ui-docs.ts: result sheet, marks before names, log and the "Table" sheet behind the dot. */
import { waitWho } from './status';

/** List with "and" before the last name */
export const listAnd = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

export const RESULT = {
  newGame: 'New game',
  goOn: 'Continue',
  nextRound: 'Next round',
  showResult: 'Show result',
  showResultShort: 'Result',
  toLobby: 'Other game',
  toLobbyShort: 'Switch',
  ffwdOn: '⏩ The AIs are playing it out.',
  ffwd: '⏩ Fast-forward',
  peek: 'View table',
  peekShort: 'Table',
  force: "Don't wait",
  forceShort: 'Go',
  again: 'Again',
  rematch: '⚔️ Rematch',
  rematchAccept: 'Accept rematch',
  botsOnly: (fast: boolean): string =>
    `Only AIs left in the game. ${fast ? 'The AIs will play it out.' : 'The host can fast-forward.'}`,
  me: 'You',
  tieTop: 'Several people share the lead',
  crownStays: 'The crown stays put.',
  youWin: 'You win!',
  canBet: (names: string[], _meBets: boolean): string => `${waitWho(names)} can still bet.`,
  rematchTip: (vs: string): string =>
    vs ? `Challenge ${vs} to a duel, the next game decides` : 'Duel, the next game decides',
  rematchVs: (vs: string): string => `⚔️ Rematch${vs ? ` vs ${vs}` : ''}`,
} as const;

export const BETS = {
  none: (what: string): string => `No ${what}, no bets count.`,
  mineOk: (q: number, n: number): string =>
    `Called it! +${q} ${q === 1 ? 'point' : 'points'}` + (n ? `, like ${n === 1 ? 'one other' : `${n} others`}.` : '.'),
  mineMiss: (n: number): string =>
    !n ? 'Your bet missed.' : `Missed it, ${n === 1 ? 'someone else' : `${n} others`} got it right.`,
  one: (name: string): string => `${name} called it.`,
  many: (n: number): string => `${n} people called it.`,
  nobody: 'Nobody called it.',
} as const;

export const MARKS = {
  reigning: (loser: string): string => `Reigning ${loser}`,
  caboKing: 'Reigning Peek King',
  lastWin: 'Won the last game',
  dkc: 'Times as Durak',
  botTitle: 'AI seat',
  bot: 'AI',
  aim: (name: string): string => `Throw at ${name}`,
} as const;

export const LOG_UI = {
  someone: 'Someone',
  fab: 'History and chat',
  fabNew: (n: number): string => `History and chat, ${n > 9 ? 'more than 9' : n} new`,
} as const;

export const INVITE = {
  title: 'Invite friends',
  lead: "Send the link or call out the code, then you're at the same table.",
  code: 'Table code',
  link: 'Invite link',
  copy: 'Copy link',
  share: 'Share link',
  full: 'The table is full right now.',
  oneFree: 'One seat left.',
  free: (n: string): string => `${n} seats left.`,
  bot: (stuff: string): string => `Whoever joins now takes over an AI seat${stuff && `, ${stuff}`}.`,
} as const;

export const NETINFO = {
  state: {
    online: 'Connected',
    connecting: 'Connecting…',
    reconnecting: 'Reconnecting…',
    off: 'Disconnected',
  } as Record<string, string>,
  never: 'never',
  justNow: 'just now',
  ago: (s: number): string => `${s} seconds ago`,
  quality: (ms: number): string => {
    if (ms < 120) return 'very good';
    if (ms < 300) return 'good';
    return ms < 800 ? 'a bit slow' : 'slow';
  },
  role: 'Role',
  roleHost: "You're the host, everyone is connected straight to you",
  roleGuest: (host: string): string => `Guest of ${host}`,
  theHost: 'the host',
  rtt: 'Response time',
  pong: 'Last sign of life',
  left: 'left, the AI plays on',
  online: 'online',
  offline: 'offline',
  me: 'You',
  title: 'Table',
  conn: 'Connection',
  lead: 'You play straight from browser to browser, the host holds the table.',
  atTable: 'At the table',
  bots: (n: number): string => `Plus ${n === 1 ? 'one AI' : `${n} AIs`}.`,
  version: 'Version',
} as const;
