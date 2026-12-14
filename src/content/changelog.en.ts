/* English twin of changelog.ts: only the newest release in English, older releases stay German (decision 14.12.2026). */
import { CHANGELOG as DE, type Release } from './changelog';

export type { Release };

export const CHANGELOG: readonly Release[] = [
  {
    v: '2.25.0',
    date: '2026-12-14',
    title: 'Back to private',
    groups: [
      {
        h: 'Open tables',
        items: [
          'An open table goes private again as soon as no strangers are sitting there anymore.',
          'A stranger is only someone who joins from the list of open tables. Whoever comes with a code or invite belongs to your crew, even after a short dropout.',
        ],
      },
      {
        h: 'Cosmetics',
        items: ['With Premium you wear a little crown next to your name at the table and in the results.'],
      },
      {
        h: 'App',
        items: ['When joining, the app shows its own waiting screen, light or dark.'],
      },
    ],
  },
  ...DE.slice(1),
];
