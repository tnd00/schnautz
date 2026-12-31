/*
 * Liste von Namen mit „und“ vor dem letzten (listJoin, über src/ui/dom.ts). Eigenes Modul, weil dom.ts in einem
 * geteilten Stück liegt und ein größerer Textkatalog dort den Einstieg wachsen ließe. Englischer Zwilling: list.en.ts.
 */

/** "A, B und C" */
export const listJoin = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} und ${a[a.length - 1]}`;

/** „Ass, 2, 3 oder 10“ */
export const listOr = (a: string[]): string =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} oder ${a[a.length - 1]}`;

/** „2.“, gebraucht nur vom englischen Zwilling („2nd“) */
export const ordinal = (n: number): string => `${n}.`;
