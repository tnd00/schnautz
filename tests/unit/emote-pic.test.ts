/*
 * Emotes als Bilder (src/ui/emote-pic.ts): jedes Emote hat ein Standbild, nur 🤯 und 🦄 dazu eine Animation, die
 * Kennungen bleiben die Zeichen. Bei weniger Bewegung immer das Standbild.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMOTES_ALL } from '../../src/game/constants';
import { emoteFlyPic, emoteStill } from '../../src/ui/emote-pic';

const DIR = join(__dirname, '../../src/assets/cosmetics/emote');

describe('Emotes als Bilder', () => {
  it('jedes Emote hat ein Standbild unter 21 KB, das Feuerwerk ruht als Standbild', () => {
    for (const e of EMOTES_ALL) expect(emoteStill(e), e).toMatch(/\.webp$/);
    expect(emoteStill('feuerwerk')).toMatch(/feuerwerk-still/);
    expect(emoteStill('nix')).toBeUndefined();
    for (const f of [
      'lachen',
      'zeigen',
      'clown',
      'kacke',
      'feuer',
      'heulen',
      'klatschen',
      'affe',
      'handschlag',
      'bitte',
      'party',
      'cool',
      'schmelzen',
      'explodieren',
      'einhorn',
      'schrei',
      'gespenst',
      'popcorn',
      'teufelchen',
      'ziege',
    ])
      expect(statSync(join(DIR, `${f}.webp`)).size, f).toBeLessThan(21_000);
  });

  it('nur 🤯 und 🦄 sind animiert, bei weniger Bewegung und vor dem Laden kommt das Standbild', () => {
    for (const f of ['explodieren-anim', 'einhorn-anim']) expect(existsSync(join(DIR, `${f}.webp`)), f).toBe(true);
    expect(emoteFlyPic('😂', false)?.src).toBe(emoteStill('😂'));
    expect(emoteFlyPic('🦄', true)?.src).toBe(emoteStill('🦄'));
  });

  it('jedes Bild hat eine Zeile in den Quellen', () => {
    const q = readFileSync(join(__dirname, '../../src/assets/cosmetics/QUELLEN.md'), 'utf8');
    for (const f of [
      'lachen',
      'zeigen',
      'clown',
      'kacke',
      'feuer',
      'heulen',
      'klatschen',
      'affe',
      'handschlag',
      'bitte',
      'party',
      'cool',
      'schmelzen',
      'explodieren',
      'einhorn',
      'explodieren-anim',
      'einhorn-anim',
      'schrei',
      'gespenst',
      'popcorn',
      'teufelchen',
      'ziege',
    ])
      expect(q, f).toContain(`| emote/${f}.webp`);
  });
});
