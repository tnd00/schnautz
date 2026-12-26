/* English twin of show.ts */
import type { ShowReject, Tpl } from './reject';

export const SHOW_REJECT: Readonly<Record<ShowReject, Tpl>> = {
  'show.game': 'In the show, the wheel picks the game.',
  'show.few': "The show needs at least two people, the AI doesn't count.",
  'show.spun': 'You can only spin again once per show.',
  'show.early': 'Finish at least one game before the finale.',
  'show.private': 'The show only works at a private table without coins.',
};
