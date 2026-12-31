/* English twin of bunt-say.ts */
import { LOSER_NAME } from '../../game/games';
import { BU_CALL } from './bunt-namen';

const pts = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;

export const BU_UI = {
  play: 'Play',
  draw: 'Draw',
  drawN: (n: number): string => `Draw ${cards(n)}`,
  drawShort: (n: number): string => `Draw ${n}`,
  keep: 'Keep',
  call: BU_CALL,
  colorHave: (n: number): string => (n ? cards(n) : 'none'),
  colorSay: (color: string, n: number): string => `${color}, ${n} in your hand`,
  wished: (color: string): string => `${color} picked`,
  swapWith: (name: string, n: number): string => `Swap hands with ${name}, ${cards(n)}`,
  catch: 'Catch!',
  catchWho: (name: string): string => `Catch! Did ${name} forget to call?`,
  canCatch: 'can be caught right now if the call is missing',
  out: "You're not playing this game.",
  notIn: 'not playing',
  ai: 'AI',
  tag: { call: BU_CALL, forgot: 'Forgot to call', sits: 'skipped', out: 'All gone!' },
  points: pts,
  cards,
  brief: (n: number, sum: number | null): string => (sum === null ? cards(n) : `${cards(n)}, ${pts(sum)}`),
  round: (r: number, of: number): string => `Round ${r} of ${of}`,
  hand: (n: number): string => `Your hand, ${cards(n)}`,
  handOf: (n: number): string => `Hand, ${cards(n)}`,
  rest: (list: string): string => `Cards left, ${list}`,
  deck: (n: number): string => (n ? `Deck, ${cards(n)}` : 'Deck empty'),
  more: (n: number): string => `+${n}`,
  moreSay: (n: number): string => `${cards(n)} to draw`,
  pile: (top: string): string => `Discard pile, top ${top}`,
  picking: 'the color is still open',
  way: (back: boolean): string => (back ? 'play goes the other way' : 'play goes round as usual'),
};

export const BU_LINE = {
  last: (n: number): string => `${n} ${n === 1 ? 'turn' : 'turns'} left, then we count.`,
  /** `black`: I hold a black card that can be played right now */
  match: (color: string, value: string, black: boolean): string =>
    black ? `${color}, ${value} or a black card, otherwise draw.` : `${color} or ${value}, otherwise draw a card.`,
  color: (color: string): string => `${color}, otherwise draw a card.`,
  wish: (color: string, black: boolean): string =>
    `The color is ${color}. Play ${color} or ${black ? 'a black card, otherwise draw' : 'draw'}.`,
  pen: (n: number): string => `Play a draw card on top or draw ${cards(n)}.`,
  penOff: (n: number): string => `${cards(n)} for you, no way around it.`,
  fits: 'That one fits. Play it or keep it?',
  pick: 'Pick a color.',
  picks: (name: string): string => `${name} is picking a color.`,
  seat: 'Who do you swap hands with? Tap a seat.',
  seats: (name: string): string => `${name} is choosing who to swap with.`,
  think: `Don't forget to call “${BU_CALL}”`,
  quick: `Quick, call “${BU_CALL}”`,
  sits: 'You sit this one out.',
  sitsTwo: (name: string): string => `${name} sits out, so it's your turn again.`,
  must: 'When Coins are on the line, you have to play if you can.',
  empty: 'No cards left to draw. Play one.',
  over: "We're about to find out who wins.",
  roundOver: (r: number): string => `Round ${r} is over.`,
  wishBy: (name: string | null, color: string): string =>
    name === null ? `You picked ${color}` : `${name} picked ${color}`,
  satBy: (name: string): string => `${name} sits out`,
};

export const BU_SAY = {
  begins: { text: 'starts', mine: 'start' },
  wish: (color: string) => ({ text: `picks ${color}`, mine: `pick ${color}` }),
  wishLate: (color: string): string => `Time's up. The color is ${color}.`,
  playLate: (card: string): string => `Time's up. ${card} was played.`,
  turn: 'Turn around! Play goes the other way now.',
  sweep: (n: number): string => `${n} at once!`,
  sweeps: (n: number) => ({ text: `plays ${cards(n)} at once`, mine: `play ${cards(n)} at once` }),
  draws: (n: number) =>
    n
      ? { text: `draws ${cards(n)}`, mine: `draw ${cards(n)}` }
      : { text: 'gets lucky, there are no cards left to draw', mine: 'get lucky, there are no cards left to draw' },
  chain: (n: number): string => `+${n}`,
  sits: { text: 'sits out', mine: 'sit out' },
  pass: { text: "doesn't play or draw", mine: "don't play or draw" },
  laid: 'It fits, so it went right down.',
  mix: 'The deck is empty, so the discard pile gets shuffled.',
  call: { text: `calls “${BU_CALL}”`, mine: `call “${BU_CALL}”` },
  one: { text: 'has one card left!', mine: 'have one card left!' },
  forgot: 'Forgot to call!',
  gotcha: 'Caught!',
  caught: (name: string | null, n: number) => ({
    text: `gets caught by ${name ?? 'you'}${n ? ` and draws ${cards(n)}` : ', but there are no cards left'}`,
    mine: `get caught by ${name ?? 'you'}${n ? ` and draw ${cards(n)}` : ', but there are no cards left'}`,
  }),
  forgets: (n: number) => ({
    text: `forgot to call${n ? ` and draws ${cards(n)}` : ', but there are no cards left'}`,
    mine: `forgot to call${n ? ` and draw ${cards(n)}` : ', but there are no cards left'}`,
  }),
  swaps: (name: string | null) => ({
    text: `swaps hands with ${name ?? 'you'}`,
    mine: `swap hands with ${name ?? 'you'}`,
  }),
  gives: 'Everyone passes their hand on!',
  out: 'All gone!',
  outs: { text: 'is out of cards', mine: 'played your last card' },
  soon: 'Counting soon!',
  soonSub: (n: number): string => `${n} ${n === 1 ? 'turn' : 'turns'} left for everyone together.`,
  stop: "That's it, time to count!",
  stuckSub: 'Nobody can play or draw anymore.',
  brakeSub: (n: number): string => `${n} turns each is plenty.`,
  stuck: 'Nobody can play or draw, time to count.',
  brake: (n: number): string => `${n} turns each is plenty. Time to count.`,
};

export const BU_SHEET = {
  why: (n: number | null): string =>
    n === null ? 'Nobody could play or draw anymore.' : `Stopped after ${n} turns each.`,
  out: (name: string | null, me: boolean): string =>
    name === null
      ? 'Nobody got rid of their cards, we count anyway'
      : me
        ? 'All gone! You win the round.'
        : `All gone! ${name} wins the round.`,
  next: (left: number): string => (left === 1 ? 'One more round.' : `${left} more rounds.`),
  loser: (name: string, me: boolean): string =>
    me ? `You are the ${LOSER_NAME.bunt}!` : `${name} is the ${LOSER_NAME.bunt}!`,
  /** “left in hand” says that many points are bad */
  core: (round: number, sum: number, many: boolean): string =>
    many ? `+${round} left in hand · ${pts(sum)}` : `${pts(sum)} left in hand`,
  short: (sum: number): string => `${sum} left in hand`,
  tiny: (sum: number): string => `${sum} pts`,
  count: (n: number): string => `${LOSER_NAME.bunt} ${n === 1 ? 'once' : `${n} times`}`,
};
