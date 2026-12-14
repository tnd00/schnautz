/*
 * Englisch am Tisch, gemischter Tisch: Der Gast kennt einen Pasch-Spruch der KI erst, wenn taunts/pasch.json
 * nachgeladen ist. Kommt die Datei nach den Spruchtöpfen an, muss onChatTexts trotzdem melden, sonst bleibt der
 * Text des Gastgebers stehen, bis der nächste Logeintrag neu zeichnet (Befund des Beraters, 2.26.2). Scheitert nur
 * pasch.json, kommt die Meldung für die Töpfe trotzdem, und der nächste Aufruf versucht pasch.json erneut.
 */
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { chatText, onChatTexts } from '../../src/content/chat-text';

const mock = vi.hoisted(() => ({ fail: false }));

// Pasch-Sprüche kommen absichtlich später als die Spruchtöpfe an, auf Wunsch gar nicht
vi.mock('../../src/content/taunts/pasch.json', async (orig) => {
  await new Promise((r) => setTimeout(r, 100));
  if (mock.fail) throw new Error('pasch.json nicht erreichbar');
  return orig();
});

const json = (f: string) =>
  JSON.parse(readFileSync(new URL(`../../src/content/taunts/${f}`, import.meta.url), 'utf8')) as {
    bot: Record<string, string[]>;
  };

/** Wartet, bis onChatTexts für e den erwarteten Text meldet, und gibt den zuletzt gemeldeten zurück */
async function readyText(e: { text: string; line: string }, want: string): Promise<string | undefined> {
  const seen: string[] = [];
  const done = new Promise<void>((res) =>
    onChatTexts(() => {
      seen.push(chatText(e));
      if (seen.at(-1) === want) res();
    }),
  );
  expect(chatText(e)).toBe(e.text);
  await Promise.race([done, new Promise((r) => setTimeout(r, 3000))]);
  return seen.at(-1);
}

// Reihenfolge zählt: erst scheitert pasch.json (zweimal), danach lädt der nächste Aufruf es nach
it('meldet die Töpfe, auch wenn nur pasch.json scheitert', async () => {
  mock.fail = true;
  const want = json('shithead.json').bot.mockPickup[0];
  expect(await readyText({ text: 'Text des Gastgebers', line: 'mockPickup.0' }, want)).toBe(want);
});

it('stößt nach einem Fehler nicht gleich wieder an (das Neuzeichnen liest chatText sofort neu)', async () => {
  const e = { text: 'Text des Gastgebers', line: 'paPasch.0' };
  let calls = 0;
  onChatTexts(() => {
    calls++;
    chatText(e);
  });
  expect(chatText(e)).toBe(e.text);
  await new Promise((r) => setTimeout(r, 600));
  expect(calls).toBe(1);
});

it('meldet nachgeladene Pasch-Sprüche, damit der Verlauf sie in der eigenen Sprache zeigt', async () => {
  mock.fail = false;
  const want = json('pasch.json').bot.paPasch[0];
  expect(await readyText({ text: 'Text des Gastgebers', line: 'paPasch.0' }, want)).toBe(want);
});
