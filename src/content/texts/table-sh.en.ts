/* Englischer Zwilling von table-sh.ts (Weg A): gleiche Exporte und Schlüssel, nur der Text ist englisch. */
import { ordinal } from './list.en';
import { TABLE } from './table';

const cards = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const SH_TABLE = {
  seat: (o: {
    bot: boolean;
    reign: string;
    hand: number;
    up: number;
    down: number;
    tag: string;
    hide: boolean;
  }): string =>
    [
      o.bot ? 'AI' : '',
      o.reign,
      o.hide ? '' : TABLE.cards(o.hand),
      !o.hide && o.up ? `${o.up} face-up` : '',
      !o.hide && o.down ? `${o.down} face-down` : '',
      o.tag,
    ]
      .filter(Boolean)
      .join(', '),
  reign: 'reigning Shithead',
  tag: { swap: 'swaps', four: '4s in', bets: 'Bets on them' },
  me: (o: {
    turn: boolean;
    place: number;
    hand: number;
    up: number;
    down: number;
    hide?: boolean;
    tag?: string;
  }): string =>
    [
      o.turn ? 'Your turn' : (o.tag ?? ''),
      o.place ? `${ordinal(o.place)} place` : '',
      o.hide ? '' : TABLE.cards(o.hand),
      !o.hide && o.up ? `${o.up} face-up` : '',
      !o.hide && o.down ? `${o.down} face-down` : '',
    ]
      .filter(Boolean)
      .join(', '),
  meSwap: (ready: boolean): string => (ready ? 'Ready, the others are still swapping' : "Swap round, you're swapping"),
  hand: (n: number): string => `Your hand, ${cards(n, 'card', 'cards')}`,
  down: (i: number): string => `Face-down card ${i + 1}`,
  throwIn: 'Throw in!',
  center: (n: number, info: string): string => `Middle of the table, ${cards(n, 'card', 'cards')} on the pile. ${info}`,
  burn: (n: number | undefined, mine: boolean): string =>
    `${mine ? 'burn' : 'burns'} ${n ? cards(n, 'card', 'cards') : 'the pile'}`,
  gone: (n: number): string => `${cards(n, 'card', 'cards')} gone.`,
} as const;
