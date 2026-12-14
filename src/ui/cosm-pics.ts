/*
 * Bildadressen der Kosmetik (2.23): Wurfdinge, Emotes und Avatare. Nachgeladen über pics.ts, damit die Adressen und
 * Zuordnungen nicht im Einstiegsstück stehen. Bis das Stück da ist, zeigt die Oberfläche Zeichen und Initialen.
 */
import type { TossItem } from '../game/types';

export { emoteFlyPic, emoteStill, preloadEmotes } from './emote-pic';
export { avatarPic, botPic } from './avatar-pic';
// W75: Hinweis im leeren Reiter, fährt mit diesem Stück, damit der Text nicht im Einstieg steht
export { COSM_EMPTY } from '../content/texts/cosm-empty';

const WURF = import.meta.glob<string>('../assets/cosmetics/wurf/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Bild eines Wurfdings, sonst undefined (dann das Zeichen) */
export const wurfPic = (item: TossItem): string | undefined => WURF[`../assets/cosmetics/wurf/${item}.webp`];
