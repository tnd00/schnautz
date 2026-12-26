/*
 * Shock (Schocken): names of the rolls and the words that are still up for choice. Rules, legend and table read them
 * only from here. The title for the person who loses lives in games.en.json (loserName).
 */

/** Names of the rolls. `n` is the number next to two ones or the number of the general */
export const SC_NAME = {
  aus: 'Shock Out',
  nine: 'Niner',
  jule: 'Jule',
  schock: (n: number): string => `Shock ${n}`,
  general: 'General',
  generalOf: (n: number): string => `General of ${['', '', 'twos', 'threes', 'fours', 'fives', 'sixes'][n] ?? n}`,
  doof: 'Silly Shock',
  street: 'Straight',
  plain: 'Anything else',
} as const;

/** “1 lid”, “5 lids” */
export const scCaps = (n: number): string => `${n} ${n === 1 ? 'lid' : 'lids'}`;
