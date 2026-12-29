/*
 * Nachgeladenes Stück zu ./symbols.ts: welches Emoji welches Bild wird (Quellen in src/assets/symbole/QUELLEN.md).
 * Bilder 144 px mit je 3 bis 6 kB: Vite bettet die unter 4 kB hier ein, die größeren bleiben eigene Dateien, die
 * ./symbols.ts nach der Zuordnung im Leerlauf vorlädt.
 * Schlüssel ohne den Variantenwähler FE0F.
 */
const URLS = import.meta.glob<string>('../assets/symbole/*.webp', { eager: true, query: '?url', import: 'default' });

const NAMES: Readonly<Record<string, string>> = {
  // Soundboard
  '📯': 'troete',
  '🥁': 'wirbel',
  '😮': 'uuuh',
  '👏': 'klatschen',
  '😢': 'wahwah',
  '🦗': 'grillen',
  '🎉': 'knaller',
  '🐮': 'kuhglocke',
  '💨': 'furzkissen',
  '🎺': 'trompete',
  '👎': 'buh',
  '😇': 'chor',
  '🔔': 'gong',
  // Große Meldungen am Tisch
  '⚔': 'revanche',
  '💤': 'schlaf',
  '✊': 'klopfen',
  '📣': 'megafon',
  '💥': 'knall',
  '🎯': 'treffer',
  '🛡': 'schild',
  '🥇': 'gold',
  '✅': 'fertig',
  '🏁': 'flagge',
  // Kurzspruch „Schneller bitte“
  '😴': 'muede',
  // Emote-Menü: Reiter Reaktionen und Klänge, Klänge stumm (render/emotes.ts)
  '😀': 'grinsen',
  '🔊': 'laut',
  '🔇': 'stumm',
  // Stimmen in der Lobby (render/lobby.ts)
  '🙋': 'melden',
  // Spielzeichen (start.ts, render/lobby.ts, render/gamesettings-sheet.ts)
  '🥤': 'schocken',
  '🎴': 'romme',
  '🐱': 'maumau',
  '🏃': 'klingelstreich',
  '👾': 'gier',
  '🥾': 'raus',
};

export const SYMBOLS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(NAMES).flatMap(([e, n]) => {
    const url = URLS[`../assets/symbole/${n}.webp`];
    return url ? [[e, url]] : [];
  }),
);
