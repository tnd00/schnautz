/**
 * Kurzsprüche in Seltenheitsfarbe am Tisch: Zuordnung Kennung zu Stufe, Attribut im Verlauf (de und en, unabhängig vom
 * CSS-Stück) und Kontrast der Farben in allen drei Designs (table/tokens-phrase.css).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import CATALOG from '../../src/content/cosmetics.json' with { type: 'json' };
import { PHRASE_FREE, phraseTier, type Rarity } from '../../src/game/cosmetics';
import { logText, persp } from '../../src/content/texts/log';
import { logText as logTextEn, persp as perspEn } from '../../src/content/texts/log.en';
import type { LogEntry } from '../../src/game/types';

const items = CATALOG.phrase.items as { id: string; r: Rarity }[];

describe('phraseTier', () => {
  it('die freien der Webseite bleiben neutral, auch wenn der Katalog sie gewöhnlich führt', () => {
    for (const n of PHRASE_FREE) expect(phraseTier(n), n).toBeUndefined();
    for (const id of CATALOG.phrase.standard) expect(PHRASE_FREE, id).toContain(id.slice('phrase.'.length));
  });

  it('jedes andere Item trägt seine Stufe aus dem Katalog, auch gewöhnlich', () => {
    const colored = items.filter((x) => !PHRASE_FREE.includes(x.id.slice(7)));
    for (const x of colored) expect(phraseTier(x.id.slice(7)), x.id).toBe(x.r);
    const count = (r: Rarity) => colored.filter((x) => x.r === r).length;
    expect([count('gewoehnlich'), count('selten'), count('episch'), count('legendaer')]).toEqual([10, 8, 4, 2]);
  });

  it('Unbekanntes und Chat ohne Kurzspruch sind neutral', () => {
    for (const ph of [undefined, '', 'gibtsnicht', '__proto__', 'constructor', 'Krone', 'phrase.krone', 'krone '])
      expect(phraseTier(ph), String(ph)).toBeUndefined();
  });
});

describe('Verlauf: die Stufe steht als Attribut in der Zeile', () => {
  const chat = (ph: string | undefined, text: string): LogEntry => ({ n: 1, k: 'chat', p: 'b', text, ph });
  const fmt = {
    me: 'a',
    game: 'shithead' as const,
    name: () => 'Lena',
    wrap: (s: string) => `<b>${s}</b>`,
    esc: (s: unknown) => String(s).replace(/</g, '&lt;'),
    card: String,
  };
  const lines = (e: LogEntry) => [logText(persp(fmt), e)?.[1], logTextEn(perspEn(fmt), e)?.[1]];

  it('Kurzspruch mit Stufe in beiden Sprachen', () => {
    for (const l of lines(chat('krone', 'x'))) expect(l).toMatch(/<span class="ph" data-r="legendaer">[^<]+<\/span>$/);
    for (const l of lines(chat('oha', 'x'))) expect(l).toContain('data-r="gewoehnlich"');
  });

  it('farbige Phrase mit eingeschleustem Text vom Gastgeber bleibt maskiert in der Pille', () => {
    // Gast, Phrasentexte noch nicht geladen: chatText fällt auf den Text des Gastgebers zurück
    for (const l of lines(chat('krone', '<img src=x onerror=alert(1)>'))) {
      expect(l).toContain('data-r="legendaer"');
      expect(l).not.toMatch(/<img/);
      // Ohne geladene Phrasentexte steht der maskierte Text da, mit ihnen der Text des Bündels. Beides ohne Tag
      expect(l).toMatch(/&lt;img|data-r="legendaer">[^<]+<\/span>$/);
    }
  });

  it('freier Spruch und Freitext ohne Hülle, Freitext bleibt maskiert', () => {
    for (const l of lines(chat('hallo', 'Hallo'))) expect(l).not.toContain('class="ph"');
    for (const l of lines(chat(undefined, '<i>x</i>'))) expect(l).toBe('<b>Lena</b>&lt;i>x&lt;/i>');
  });
});

describe('Kontrast der Farben (tokens-phrase.css)', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../../src/styles/table/tokens-phrase.css'), 'utf8');
  const lum = (hex: string): number => {
    const v = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
  };
  const ratio = (a: string, b: string): number => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };
  const full = (h: string) => (h.length === 4 ? '#' + [...h.slice(1)].map((c) => c + c).join('') : h);
  const blocks = [...css.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);

  it('drei Designs, jede Stufe mit Text ab 4,5 zu 1 auf jedem Farbstopp und dem Zipfel', () => {
    expect(blocks).toHaveLength(3);
    const bad: string[] = [];
    for (const b of blocks)
      for (const t of ['g', 's', 'e', 'l']) {
        const get = (k: string) => new RegExp(`--tb-phrase-${t}-${k}:([^;]+);`).exec(b)?.[1] ?? '';
        const text = full(get('text').trim());
        const stops = [...get('bg').matchAll(/#[0-9a-f]{3,6}\b/gi), ...get('tail').matchAll(/#[0-9a-f]{6}\b/gi)];
        expect(stops.length, t).toBeGreaterThanOrEqual(3);
        for (const [h] of stops)
          if (ratio(full(h), text) < 4.5) bad.push(`${t} ${h} ${ratio(full(h), text).toFixed(2)}`);
      }
    expect(bad).toEqual([]);
  });
});
