/*
 * W108: Sichtbarer Text steht in einem Modul mit englischem Zwilling, sonst bleibt er in der englischen App deutsch
 * (so war es beim Bogen „Melden oder blockieren“). Sucht in allen Modulen ohne Zwilling nach Zeichenketten, die nach
 * Deutsch aussehen. Kommentare, Protokollzeilen (dlog) und geworfene Fehler zählen nicht.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../../src');

/**
 * Startseite, Lobby der Webseite und Liste offener Tische (eingefroren) zeigt die App nie. Das Dev-Menü und seine Effekte
 * gibt es auch dort, sie bleiben mit Absicht deutsch (nur zum Testen)
 */
const NUR_WEB = [
  /^dev\//,
  'frame/preview.ts',
  'game/games.ts',
  'open/tables.ts',
  'ui/devfx.ts',
  'ui/lineup.ts',
  'ui/render/lobby.ts',
  'ui/start.ts',
];

const DEUTSCH =
  /[äöüÄÖÜß„“]|\b(der|das|und|ist|nicht|keine?|mit|von|zum|zur|auf|für|deine?|eine?|noch|schon|hier|Tisch|Karten?|Spiel|Partie|Runde|Leute|Gastgeber|Melden|Blockier\w+|Verhalten|Danke|Abbrechen|Punkte?|Revanche|Aktuell\w*)\b/;

const files = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(d, e.name)) : /\.ts$/.test(e.name) ? [join(d, e.name)] : [],
  );

/** Kennungen, die zufällig wie ein deutsches Wort aussehen: `kein` ist ein Weg der Momente (W123) */
const KENNUNG = new Set(['kein']);

function deutsch(code: string): string[] {
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isCallExpression(n) && /^(dlog|console\.\w+)$/.test(n.expression.getText(sf))) return;
    if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText(sf))) return;
    if ((ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n)) && DEUTSCH.test(n.text) && !KENNUNG.has(n.text))
      out.push(n.text.trim());
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

const funde = files(SRC)
  .filter((f) => !/\.(en|d)\.ts$/.test(f) && !existsSync(f.replace(/\.ts$/, '.en.ts')))
  .map((f) => ({ f: f.slice(SRC.length + 1), texte: deutsch(readFileSync(f, 'utf8')) }))
  .filter((x) => x.texte.length);
const passt = (f: string, liste: (string | RegExp)[]): boolean =>
  liste.some((l) => (typeof l === 'string' ? l === f : l.test(f)));

describe('W108: Kein deutscher Text ohne englischen Zwilling', () => {
  it('erkennt deutschen Text, aber keine Kommentare und Protokollzeilen', () => {
    expect(deutsch('// für dich\ndlog("net", "nicht da"); toast(`${n} ist schon blockiert.`); x("turn");')).toEqual([
      'ist schon blockiert.',
    ]);
  });

  it('was die App zeigen kann, steht in Modulen mit Zwilling', () => {
    expect(funde.filter((x) => !passt(x.f, NUR_WEB))).toEqual([]);
  });

  it('die Liste nennt nur Dateien, in denen wirklich etwas steht', () => {
    for (const l of NUR_WEB)
      expect(
        funde.some((x) => passt(x.f, [l])),
        String(l),
      ).toBe(true);
  });

  it('Hinweise der Startseite gehen auch an die App, stehen also nie fest im Aufruf', () => {
    const fest = files(SRC).filter((f) =>
      /\b(startToast|showStartError)\(\s*(['"`])(?!\2)/.test(readFileSync(f, 'utf8')),
    );
    expect(fest).toEqual([]);
  });

  it('index.html: Außer Startseite und Lobby ist jeder Text übersetzt oder heißt in beiden Sprachen gleich', () => {
    const html = readFileSync(join(SRC, '../index.html'), 'utf8');
    const map = JSON.parse(readFileSync(join(SRC, '../index.en.json'), 'utf8')) as Record<string, string>;
    const en = Object.entries(map).reduce((h, [a, b]) => h.split(a).join(b), html);
    // Startseite und Lobby reichen jeweils bis zum nächsten Bildschirm
    const ohne = (h: string, von: string, bis: string): string =>
      h.slice(0, h.indexOf(`id="${von}"`)) + h.slice(h.indexOf(`id="${bis}"`));
    const texte = (h: string): string[] =>
      [
        ...ohne(ohne(h.slice(h.indexOf('<body>')), 'scr-start', 'scr-wait'), 'scr-lobby', 'scr-game')
          .replace(/<!--.*?-->/gs, '')
          .matchAll(/(?:aria-label|title|placeholder|alt)="([^"]+)"|>([^<>]+)</g),
      ]
        .map((m) => (m[1] ?? m[2]!).trim())
        .filter((t) => /\p{L}{2}/u.test(t));
    const de = texte(html);
    const neu = texte(en);
    expect(de.length).toBeGreaterThan(20);
    expect(neu).toHaveLength(de.length);
    expect([...new Set(de.filter((t, i) => t === neu[i]))].sort()).toEqual(['Design', 'Schnautz', 'Updates']);
  });
});
