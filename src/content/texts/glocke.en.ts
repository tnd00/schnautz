/* English twin of glocke.ts */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import type { GlLog } from '../../game/glocke-typen';
import { listJoin } from './list';
import { num, type LogTexts, type P } from './log';
import type { Fill, GlReject, Tpl } from './reject';

export const GL_NAME: Readonly<Record<string, readonly [string, string, string]>> = {
  a: ['one', 'pizza', 'pizzas'],
  b: ['one', 'parcel', 'parcels'],
  c: ['one', 'cat', 'cats'],
  d: ['one', 'boot', 'boots'],
};
const WORT = ['no', 'one', 'two', 'three', 'four', 'five'];

export function glCardName(c: string): string {
  const [ein, eins, viele] = GL_NAME[c[0]] ?? ['one', 'card', 'cards'];
  const n = num(c[1]);
  return n === 1 ? `${ein} ${eins}` : `${WORT[n] ?? n} ${viele}`;
}
export function glAt(motiv: string, n: number): string {
  const [ein, eins, viele] = GL_NAME[motiv] ?? ['one', 'card', 'cards'];
  return n === 1 ? `${ein} ${eins}` : `${WORT[n] ?? num(n)} ${viele}`;
}
export const glSecs = (ms: number): string => (num(ms) / 1000).toFixed(2) + ' s';
const cards = (n: number): string => (num(n) === 1 ? 'one card' : num(n) + ' cards');
const namen = (t: P, ps: string[]): string =>
  listJoin([...ps].sort((a, b) => Number(t.self(b)) - Number(t.self(a))).map((x) => t.who(x)));

export const GL_LOG: LogTexts<GlLog['k']> = {
  glcard: () => null,
  glwin: (t, e) => [
    'big',
    t.who(e.p, e.name) +
      t.vb(e.p, ' ring', ' rings') +
      ` after ${glSecs(e.ms)} and ` +
      t.vb(e.p, 'take ', 'takes ') +
      cards(e.cnt) +
      (e.pot ? ', the middle included.' : '.'),
  ],
  gltie: (t, e) => [
    'big',
    namen(t, e.ps) + ' ring at the same time. There are ' + cards(e.cnt) + ' in the middle now.',
  ],
  glfalse: (t, e) => [
    '',
    t.who(e.p, e.name) +
      t.vb(e.p, ' ring at the wrong time', ' rings at the wrong time') +
      (e.cnt !== undefined
        ? '. ' + t.nm(e.who[0]) + t.vb(e.who[0], ' get ', ' gets ') + 'the whole pile.'
        : e.who.length
          ? t.vb(e.p, ' and pay ', ' and pays ') + cards(e.who.length) + '.'
          : '.'),
  ],
  glout: (t, e) => [
    '',
    t.who(e.p, e.name) + t.vb(e.p, ' have', ' has') + ' no cards left and ' + t.vb(e.p, 'are', 'is') + ' out.',
  ],
  glre: () => ['', 'Nobody has face-down cards left. Everyone turns their pile over.'],
  gllast: () => ['', 'This is the last pile.'],
  glstop: (_t, e) => ['', `${num(e.cnt)} flipped cards are enough. Time to count.`],
  glend: (t, e) => [
    'big',
    (e.p
      ? `${LOSER_MARK.glocke} ${t.who(e.p, e.name)}${t.vb(e.p, ' are the ', ' is the ')}${LOSER_NAME.glocke}! `
      : `Several people are tied for last, so there's no ${LOSER_NAME.glocke} this time. `) +
      (e.w
        ? '👑 ' +
          t.who(e.w) +
          (e.again
            ? t.vb(e.w, ' defend the crown.', ' defends the crown.')
            : t.vb(e.w, ' take the crown.', ' takes the crown.'))
        : 'Several people are tied for first, so the crown stays where it is.'),
  ],
};

export const GL_REJECT: Readonly<Record<GlReject, Tpl>> = {
  'gl.out': 'You have no cards left. Back in the next game.',
  'gl.stale': 'That race was already over.',
  'gl.wait': 'Hold on, a card is still on its way.',
  'gl.late': (f: Fill) => {
    const p = f.name('p');
    const n = f.num('n');
    return p ? `${p} was ${n ? `${glSecs(n)} ` : ''}faster. Too late!` : 'Too late! The pile is already gone.';
  },
  'gl.none': 'Too early! Nothing is face up yet.',
  'gl.again': 'You already rang here.',
};
