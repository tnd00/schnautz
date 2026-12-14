/*
 * „zu dritt“: wie viele zusammen spielen, so wie man es sagt. Eigenes Modul ohne Importe, damit der Bogen der
 * Spieleinstellungen (eigenes Stück) nicht helpers.ts samt Textkatalog nachzieht. Bleibt deutsch, denn außer der
 * eingefrorenen Lobby nutzen es nur deutsche Texte.
 */
const ZU = ['', 'allein', 'zu zweit', 'zu dritt', 'zu viert', 'zu fünft', 'zu sechst', 'zu siebt', 'zu acht'];
export const zuWord = (n: number): string => ZU[n] ?? `zu ${n}`;
