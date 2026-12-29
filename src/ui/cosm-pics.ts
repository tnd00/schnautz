/*
 * Bildadressen der Kosmetik (2.23): Wurfdinge, Emotes und Avatare. Nachgeladen über pics.ts, damit die Adressen und
 * Zuordnungen nicht im Einstiegsstück stehen. Bis das Stück da ist, zeigt die Oberfläche Zeichen und Initialen.
 */
import type { TossApp, TossItem } from '../game/types';
// Farben der Kurzsprüche mit Seltenheit: dieses Stück lädt am Tisch mit dem ersten Zeichnen, auch ohne jede Kosmetik
import '../styles/table/phrase.css';

export { emoteFlyPic, emoteStill, preloadEmotes } from './emote-pic';
export { avatarPic, botPic } from './avatar-pic';
// W75: Hinweis im leeren Reiter, fährt mit diesem Stück, damit der Text nicht im Einstieg steht
export { COSM_EMPTY } from '../content/texts/cosm-empty';
// AW3 Runde 3: Texte und Trefferfarben der Würfe nur aus der App, die Webseite braucht sie erst, wenn einer kommt
export { TOSS_APP_TEXT } from '../content/texts/toss-app';
export const HIT_APP: Readonly<Record<TossApp, readonly string[]>> = {
  melone: ['#e8433a', '#ff7a8a', '#2fa84f'],
  sternschnuppe: ['#ffd27a', '#fff1c4', '#8f6bff'],
  kuerbis: ['#f67b20', '#ffb347', '#f6d36b'],
  bombe: ['#ff7a28', '#ffbe5a', '#4a4a55'],
  eselsmuetze: ['#9a9aa8', '#ffb3c7'],
  becher: ['#9a4a22', '#ffffff', '#f3d9b0'],
  wolle: ['#1c9a98', '#4cc4bd', '#0f6f70'],
  koffer: ['#e96258', '#419988', '#faede2'],
};

const WURF = import.meta.glob<string>('../assets/cosmetics/wurf/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Bild eines Wurfdings, sonst undefined (dann das Zeichen) */
export const wurfPic = (item: TossItem): string | undefined => WURF[`../assets/cosmetics/wurf/${item}.webp`];
