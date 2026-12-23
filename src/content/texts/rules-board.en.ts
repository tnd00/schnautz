/* English twin of rules-board.ts: frame of the rules sheet and the leaderboard. */

export const RULES_UI = {
  title: 'Rules',
  tabs: 'Game',
  here: 'at the table',
  jump: 'Jump to',
  house: 'House rules',
  more: (section: string) => `more under “${section}”`,
} as const;

export const BOARD_UI = {
  title: 'Leaderboard',
  games: (n: number) => (n === 1 ? 'game' : 'games'),
  none: (game: string) => `No finished game of ${game} yet.`,
  table: (game: string) => `${game} leaderboard`,
  place: 'Place',
  name: 'Name',
  lead: 'Counts every finished game since this table opened.',
  emptyBig: 'Still spotless.',
  empty:
    "No game finished yet, so nobody gets to show off. After the first one it's clear who gets bragging rights and who gets roasted.",
} as const;
