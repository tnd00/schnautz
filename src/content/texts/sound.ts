/* Bogen „Ton“ (src/ui/render/sound.ts). Nur dort importieren, sonst landet er im Einstiegsstück. */

export const SOUND_TEXT = {
  title: 'Ton',
  lead: 'Gilt nur auf diesem Gerät.',
  sound: 'Ton',
  soundSub: 'Alle Klänge am Tisch',
  volume: 'Lautstärke',
  volumeText: (pct: number) => `${pct} Prozent`,
  turnTone: 'Ton bei deinem Zug',
  turnToneSub: 'Klingelt, wenn du dran bist. „Wenn weg“ heißt, du schaust gerade woanders hin',
  turnToneOpts: [
    ['always', 'Immer'],
    ['away', 'Wenn weg'],
    ['off', 'Nie'],
  ],
  sb: 'Soundboard der anderen hören',
  sbSub: 'Aus, wenn dir Hupe und Posaune reichen',
  music: 'Lobby-Musik',
  musicTable: 'Tischmusik',
  volOf: (what: string) => `Lautstärke ${what}`,
} as const;
