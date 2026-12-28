/*
 * Steckbriefe der Spiele (src/content/games.json) und ihre CSS (src/styles/games.css) gehören zusammen (Plan Hub
 * Stufe 0). Ein neues Spiel braucht nur seinen Steckbrief und seinen Block in games.css, alle allgemeinen Regeln
 * erkennen Spielklassen am Präfix `g-`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_INFO, GAMES } from '../../src/game/games';

const ROOT = join(import.meta.dirname, '../..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('src/styles/games.css');
const files = (d: string, ext: RegExp): string[] =>
  readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(d, e.name), ext) : ext.test(e.name) ? [join(d, e.name)] : [],
  );
const ruleOf = (sel: string): string | null => {
  const i = CSS.indexOf(`${sel} {`);
  return i < 0 ? null : CSS.slice(i, CSS.indexOf('}', i));
};

describe('Steckbriefe und games.css', () => {
  it('hat für jedes Spiel Farbe, Klasse, Lobby-Logo und Neigung auf der Startseite', () => {
    for (const g of GAMES) {
      const info = GAME_INFO[g];
      expect(CSS, g).toContain(`--st-${g}: ${info.color};`);
      expect(ruleOf(`.g-${g}`), g).toContain(`--g: var(--st-${g});`);
      expect(ruleOf(`body.inlobby:has(#scr-lobby.g-${g}) .top .brand`), g).toContain(`--g: var(--st-${g});`);
      expect(ruleOf(`#scr-start .st-game.g-${g}`), g).toContain(`--tilt: ${info.startTilt}deg;`);
    }
  });

  it('hält die Neigungen in den Grenzen aus DESIGN.md und kennt jede Neigungsklasse', () => {
    const sticker = read('src/styles/sticker.css');
    for (const g of GAMES) {
      expect(Math.abs(GAME_INFO[g].startTilt), g).toBeLessThanOrEqual(5);
      expect(sticker, g).toContain(`.${GAME_INFO[g].tilt}`);
    }
  });

  it('nennt nur Kategorien und Farben, die es gibt, und jede Farbe nur einmal', () => {
    const colors = GAMES.map((g) => GAME_INFO[g].color.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
    for (const g of GAMES) {
      expect(['karten', 'wuerfel', 'brett']).toContain(GAME_INFO[g].category);
      expect(GAME_INFO[g].color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('kennt keine Klasse mit g-, die kein Spiel ist', () => {
    const bad: string[] = [];
    const known = new Set<string>(GAMES);
    for (const f of [...files('src', /\.(css|ts)$/), 'index.html'])
      for (const m of read(f).matchAll(/(?:^|[\s."'`(])g-([a-z][\w-]*)/g))
        if (!known.has(m[1]!)) bad.push(`${f}: g-${m[1]}`);
    expect(bad).toEqual([]);
  });

  it('nennt Spielklassen außerhalb von games.css nur als Eigenheit am Tisch (body.g-<spiel>)', () => {
    const bad: string[] = [];
    for (const f of files('src/styles', /\.css$/)) {
      if (f.endsWith('games.css')) continue;
      for (const line of read(f).split('\n'))
        for (const m of line.matchAll(/(\S*)\.g-([a-z]+)\b/g))
          if (!m[1]!.endsWith('body')) bad.push(`${f}: ${line.trim()}`);
    }
    expect(bad).toEqual([]);
  });
});
