import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ink } from '../../src/ui/ink';
import { tagHTML } from '../../src/ui/table/seat';
import { CB_TABLE } from '../../src/content/texts/table-cb';
import { CB_TABLE as CB_TABLE_EN } from '../../src/content/texts/table-cb.en';
import { SZ_TABLE } from '../../src/content/texts/table-sz';
import { SZ_TABLE as SZ_TABLE_EN } from '../../src/content/texts/table-sz.en';
import { SZ_KINO } from '../../src/content/texts/table-sz-kino';
import { SZ_KINO as SZ_KINO_EN } from '../../src/content/texts/table-sz-kino.en';
import { SZ_SHEET } from '../../src/content/texts/status-schnautz';
import { SZ_SHEET as SZ_SHEET_EN } from '../../src/content/texts/status-schnautz.en';
import { CB_UI } from '../../src/content/texts/status-cb';
import { CB_UI as CB_UI_EN } from '../../src/content/texts/status-cb.en';

/** Namen aus dem Typ Ink in src/ui/ink.ts */
const NAMES = [...readFileSync('src/ui/ink.ts', 'utf8').matchAll(/\|\s*'([a-z]+)'/g)].map((m) => m[1]);
const PICTO = /\p{Extended_Pictographic}/u;

describe('Zustandszeichen in Tinte (2.26.2)', () => {
  it('jedes Zeichen hat sein Bild und seine Maske, kein Bild bleibt übrig', () => {
    expect(NAMES.length).toBeGreaterThanOrEqual(16);
    const files = readdirSync('src/assets/ink').map((f) => f.replace(/\.svg$/, ''));
    expect(files.sort()).toEqual([...NAMES].sort());
    const css = readFileSync('src/styles/shithead-flow.css', 'utf8');
    for (const n of NAMES) expect(css, n).toContain(`.i-${n} {\n  mask-image: url('../assets/ink/${n}.svg');`);
  });

  it('stumm, wo der Text daneben es sagt, sonst ein Bild mit Namen für den Vorleser', () => {
    expect(ink('heap')).toBe('<i class="ink i-heap" aria-hidden="true"></i>');
    expect(ink('cap', 'Durak')).toBe('<i class="ink i-cap" role="img" aria-label="Durak"></i>');
    // Ein Etikett nennt den Zustand im Text, sein Zeichen bleibt stumm
    const tag = tagHTML({ text: 'Shithead', kind: 'loser', cls: 'outt', sign: 'heap' });
    expect(tag).toContain(`${ink('heap')}Shithead`);
    expect(tagHTML({ text: '27', kind: 'plain', sign: ['knock', 'broken'] })).toContain(
      `${ink('knock')}${ink('broken')}27`,
    );
  });

  it('Texte neben einem Zeichen tragen kein Emoji mehr, auch im englischen Zwilling', () => {
    const texts = [
      CB_TABLE.tag.king,
      CB_TABLE.tag.call,
      CB_TABLE_EN.tag.king,
      CB_TABLE_EN.tag.call,
      ...[SZ_TABLE, SZ_TABLE_EN].flatMap((t) => [
        t.plaque.best.text,
        t.plaque.swim.text,
        t.plaque.out.text,
        t.plaque.life(2).text,
        t.tag.knock(2),
        t.me.knock(1),
      ]),
      SZ_KINO.knocked,
      SZ_KINO_EN.knocked,
      ...[SZ_SHEET, SZ_SHEET_EN].flatMap((t) => [t.tie, t.lastDownNote('Tom', 1, false, 7)]),
      CB_UI.capCalled(2),
      CB_UI_EN.capCalled(2),
    ];
    for (const t of texts) expect(t, t).not.toMatch(PICTO);
  });
});
