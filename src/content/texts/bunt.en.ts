/* English twin of bunt.ts */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { buKind, isBuCard } from '../../game/bunt-karten';
import type { BuColor, BuLog } from '../../game/bunt-typen';
import { BU_CALL, BU_COLOR, buColor, buValue, buWord } from './bunt-namen';
import { num, type LogLine, type LogTexts } from './log';
import type { BuReject, Fill, Tpl } from './reject';

const cards = (n: number): string => (n === 1 ? 'a card' : `${n} cards`);
const word = (c: unknown): string => (isBuCard(c) ? buWord(c) : '?');
const color = (f: number | null): string => (f && Object.hasOwn(BU_COLOR, f) ? buColor(f as BuColor) : '?');

export const BU_LOG: LogTexts<BuLog['k']> = {
  budeal: (t, e) => ['round', 'Round ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' start', ' starts')],
  buplay: (t, e): LogLine => [
    '',
    (e.auto ? "Time's up. " : '') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' play ', ' plays ') +
      word(e.c) +
      (e.rev ? ' and ' + t.vb(e.p, 'turn', 'turns') + ' it around' : '') +
      (e.off ? t.vb(e.p, ' and get rid of ', ' and gets rid of ') + cards(num(e.off)) + ' with it' : '') +
      (e.pen ? `, the penalty is now ${num(e.pen)}.` : '.'),
  ],
  buwish: (t, e) => [
    '',
    (e.auto ? "Time's up. " : '') + t.who(e.p, e.name) + t.vb(e.p, ' pick ', ' picks ') + color(num(e.f)) + '.',
  ],
  budraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (num(e.cnt)
        ? t.vb(e.p, ' draw ', ' draws ') + cards(num(e.cnt)) + '.'
        : t.vb(e.p, ' get lucky', ' gets lucky') + ', there are no cards left to draw.'),
  ],
  busit: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' sit out.', ' sits out.')],
  bupass: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, " don't play or draw.", " doesn't play or draw.")],
  bumix: () => ['', 'The deck is empty, so the discard pile gets shuffled.'],
  buruf: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' call', ' calls') + ` “${BU_CALL}”`],
  buforgot: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      ' forgot to call' +
      (e.by ? t.vb(e.p, ', get caught by ', ', gets caught by ') + t.vb(e.by, 'you', t.nm(e.by)) : '') +
      (num(e.cnt)
        ? ' and ' + t.vb(e.p, 'draw ', 'draws ') + (num(e.cnt) === 1 ? 'a penalty card.' : 'two penalty cards.')
        : ', but there are no cards left.'),
  ],
  buswap: (t, e) => [
    '',
    (e.auto ? "Time's up. " : '') +
      t.who(e.p, e.name) +
      t.vb(e.p, ' swap', ' swaps') +
      ' hands with ' +
      t.vb(e.to, 'you', t.nm(e.to)) +
      '.',
  ],
  bugive: () => ['', 'Everyone passes their hand on.'],
  buout: (t, e) => [
    'big',
    'All gone! ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' are', ' is') +
      ' out of cards' +
      (e.four ? ', the last one was a Color card +4.' : '.'),
  ],
  bustop: (_t, e) => [
    '',
    e.how === 'brake'
      ? "That's plenty of turns for one round, time to count."
      : 'Nobody can play or draw, time to count.',
  ],
  buscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' points this round.',
  ],
  buend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.bunt} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.bunt}! `
      : `Last place is tied, so there is no ${LOSER_NAME.bunt} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
};

export const BU_REJECT: Readonly<Record<BuReject, Tpl>> = {
  'bu.noMatch': (f: Fill) => {
    const top = f.raw('top');
    const color = isBuCard(top) ? buKind(top).f : undefined;
    return color ? `That one doesn't fit. You need ${buColor(color)} or ${buValue(top!)}.` : "That one doesn't fit.";
  },
  'bu.wish': (f: Fill) => (f.num('f') ? `The color is ${color(f.num('f'))}.` : 'A different color was picked.'),
  'bu.penOnly': 'Only a draw card helps now. Or draw.',
  'bu.penFour': 'Only another +4 goes on a +4. Or draw.',
  'bu.penOff': 'No passing it on at this table. Draw your cards.',
  'bu.drawnOnly': 'Right now you can only play the card you just drew.',
  'bu.drawn': 'You already drew.',
  'bu.noKeep': 'Draw a card first.',
  'bu.pickColor': 'Pick a color first.',
  'bu.noWish': 'You can only pick a color with a Color card.',
  'bu.pickSeat': 'Pick someone to swap with first.',
  'bu.noSwap': 'You only swap after a 7.',
  'bu.early': "You're not there yet.",
  'bu.done': 'You already called it. Once is enough.',
  'bu.late': "It's too late for that.",
  'bu.called': (f: Fill) => `${f.name('p')} did call, so there's nobody to catch here.`,
  'bu.noCatch': "There's nobody to catch here right now.",
  'bu.empty': 'There are no cards left to draw.',
  'bu.mustPlay': 'When Coins are on the line, you have to play if you can.',
};
