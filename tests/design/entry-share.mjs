#!/usr/bin/env node
/*
 * Wer wiegt wie viel im Einstiegsstück? Liest einen fertigen Build mit Quellkarten, ordnet jedes Byte des minifizierten
 * Einstiegs seiner Quelldatei zu und rechnet die gzip-Größe anteilig hoch (gzip des Ganzen mal Anteil roh).
 * Anteilig ist eine Schätzung, reicht aber, um Kandidaten zum Auslagern zu finden.
 *
 *   npx vite build --sourcemap --outDir dist-share && node tests/design/entry-share.mjs dist-share [--top=40] [--by=dir|file|game]
 *
 * --by=game fasst nach Spiel (Pfad oder Dateiname enthält den Spielnamen) und „gemeinsam“ zusammen.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SourceMapConsumer } from 'source-map-js';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const dir = resolve(args.find((a) => !a.startsWith('--')) ?? 'dist');
const top = Number(opt('top', 40));
const by = opt('by', 'dir');

const html = readFileSync(join(dir, 'index.html'), 'utf8');
const entries = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (!entries.length) throw new Error('Kein Einstiegsstück in index.html gefunden');

const GAMES = ['schnautz', 'shithead', 'durak', 'cabo', 'pasch'];
const short = (s) => s.replace(/^.*?\/node_modules\//, 'node_modules/').replace(/^.*?\/src\//, 'src/');
function keyOf(src) {
  const s = short(src);
  if (by === 'file') return s;
  if (s.startsWith('node_modules/'))
    return s
      .split('/')
      .slice(0, s.split('/')[1].startsWith('@') ? 3 : 2)
      .join('/');
  if (by === 'game') {
    const rest = s.replace(/^src\//, '');
    return GAMES.find((g) => rest.includes(g)) ?? 'gemeinsam';
  }
  return s.split('/').slice(0, 3).join('/');
}

const raw = new Map();
let totalRaw = 0;
let totalGz = 0;
for (const e of entries) {
  const code = readFileSync(join(dir, e), 'utf8');
  totalRaw += Buffer.byteLength(code);
  totalGz += gzipSync(code, { level: 9 }).length;
  // Der Vorlade-Helfer von Vite hat keine Quellkarte
  if (!existsSync(join(dir, `${e}.map`))) continue;
  const map = new SourceMapConsumer(JSON.parse(readFileSync(join(dir, `${e}.map`), 'utf8')));
  const lines = code.split('\n');
  let last = null;
  map.eachMapping((m) => {
    if (last && last.line === m.generatedLine) {
      const n = m.generatedColumn - last.col;
      if (last.src) raw.set(keyOf(last.src), (raw.get(keyOf(last.src)) ?? 0) + n);
    } else if (last) {
      const n = (lines[last.line - 1]?.length ?? last.col) - last.col;
      if (last.src) raw.set(keyOf(last.src), (raw.get(keyOf(last.src)) ?? 0) + n);
    }
    last = { line: m.generatedLine, col: m.generatedColumn, src: m.source };
  });
  if (last?.src) {
    const n = (lines[last.line - 1]?.length ?? last.col) - last.col;
    raw.set(keyOf(last.src), (raw.get(keyOf(last.src)) ?? 0) + n);
  }
}

const kB = (n) => (n / 1000).toFixed(1).replace('.', ',').padStart(6);
const mapped = [...raw.values()].reduce((a, b) => a + b, 0);
console.log(
  `Einstieg ${entries.join(', ')}: ${kB(totalRaw)} kB roh, ${kB(totalGz)} kB gzip, zugeordnet ${kB(mapped)} kB`,
);
const rows = [...raw.entries()].sort((a, b) => b[1] - a[1]).slice(0, top);
for (const [k, n] of rows) console.log(`${kB(n)} roh ${kB((n / totalRaw) * totalGz)} gzip  ${k}`);
