/* Englischer Zwilling von ui-core.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */

const ordinal = (n: number): string => {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
};

export const NET_TEXT = {
  noConn: 'No connection right now. One moment…',
  dirMissing: "Your table isn't in the list right now. Inviting with the code still works.",
  dirGone: "This table won't make it back into the list. Best to open a new one.",
  notFound: (code: string) => `No table with the code ${code}. Check the code or ask if the table is still open.`,
  gone: (code: string) => `Table ${code} isn't answering anymore. Maybe the host closed it or opened a new one.`,
  server: "Can't reach the server. Check your internet and try again.",
  slow: (code: string) =>
    `The direct connection to table ${code} isn't working. Switching between Wi-Fi and mobile data often helps.`,
  connecting: (code: string) => `Connecting to table ${code}…`,
  connectingSub: 'This usually takes just a few seconds.',
  slowTitle: 'Connection not working yet…',
  slowSub:
    "The direct connection isn't working right now. Switching between Wi-Fi and mobile data often helps. Already trying again.",
  sendFail: "Sending didn't work.",
  noAnswer: (code: string) => `Table ${code} isn't answering right now…`,
  noAnswerSub: 'Maybe the host is reloading. Already trying again.',
  noWebrtc: "Your browser doesn't support direct connections (WebRTC). Try Chrome, Firefox or Safari.",
  hostAway: "Can't reach the host right now. Trying again…",
  connLost: 'Connection lost. Reconnecting…',
  knocking: 'Knocking…',
  knockingSub: 'The game is already on. The host decides in a moment whether you get in.',
  joinFail: "Joining didn't work.",
  notNow: "That doesn't work right now.",
  closed: 'The host closed the table.',
  replaced: "You're now at the table in another tab or on another device.",
  rebuild: 'Rebuilding your table…',
  build: 'Setting up the table…',
  noServer: 'No connection right now…',
  noServerSub: "We'll keep trying. Your table opens by itself as soon as you're back online.",
  rebuildSub: 'The old table is being released. That sometimes takes a few seconds.',
  codeBusy: 'That table code is taken right now. Try again in a minute.',
  tabNew: 'You opened a new table in another tab. This one is closed now.',
  tabMoved: 'The table is running in the other tab now.',
  guestName: 'Guest',
} as const;

export const START_TEXT = {
  name: 'Tell us your name first.',
  code: 'The code has five characters.',
  elsewhere: (code: string) =>
    `Your table${code && ` ${code}`} is running in another tab. End it there and open a new one here?`,
  elsewhereOk: 'Open a new one',
  lose: (code: string) => `Your current table ${code} will be lost. Start over anyway?`,
  loseOk: 'Start over',
  drop: "Discard your table? You can't resume it after that.",
  dropOk: 'Discard',
  fetch: 'Moving your table to this tab…',
  fetchSub: 'The other tab is handing it over.',
  close: 'Closing your table in the other tab…',
  closeSub: 'Your new one opens here in a moment.',
  shareTitle: 'Card table',
  share: 'Join my card table!',
  devFail: "The dev menu couldn't be loaded.",
  devOn: 'Dev menu unlocked, it is in the ⋯ menu now.',
} as const;

export const BRIDGE_TEXT = {
  again: "That didn't work just now. Try again in a moment.",
  cancel: 'Cancel',
  sheetUnknown: "That sheet doesn't exist.",
  sheetLocked: 'The dev menu is not unlocked.',
  noGame: 'For which game?',
  noTable: 'That only works at the table.',
  stakeInvalid: "That stake doesn't exist.",
  testNoLive: 'No reports go out in test mode.',
  reportMany: "You've already reported a lot. Try again in an hour.",
  shakeNone: "Shaking doesn't work right now.",
  knockGone: 'That request is already over.',
  accInvalid: "That account ID isn't valid.",
  cosmUnknown: "The table doesn't know that item.",
  /** W94: Zurück an den Tisch, den es im Speicher nicht mehr gibt */
  resumeGone: 'That table is no longer saved.',
  mismatch: "This version doesn't match the app.",
  updateFail: "The new version couldn't be loaded.",
  tossCool: 'Catch your breath, you can throw again in a moment.',
  emoteCool: 'Catch your breath, the next reaction is almost ready.',
} as const;

export const CORE_TEXT = {
  skipMouse: 'Click to skip',
  skipTouch: 'Tap to skip',
  clock: 'Time left for this turn',
  close: 'Close',
  loading: (game: string) => `Loading ${game}…`,
  lobby: 'the lobby',
  loadFail: 'The connection is being difficult.',
  loadFailSub: 'Still trying, should be there in a moment.',
  turnNote: {
    turn: 'Your turn! Back to the table',
    quick: "Quick, or it's gone!",
    peek: 'Look at your cards! Back to the table',
    swap: 'Swap round is on! Back to the table',
  },
} as const;

export const ZER_UI = {
  what: { cabo: 'Peek King', schnautz: 'Winner' },
  count: (n: number, what: string) => `${what} for the ${ordinal(n)} time at this table.`,
  betHit: (q: number) => `🔮 Good bet! +${q} ${q === 1 ? 'point' : 'points'}.`,
  betMiss: '🔮 Bet missed.',
  lead: (mine: boolean, name: string, crown: boolean) => `${mine ? "You're" : `${name} is`} ${crown ? '' : 'the '}`,
} as const;
