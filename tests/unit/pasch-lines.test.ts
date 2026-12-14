/*
 * Englisch am Tisch, gemischter Tisch: Der Gast kennt einen Pasch-Spruch der KI erst, wenn taunts/pasch.json
 * nachgeladen ist. Kommt die Datei nach den Spruchtöpfen an, muss onChatTexts trotzdem melden, sonst bleibt der
 * Text des Gastgebers stehen, bis der nächste Logeintrag neu zeichnet (Befund des Beraters, 2.26.2).
 */
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { chatText, onChatTexts } from '../../src/content/chat-text';

// Pasch-Sprüche kommen absichtlich später als die Spruchtöpfe an
vi.mock('../../src/content/taunts/pasch.json', async (orig) => {
  await new Promise((r) => setTimeout(r, 100));
  return orig();
});

const pasch = JSON.parse(readFileSync(new URL('../../src/content/taunts/pasch.json', import.meta.url), 'utf8')) as {
  bot: Record<string, string[]>;
};

it('meldet nachgeladene Pasch-Sprüche, damit der Verlauf sie in der eigenen Sprache zeigt', async () => {
  const want = pasch.bot.paPasch[0];
  const e = { text: 'Text des Gastgebers', line: 'paPasch.0' };
  const seen: string[] = [];
  const done = new Promise<void>((res) =>
    onChatTexts(() => {
      seen.push(chatText(e));
      if (seen.at(-1) === want) res();
    }),
  );
  expect(chatText(e)).toBe(e.text);
  await Promise.race([done, new Promise((r) => setTimeout(r, 3000))]);
  expect(seen.at(-1)).toBe(want);
});
