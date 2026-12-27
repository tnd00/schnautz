/* English twin of maumau.ts */
import { rankOf, suitOf } from '../../game/cards';
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { MmLog } from '../../game/maumau-typen';
import type { Suit } from '../../game/types';
import { num, type LogLine, type LogTexts } from './log';
import type { Fill, MmReject, Tpl } from './reject';
import { RANK_NAME, SUIT_NAME } from './table';

const rank = (r: string): string => (Number(r) ? r : (RANK_NAME[r] ?? r));
const suit = (s: string): string => SUIT_NAME[s as Suit] ?? s;

export const MM_LOG: LogTexts<MmLog['k']> = {
  mmdeal: (t, e) => ['round', 'Round ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' start', ' starts')],
  mmplay: (t, e): LogLine => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' play ', ' plays ') +
      t.card(e.c) +
      (e.rev ? ' and ' + t.vb(e.p, 'turn', 'turns') + ' it around' : '') +
      (e.pen ? `, the penalty is now ${num(e.pen)}.` : '.'),
  ],
  mmwish: (t, e) => [
    '',
    (e.auto ? "Time's up. " : '') + t.who(e.p, e.name) + t.vb(e.p, ' call ', ' calls ') + suit(e.s) + '.',
  ],
  mmdraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (num(e.cnt)
        ? t.vb(e.p, ' draw ', ' draws ') + (num(e.cnt) === 1 ? 'a card.' : num(e.cnt) + ' cards.')
        : t.vb(e.p, ' get lucky', ' gets lucky') + ', there are no cards left to draw.'),
  ],
  mmsit: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' sit out.', ' sits out.')],
  mmpass: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, " don't play or draw.", " doesn't play or draw.")],
  mmmix: () => ['', 'The deck is empty, so the discard pile gets shuffled.'],
  mmmau: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' call “Last card”.', ' calls “Last card”.')],
  mmforgot: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      ' forgot to call' +
      (num(e.cnt)
        ? ' and ' + t.vb(e.p, 'draw ', 'draws ') + (num(e.cnt) === 1 ? 'a penalty card.' : 'two penalty cards.')
        : ', but there are no cards left.'),
  ],
  mmout: (t, e) => [
    'big',
    'All gone! ' +
      t.who(e.p, e.name) +
      t.vb(e.p, ' are', ' is') +
      ' out of cards' +
      (e.jack ? ', the last one was a Jack.' : '.'),
  ],
  mmstop: (_t, e) => [
    '',
    e.how === 'brake'
      ? "That's plenty of turns for one round, time to count."
      : 'Nobody can play or draw, time to count.',
  ],
  mmscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' points this round.',
  ],
  mmend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.maumau} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.maumau}! `
      : `Last place is tied, so there is no ${LOSER_NAME.maumau} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
};

export const MM_REJECT: Readonly<Record<MmReject, Tpl>> = {
  'mm.noMatch': (f: Fill) => {
    const top = f.raw('top');
    return top
      ? `That one doesn't fit. You need ${suit(suitOf(top))} or ${rank(rankOf(top))}.`
      : "That one doesn't fit.";
  },
  'mm.wish': (f: Fill) => {
    const s = f.raw('s');
    return s ? `${suit(s)} was called.` : 'A different suit was called.';
  },
  'mm.jackJack': 'Jack on Jack? Not at this table!',
  'mm.sevenOnly': 'Only a 7 helps now. Or draw.',
  'mm.sevenJack': 'Not even a Jack saves you from a 7.',
  'mm.sevenOff': 'No passing it on at this table. Draw your two cards.',
  'mm.eightOnly': 'Only an 8 helps now. Or sit out.',
  'mm.drawnOnly': 'Right now you can only play the card you just drew.',
  'mm.drawn': 'You already drew.',
  'mm.noKeep': 'Draw a card first.',
  'mm.noSit': 'You only sit out after an 8.',
  'mm.pickSuit': 'Call a suit first.',
  'mm.noWish': 'You can only call a suit with a Jack.',
  'mm.lastSpecial': "7s, 8s and Jacks can't be your last card here.",
  'mm.mauEarly': "You're not there yet.",
  'mm.mauDone': 'You already called it. Once is enough.',
  'mm.mauLate': 'Too late, the penalty cards are already here.',
  'mm.empty': 'There are no cards left to draw.',
};
