/* English twin of glocke-say.ts */
const karten = (n: number): string => (n === 1 ? 'one card' : `${n} cards`);

export const GL_UI = {
  flip: 'Flip',
  bell: 'Bell',
  ring: 'Ring',
  pile: (n: number, of: number): string => `Pile ${n} of ${of}`,
  last: 'Last pile',
  cards: (n: number): string => karten(n),
  down: (n: number): string => (n ? `${karten(n)} face down` : 'nothing left face down'),
  deck: (n: number): string => (n ? `Your stack, ${karten(n)}` : 'Your stack is empty'),
  open: (card: string): string => (card ? `${card} showing` : 'nothing showing'),
  middle: (n: number): string => (n ? `${karten(n)} in the middle` : 'Middle is empty'),
  tag: { out: 'out', bare: 'last chance' },
  out: 'You have no cards left. You can still watch.',
  off: "You're not in this game.",
  notIn: 'not in this game',
  ai: 'AI',
  loser: 'Doormat',
};

export const GL_LINE = {
  turn: 'Flip your top card.',
  hint: 'Five of a kind? Ring any time!',
  bare: "No cards left. Ring at five of a kind, or you're out.",
  over: "We're about to find out who wins.",
  last: (n: number): string => `${n} more ${n === 1 ? 'card' : 'cards'}, then we count.`,
};

export const GL_SAY = {
  wins: (n: number): { text: string; mine: string } => ({
    text: `rings and takes ${karten(n)}`,
    mine: `ring and take ${karten(n)}`,
  }),
  before: (secs: string, n: number): string => `was ${secs} faster and takes ${karten(n)}`,
  tie: 'Same time!',
  ties: (names: string, n: number): string => `${names} ring together. That makes ${karten(n)} in the middle.`,
  wrong: { text: 'rings at the wrong time', mine: 'ring at the wrong time' },
  wrongAt: (was: string): string => `ring at ${was}, you need five`,
  out: { text: 'is out', mine: 'are out' },
  outTitle: "You're out!",
  again: 'Everyone turns their pile over.',
  last: 'Here comes the last pile!',
  soon: 'Counting soon!',
  soonSub: (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'} left for everyone together.`,
  stop: "That's it, time to count!",
  stopSub: (n: number): string => `${n} flipped cards is plenty.`,
  brake: (n: number): string => `${n} flipped cards is plenty. Time to count.`,
};

export const GL_SHEET = {
  why: (n: number): string => `Stopped after ${n} flipped cards.`,
  loser: (name: string, me: boolean): string => (me ? "You're the Doormat!" : `${name} is the Doormat!`),
  core: (n: number): string => (n === 1 ? '1 card' : `${n} cards`),
  out: 'out',
  short: (n: number): string => String(n),
  count: (n: number): string => `Doormat ${n === 1 ? 'once' : `${n} times`}`,
};
