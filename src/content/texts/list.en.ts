/* English twin of list.ts: names in a list with "and" before the last one. */

/** "A, B and C" */
export const listJoin = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

/** “Ace, 2, 3 or 10” */
export const listOr = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}`;

/** "2nd" */
export const ordinal = (n: number): string => {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
};
