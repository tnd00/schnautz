/* English twin of show.ts */
import type { ShowReject, Tpl } from './reject';

export const SHOW_REJECT: Readonly<Record<ShowReject, Tpl>> = {
  'show.game': 'In the show, the wheel picks the game.',
  'show.few': 'The show needs someone else at the table, an AI will do.',
  'show.spun': 'You can only spin again once per show.',
  'show.early': 'Finish at least one game before the finale.',
  'show.private': 'The show only works at a private table without coins.',
  'show.least': 'The wheel needs at least two games.',
  'show.length': "You've already played too many games for that.",
};
