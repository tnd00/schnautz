/* Englischer Zwilling von sound.ts (Weg A). */

export const SOUND_TEXT = {
  title: 'Sound',
  lead: 'Only applies on this device.',
  sound: 'Sound',
  soundSub: 'All sounds at the table',
  volume: 'Volume',
  volumeText: (pct: number) => `${pct} percent`,
  turnTone: 'Sound on your turn',
  turnToneSub: 'Rings when it is your turn. “When away” means you are looking somewhere else',
  turnToneOpts: [
    ['always', 'Always'],
    ['away', 'When away'],
    ['off', 'Never'],
  ],
  sb: "Hear other people's soundboard",
  sbSub: "Off if you've had it with horns and trombones",
  music: 'Lobby music',
  musicTable: 'Table music',
  volOf: (what: string) => `${what} volume`,
} as const;
