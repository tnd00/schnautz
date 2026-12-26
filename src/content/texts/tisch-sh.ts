// Englischer Zwilling: tisch-sh.en.ts
/*
 * Shithead als Szene (src/native/tisch/shithead.ts): Namen der Zonen für den Vorleser, die es am Web-Tisch so nicht
 * gibt. Reiner Text ohne HTML.
 */
import { TABLE } from './table';

const cards = (n: number): string => `${n} ${n === 1 ? 'Karte' : 'Karten'}`;

export const TISCH_SH = {
  /** Offene und verdeckte Tischkarten eines Platzes */
  tableMe: 'Deine Tischkarten',
  table: (name: string): string => `Tischkarten von ${name}`,
  /** Nachziehstapel */
  deck: (n: number): string => (n ? `Nachziehstapel, ${cards(n)}` : 'Nachziehstapel leer'),
  /** Ablage, `top` ist die oberste Karte */
  pile: (n: number, top: string): string => (n ? `Stapel, oben ${top}, ${cards(n)}` : `Stapel, ${TABLE.empty}`),
  burned: (n: number): string => `Verbrannt, ${cards(n)}`,
  /** W128: Hinweise am eigenen Platz, die Kurzformen zu SH_STATUS, eine Zeile am Handy */
  blind: 'Jetzt blind! Tippe eine verdeckte Karte an.',
  noFit: 'Keine Karte passt. Nimm den Stapel auf.',
  noFitTry: 'Keine passt. Probier dein Glück oder nimm auf.',
  upNow: 'Hand leer. Jetzt sind die offenen Karten dran.',
};
