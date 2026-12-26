/* English twin of romme.ts */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { RoLog } from '../../game/romme-typen';
import { num, type LogLine, type LogTexts } from './log';
import type { RoReject, Tpl } from './reject';

const hidden = (): LogLine => null;

export const RO_LOG: LogTexts<RoLog['k']> = {
  rodeal: (t, e) => ['round', 'Round ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' start', ' starts')],
  rodraw: (t, e) => [
    '',
    t.who(e.p, e.name) +
      (e.c
        ? t.vb(e.p, ' take ', ' takes ') + t.card(e.c) + ' from the discard pile.'
        : t.vb(e.p, ' draw from the deck.', ' draws from the deck.')),
  ],
  rolay: hidden,
  roadd: hidden,
  roswap: hidden,
  roback: hidden,
  rodrop: (t, e) => {
    const lay = e.lay ?? [];
    const did = [
      lay.length &&
        (e.first
          ? t.vb(e.p, 'make', 'makes') + ` a first meld of ${num(e.first)} points`
          : t.vb(e.p, 'lay down ', 'lays down ') +
            (lay.length > 1 ? `${lay.length} melds` : lay[0]?.k === 'run' ? 'a run' : 'a set')),
      e.add?.length && t.vb(e.p, 'add ', 'adds ') + t.cards(e.add),
      e.swap?.length &&
        t.vb(e.p, 'swap ', 'swaps ') +
          (e.swap.length > 1 ? `${e.swap.length} jokers for ` : 'a joker for ') +
          t.cards(e.swap),
    ].filter(Boolean);
    return [
      '',
      `${t.who(e.p, e.name)} ${did.length ? did.join(', ') + ' and ' : ''}${t.vb(e.p, 'discard', 'discards')} ${t.card(e.c)}.`,
    ];
  },
  roknock: (t, e) => [
    '',
    '✊ ' + t.who(e.p, e.name) + t.vb(e.p, ' knock and want ', ' knocks and wants ') + t.card(e.c) + '.',
  ],
  rotake: (t, e) => [
    '',
    '✊ ' + t.who(e.p, e.name) + t.vb(e.p, ' get ', ' gets ') + t.card(e.c) + (e.pen ? ' plus a penalty card.' : '.'),
  ],
  romix: () => ['', 'The deck is empty, so the discard pile gets shuffled. That only happens once.'],
  roout: (t, e) => [
    'big',
    e.hand
      ? 'Hand Rummy! ' + t.who(e.p, e.name) + t.vb(e.p, ' go out in a single turn.', ' goes out in a single turn.')
      : t.who(e.p, e.name) + t.vb(e.p, ' go out!', ' goes out!'),
  ],
  roscore: (t, e) => [
    '',
    (e.by ? '' : 'The deck is empty again, time to count. ') +
      Object.entries(e.pts ?? {})
        .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
        .join(', ') +
      ' points this round.',
  ],
  roend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.romme} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.romme}! `
      : `Last place is tied, so there is no ${LOSER_NAME.romme} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
};

export const RO_REJECT: Readonly<Record<RoReject, Tpl>> = {
  'ro.drawFirst': 'Draw a card first.',
  'ro.drawn': 'You already drew.',
  'ro.pileEmpty': 'The discard pile is empty.',
  'ro.pileLocked': "You can only take from the discard pile once you've laid down.",
  'ro.noMeld': "That's neither a run nor a set.",
  'ro.tooShort': 'A meld needs at least three cards.',
  'ro.sameSuit': 'Each suit only goes into a set once.',
  'ro.setFull': 'That set already has all four suits.',
  'ro.aceMid': 'The Ace goes before the 2 or after the King, not in between.',
  'ro.jokers': 'Jokers have to be outnumbered.',
  'ro.jokerPair': "Two jokers can't sit next to each other.",
  'ro.points': (f) => {
    const n = f.num('n');
    return n == null
      ? null
      : n === 1
        ? 'You need 1 more point for your first meld.'
        : `You need ${n} more points for your first meld.`;
  },
  'ro.pure': "At this table your first meld can't include jokers.",
  'ro.addLate': "You can only add cards once you've laid down yourself.",
  'ro.noFit': "That card doesn't fit this meld.",
  'ro.jokerCard': 'You need the exact card this joker stands for.',
  'ro.jokerSet': 'In a set that only works if all four suits are there afterwards.',
  'ro.jokerBack': 'Lay the swapped joker back down first.',
  'ro.keepOne': 'Keep one card, you go out by discarding it.',
  'ro.jokerDrop': 'You can only discard a joker as your last card.',
  'ro.sameCard': 'You only just took that one. Discard another.',
  'ro.fixed': "Once you've discarded, melds stay put.",
  'ro.knockOff': 'Knocking is off at this table.',
  'ro.knockLate': 'Too late, that card is gone.',
  'ro.knockTurn': "It's your turn, just take it.",
  'ro.knockOwn': 'You discarded that one yourself. Gone is gone.',
};
