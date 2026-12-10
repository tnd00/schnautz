/*
 * Avatare aus der App (W58, Runde 8 in ~/Developer/schnautz-kosmetik, Zuordnung in avatar/neu/zuordnung.md): Die
 * Kennung bleibt das Zeichen samt Variantenzeichen (🌶️ nicht normalisieren), nur das Bild wechselt. Immer das Standbild,
 * ohne Rand im Bild, Kreis oder keiner kommt aus dem CSS. Die Webseite wählt keinen Avatar selbst.
 */
import type { View } from '../game/types';

const PIC = import.meta.glob<string>('../assets/cosmetics/avatar/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const FILE: Readonly<Record<string, string>> = {
  '😎': 'cool',
  '🤠': 'cowboy',
  '🥳': 'party',
  '🤡': 'clown',
  '👽': 'alien',
  '🤖': 'roboter',
  '🦊': 'fuchs',
  '🐸': 'frosch',
  '🐙': 'krake',
  '🐼': 'panda',
  '🐯': 'tiger',
  '🍕': 'pizza',
  '🦄': 'einhorn',
  '🌶️': 'chili',
  '🎲': 'wuerfel',
  '🃏': 'joker',
  '👑': 'krone',
  '💩': 'kacke',
};

/** Bildadresse eines Avatars (Zeichen ohne Präfix), sonst undefined */
export const avatarPic = (name: string | undefined): string | undefined =>
  name && Object.hasOwn(FILE, name) ? PIC[`../assets/cosmetics/avatar/${FILE[name]}.webp`] : undefined;

/** Avatar eines Platzes als <img>, leer ohne (Web, KI, unsichtbar). `cls` setzt die Größe je Ort */
export function avatarImg(v: View | null | undefined, pid: string, cls: string): string {
  const src = avatarPic(v?.players.find((p) => p.id === pid)?.cosm?.avatar);
  return src ? `<img class="${cls}" src="${src}" alt="" draggable="false">` : '';
}
