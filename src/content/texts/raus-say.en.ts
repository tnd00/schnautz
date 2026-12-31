/* Englischer Zwilling von raus-say.ts: gleiche Exporte und Schlüssel, nur der Text ist englisch. */
export const RA_UI = {
  roll: 'Roll',
  die: (n: number): string => (n ? `The die shows ${n}` : 'Not rolled yet'),
  wait: 'is waiting at the start',
  gate: 'is on the gate',
  home: 'is home',
  left: (n: number): string => (n === 1 ? 'one space to go' : `${n} spaces to go`),
  fig: (i: number, where: string): string => `Piece ${i} ${where}`,
  homes: (n: number, of: number): string => `${n} of ${of} home`,
  off: "You're not in this game.",
  notIn: 'not playing',
  ai: 'AI',
  loser: 'Homebody',
  loserTag: 'Home\u00ADbody',
  board: (n: number): string => `Board with ${n} spaces`,
  cup: 'Dice cup',
  mine: (i: number, where: string): string => `Your piece ${i} ${where}`,
  other: (name: string, i: number, where: string): string => `${name}, piece ${i} ${where}`,
  hits: (name: string): string => `kicks out ${name}`,
  threw: (n: number): string => `Rolled a ${n}`,
};

export const RA_LINE = {
  open: 'The highest roll starts.',
  roll: "It's your turn, roll.",
  tries: (n: number): string => (n === 1 ? 'You have one roll left.' : `You have ${n} rolls left.`),
  pick: 'Pick one of your pieces.',
  only: 'Only this piece can move, it sets off by itself in a moment.',
  over: "We'll know who wins in a moment.",
  last: (n: number): string => `${n} ${n === 1 ? 'turn' : 'turns'} left, then we count.`,
};

export const RA_SAY = {
  begins: { text: 'starts', mine: 'start' },
  tied: 'Tied! The highest rolls go again.',
  nothing: { text: "can't move", mine: "can't move" },
  home: { text: 'brings a piece home', mine: 'bring a piece home' },
  out: 'Kicked out!',
  kicks: (from: string | null, to: string | null): string =>
    `${from === null ? 'You kick' : `${from} kicks`} ${to ?? 'you'} out.`,
  tips: ["Kick out anyone who's in your way.", 'A six brings out your next piece.'],
  across: 'Your home is across from your gate.',
  soon: 'Counting soon!',
  soonSub: (n: number): string => `${n} ${n === 1 ? 'turn' : 'turns'} left for everyone together.`,
  stop: "That's it, time to count!",
  stopSub: 'Pieces home first, then spaces moved.',
  brake: "This is taking too long. Now it's pieces home first, then spaces moved.",
};

export const RA_SHEET = {
  why: (n: number): string => `Stopped after ${n} rounds.`,
  loser: (name: string, me: boolean): string => (me ? "You're the Homebody!" : `${name} is the Homebody!`),
};
