/*
 * Mau-Mau auf Englisch („Last Card“): Texte am Tisch. Zwilling von maumau-say.ts, Wortlaut aus docs/spiele/mau-mau-texte.md
 * im Repo der App.
 */
import { LOSER_NAME } from '../../game/games';

const pts = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;
const bad = (n: number): string => `${n} penalty ${n === 1 ? 'point' : 'points'}`;
const cards = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;

export const MM_UI = {
  play: 'Play',
  draw: 'Draw',
  drawN: (n: number): string => `Draw ${cards(n)}`,
  drawShort: (n: number): string => `Draw ${n}`,
  keep: 'Keep',
  sit: 'Sit out',
  mau: 'Last card!',
  pick: 'Which suit?',
  suitHave: (n: number): string => (n ? cards(n) : 'none'),
  suitSay: (suit: string, n: number): string => `${suit}, ${n} in your hand`,
  wished: (suit: string): string => `${suit} called`,
  out: "You're not playing this game.",
  notIn: 'not playing',
  ai: 'AI',
  tag: { mau: 'Last card!', forgot: 'Forgot to call', sits: 'skipped', out: 'All gone!' },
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
  picking: 'the suit is still open',
  way: (back: boolean): string => (back ? 'play goes the other way' : 'play goes round as usual'),
};

export const MM_LINE = {
  last: (n: number): string => `${n} ${n === 1 ? 'turn' : 'turns'} left, then we count.`,
  match: (suit: string, rank: string): string => `${suit} or ${rank}, otherwise draw a card.`,
  suit: (suit: string): string => `${suit}, otherwise draw a card.`,
  wish: (suit: string): string => `${suit} was called. Play ${suit} or draw.`,
  wishJack: 'A Jack works too.',
  seven: (n: number): string => `Play a 7 on top or draw ${cards(n)}.`,
  sevenOff: 'Two cards for you, no way around it.',
  eight: 'Play an 8 on top or sit out.',
  fits: 'That one fits. Play it or keep it?',
  ace: 'One more card, the Ace wants company.',
  pick: 'Pick a suit.',
  picks: (name: string): string => `${name} is picking a suit.`,
  think: "Don't forget to call it!",
  quick: 'Quick, call “Last card”!',
  sits: 'You sit this one out.',
  sitsTwo: (name: string): string => `${name} sits out, so it's your turn again.`,
  empty: 'No cards left to draw. Play one.',
  over: "We're about to find out who wins.",
  roundOver: (r: number): string => `Round ${r} is over.`,
  wishBy: (name: string | null, suit: string): string =>
    name === null ? `You called ${suit}` : `${name} called ${suit}`,
  satBy: (name: string): string => `${name} sits out`,
};

export const MM_SAY = {
  begins: { text: 'starts', mine: 'start' },
  wish: (suit: string) => ({ text: `calls ${suit}`, mine: `call ${suit}` }),
  wishLate: (suit: string): string => `Time's up. The suit is ${suit}.`,
  turn: 'Turn around! Play goes the other way now.',
  draws: (n: number) =>
    n
      ? { text: `draws ${cards(n)}`, mine: `draw ${cards(n)}` }
      : { text: 'gets lucky, there are no cards left to draw', mine: 'get lucky, there are no cards left to draw' },
  chain: (n: number): string => `+${n}`,
  sits: { text: 'sits out', mine: 'sit out' },
  pass: { text: "doesn't play or draw", mine: "don't play or draw" },
  mix: 'The deck is empty, so the discard pile gets shuffled.',
  mau: { text: 'calls “Last card”', mine: 'call “Last card”' },
  one: { text: 'has one card left!', mine: 'have one card left!' },
  forgot: 'Forgot to call!',
  forgets: (n: number) => ({
    text: `forgot to call${n ? ` and draws ${cards(n)}` : ', but there are no cards left'}`,
    mine: `forgot to call${n ? ` and draw ${cards(n)}` : ', but there are no cards left'}`,
  }),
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

/** Auf Englisch ruft niemand „Mau“, deshalb klopft es statt zu miauen (Wahl des Users) */
export const MM_RUF = { mau: 'mm_letzte', out: 'jout_rm' } as const;

export const MM_SHEET = {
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
    me ? `You are the ${LOSER_NAME.maumau}!` : `${name} is the ${LOSER_NAME.maumau}!`,
  core: (round: number, sum: number, many: boolean): string => (many ? `+${round} · ${bad(sum)}` : bad(sum)),
  short: (sum: number): string => bad(sum),
  tiny: (sum: number): string => `${sum} pts`,
  count: (n: number): string => `${LOSER_NAME.maumau} ${n === 1 ? 'once' : `${n} times`}`,
};
