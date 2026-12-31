/*
 * Sprungziel der Sonderregeln (W30): Jede Notiz in rulesDoc().sonder nennt in `section` einen Abschnitt desselben
 * Dokuments, der die Regel erklärt. Das Regelfenster springt per Tipp dorthin.
 */
import { describe, expect, it } from 'vitest';
import { CB_TARGETS, DEFAULT_RULES, DK_DECKS } from '../../src/game/constants';
import { GAMES, ruleTags } from '../../src/game/games';
import { registerLogic } from '../../src/game/lazy-games';
import { scLogic } from '../../src/game/schocken';
import { paLogic } from '../../src/game/pasch';
import type { GameKind, Rules } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { ruleDefs, type RuleDef } from '../../src/ui/render/gamesettings';
import { rulesDocOf } from '../../src/ui/render/rules-doc';
import { rulesHTML } from '../../src/ui/render/rules';

registerLogic('pasch', paLogic);
registerLogic('schocken', scLogic);
const clone = (r: Rules): Rules => structuredClone(r);

/** Regeln mit umgelegtem Schalter */
function flip(r: Rules, d: RuleDef): Rules {
  const n = clone(r);
  // `rorule` steht für `ro`, nur `rule` für die Regeln selbst. Ein unbekanntes Kürzel wirft, statt still nichts zu tun
  const box = (d.attr === 'rule' ? n : n[d.attr.slice(0, 2) as 'ro']) as unknown as Record<string, boolean>;
  expect(typeof box[d.key], `${d.attr} ${d.key}`).toBe('boolean');
  box[d.key] = !d.on;
  return n;
}

/** Alle Tische eines Spiels: jeder Schalter einzeln, alle zusammen, Zahlen und Zeit */
function tables(g: GameKind): Rules[] {
  const base = clone(DEFAULT_RULES);
  const defs = ruleDefs(base, g);
  const out = defs.map((d) => flip(base, d));
  out.push(defs.reduce((r, d) => flip(r, d), base));
  out.push({ ...clone(base), turnSecs: 0 }, { ...clone(base), turnSecs: 45 });
  if (g === 'durak') out.push(...DK_DECKS.map((deck) => ({ ...clone(base), dk: { ...base.dk, deck } })));
  if (g === 'schnautz') out.push({ ...clone(base), lives: base.lives + 2 });
  if (g === 'schocken') out.push({ ...clone(base), sc: { ...base.sc, halves: 1 } });
  if (g === 'romme') out.push({ ...clone(base), ro: { ...base.ro, rounds: 3 } });
  if (g === 'maumau') out.push({ ...clone(base), mm: { ...base.mm, rounds: 5 } });
  if (g === 'bunt') out.push({ ...clone(base), bu: { ...base.bu, rounds: 3 } });
  if (g === 'gier') out.push({ ...clone(base), gi: { ...base.gi, goal: 300 } });
  if (g === 'cabo')
    out.push({ ...clone(base), cb: { ...base.cb, target: CB_TARGETS.find((t) => t !== base.cb.target)! } });
  return out;
}

