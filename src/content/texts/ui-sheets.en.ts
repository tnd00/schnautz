/* Englischer Zwilling von ui-sheets.ts (Weg A), gleiche Schlüssel und Stelligkeit. */
import type { TossApp, TossItem } from '../../game/types';

export interface TossText {
  hit: string;
  title: string;
  ask: string;
  btn: string;
  on: string;
}

/** Hit lines must keep the word "you", ui-sheets-say.en.ts swaps it for a name */
export const TOSS_TEXT: Readonly<Record<Exclude<TossItem, TossApp>, TossText>> = {
  tomato: {
    hit: 'throws a tomato at you',
    title: 'Tomato from',
    ask: 'Tomato at who?',
    btn: 'Throw tomato',
    on: 'Tomato at',
  },
  egg: { hit: 'throws an egg at you', title: 'Egg from', ask: 'Egg at who?', btn: 'Throw egg', on: 'Egg at' },
  poo: {
    hit: 'throws a poo at you',
    title: 'Poo from',
    ask: 'Poo at who?',
    btn: 'Throw poo',
    on: 'Poo at',
  },
  crown: { hit: 'crowns you', title: 'Crowned by', ask: 'Who gets crowned?', btn: 'Hand out crown', on: 'Crown for' },
  heart: {
    hit: 'tosses you a heart',
    title: 'Heart from',
    ask: 'Heart for who?',
    btn: 'Toss a heart',
    on: 'Heart for',
  },
  bunny: {
    hit: 'sends you a bunny',
    title: 'Bunny from',
    ask: 'Bunny to who?',
    btn: 'Send bunny',
    on: 'Bunny to',
  },
  gummihuhn: {
    hit: 'throws a rubber chicken at you',
    title: 'Rubber chicken from',
    ask: 'Chicken at who?',
    btn: 'Throw chicken',
    on: 'Rubber chicken at',
  },
  konfetti: {
    hit: 'throws confetti at you',
    title: 'Confetti from',
    ask: 'Confetti for who?',
    btn: 'Throw confetti',
    on: 'Confetti for',
  },
  wasserbombe: {
    hit: 'throws a water balloon at you',
    title: 'Water balloon from',
    ask: 'Water balloon at who?',
    btn: 'Throw water balloon',
    on: 'Water balloon at',
  },
  torte: {
    hit: 'pies you in the face',
    title: 'Pie from',
    ask: 'Pie at who?',
    btn: 'Throw pie',
    on: 'Pie at',
  },
  schneeball: {
    hit: 'throws a snowball at you',
    title: 'Snowball from',
    ask: 'Snowball at who?',
    btn: 'Throw snowball',
    on: 'Snowball at',
  },
  pokal: {
    hit: 'hands you the trophy',
    title: 'Trophy from',
    ask: 'Who gets the trophy?',
    btn: 'Hand over trophy',
    on: 'Trophy for',
  },
};

export const SOUND_META: Readonly<Record<string, { icon: string; label: string; short?: string }>> = {
  horn: { icon: '📯', label: 'Toot' },
  roll: { icon: '🥁', label: 'Roll' },
  ooh: { icon: '😮', label: 'Ooooh' },
  clap: { icon: '👏', label: 'Applause' },
  sad: { icon: '😢', label: 'Wah wah' },
  crick: { icon: '🦗', label: 'Crickets' },
  tusch: { icon: '🎉', label: 'Ta-da' },
  kuhglocke: { icon: '🐮', label: 'Cowbell' },
  trommelwirbel: { icon: '💨', label: 'Whoopee cushion', short: 'Whoopee' },
  trompete: { icon: '🎺', label: 'Trumpet' },
  buh: { icon: '👎', label: 'Boo' },
  chor: { icon: '😇', label: 'Choir' },
  gong: { icon: '🔔', label: 'Gong' },
};

export const UI_TEXT = {
  toss: {
    me: 'You',
    byMe: 'you',
    /** Emotes ohne eigenes Zeichen, auf ihrem Knopf vorgelesen */
    pic: { feuerwerk: 'Fireworks', asse: 'Burning aces', joker: 'Joker' } as Readonly<Record<string, string>>,
    own: 'Send a reaction',
    at: (name: string) => `Throw at ${name}`,
    emote: (what: string) => `Reaction ${what}`,
  },
  sb: {
    unlock: 'Tap the table once, then you can hear the sounds.',
    play: (label: string) => `Play sound ${label}`,
  },
  emo: {
    tabs: { emo: 'Reactions', snd: 'Sounds', toss: 'Throw' },
    close: 'Close menu',
    back: 'Back',
    none: 'Nobody in sight right now.',
    dialog: 'Reactions, sounds and throwing',
  },
  bot: 'AI',
  menu: { close: 'Close table', leave: 'Leave table' },
  frame: {
    rules: 'Rules',
    rulesSpecial: 'Rules, with house rules',
    online: 'connected',
    off: 'disconnected',
    wait: 'connecting',
    waitDots: 'connecting…',
    net: (code: string, state: string) => `${code ? `Table ${code}, ` : ''}${state}. View table and connection`,
    copied: 'Link copied. Now just send it.',
    copiedBtn: 'Copied!',
    copyBtn: 'Copy link',
    turn: '● Your turn',
    tabEnd: 'Online',
  },
  lazyFail: "That window didn't load, please tap again.",
  ask: {
    cancel: 'Cancel',
    bets: 'Bets are void.',
    stake: 'Bailing costs you your stake. Everyone still playing gets theirs back. Still quit?',
    stakeTwo: 'Bailing costs you your stake and the other person wins. Still quit?',
    stakeBack: "The game hasn't started yet. All stakes come back, that can take up to two hours. Still quit?",
    noShithead: 'End the game without a Shithead?',
    noDurak: 'End the game without a Durak?',
    noWinner: 'End the game without a winner?',
    noKing: 'End the game without a Peek King?',
    toLobby: 'End the game and go back to picking one?',
    toLobbyOk: 'Yes, end it',
    restartOk: 'Yes, new game',
    leaveGame: 'Leave the table? The AI keeps playing for you, you can take your seat back later.',
    leaveCoins: 'Leave the table? The AI finishes the game for you.',
    leaveStake: (n: number) =>
      `Leave the table? Your ${n.toLocaleString('en')} coin stake is gone then, the AI finishes the game for you.`,
    leaveSure: 'Really leave the table?',
    leaveOk: 'Leave',
    closeOk: 'Close',
  },
} as const;
