/*
 * Ruhig (html.calm, src/ui/prefs.ts) im CSS. Eine Regel in shithead-flow.css kürzt mit `:where(html.calm) *` jede
 * Animation auf nichts. Zwei Lücken bleiben dabei, die dieser Test bewacht:
 * - `*` trifft keine Pseudo-Elemente: Was an ::before oder ::after läuft, braucht eine eigene ruhige Regel.
 * - Endet eine Animation unsichtbar und bleibt so (forwards, both), ist das Element ruhig sofort weg.
 * Eine Regel nur unter prefers-reduced-motion reicht nie, denn „Ruhig“ lässt sich auch im Spiel anschalten.
 */
import fs from 'node:fs';
import path from 'node:path';
import postcss, { type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const STYLES = path.resolve(__dirname, '../../src/styles');

/** Läuft auch ruhig oder darf ruhig sofort weg sein, mit Grund */
const PSEUDO_OK: Record<string, string> = {
  '.cbslot.seen::after': 'Zeitbalken der angesehenen Karte, 4 px hoch: sagt, wie lange man sie noch sieht',
};
const WEG_OK: Record<string, string> = {
  '.pile .card.burning': 'setzt runStep ruhig gar nicht',
  '.fxboom': 'Schmuck, die Meldung daneben sagt dasselbe',
  '.ann.out': 'soll verschwinden',
  '#announce.band .ann.out': 'soll verschwinden',
  '#fly .fieldlbl.out': 'soll verschwinden',
  '.ptray .prest.gone': 'ist auch ohne Animation unsichtbar',
};

interface Fund {
  datei: string;
  sel: string;
  wert: string;
}
const files = (fs.readdirSync(STYLES, { recursive: true }) as string[]).filter((f) => f.endsWith('.css')).sort();
const laufend: Fund[] = [];
/** `stark`: gewinnt ohne Blick aufs Gewicht (!important, oder content: none, dann gibt es das Element gar nicht) */
const ruhig: { sel: string; stark: boolean }[] = [];
/** Keyframes, deren letztes Bild unsichtbar ist */
const endetWeg = new Set<string>();
let immer: Rule | undefined;

for (const datei of files)
  postcss.parse(fs.readFileSync(path.join(STYLES, datei), 'utf8')).walkRules((r) => {
    const p = r.parent;
    if (p?.type === 'atrule' && (p as postcss.AtRule).name === 'keyframes') {
      if (
        /(^|,)\s*(to|100%)\s*$/.test(r.selector) &&
        r.some((d) => d.type === 'decl' && d.prop === 'opacity' && +d.value === 0)
      )
        endetWeg.add((p as postcss.AtRule).params);
      return;
    }
    if (r.selectors.includes(':where(html.calm) *')) immer = r;
    r.each((d) => {
      if (d.type !== 'decl') return;
      const wert = d.value + (d.important ? ' !important' : '');
      for (const roh of r.selectors) {
        const sel = roh.replace(/\s+/g, ' ').replace(/^& /, '');
        if (/html\.calm/.test(sel)) {
          if ((d.prop === 'animation' || d.prop === 'content') && d.value === 'none')
            ruhig.push({ sel, stark: !!d.important || d.prop === 'content' });
        } else if ((d.prop === 'animation' || d.prop === 'animation-name') && d.value !== 'none')
          laufend.push({ datei, sel, wert });
      }
    });
  });

/** `:is(a, b)` in einzelne Selektoren zerlegt. Pseudo-Elemente darin sind ungültig und treffen nichts */
function einzeln(sel: string): string[] {
  const m = /:is\(([^()]*)\)/.exec(sel);
  if (!m) return [sel];
  return m[1]
    .split(',')
    .filter((x) => !x.includes('::'))
    .flatMap((x) => einzeln(sel.replace(m[0], x.trim())));
}
/** Letzter Teil eines Selektors: Klassen, Attribute und Pseudo-Element */
const teile = (sel: string): string[] =>
  sel
    .split(/[\s>+~]+(?![^(]*\))/)
    .pop()!
    .match(/::?[\w-]+|[.#]?[\w-]+|\[[^\]]+\]/g) ?? [];
/** Gewicht ohne :where, als eine Zahl (Kennung, Klasse, Element) */
function gewicht(sel: string): number {
  const s = sel.replace(/:where\([^()]*(\([^()]*\))?[^()]*\)/g, '');
  const n = (re: RegExp): number => s.match(re)?.length ?? 0;
  return n(/#[\w-]+/g) * 10_000 + n(/\.[\w-]+|\[[^\]]+\]|(?<!:):[\w-]+/g) * 100 + n(/::[\w-]+|(^|[\s>+~])[a-z][\w-]*/g);
}

/** Hat die laufende Regel eine ruhige, die dasselbe Element trifft und sie schlägt? */
const gedeckt = (f: Fund): boolean =>
  ruhig.some((r) =>
    einzeln(r.sel).some((s) => {
      const da = teile(f.sel);
      return (
        teile(s).every((t) => da.includes(t)) &&
        teile(s).some((t) => t.startsWith('::')) === da.some((t) => t.startsWith('::')) &&
        (r.stark || gewicht(s) >= gewicht(f.sel))
      );
    }),
  );
const offen = (list: Fund[], ok: Record<string, string>): string[] =>
  list.filter((f) => !(f.sel in ok) && !gedeckt(f)).map((f) => `${f.datei}: ${f.sel} (${f.wert})`);

describe('Ruhig im CSS', () => {
  it('kürzt jede Animation und jeden Übergang eines Elements', () => {
    const wichtig = new Map<string, string>();
    immer?.each((d) => void (d.type === 'decl' && d.important && wichtig.set(d.prop, d.value)));
    expect(wichtig).toEqual(
      new Map([
        ['animation-duration', '0.01ms'],
        ['animation-iteration-count', '1'],
        ['transition-duration', '0s'],
      ]),
    );
    // Dagegen käme nur ein eigenes !important an
    expect(laufend.filter((f) => f.wert.includes('!important'))).toEqual([]);
  });

  it('hält an, was an Pseudo-Elementen läuft', () => {
    const pseudo = laufend.filter((f) => f.sel.includes('::'));
    expect(pseudo.length).toBeGreaterThan(5);
    expect(offen(pseudo, PSEUDO_OK)).toEqual([]);
  });

  it('lässt nichts sofort verschwinden, was sonst erst nach einer Weile geht', () => {
    const weg = laufend.filter(
      (f) => /\b(forwards|both)\b/.test(f.wert) && f.wert.split(/[\s,]+/).some((w) => endetWeg.has(w)),
    );
    expect(weg.length).toBeGreaterThan(5);
    expect(offen(weg, WEG_OK)).toEqual([]);
  });

  it('zeigt bei Spicker ohne Anheben, welche Karte sich gerade jemand ansieht', () => {
    const css = fs.readFileSync(path.join(STYLES, 'cabo-kino.css'), 'utf8');
    expect(css).toMatch(/:where\(html\.calm\) \.cbslot\.lift > \.card \{\s*box-shadow: [^;]*var\(--tb-sea\)/);
  });

  it('führt keine Ausnahme, die es nicht mehr gibt', () => {
    const da = new Set(laufend.map((f) => f.sel));
    expect([...Object.keys(PSEUDO_OK), ...Object.keys(WEG_OK)].filter((s) => !da.has(s))).toEqual([]);
  });
});
