/* Englischer Zwilling von table-sz.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import { TABLE } from './table';

const cards = (n: number): string => `${n} ${n === 1 ? 'card' : 'cards'}`;
const turns = (n: number): string => (n === 1 ? 'one more turn' : `${n} more turns`);

export const SZ_TABLE = {
  lives: (p: { out: boolean; lives: number }): string =>
    p.out ? 'out' : p.lives === 0 ? 'swimming' : `${p.lives} ${p.lives === 1 ? 'life' : 'lives'}`,
  tag: {
    turn: TABLE.tag.turn,
    deal: 'deals',
    knock: (n: number): string => `✊ ${turns(n)}`,
    knockSay: (n: number): string => `knocked, ${turns(n)}`,
  },
  me: {
    knock: (n: number): string => `✊ ${turns(n)}`,
    knockSay: (n: number): string => `knocked, ${turns(n)}`,
    deal: "you're dealing",
  },
  passed: (n: number, of: number): string => `${n} of ${of} passed`,
  passedAll: 'If everyone passes, new cards hit the middle.',
  plaque: {
    best: { text: '🏅 best hand', say: 'best hand' },
    life: (n: number) => ({ text: `💔 −${n}`, say: n === 1 ? '1 life gone' : `${n} lives gone` }),
    swim: { text: '🛟 swimming', say: 'swimming now' },
    out: { text: '🫧 out', say: 'is out' },
  },
  seat: (o: { bot: boolean; crown: boolean; lives: string; tag: string }): string =>
    [o.bot && 'AI', o.crown && TABLE.crown, o.lives, o.tag].filter(Boolean).join(', '),
  meSay: (o: { turn: boolean; crown: boolean; lives: string; tag: string; val: string }): string =>
    [o.turn && 'Your turn', o.crown && TABLE.crown, o.lives, o.tag, o.val && `hand value ${o.val}`]
      .filter(Boolean)
      .join(', '),
  cap: (round: number, choose: boolean): string => `Round ${round}${choose ? ' · second hand' : ''}`,
  center: (round: number, n: number): string => `Middle of the table, round ${round}, ${cards(n)} in the deck`,
  deck: (n: number): string => `${cards(n)} in the deck`,
  hand: (n: number): string => `Your hand, ${cards(n)}`,
} as const;
