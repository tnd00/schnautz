/*
 * Regeln als Daten (W25, src/ui/render/rules-doc.ts): je Spiel Standard und Tisch mit geänderten Regeln, Texte als
 * Markdown ohne HTML, das Regelfenster zeigt dieselben Sprungmarken. Die Beispiele tests/fixtures/bridge/data-rules-*.json
 * entstehen aus demselben Aufbau, neu schreiben mit `RULES_FIXTURES=1 npx vitest run tests/unit/rules-doc.test.ts`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { DEFAULT_RULES, turnDefault } from '../../src/game/constants';
import { GAMES } from '../../src/game/games';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, Rules, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { CABO_KING_HTML } from '../../src/ui/helpers';
import { rulesDoc, rulesDocOf, type RulesDoc } from '../../src/ui/render/rules-doc';
import { rulesDocOf as rulesDocEn } from '../../src/ui/render/rules-doc.en';
import { rulesHTML } from '../../src/ui/render/rules';
import { rngF } from './helpers';

/** Je Spiel eine Abweichung vom Standard, dazu überall 45 Sekunden Zeitlimit */
const CHANGED: Record<GameKind, Partial<Rules>> = {
  schnautz: { lives: DEFAULT_RULES.lives + 2, feuer: !DEFAULT_RULES.feuer },
  shithead: { sh: { ...DEFAULT_RULES.sh, cut: !DEFAULT_RULES.sh.cut } },
  durak: { dk: { ...DEFAULT_RULES.dk, transfer: !DEFAULT_RULES.dk.transfer } },
  cabo: { cb: { ...DEFAULT_RULES.cb, snap: !DEFAULT_RULES.cb.snap, minus: !DEFAULT_RULES.cb.minus } },
  pasch: { pa: { ...DEFAULT_RULES.pa, call: !DEFAULT_RULES.pa.call } },
  schocken: { sc: { ...DEFAULT_RULES.sc, doof: !DEFAULT_RULES.sc.doof } },
  romme: { ro: { ...DEFAULT_RULES.ro, klopfen: true, rounds: 3 } },
  maumau: { mm: { ...DEFAULT_RULES.mm, stack: false, nine: true, rounds: 1 } },
  bunt: { bu: { rounds: 3, stack: false, swap: true, draw: true, catch: false, wild: false } },
  gier: { gi: { goal: 100, plain: true, reihum: true } },
  glocke: { gl: { hauls: 5 } },
  raus: { ra: { figs: 4, zwang: true, haus: true, tor: true, sechs: true } },
};

/** Ansicht des Gastgebers an einem Tisch mit Spiel `g` und den Regeln aus `CHANGED` */
function tableView(g: GameKind): View {
  const rng = rngF(3);
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  expect(act(st, 'h', { type: 'game', game: g }, rng)).toBeNull();
  expect(act(st, 'h', { type: 'rules', rules: { ...CHANGED[g], turnSecs: 45 } }, rng)).toBeNull();
  return viewFor(st, 'h');
}

/** Alle Texte eines Dokuments */
const texts = (d: RulesDoc): string[] => [
  ...d.sonder.flatMap((n) => [n.title, n.text]),
  ...(d.glance ? [d.glance.title, ...d.glance.rows.flatMap((r) => [r.label, r.text])] : []),
  ...d.sections.flatMap((s) => [s.title, s.jump ?? '', ...s.paragraphs]),
];

