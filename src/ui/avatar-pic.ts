/*
 * Avatare aus der App (W58 und W73, ~/Developer/schnautz-kosmetik, Zuordnung in lieferung/avatare/LIEFERUNG.md): Die
 * Kennung bleibt das Zeichen samt Variantenzeichen (🌶️ und 🏴‍☠️ nicht normalisieren), nur das Bild wechselt. Seit W73
 * stehen schlichte Figuren mit Namen als Kennung (avatar.mann) vorn als Standard. Immer das Standbild,
 * ohne Rand im Bild, Kreis oder keiner kommt aus dem CSS. Die Webseite wählt keinen Avatar selbst. Nachgeladen über
 * cosm-pics.ts, das <img> baut avatarImg in pics.ts.
 */
const PIC = import.meta.glob<string>('../assets/cosmetics/avatar/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const FILE: Readonly<Record<string, string>> = {
  // W73: schlichte Figuren, Standard und immer frei, Kennung gleich Dateiname
  mann: 'mann',
  frau: 'frau',
  junge: 'junge',
  oma: 'oma',
  bart: 'bart',
  locken: 'locken',
  kind: 'kind',
  teen: 'teen',
  vitiligo: 'vitiligo',
  dutt: 'dutt',
  rotschopf: 'rotschopf',
  zoepfe: 'zoepfe',
  polo: 'polo',
  strahlen: 'strahlen',
  hijab: 'hijab',
  opa: 'opa',
  maedchen: 'maedchen',
  turban: 'turban',
  hoergeraet: 'hoergeraet',
  pink: 'pink',
  // Emoji-Figuren mit Seltenheit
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
  '🐶': 'hund',
  '🦖': 'dino',
  '🧙': 'zauberin',
  '🏴‍☠️': 'pirat',
  '🧛': 'vampir',
  '🥷': 'ninja',
  '🚀': 'astronautin',
  '🔥': 'feuer',
  '🐉': 'drache',
  '🌟': 'star',
  // Welle 1 Wirtschaft (14.12.2026): Wortkennung wie die Figuren, episch
  thron: 'thron',
  // AW3 (14.12.2026): vier mit Verbinder U+200D, Bytes wie in Migration 20261214340000
  '🧑‍🍳': 'koechin',
  '🧑‍🎤': 'rockerin',
  '🧑‍🌾': 'gaertner',
  '🐻': 'baer',
  '🏄': 'surferin',
  '🧑‍🔬': 'forscher',
  '🦁': 'loewe',
  // Meister Durak und Laden (27.12.2026), Wortkennung, episch
  narr: 'narr',
  naerrin: 'naerrin',
};

/** Bildadresse eines Avatars (Zeichen ohne Präfix), sonst undefined */
export const avatarPic = (name: string | undefined): string | undefined =>
  name && Object.hasOwn(FILE, name) ? PIC[`../assets/cosmetics/avatar/${FILE[name]}.webp`] : undefined;

/**
 * A4 (Wahl des Users 14.12.2026): eigener Avatar der KI, kein Item, an jedem KI-Platz. Über einen Glob, damit eine
 * fehlende Datei den Bau nicht bricht, dann bleibt es beim KI-Zeichen
 */
const KI = import.meta.glob<string>('../assets/cosmetics/ki.webp', { eager: true, query: '?url', import: 'default' });
export const botPic = (): string | undefined => KI['../assets/cosmetics/ki.webp'];
