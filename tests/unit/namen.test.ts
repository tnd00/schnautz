/*
 * Keine Emojis, Zeichen und Symbole in Namen (User 28.12.2026). Dieselbe Regel gilt in der App und am Server.
 */
import { describe, expect, it } from 'vitest';
import { BOT_NAMES } from '../../src/content/names';
import { BOT_NAMES as BOT_NAMES_EN } from '../../src/content/names.en';
import { addPlayer, newState } from '../../src/game/state';
import type { View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { cleanName, nameChars } from '../../src/net/ids';
import { sanitizeView } from '../../src/net/sanitize-view';
import beispiele from '../fixtures/namen-beispiele.json' with { type: 'json' };
import { rngF } from './helpers';

describe('cleanName', () => {
  // Dieselbe Datei prüft App und Server (Swift-Repo, supabase/web/namen/beispiele.json)
  it.each(beispiele.bereinigt)('$fall', ({ ein, aus }) => expect(cleanName(ein)).toBe(aus));

  it.each([
    ['Tina 🎉', 'Tina'],
    ['👑 Kalle 👑', 'Kalle'],
    ['Tina & Kalle', 'Tina Kalle'],
    ['🇩🇪 Max', 'Max'],
    ['1️⃣', '1'],
    ['★Leo_7★', 'Leo7'],
    ['𝓣𝓲𝓷𝓪', 'Tina'],
    ['a\u200db\u3164', 'ab'],
  ])('„%s“ wird „%s“', (vorher, nachher) => expect(cleanName(vorher)).toBe(nachher));

  it.each(['Jörg', 'Anna-Lena', 'Zoë 2', 'Łukasz', 'Şule', 'Дмитрий', 'محمد', '김철수', '漢字', 'अनिता', 'สมชาย'])(
    '„%s“ bleibt',
    (n) => expect(cleanName(n)).toBe(n),
  );

  it.each(['🎉', '★ ★', '-', ' - - ', '\u3164', '\u0301', ''])('„%s“ ist leer', (n) => expect(cleanName(n)).toBe(''));

  it('höchstens zwei Akzente hintereinander und höchstens 16 Zeichen', () => {
    expect(cleanName(`x${'\u0323'.repeat(9)}y`)).toBe('x\u0323\u0323y');
    expect(cleanName('🎉'.repeat(9) + 'Maximiliane-Rosalinde')).toBe('Maximiliane-Rosa');
  });

  it('noch einmal gereinigt bleibt jeder Name gleich, sonst sähen Gastgeber und Gast verschiedene', () => {
    const teile = [...'aoeAxы안각  -', ...'\u0308\u0301\u0323\u0344\u200d\ufe0f\u3164', '🎉', 'ﬁ', '½', 'ﷺ', '\u0958'];
    const r = rngF(5);
    for (let i = 0; i < 20_000; i++) {
      const s = Array.from({ length: 1 + Math.floor(r() * 20) }, () => teile[Math.floor(r() * teile.length)]).join('');
      const n = cleanName(s);
      if (cleanName(n) !== n || n.length > 16) expect([s, cleanName(n)]).toEqual([s, n]);
    }
  });

  it('KI-Namen gehen durch', () => {
    for (const n of [...BOT_NAMES, ...BOT_NAMES_EN]) expect(cleanName(n)).toBe(n);
  });
});

it('beim Tippen bleibt das Leerzeichen am Ende stehen, sonst ließe sich kein zweites Wort schreiben', () => {
  expect(nameChars('Anna ')).toBe('Anna ');
  expect(nameChars('Anna 🎉')).toBe('Anna ');
  // Lücken gestrichener Zeichen nehmen keinen Platz im Feld weg
  expect(nameChars('Anna ★ & Jörg')).toBe('Anna Jörg');
});

it('auch ein umgebauter Gastgeber bringt kein Emoji auf mein Gerät', () => {
  const st = newState('h', 'Tina 🎉');
  addPlayer(st, 'a', 'Kalle ★');
  const v = JSON.parse(JSON.stringify(viewFor(st, 'a'))) as View;
  expect(sanitizeView(v)).toBe(true);
  expect(v.players.map((p) => p.name)).toEqual(['Tina', 'Kalle']);
  expect(JSON.stringify(v.log)).not.toMatch(/🎉|★/u);
});
