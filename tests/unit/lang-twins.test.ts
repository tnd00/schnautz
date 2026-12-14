/*
 * Englisch am Tisch (Weg A, 14.12.2026): Jeder englische Zwilling (`x.en.ts`, `x.en.json`) muss zu seinem Original
 * passen, sonst bricht der englische Bau oder zeigt Lücken. Gleiche Exporte und Arten, gleiche Schlüssel, Listen gleich
 * lang (KI-Sprüche reisen als `anlass.stelle`), gleiche Platzhalter, Funktionen mit gleicher Stelligkeit. Dazu keine
 * Gedankenstriche (Regel des Users) und index.en.json nur mit Stellen, die in index.html stehen.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url).pathname;
const SRC = join(ROOT, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const twins = walk(SRC).filter((f) => /\.en\.(ts|json)$/.test(f));
const placeholders = (s: string): string[] => [...new Set(s.match(/\{[A-Za-z]+\}/g) ?? [])].sort();
const DASH = /[–—]/;

/** Vergleicht zwei Werte gleicher Herkunft, Funde als Liste von Pfaden mit Grund */
function diff(de: unknown, en: unknown, path: string, out: string[]): void {
  if (typeof de !== typeof en || Array.isArray(de) !== Array.isArray(en)) {
    out.push(`${path}: Art ${typeof de} gegen ${typeof en}`);
    return;
  }
  if (typeof de === 'string') {
    const a = placeholders(de).join(' ');
    const b = placeholders(en as string).join(' ');
    if (a !== b) out.push(`${path}: Platzhalter ${a} gegen ${b}`);
    if (DASH.test(en as string)) out.push(`${path}: Gedankenstrich`);
    return;
  }
  if (typeof de === 'function') {
    const f = en as (...a: unknown[]) => unknown;
    if ((de as (...a: unknown[]) => unknown).length !== f.length) out.push(`${path}: Stelligkeit`);
    if (DASH.test(f.toString())) out.push(`${path}: Gedankenstrich`);
    return;
  }
  if (Array.isArray(de)) {
    const e = en as unknown[];
    if (de.length !== e.length) out.push(`${path}: Länge ${de.length} gegen ${e.length}`);
    de.forEach((x, i) => i < e.length && diff(x, e[i], `${path}[${i}]`, out));
    return;
  }
  if (de && typeof de === 'object') {
    const a = Object.keys(de).sort();
    const b = Object.keys(en as object).sort();
    if (a.join() !== b.join()) {
      const miss = a.filter((k) => !b.includes(k));
      const extra = b.filter((k) => !a.includes(k));
      out.push(`${path}: Schlüssel fehlen ${miss.join(',')} zu viel ${extra.join(',')}`);
    }
    for (const k of a) if (k in (en as object)) diff((de as never)[k], (en as never)[k], `${path}.${k}`, out);
  }
}

describe('Englische Zwillinge', () => {
  it('es gibt Zwillinge (sonst prüft dieser Test nichts)', () => {
    expect(twins.length).toBeGreaterThan(0);
  });

  for (const twin of twins) {
    const orig = twin.replace(/\.en\.(ts|json)$/, '.$1');
    it(relative(ROOT, twin), async () => {
      const out: string[] = [];
      if (twin.endsWith('.json')) {
        diff(JSON.parse(readFileSync(orig, 'utf8')), JSON.parse(readFileSync(twin, 'utf8')), '', out);
      } else {
        const de = (await import(orig)) as Record<string, unknown>;
        const en = (await import(twin)) as Record<string, unknown>;
        diff({ ...de }, { ...en }, '', out);
      }
      expect(out).toEqual([]);
    });
  }

  it('index.en.json ersetzt nur Stellen aus index.html, ohne Gedankenstriche', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const map = JSON.parse(readFileSync(join(ROOT, 'index.en.json'), 'utf8')) as Record<string, string>;
    for (const [de, en] of Object.entries(map)) {
      expect(html.includes(de), de).toBe(true);
      expect(DASH.test(en), en).toBe(false);
    }
  });
});
