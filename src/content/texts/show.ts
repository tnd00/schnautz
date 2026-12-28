/* Texte der Spielshow, laden mit src/net/show.ts nach. Alles andere an ihr zeigt die App selbst. */
import type { ShowReject, Tpl } from './reject';

export const SHOW_REJECT: Readonly<Record<ShowReject, Tpl>> = {
  'show.game': 'In der Show wählt das Glücksrad das Spiel.',
  'show.few': 'Für die Show fehlt noch jemand am Tisch, eine KI reicht.',
  'show.spun': 'Neu drehen geht nur einmal je Show.',
  'show.early': 'Fürs Finale müsst ihr erst ein Spiel zu Ende spielen.',
  'show.private': 'Die Show gibt es nur am privaten Tisch und ohne Coins.',
  'show.least': 'Zwei Spiele müssen aufs Rad.',
  'show.length': 'Dafür habt ihr schon zu viele Spiele gespielt.',
};
