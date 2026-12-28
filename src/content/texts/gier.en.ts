/* English twin of gier.ts */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { GI_ALL_PTS } from '../../game/gier-karten';
import type { GiLog } from '../../game/gier-typen';
import { num, type LogTexts, type P } from './log';
import type { Fill, GiReject, Tpl } from './reject';

function card(c: string): string {
  const n = nr(c);
  switch (c[0]) {
    case 'z':
      return String(n);
    case 'p':
      return '+' + n;
    case 'm':
      return '×2';
    case 'h':
      return 'home time';
    case 'd':
      return 'an extra helping';
    default:
      return 'a pig';
  }
}
const nr = (c: string): number => num(c.slice(1, c.indexOf(':')));
const pts = (n: number): string => (num(n) === 1 ? '1 point' : num(n) + ' points');

function gives(t: P, e: Extract<GiLog, { k: 'gigive' }>): string {
  const own = e.p === e.to;
  switch (e.c[0]) {
    case 'h':
      return own
        ? t.vb(e.p, ' go home.', ' goes home.')
        : t.vb(e.p, ' send ', ' sends ') + t.whom(e.to) + (e.vor ? ' home before the first turn.' : ' home.');
    case 'd':
      return own
        ? t.vb(e.p, ' take', ' takes') + ' an extra helping.'
        : t.vb(e.p, ' give ', ' gives ') + t.toWhom(e.to) + ' an extra helping.';
    default:
      return own
        ? t.vb(e.p, ' keep', ' keeps') + ' the pig.'
        : t.vb(e.p, ' give ', ' gives ') + t.toWhom(e.to) + ' a pig.';
  }
}

export const GI_LOG: LogTexts<GiLog['k']> = {
  giround: (t, e) => ['round', 'Round ' + num(e.r) + ' · ' + t.nm(e.start) + t.vb(e.start, ' start', ' starts')],
  gicard: (t, e) => [
    '',
    t.who(e.p, e.name) + (e.deal ? t.vb(e.p, ' get ', ' gets ') : t.vb(e.p, ' take ', ' takes ')) + card(e.c) + '.',
  ],
  gibust: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' have ', ' has ') +
      card(e.c) +
      ' twice and ' +
      t.vb(e.p, "you're", 'is') +
      ' toast.',
  ],
  gisave: (t, e) => ['', 'The pig saves ' + t.whom(e.p, e.name) + ' from ' + nr(e.c) + '.'],
  gigive: (t, e) => ['', t.who(e.p, e.name) + gives(t, e)],
  gilost: (_t, e) => [
    '',
    e.c.startsWith('s')
      ? 'Everyone has a pig already, this one runs off.'
      : "There's nobody left for " + card(e.c) + '.',
  ],
  gistop: (t, e) => ['', t.who(e.p, e.name) + t.vb(e.p, ' are full, ', ' is full, ') + pts(e.pts) + '.'],
  giall: (t, e) => [
    'big',
    'Seven at one blow! ' +
      t.who(e.p, e.name) +
      (e.end
        ? t.vb(e.p, ' end', ' ends') + ' the round.'
        : t.vb(e.p, ' pocket ', ' pockets ') + GI_ALL_PTS + ' points on top.'),
  ],
  gimix: () => ['', 'The used cards get shuffled.'],
  gidry: () => ['', 'No cards left. Everyone is full.'],
  giscore: (t, e) => [
    '',
    Object.entries(e.pts ?? {})
      .map(([id, n]) => `${t.nm(id)} ${num(n)}`)
      .join(', ') + ' points this round.',
  ],
  giend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.gier} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.gier}! `
      : `Several people are tied for last, so there's no ${LOSER_NAME.gier} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'The top spot is tied, the crown stays where it is.'),
  ],
};

export const GI_REJECT: Readonly<Record<GiReject, Tpl>> = {
  'gi.empty': "You can't quit without a card. Take one first.",
  'gi.onlyPig': "Take a card first, a pig alone won't fill you up.",
  'gi.full': "You're already full. Back in next round.",
  'gi.toast': "You're toast. Back in next round.",
  'gi.serving': 'The extra helping comes first.',
  'gi.pickFirst': 'First pick who gets the card.',
  'gi.noPick': "There's nothing to hand out right now.",
  'gi.notIn': (f: Fill) => (f.me('p') ? "You're already out." : `${f.name('p') ?? 'Someone'} is already out.`),
  'gi.hasPig': (f: Fill) => `${f.name('p') ?? 'Someone'} already has a pig.`,
  'gi.selfPig': 'You already have one. Give it to someone else.',
  'gi.stale': 'That already happened.',
};
