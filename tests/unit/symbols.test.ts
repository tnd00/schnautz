/*
 * Symbole statt Emojis (src/ui/symbols.ts): Bis das Stück da ist, bleibt das Emoji stehen und der Zugriff stößt das
 * Laden an. Danach wird jedes Emoji der Zuordnung ein schmückendes Bild (alt leer, aria-hidden), auch mit FE0F.
 */
import { describe, expect, it } from 'vitest';
import { loadSymbols, sym, symText } from '../../src/ui/symbols';
import { SYMBOLS } from '../../src/ui/symbols-map';
import { SOUND_META } from '../../src/ui/soundboard';

describe('Symbole', () => {
  it('vorher Emoji, danach Bild für jedes Emoji der Zuordnung', async () => {
    expect(sym('📯')).toBe('📯');
    await loadSymbols();
    for (const e of Object.keys(SYMBOLS)) {
      const html = sym(e);
      expect(html, e).toMatch(/^<img class="sym" src="[^"]+" alt="" aria-hidden="true" draggable="false">$/);
    }
    expect(sym('⚔️')).toBe(sym('⚔'));
    expect(sym('🛡️')).toContain('<img');
    // Unbekanntes bleibt, wie es ist, auch Namen aus dem Prototyp
    expect(sym('♠')).toBe('♠');
    expect(sym('constructor')).toBe('constructor');
    expect(sym('__proto__')).toBe('__proto__');
  });

  it('jeder Knopf des Soundboards hat ein Bild, alle 27 Bilder sind zugeordnet (dazu Emote-Reiter und Lobby-Hand)', async () => {
    await loadSymbols();
    for (const [s, m] of Object.entries(SOUND_META)) expect(sym(m.icon), s).toContain('<img');
    expect(Object.keys(SYMBOLS)).toHaveLength(27);
    for (const e of ['😀', '🔊', '🔇', '🙋']) expect(sym(e), e).toContain('<img class="sym"');
  });

  it('Kurzspruch: das Emoji im Text wird Bild, der Text bleibt', async () => {
    await loadSymbols();
    const html = symText('Schneller bitte 😴');
    expect(html.startsWith('Schneller bitte <img class="sym"')).toBe(true);
    expect(html).not.toContain('😴');
  });
});
