/*
 * Avatare aus der App (W58, W73, src/ui/avatar-pic.ts): jede Kennung des Katalogs hat ihr Bild, auch 🌶️ mit Variantenzeichen,
 * Unbekanntes und Plätze ohne Avatar bleiben ohne Bild. Jede Datei steht in den Quellen.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cosmIds } from '../../src/game/cosmetics';
import type { View } from '../../src/game/types';
import { avatarPic } from '../../src/ui/avatar-pic';
import { avatarImg, loadPics } from '../../src/ui/pics';

const DIR = join(__dirname, '../../src/assets/cosmetics/avatar');

describe('Avatare als Bilder', () => {
  it('jede Kennung des Katalogs hat ein Bild, das Variantenzeichen zählt mit', () => {
    const ids = cosmIds('avatar');
    expect(ids).toHaveLength(58);
    for (const id of ids) expect(avatarPic(id.slice('avatar.'.length)), id).toMatch(/\.webp$/);
    expect(avatarPic('🌶')).toBeUndefined();
    expect(avatarPic('__proto__')).toBeUndefined();
    expect(avatarPic(undefined)).toBeUndefined();
  });

  it('AW3: Kennungen Byte für Byte wie am Server (Migration 20261214340000), vier mit Verbinder U+200D', () => {
    const want = [
      'avatar.\u{1F9D1}\u200D\u{1F373}',
      'avatar.\u{1F9D1}\u200D\u{1F3A4}',
      'avatar.\u{1F9D1}\u200D\u{1F33E}',
      'avatar.\u{1F43B}',
      'avatar.\u{1F3C4}',
      'avatar.\u{1F9D1}\u200D\u{1F52C}',
      'avatar.\u{1F981}',
    ];
    expect(cosmIds('avatar').slice(49, 56)).toEqual(want);
    for (const id of want) expect(avatarPic(id.slice('avatar.'.length)), id).toMatch(/\.webp$/);
  });

  it('Bild nur für Plätze mit Avatar, sonst leer, vor dem Nachladen immer leer', async () => {
    const v0 = { players: [{ id: 'a', cosm: { avatar: '🦊' } }] } as unknown as View;
    expect(avatarImg(v0, 'a', 'avi')).toBe('');
    await loadPics();
    const v = { players: [{ id: 'a', cosm: { avatar: '🦊' } }, { id: 'b' }] } as unknown as View;
    expect(avatarImg(v, 'a', 'avi')).toMatch(/^<img class="avi" src="[^"]+fuchs[^"]*\.webp" alt=""/);
    expect(avatarImg(v, 'b', 'avi')).toBe('');
    expect(avatarImg(null, 'a', 'avi')).toBe('');
  });

  it('jede KI zeigt ihren Roboter, auch mit Avatar aus der Zeit als Mensch (A4)', async () => {
    await loadPics();
    const v = {
      players: [
        { id: 'k', bot: true },
        { id: 'w', bot: true, cosm: { avatar: '🦊' } },
      ],
    } as unknown as View;
    expect(avatarImg(v, 'k', 'avi')).toMatch(/^<img class="avi" src="[^"]+ki[^"]*\.webp" alt=""/);
    expect(avatarImg(v, 'w', 'avi')).toMatch(/src="[^"]+\/ki[^"]*\.webp"/);
    expect(statSync(join(DIR, '../ki.webp')).size).toBeLessThan(21_000);
    expect(readFileSync(join(DIR, '../../cosmetics/QUELLEN.md'), 'utf8')).toContain('| ki.webp');
  });

  it('jede Datei ist klein und steht in den Quellen', () => {
    const q = readFileSync(join(__dirname, '../../src/assets/cosmetics/QUELLEN.md'), 'utf8');
    const files = readdirSync(DIR);
    expect(files).toHaveLength(58);
    for (const f of files) {
      expect(statSync(join(DIR, f)).size, f).toBeLessThan(21_000);
      expect(q, f).toContain(`| avatar/${f}`);
    }
  });
});