describe('Sonderregeln mit Sprungziel', () => {
  it.each(GAMES)('%s: jede Notiz springt in einen Abschnitt desselben Dokuments', (g) => {
    let n = 0;
    for (const r of tables(g)) {
      const d = rulesDocOf(g, r, true);
      const titles = d.sections.map((s) => s.title);
      expect(new Set(titles).size, `${g}: Titel doppelt`).toBe(titles.length);
      for (const s of d.sonder) {
        expect(titles, `${g}: ${s.title}`).toContain(s.section);
        // Der Einstieg ist nur für die Decks und die Hälften ein Ziel, sonst wäre der Rückfall gegriffen
        if (s.section === 'Worum es geht') expect(s.title, g).toMatch(/Zwei Decks|Hälfte/);
        n++;
      }
      // W71: jede mit ihrem Kürzel wie im Verzeichnis, daraus wählt die App das Zeichen
      // (nicht umgekehrt: „Kurze Partie“ blendet Regeln aus, die dann nichts bewirken)
      const keys = d.sonder.map((s) => s.key);
      expect(ruleTags(r, g), g).toEqual(expect.arrayContaining(keys));
      expect(new Set(keys).size, g).toBe(keys.length);
    }
    // Jeder Schalter einzeln und alle zusammen, dazu zweimal die Zeit
    expect(n).toBeGreaterThanOrEqual(2 * ruleDefs(DEFAULT_RULES, g).length + 2);
  });

  it('W71: das Kürzel gehört zur Regel daneben', () => {
    const key = (g: GameKind, r: Partial<Rules>) =>
      rulesDocOf(g, { ...clone(DEFAULT_RULES), ...r }, true).sonder.map((s) => [s.title, s.key]);
    expect(key('schnautz', { lives: 5, feuer: false })).toEqual(
      expect.arrayContaining([
        ['5 Leben', 'lives=5'],
        ['Ohne „Drei Asse sind Feuer“', 'feuer=0'],
      ]),
    );
    expect(key('cabo', { cb: { ...DEFAULT_RULES.cb, minus: true, target: 50 } })).toEqual(
      expect.arrayContaining([
        ['Bis 50 Punkte', 'cb.target=50'],
        ['Roter König −1', 'cb.minus'],
      ]),
    );
  });

  it('zielt auf den Abschnitt, der die Regel erklärt', () => {
    const sec = (g: GameKind, r: Partial<Rules>, title: string) =>
      rulesDocOf(g, { ...clone(DEFAULT_RULES), ...r }, true).sonder.find((s) => s.title === title)?.section;
    expect(sec('schnautz', { lives: 5 }, '5 Leben')).toBe('Leben und Schwimmen');
    expect(sec('schnautz', { feuer: false }, 'Ohne „Drei Asse sind Feuer“')).toBe('Schnautz');
    expect(sec('shithead', { sh: { ...DEFAULT_RULES.sh, four: true } }, '4er reinwerfen')).toBe('4er reinwerfen');
    expect(sec('shithead', { sh: { ...DEFAULT_RULES.sh, cut: false } }, 'Ohne „Bombe einwerfen“')).toBe('Sonderkarten');
    expect(sec('durak', { dk: { ...DEFAULT_RULES.dk, transfer: true } }, 'Weiterschieben')).toBe('Weiterschieben');
    expect(sec('cabo', { cb: { ...DEFAULT_RULES.cb, minus: true } }, 'Roter König −1')).toBe('Hausregeln aus Cambio');
    expect(sec('cabo', { cb: { ...DEFAULT_RULES.cb, open: false } }, 'Ohne „Offen liegen“')).toBe('Dein Zug');
    expect(sec('pasch', { pa: { ...DEFAULT_RULES.pa, call: true } }, 'Mit Ansage')).toBe('Hausregeln an diesem Tisch');
    expect(sec('pasch', { pa: { ...DEFAULT_RULES.pa, drop: false } }, 'Ohne „Würfel fällt vom Tisch“')).toBe(
      'Würfel vom Tisch',
    );
    expect(sec('pasch', { turnSecs: 45 }, 'etwa 45 s pro Wurf')).toBe('Zeitlimit');
  });

  it('im Regelfenster ist jede Sonderregel ein Knopf auf den Abschnitt mit diesem Titel', () => {
    for (const g of GAMES)
      for (const r of tables(g)) {
        App.view = { game: g, rules: r } as unknown as typeof App.view;
        const h = rulesHTML(g);
        const doc = rulesDocOf(g, r, true);
        const btns = [...h.matchAll(/<button type="button" class="rsj" data-jump="(rs-\d+)">/g)].map((m) => m[1]);
        expect(btns.length, g).toBe(doc.sonder.length);
        btns.forEach((id, i) =>
          expect(h, `${g}: ${doc.sonder[i]!.title}`).toContain(
            `<section class="rsec" id="${id}"><h3 tabindex="-1">${doc.sonder[i]!.section}</h3>`,
          ),
        );
      }
    App.view = null;
  });
});
