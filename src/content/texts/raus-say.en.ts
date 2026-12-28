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
};

export const RA_LINE = {
  open: 'The highest roll starts.',
  roll: "It's your turn, roll.",
  tries: (n: number): string => (n === 1 ? 'You have one roll left.' : `You have ${n} rolls left.`),
  pick: 'Pick one of your pieces.',
  only: 'Only this piece can move, it sets off by itself in a moment.',
  over: "We'll know who wins in a moment.",
};

export const RA_SHEET = {
  loser: (name: string, me: boolean): string => (me ? "You're the Homebody!" : `${name} is the Homebody!`),
};
