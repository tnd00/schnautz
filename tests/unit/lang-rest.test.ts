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

/** Zeigt die App nie: Startseite, Lobby der Webseite und Liste offener Tische (eingefroren) und das Dev-Menü */
const NUR_WEB = [
  /^dev\//,
  'frame/preview.ts',
  'game/games.ts',
  'open/tables.ts',
  'ui/devfx.ts',
  'ui/lineup.ts',
  'ui/render/invite.ts',
  'ui/render/lobby.ts',
  'ui/start.ts',
];
/** Noch offen (W108, Liste bei a0). Hier kommt nichts dazu */
const OFFEN = [
  'open/index.ts',
  'ui/dialog.ts',
  'ui/effects.ts',
  'ui/events.ts',
  'ui/pasch/peek.ts',
  'ui/render/updates.ts',
];

const DEUTSCH =
  /[äöüÄÖÜß„“]|\b(der|das|und|ist|nicht|keine?|mit|von|zum|zur|auf|für|deine?|eine?|noch|schon|hier|Tisch|Karten?|Spiel|Partie|Runde|Leute|Gastgeber|Melden|Blockier\w+|Verhalten|Danke|Abbrechen|Punkte?|Revanche|Aktuell\w*)\b/;

const files = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(d, e.name)) : /\.ts$/.test(e.name) ? [join(d, e.name)] : [],
  );

function deutsch(code: string): string[] {
  const sf = ts.createSourceFile('x.ts', code, ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isCallExpression(n) && /^(dlog|console\.\w+)$/.test(n.expression.getText(sf))) return;
    if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText(sf))) return;
    if ((ts.isStringLiteralLike(n) || ts.isTemplateLiteralToken(n)) && DEUTSCH.test(n.text)) out.push(n.text.trim());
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
    expect(funde.filter((x) => !passt(x.f, [...NUR_WEB, ...OFFEN]))).toEqual([]);
  });

  it('die Listen nennen nur Dateien, in denen wirklich noch etwas steht', () => {
    for (const l of [...NUR_WEB, ...OFFEN])
      expect(
        funde.some((x) => passt(x.f, [l])),
        String(l),
      ).toBe(true);
  });
});