/** Fehler im Markdown: HTML, Entitäten, Links, Code, Gedankenstriche oder ein `*` ohne Partner */
function mdProblems(t: string): string[] {
  const out: string[] = [];
  if (/[<>]/.test(t)) out.push('HTML');
  if (/&\w+;|&#\d+;/.test(t)) out.push('Entität');
  if (/\]\(|`/.test(t)) out.push('Link oder Code');
  if (/[–—]/.test(t)) out.push('Gedankenstrich');
  if (
    t
      .replace(/\*\*[^*]+\*\*/g, '')
      .replace(/\*[^*]+\*/g, '')
      .includes('*')
  )
    out.push('Stern');
  return out;
}

describe('rulesDoc', () => {
  it.each(GAMES)('%s ohne Tisch: Standardregeln, keine Sonderregeln, Übersicht und Abschnitte', (g) => {
    const d = rulesDoc(g, null);
    expect(d).toMatchObject({ game: g, atTable: false, sonder: [] });
    expect(d.glance?.rows.length).toBeGreaterThan(3);
    expect(d.sections[0]?.title).toBe('Worum es geht');
    expect(d.sections[0]?.paragraphs.length).toBeGreaterThanOrEqual(2);
    // Standard hat 20 Sekunden (Pasch 30, W61), die Uhr steht als eigener Abschnitt am Ende
    expect(d.sections.at(-1)).toMatchObject({ title: 'Zeitlimit' });
    expect(d.sections.at(-1)?.paragraphs[0]).toContain(`${turnDefault(g)} Sekunden`);
    expect(d.sections.some((s) => s.jump)).toBe(true);
  });

  it.each(GAMES)('%s am Tisch: Regeln des Tisches mit Sonderregeln', (g) => {
    const v = tableView(g);
    const d = rulesDoc(g, v);
    expect(d.atTable).toBe(true);
    expect(d.sonder.map((n) => n.title)).toContain(
      // Bei Rommé sind 45 Sekunden der Standard
      g === 'pasch'
        ? 'etwa 45 s pro Wurf'
        : g === 'schocken'
          ? '45 s pro Wurf'
          : g === 'romme'
            ? '3 Runden'
            : '45 s pro Zug',
    );
    expect(d.sonder.length).toBeGreaterThanOrEqual(2);
    expect(d.sections.at(-1)?.paragraphs[0]).toContain('45 Sekunden');
    expect(d).not.toEqual(rulesDoc(g, null));
    // Ein anderes Spiel am selben Tisch zeigt den Standard
    const other = GAMES.find((x) => x !== g)!;
    expect(rulesDoc(other, v)).toEqual(rulesDoc(other, null));
  });

  it('kennt die Hausregeln der Tische im Text', () => {
    const sz = rulesDoc('schnautz', tableView('schnautz'));
    expect(sz.sections.find((s) => s.jump === 'Ende')?.paragraphs[0]).toContain(`${DEFAULT_RULES.lives + 2} Leben`);
    const cb = rulesDoc('cabo', tableView('cabo'));
    expect(cb.sections.map((s) => s.title)).toContain(DEFAULT_RULES.cb.minus ? 'Schnappen' : 'Hausregeln aus Cambio');
    const pa = rulesDoc('pasch', tableView('pasch'));
    expect(pa.sections.map((s) => s.title)).toContain(
      DEFAULT_RULES.pa.call ? 'Hausregeln' : 'Hausregeln an diesem Tisch',
    );
  });

  it('ohne Zeitlimit sagt der Abschnitt Zeitlimit, dass keine Uhr läuft, die Sonderregel springt dorthin', () => {
    const rng = rngF(3);
    const st = newState('h', 'Mia');
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 0 } }, rng)).toBeNull();
    const d = rulesDoc(st.game, viewFor(st, 'h'));
    expect(d.sections.at(-1)?.title).toBe('Zeitlimit');
    expect(d.sections.at(-1)?.paragraphs[0]).toContain('keine Uhr');
    expect(d.sonder).toContainEqual(expect.objectContaining({ title: 'Ohne Zeitlimit', section: 'Zeitlimit' }));
  });

  it('Texte sind Markdown ohne HTML, nur ** und *', () => {
    for (const g of GAMES)
      for (const d of [rulesDoc(g, null), rulesDoc(g, tableView(g))])
        for (const t of texts(d)) expect(mdProblems(t), `${g}: ${t}`).toEqual([]);
    // Die Übersicht trägt den Titel der Zeile fett
    expect(rulesDoc('durak', null).glance?.rows[0]?.text).toMatch(/^\*\*[^*]+\*\* \S/);
  });

  it('das Regelfenster zeigt dieselben Sprungmarken, Überschriften und Sonderregeln', () => {
    for (const g of GAMES) {
      const v = tableView(g);
      App.view = v;
      const d = rulesDoc(g, v);
      const h = rulesHTML(g);
      const jumps = [...h.matchAll(/data-jump="[^"]+">([^<]+)</g)].map((m) => m[1]);
      expect(jumps, g).toEqual(d.sections.flatMap((s) => (s.jump ? [s.jump] : [])));
      const heads = [...h.matchAll(/<h3[^>]*>([^<]+)</g)].map((m) => m[1]);
      expect(heads, g).toEqual(['Sonderregeln', d.glance!.title, ...d.sections.map((s) => s.title)]);
      expect(h).toContain(`<p class="lead">${d.sections[0]!.paragraphs[0]}</p>`);
      for (const n of d.sonder) expect(h).toMatch(new RegExp(`<li><button [^>]*data-jump="rs-\\d+"><b>${n.title}</b>`));
      // Jede Zeile der Legende kommt in der Übersicht an
      expect(h.match(/class="rk[ "]/g)?.length, g).toBe(d.glance!.rows.length);
    }
    App.view = null;
  });

  it('Spicker-König bricht im Fenster nicht um, in den Daten steht er als Text', () => {
    const d = rulesDoc('cabo', null);
    expect(d.sections.find((s) => s.title === 'Ende')?.paragraphs[0]).toContain('wird Spicker-König.');
    expect(rulesHTML('cabo')).toContain(CABO_KING_HTML);
    // Angezeigt heißt das Spiel Spicker, die Kennung bleibt cabo (die Übersicht kommt aus legend.ts)
    const own = rulesDoc('cabo', tableView('cabo'));
    expect(texts({ ...own, glance: undefined }).join(' ')).not.toMatch(/Cabo/);
  });
});

/** Beispiele für die Brücke: Schnautz, Durak und Cabo am Tisch mit Sonderregeln, Shithead und Pasch nach Standard */
/** Namen der Vorbilder stehen nie in der Anleitung (User, 28.12.2026), auf den Spielkarten (`aka`) schon. Eine Zeile je Marke */
const MARKEN = ['flip 7', 'halli galli'];

it.each(GAMES)('%s: Keine Anleitung nennt eine Marke', (g) => {
  for (const doc of [rulesDocOf, rulesDocEn])
    for (const tisch of [true, false]) {
      const text = JSON.stringify(doc(g, DEFAULT_RULES, tisch)).toLowerCase();
      expect(text.length).toBeGreaterThan(500);
      expect(MARKEN.filter((m) => text.includes(m))).toEqual([]);
    }
});

describe('JSON-Beispiele data-rules', () => {
  const AT: GameKind[] = ['schnautz', 'durak', 'cabo'];
  it.each(GAMES)('data-rules-%s.json entsteht aus rulesDoc', (g) => {
    const v = AT.includes(g) ? tableView(g) : null;
    const msg = { e: 'data', what: 'rules', game: g, data: rulesDoc(g, v) };
    const url = new URL(`../fixtures/bridge/data-rules-${g}.json`, import.meta.url);
    if (process.env.RULES_FIXTURES) writeFileSync(url, `${JSON.stringify(msg, null, 2)}\n`);
    expect(JSON.parse(readFileSync(url, 'utf8'))).toEqual(msg);
  });
});
