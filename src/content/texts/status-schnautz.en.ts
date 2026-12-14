/* Englischer Zwilling von status-schnautz.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import { ink } from '../../ui/ink';

const turns = (n: number): string => (n === 1 ? 'One more turn' : `${n} more turns`);
const lives = (n: number): string => `${n} ${n === 1 ? 'life' : 'lives'}`;

/** Statuszeile */
export const SZ_STATUS = {
  chooseMine: 'Keep your hand or take the second one blind. The other goes face up in the middle.',
  chooseOther: 'The dealer keeps their hand or takes the second one blind.',
  you: 'You',
  tip: 'Tap a card in your hand and a card in the middle.',
  lastMine: (who: string): string => `${who} knocked, this is your last turn.`,
  knocked: (who: string, _mine: boolean, left: number): string => `${who} knocked. ${turns(left)} until the reveal.`,
  passed: (n: number, of: number): string => `${n} of ${of} passed.`,
  passedAll: 'If everyone passes, new cards hit the middle.',
  out: "You're out. You can still throw stuff and honk.",
  roundSub: 'Results coming up.',
  skipKeep: (name: string): string => `Keep for ${name}`,
  skipPass: (name: string): string => `Pass for ${name}`,
} as const;

/** Ergebnisblatt */
export const SZ_SHEET = {
  won: 'win!',
  wins: 'wins!',
  over: 'Game over',
  decided: 'Game decided!',
  schnautz: 'Thirty-One!',
  feuer: 'Fire!',
  shown: 'Revealed',
  knocked: (_mine: boolean): string => 'knocked',
  handVal: (val: string): string => `Hand ${val}`,
  tie: `${ink('shake')} Tie. Nobody loses a life.`,
  life: (n: number): string => (n === 2 ? '2 lives gone' : '1 life gone'),
  swim: (mine: boolean): string => (mine ? 'are swimming now' : 'is swimming now'),
  outNow: (mine: boolean): string => (mine ? 'are out' : 'is out'),
  best: 'best hand',
  outBefore: 'already out',
  winner: (mine: boolean): string => (mine ? 'survive' : 'survives'),
  outIn: (round: number): string => `out in round ${round}`,
  rounds: (n: number): string => `${n} ${n === 1 ? 'round' : 'rounds'} played`,
  tallySay: (lost: number, s31: number, fire: number): string =>
    [`${lives(lost)} lost`, s31 && `${s31}× 31`, fire && `${fire}× fire`].filter(Boolean).join(', '),
  lifeShort: (n: number): string => (n === 1 ? '' : `${n} lives gone`),
  outShort: 'out',
  knockedShort: 'knocked',
  lastDownNote: (names: string, _count: number, _me: boolean, round: number): string =>
    `${ink('bubbles')} ${names} went under last, in round ${round}.`,
} as const;
