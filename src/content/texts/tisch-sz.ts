// Englischer Zwilling: tisch-sz.en.ts
/*
 * Schnautz als Szene (src/native/tisch/schnautz.ts): Namen der Zonen für den Vorleser, die es am Web-Tisch so nicht
 * gibt. Reiner Text ohne HTML.
 */
export const TISCH_SZ = {
  /** Fremde Hand vor und nach dem Aufdecken */
  closed: (n: number): string => `${n} verdeckte ${n === 1 ? 'Karte' : 'Karten'}`,
  open: (val: string): string => `Offene Hand, Wert ${val}`,
  middle: 'Drei offene Karten in der Mitte',
  /** Mitte, solange der Geber noch wählt */
  spare: 'Zweites Blatt, verdeckt',
  /** W128: Hinweis, solange ich als Geber wähle, kurz für eine Zeile am Handy */
  choose: 'Behalte dein Blatt oder nimm blind das zweite.',
  /** Knopf „Alle drei“ für den Vorleser, mit dem Handwert danach */
  all: (val: string): string => `Alle drei Karten mit der Mitte tauschen, danach Handwert ${val}`,
};
