import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cosmIds } from '../../src/game/cosmetics';
import type { View } from '../../src/game/types';
import { skinAttr, skinOf } from '../../src/ui/pasch/skin';

const css = readFileSync('src/styles/table/pasch-skin.css', 'utf8');
const view = (players: unknown[]): View => ({ players }) as unknown as View;

describe('Würfel-Kosmetik am Pasch-Tisch', () => {
  it('jeder Würfel aus dem Katalog hat ein Bild, der Standard nicht', () => {
    for (const id of cosmIds('wuerfel')) {
      const w = id.slice('wuerfel.'.length);
      expect(skinOf(view([{ id: 'a', cosm: { wuerfel: w } }]), 'a'), id).toBe(w === 'standard' ? '' : w);
      if (w === 'standard') continue;
      expect(existsSync(`src/assets/cosmetics/wuerfel/${w}.webp`), id).toBe(true);
      expect(css, id).toContain(
        `.pdie[data-w='${w}'] {\n  --pa-skin: url('../../assets/cosmetics/wuerfel/${w}.webp');`,
      );
      // Bild und versteckte Augen erst, wenn skin.ts den Streifen geladen hat, vorher Augen aus CSS
      expect(css, id).toMatch(new RegExp(`:root\\[data-paw~='${w}'\\]\\s+:is\\(`));
      expect(css, id).toContain(`.pdie[data-w='${w}'][data-f]`);
    }
  });

  it('ohne Ausrüstung, mit Unbekanntem oder ohne Platz gilt der Standard', () => {
    const v = view([{ id: 'a' }, { id: 'b', cosm: { wuerfel: '"><img>' } }, { id: 'c', cosm: null }]);
    expect(['a', 'b', 'c', 'x', null, undefined].map((p) => skinOf(v, p))).toEqual(['', '', '', '', '', '']);
  });

  it('Seite nur für geworfene Würfel 1 bis 6', () => {
    expect(skinAttr('eis', 3)).toBe(' data-w="eis" data-f="3"');
    expect([0, 7, -1].map((n) => skinAttr('eis', n))).toEqual(['', '', '']);
    expect(skinAttr('', 3)).toBe('');
  });
});
