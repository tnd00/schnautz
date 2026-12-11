/*
 * Was die KI am Tisch schickt (src/net/bots.ts: emo, toss, snd), muss ein Standardteil sein. KIs haben keine Kosmetik,
 * act() verwirft alles andere still (ownsCosm in src/game/cosmetics.ts). So kam das 😱 auf einen Pasch nie an.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMOTES, SOUNDS, TOSS_ITEMS } from '../../src/game/constants';

const SRC = readFileSync(join(import.meta.dirname, '../../src/net/bots.ts'), 'utf8');
/** Feste Werte im zweiten Argument von `name(…, 'wert'` */
const literals = (name: string): string[] =>
  [...SRC.matchAll(new RegExp(`\\b${name}\\([^,()]*(?:\\([^()]*\\))?[^,()]*,\\s*'([^']+)'`, 'g'))].map((m) => m[1]!);

describe('KI schickt nur Standardteile', () => {
  it('Emotes', () => {
    const got = literals('emo');
    expect(got.length).toBeGreaterThan(10);
    expect(got.filter((e) => !EMOTES.includes(e))).toEqual([]);
  });

  it('Wurfdinge', () => {
    const got = literals('toss');
    expect(got.length).toBeGreaterThan(5);
    expect(got.filter((t) => !(TOSS_ITEMS as readonly string[]).includes(t))).toEqual([]);
  });

  it('Klänge', () => {
    const got = literals('snd');
    expect(got.length).toBeGreaterThan(10);
    expect(got.filter((s) => !SOUNDS.includes(s))).toEqual([]);
  });
});
