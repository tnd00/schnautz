/* English twin of raus.ts */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { RaLog } from '../../game/raus-typen';
import { num, type LogTexts } from './log';
import type { RaReject, Tpl } from './reject';

const felder = (n: number): string => (n === 1 ? '1 space' : n + ' spaces');

export const RA_LOG: LogTexts<RaLog['k']> = {
  raopen: (t, e) => [
    'round',
    Object.entries(e.w ?? {})
      .map(([id, x]) => `${t.nm(id)} ${num(x)}`)
      .join(', ') +
      ' · ' +
      (e.first ? t.nm(e.first) + t.vb(e.first, ' start', ' starts') : 'Tied, roll again'),
  ],
  raroll: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' roll a ', ' rolls a ') +
      num(e.x) +
      (e.no ? (e.left ? '. No move, roll again.' : '. No move.') : '.'),
  ],
  rashake: () => null,
  ramove: (t, e) => {
    const wer = t.who(e.p, e.name);
    if (e.to)
      return [
        'big',
        wer +
          t.vb(e.p, ' kick ', ' kicks ') +
          t.whom(e.to) +
          ' out' +
          (e.rache ? '. Revenge!' : num(e.rest) <= 6 ? ', so close to home!' : '.'),
      ];
    if (num(e.v) < 0) return ['', wer + t.vb(e.p, ' send', ' sends') + ' a new piece out.'];
    if (e.home) return ['', wer + t.vb(e.p, ' bring', ' brings') + ' a piece home, that makes ' + num(e.home) + '.'];
    return ['', wer + t.vb(e.p, ' move ', ' moves ') + felder(num(e.z) - num(e.v)) + '.'];
  },
  rastop: (_t, e) => ['', num(e.r) + " rounds are enough. Now it's pieces home first, then spaces moved."],
  raend: (t, e) => [
    'big',
    (e.p
      ? '👑 ' +
        t.who(e.p, e.name) +
        (e.again
          ? t.vb(e.p, ' defend the crown.', ' defends the crown.')
          : t.vb(e.p, ' take the crown.', ' takes the crown.'))
      : 'The top spot is tied, the crown stays where it is.') +
      (e.last
        ? ` ${LOSER_MARK.raus} ${t.who(e.last)}${t.vb(e.last, ' are the ', ' is the ')}${LOSER_NAME.raus}.`
        : ` Several people are tied for last, so there's no ${LOSER_NAME.raus} this time.`),
  ],
};

export const RA_REJECT: Readonly<Record<RaReject, Tpl>> = {
  'ra.open': 'First you all roll to see who starts.',
  'ra.roll': 'Roll first, then move.',
  'ra.pick': 'You already rolled. Move a piece.',
  'ra.six': 'This one only gets out with a six.',
  'ra.gate': 'One of yours is still on your gate.',
  'ra.enter': 'Six! A new piece has to come out first.',
  'ra.clear': 'Clear your gate first.',
  'ra.own': 'One of yours is already there.',
  'ra.far': 'Too far. You need the exact number to get home.',
  'ra.jump': 'No pushing past at home.',
  'ra.zwang': (f) => `You have to kick someone out, and ${f.name('p') ?? 'someone'} is in the way.`,
  'ra.fig': 'There is no such piece.',
  'ra.stale': 'That already happened.',
};
