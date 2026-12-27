/* English twin of romme-say.ts */
import { LOSER_NAME } from '../../game/games';

const pts = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;

export const RO_UI = {
  lay: 'Lay down',
  add: 'Add',
  swap: 'Swap joker',
  back: 'Take back',
  backAll: 'Take all back',
  drop: 'Discard',
  last: 'Go out',
  draw: 'Draw',
  take: 'Take',
  knock: 'Knock',
  sort: { run: 'By runs', set: 'By sets' },
  joker: 'Joker',
  jokerAs: (card: string): string => `Joker as ${card}`,
  layHere: 'Lay down here',
  out: "You're not playing this game.",
  notIn: 'not playing',
  ai: 'AI',
  tag: { knock: 'knocks', out: 'went out', one: 'one card left' },
  meTag: { knock: 'knocked', out: 'went out', one: 'one card left' },
  opened: 'has laid down',
  points: pts,
  cards,
  bollen: (n: number): string => `${n} ${n === 1 ? 'dropping' : 'droppings'}`,
  bollenWhy: (n: number): string => (n === 1 ? '1 dropping, round lost' : `${n} droppings, rounds lost`),
  brief: (n: number, sum: number | null): string => (sum === null ? cards(n) : `${cards(n)}, ${pts(sum)}`),
  round: (r: number, of: number): string => `Round ${r} of ${of}`,
  one: 'One round',
  hand: (n: number): string => `Your hand, ${cards(n)}`,
  handOf: (n: number): string => `Hand, ${cards(n)}`,
  rest: (list: string): string => `Cards left, ${list}`,
  deck: (n: number): string => (n ? `Deck, ${cards(n)}` : 'Deck empty'),
  pile: (top: string, n: number): string => (n ? `Discard pile, ${top} on top, ${cards(n)}` : 'Discard pile empty'),
  figs: (n: number): string => (n ? `${n} ${n === 1 ? 'meld' : 'melds'} on the table` : 'No melds yet'),
  fig: (run: boolean, name: string | null, n: number, neu: boolean): string =>
    `${run ? 'Run' : 'Set'} by ${name ?? 'you'}, ${cards(n)}${neu ? ', not final yet' : ''}`,
  neu: (card: string): string => `${card}, not final yet`,
  progress: (n: number, of: number): string => (n >= of ? `${pts(n)}, that's enough.` : `${n} of ${of} points`),
};

export const RO_LINE = {
  draw: 'Draw from the deck or take the discard.',
  drawLate: "Draw from the deck. You can take the discard once you've laid down.",
  lay: 'Lay down or discard a card.',
  add: 'Lay down, add or discard a card.',
  enough: (n: number): string => `${pts(n)}, that's enough. Discard a card.`,
  joker: 'The swapped joker has to go back down this turn.',
  last: "Discard it and you're out.",
  knocked: (name: string): string => `You knocked. If ${name} draws from the deck, it's yours.`,
  knocks: (name: string): string => `${name} knocks and wants that card.`,
  mayKnock: 'Want the discard? Then knock.',
  over: "We're about to find out who's the Pack Mule.",
  roundOver: (r: number): string => `Round ${r} is over.`,
};

export const RO_SAY = {
  begins: { text: 'goes first', mine: 'go first' },
  first: { text: 'lays down for the first time', mine: 'lay down for the first time' },
  joker: { text: 'swaps a joker', mine: 'swap a joker' },
  one: { text: 'has one card left!', mine: 'have one card left!' },
  knocks: { text: 'knocks and wants that card', mine: 'knock and want that card' },
  takes: { text: 'gets the card', mine: 'get the card' },
  out: { text: 'goes out!', mine: 'go out!' },
  hand: 'Hand Rummy!',
  handSub: (name: string, me: boolean): string =>
    me ? 'You go out in a single turn.' : `${name} goes out in a single turn.`,
  mix: 'The deck is empty, so the discard pile gets shuffled. That only happens once.',
  empty: 'The deck is empty again, time to count.',
};

export const RO_SHEET = {
  out: (name: string | null, me: boolean, hand: boolean): string =>
    name === null
      ? 'Deck empty, so we count anyway'
      : hand
        ? `Hand Rummy by ${me ? 'you' : name}!`
        : me
          ? 'You went out!'
          : `${name} went out!`,
  next: (left: number): string => (left === 1 ? 'One more round.' : `${left} more rounds.`),
  loser: (name: string, me: boolean): string =>
    me ? `You're the ${LOSER_NAME.romme}!` : `${name} is the ${LOSER_NAME.romme}!`,
  tied: "It's a tie for last place",
  wins: (name: string, me: boolean, n: number): string => `${me ? 'You win' : `${name} wins`} with ${pts(n)}.`,
  tie: "It's a tie for first, so the crown stays put.",
  core: (round: number, sum: number, many: boolean): string => (many ? `+${round} · ${pts(sum)}` : pts(sum)),
  short: (sum: number): string => `${sum} P`,
  count: (n: number): string => `${LOSER_NAME.romme} ${n === 1 ? 'once' : `${n} times`}`,
  countShort: (n: number): string => `🫏 ${n}`,
};
