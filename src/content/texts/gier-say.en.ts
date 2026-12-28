/* English twin of gier-say.ts */
import { GI_ALL_PTS, GI_BRAKE } from '../../game/gier-karten';

const pts = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;
const nums = (n: number): string => `${n} ${n === 1 ? 'number' : 'numbers'}`;

export function giCard(k: string): string {
  const n = Number(k.slice(1));
  switch (k[0]) {
    case 'z':
      return n === 0 ? 'Zero' : n === 1 ? 'One' : String(n);
    case 'p':
      return `Cherry on top, plus ${n}`;
    case 'm':
      return 'Double dip, times two';
    case 'h':
      return 'Home time';
    case 'd':
      return 'Extra helping, three cards';
    default:
      return 'Lucky pig';
  }
}

export const GI_UI = {
  draw: 'Gimme!',
  stop: "That'll do!",
  keep: (n: number): string => `Keep ${pts(n)}`,
  queued: 'queued',
  left: (n: number): string => `${n} to go`,
  later: 'up next',
  who: 'Who gets it?',
  whoHeim: "Who's going home?",
  whoDrei: 'Who gets an extra helping?',
  whoSchwein: 'Who gets the pig?',
  self: 'Me',
  seatInfo: (p: number, k: number): string => `${pts(p)}, ${nums(k)}`,
  tag: { done: 'full', bust: 'toast', full: 'brimming', all: 'stuffed' },
  roundPts: (n: number): string => `${pts(n)} this round`,
  total: (n: number, goal: number): string => `${n} of ${goal} points`,
  round: (r: number): string => `Round ${r}`,
  row: (list: string): string => (list ? `Cards, ${list}` : 'No cards yet'),
  deck: (n: number): string => (n ? `Deck, ${n} ${n === 1 ? 'card' : 'cards'}` : 'Deck empty'),
  out: "You're not playing this game.",
  notIn: 'not playing',
  ai: 'AI',
  loser: 'Crumb',
};

export const GI_LINE = {
  first: "Take a card, you can't do anything without one.",
  onlyPig: "Take a card, a pig alone won't fill you up.",
  turn: (n: number): string => `${pts(n)}. Take or quit?`,
  full: `Brimming! One more new number is worth ${GI_ALL_PTS} extra points.`,
  pig: (n: number): string => `${pts(n)} and a pig. Go on, be brave.`,
  wait: "Tap what you'll do next.",
  cleared: 'New card, new choice.',
  heim: 'Home time! Tap someone to send home.',
  drei: 'Extra helping! Tap someone who looks hungry.',
  schwein: 'You already have a pig. Give this one away.',
  picks: (name: string): string => `${name} is picking someone.`,
  must: (name: string | null, n: number): string =>
    name === null ? `Extra helping, ${n} to go.` : `Extra helping for ${name}, ${n} to go.`,
  safe: (n: number): string => (n === 1 ? '1 point is yours.' : `${n} points are yours.`),
  bust: 'Nothing for you this round. Watching is fun, too.',
  over: 'Any second now we find out who the Crumb is.',
  roundOver: (r: number): string => `Round ${r} is over.`,
};

type Tut = 'heim' | 'drei' | 'schwein';

function gives(from: string | null, to: string | null, self: boolean, tut: Tut): string {
  if (tut === 'heim') {
    if (self) return from === null ? 'You call it a day.' : `${from} calls it a day.`;
    return `${from === null ? 'You send' : `${from} sends`} ${to ?? 'you'} home.`;
  }
  const what = { drei: 'an extra helping', schwein: 'a pig' }[tut];
  if (self) return from === null ? `You give yourself ${what}.` : `${from} takes ${what}.`;
  return `${from === null ? 'You give' : `${from} gives`} ${to ?? 'you'} ${what}.`;
}

export const GI_SAY = {
  begins: { text: 'goes first', mine: 'go first' },
  fulls: { text: 'is brimming', mine: 'are brimming' },
  gives,
  early: (from: string | null, to: string | null): string =>
    to === null
      ? `${from} sends you home before you even had a turn. Rude!`
      : `${from === null ? 'You send' : `${from} sends`} ${to} home before their first turn.`,
  stops: (n: number): { text: string; mine: string } => ({
    text: `is full at ${pts(n)}`,
    mine: `are full at ${pts(n)}`,
  }),
  alls: { text: 'has seven at one blow', mine: 'have seven at one blow' },
  lostCard: "There's nobody left for this card.",
  lost: 'Everyone has a pig already. This one runs off.',
  bust: 'Toast!',
  busts: (name: string | null, n: string): string =>
    name === null ? `${n} twice, you're toast.` : `${n} twice, ${name} is toast.`,
  saves: (name: string | null, n: string): string => `${n} twice, but ${name ?? 'you'} had a lucky pig.`,
  all: 'Seven at one blow!',
  allSub: (end: boolean): string => (end ? 'The round is over.' : `That's ${GI_ALL_PTS} points on top.`),
  nobody: "Nobody's left, time to count.",
  mix: 'The deck is empty, so the used cards get shuffled.',
  dry: 'No cards left. Everyone is full.',
  tied: 'Tied for the lead! Everyone plays another round.',
  brake: `${GI_BRAKE} rounds are plenty. Whoever has the most wins.`,
};

export const GI_SHEET = {
  all: (name: string, me: boolean): string => `${me ? 'You' : name} got seven at one blow!`,
  allBust: "Everyone's toast!",
  need: (name: string | null, n: number): string =>
    `${name === null ? 'You need' : `${name} needs`} ${n} more ${n === 1 ? 'point' : 'points'}.`,
  tight: "It's tight at the top.",
  loser: (name: string, me: boolean): string => (me ? 'You are the Crumb!' : `${name} is the Crumb!`),
  noLoser: 'Several people share last place',
  wins: (name: string, me: boolean, n: number): string => `${me ? 'You win' : `${name} wins`} with ${pts(n)}.`,
  tie: 'Several people share the lead, so the crown stays put.',
  core: (round: number, all: number): string => `+${round} · ${pts(all)}`,
  bust: (all: number): string => `toast · ${pts(all)}`,
  short: (all: number): string => `${all} pts`,
  count: (n: number): string => `Crumb ${n === 1 ? 'once' : `${n} times`}`,
};
