import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { annIcon, loadSignPics, sign, SIGN_PIC } from '../../src/ui/sign';
import { SIGN_PICS } from '../../src/ui/sign-pics';
import { tagHTML } from '../../src/ui/table/seat';
import { CB_TABLE } from '../../src/content/texts/table-cb';
import { CB_TABLE as CB_TABLE_EN } from '../../src/content/texts/table-cb.en';

const PICTO = /\p{Extended_Pictographic}/u;

describe('Zustandszeichen wieder bunt (löst „In Tinte“ aus 2.26.2 ab)', () => {
  it('genau diese Emojis haben ein Bild, jedes mit Datei', () => {
    expect(Object.keys(SIGN_PIC).sort()).toEqual(
      ['👑', '💩', '🤡', '🏆', '🤝', '🎩', '🫏', '🟤', '🐹', '🚪', '🛋️'].sort(),
    );
    expect(Object.keys(SIGN_PICS).sort()).toEqual(Object.values(SIGN_PIC).sort());
    const src = readFileSync('src/ui/sign-pics.ts', 'utf8');
    for (const m of src.matchAll(/from '\.\.\/(assets\/[^']+)'/g)) expect(existsSync(`src/${m[1]}`), m[1]).toBe(true);
  });

  it('alle anderen bleiben Emoji, mit Namen für den Vorleser nur auf Wunsch', () => {
    expect(sign('💥')).toBe('💥');
    expect(sign('💥', 'Kamikaze')).toBe('<span role="img" aria-label="Kamikaze">💥</span>');
    // Meldungen behalten für die übrigen ihr Symbol über sym
    expect(annIcon('💥')).not.toContain('class="sg"');
  });

  it('die sechs stehen im festen Kasten, erst als Emoji, nach dem Laden als Bild', async () => {
    expect(sign('💩', 'Shithead')).toMatch(/^<i class="sg" role="img" aria-label="Shithead">(💩|<img [^>]+>)<\/i>$/);
    await loadSignPics();
    expect(sign('👑')).toMatch(/^<i class="sg" aria-hidden="true"><img src="[^"]+" alt="" draggable="false"><\/i>$/);
    expect(annIcon('🤝')).toContain('class="sg"');
  });

  it('Etiketten setzen das Zeichen mit Leerzeichen vor den Text, die Krone des Königs als Bild', () => {
    expect(tagHTML({ text: 'Shithead', kind: 'loser', sign: '💩' })).toContain(`${sign('💩')} Shithead`);
    for (const t of [CB_TABLE, CB_TABLE_EN]) {
      expect(t.tag.king).not.toMatch(PICTO);
      expect(t.tag.call.startsWith('📣 ')).toBe(true);
    }
  });

  it('von der Tinte bleibt nichts übrig', () => {
    expect(existsSync('src/ui/ink.ts')).toBe(false);
    expect(existsSync('src/assets/ink')).toBe(false);
    expect(readFileSync('src/styles/shithead-flow.css', 'utf8')).not.toMatch(/\.ink\b|\.i-[a-z]+ \{/);
    expect(readFileSync('vite.config.ts', 'utf8')).not.toContain('assetsInlineLimit');
  });
});
