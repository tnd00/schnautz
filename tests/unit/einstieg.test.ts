/*
 * Was nicht ins Einstiegsstück gehört (Plan Hub Stufe 0): Module, die nur per import() nachladen dürfen. Ein statischer
 * Import zöge sie in den Einstieg, `npm run size` merkt das erst, wenn die Grenze reißt.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../../src/content/version';

const SRC = join(import.meta.dirname, '../../src');
const files = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(d, e.name)) : /\.ts$/.test(e.name) ? [join(d, e.name)] : [],
  );
const SOURCES = files(SRC).map((f) => ({ f: f.slice(SRC.length + 1), text: readFileSync(f, 'utf8') }));

/**
 * Statische Importe (auch `import './x'` ohne Namen) und Weiterreichungen (`export { … } from`, `export * from`, ohne
 * `import type` und `export type`)
 * eines Moduls, als Liste „Datei: Zeile“. Auch ein Weiterreichen zieht das Modul in das Stück der Datei.
 */
function staticImports(spec: RegExp): string[] {
  const hits: string[] = [];
  for (const { f, text } of SOURCES)
    for (const m of text.matchAll(
      /^(?:import\s+(?:(?!type\b)[^;']*?from\s+)?|export\s+(?!type\b)(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?)\s*from\s+)'([^']+)'/gms,
    ))
      if (spec.test(m[1]!)) hits.push(`${f}: ${m[0].split('\n')[0]}`);
  return hits;
}

describe('Einstiegsstück', () => {
  it('lädt PeerJS nur über src/net/peerlib.ts nach', () => {
    expect(staticImports(/^peerjs$/)).toEqual([]);
  });

  it('lädt das Zählwerk der Momente nur mit PeerJS, also vor jedem Tisch (W123)', () => {
    // Pasch braucht einen Merker daraus und ist selbst nachgeladen
    const hits = staticImports(/(?:^|\/)momente$/).filter((h) => !h.includes('MOMENTE_TEXT'));
    expect(hits.map((h) => h.split(':')[0])).toEqual(['game/pasch.ts']);
    expect(SOURCES.filter(({ text }) => /import\('[^']*\/momente'\)/.test(text)).map(({ f }) => f)).toEqual([
      'net/peerlib.ts',
    ]);
  });

  it('lädt die KI-Taktung (src/net/bots.ts) nur mit PeerJS, also vor jedem Tisch', () => {
    // Das Dev-Menü lädt selbst nach
    expect(staticImports(/(?:^\.|\/net)\/bots$/).map((h) => h.split(':')[0])).toEqual(['dev/menu.ts']);
    expect(SOURCES.filter(({ text }) => /import\('[^']*\/bots'\)/.test(text)).map(({ f }) => f)).toEqual([
      'net/peerlib.ts',
    ]);
  });

  it('lädt nachgeladene Spiele nur über src/ui/game-ui.ts, nichts aus ihnen steht statisch im Einstieg', () => {
    // Dateien eines nachgeladenen Spiels dürfen sich gegenseitig importieren, alle anderen nur per import()
    const own = (f: string) => /(?:^|\/)(?:pasch|schocken|romme|maumau|gier|raus|bunt)(?:[./-]|$)/.test(f);
    const hits = staticImports(/(?:^|\/)(?:pasch|schocken|romme|maumau|gier|raus|bunt)(?:[./-]|$)/).filter(
      (h) => !own(h.split(':')[0]!),
    );
    expect(hits).toEqual([]);
    // Schocken und Rausschmiss teilen sich mit Pasch nur Becher, Schütteln, Bahnen und Würfel-Kosmetik. Alles andere
    // zöge Pasch mit
    const mixed = staticImports(/(?:^|\/)pasch(?:[./-]|$)/).filter((h) =>
      /(?:^|\/)(?:schocken|raus)(?:[./-]|$)/.test(h.split(':')[0]!),
    );
    expect(mixed.filter((h) => !/pasch\/(?:cup|shake|dice3d|skin)'/.test(h))).toEqual([]);
    expect(
      staticImports(/^\.\/(?:table|throw|input|fx|say)$/).filter((h) =>
        /^ui\/pasch\/(?:cup|shake|dice3d|skin)\.ts/.test(h),
      ),
    ).toEqual([]);
  });

  it('lädt die Spielshow nur mit der Brücke, der Übergabe oder beim Fortsetzen nach', () => {
    const hits = staticImports(/(?:^|\/)show$/).map((h) => h.split(':')[0]!);
    expect([...new Set(hits)].sort()).toEqual(['native/bridge.ts', 'net/handover.ts', 'net/show.ts']);
    expect(SOURCES.find((s) => s.f === 'net/host.ts')?.text).toMatch(/import\('\.\/show'\)/);
  });

  it('lädt Durak-Tisch und Durak-KI (2.35) nur über src/ui/game-ui.ts und mit der Tischsprache', () => {
    const own = (f: string) => /^(ui\/(durak\/|render\/durak\.ts)|native\/tisch\/durak\.ts)/.test(f);
    const hits = staticImports(/(?:^|\/)(?:render\/durak|(?:ui|\.)\/durak\/[a-z-]+)$/);
    expect(hits.filter((h) => !own(h.split(':')[0]!))).toEqual([]);
    expect(staticImports(/(?:^|\/)bots\/durak$/).map((h) => h.split(':')[0])).toEqual(['ui/durak/index.ts']);
    expect(readFileSync(join(SRC, 'bots/index.ts'), 'utf8')).not.toContain("'./durak'");
    expect(readFileSync(join(SRC, 'ui/game-ui.ts'), 'utf8')).toContain("import('./durak/index')");
  });

  it('lädt den Spicker-Tisch nur über src/ui/game-ui.ts, Spiellogik und KI bleiben im Einstieg', () => {
    // render/cabo.ts und ui/cabo/* dürfen sich gegenseitig importieren (und ceremony-kino.ts, das selbst nachlädt, und
    // die Szene native/tisch/cabo.ts, die nur per import() aus native/tisch/index.ts kommt)
    const own = (f: string) => /^(ui\/(cabo\/|render\/cabo\.ts|ceremony-kino\.ts)|native\/tisch\/cabo\.ts)/.test(f);
    const hits = staticImports(/(?:^|\/)(?:render\/cabo|cabo\/[a-z-]+)$/).filter((h) => !own(h.split(':')[0]!));
    expect(hits).toEqual([]);
    expect(staticImports(/^\.\/cabo$/).filter((h) => h.startsWith('native/tisch/'))).toEqual([]);
    expect(SOURCES.find((s) => s.f === 'native/tisch/index.ts')?.text).toMatch(/import\('\.\/cabo'\)/);
  });

  it('lädt die Lobby samt Einstellungen (render/lobby.ts, render/gamesettings.ts) nur über src/ui/game-ui.ts', () => {
    expect(staticImports(/(?:^|\/)lobby$/)).toEqual([]);
    // Bogen, Regeln und Brücken-Text laden selbst nach
    const own = /^ui\/render\/(?:lobby|gamesettings-(?:sheet|doc)|rules|rules-doc)(?:\.en)?\.ts$/;
    expect(staticImports(/(?:^|\/)gamesettings$/).filter((h) => !own.test(h.split(':')[0]!))).toEqual([]);
    expect(SOURCES.find((s) => s.f === 'ui/game-ui.ts')?.text).toContain("import('./render/lobby')");
  });

  it('lädt den Text der Legende nur nach, für den Tisch über src/ui/legend.ts und mit den Regeln', () => {
    const hits = staticImports(/(?:^|\/)(?:render|\.)\/legend$/).map((h) => h.split(':')[0]!);
    // ./legend meint außerhalb von render/ den Halter im Einstieg
    expect(
      hits.filter((f) => f.startsWith('ui/render/') && !/\/(?:rules|rules-doc|legend-romme)(?:\.en)?\.ts$/.test(f)),
    ).toEqual([]);
    expect(staticImports(/render\/legend$/)).toEqual([]);
    expect(SOURCES.find((s) => s.f === 'ui/legend.ts')?.text).toContain("import('./render/legend')");
  });

  it('lädt die Legende von Rommé nur mit den Regeln und mit dem Stück', () => {
    // Auch ohne `from`, die Datei trägt sich beim Laden selbst ein
    const hits = SOURCES.filter((s) => /^import (?:[^;]* from )?'[^']*legend-romme'/m.test(s.text)).map((s) => s.f);
    expect(hits.sort()).toEqual(['ui/render/rules-doc.en.ts', 'ui/render/rules-doc.ts', 'ui/romme/index.ts']);
    expect(staticImports(/(?:^|\/)rules-doc$/).filter((h) => !h.startsWith('ui/render/rules'))).toEqual([]);
  });

  it('lädt die Ansagen zur Kosmetik anderer (src/ui/a11y/cosm-say.ts) nur nach', () => {
    expect(staticImports(/(?:^|\/)cosm-say$/)).toEqual([]);
  });

  it('lädt die Landungen der Wurfdinge (src/ui/toss-land.ts) samt Aufschlagbildern nur nach', () => {
    expect(staticImports(/(?:^|\/)toss-land$/)).toEqual([]);
  });

  it('lädt die Bildadressen der Kosmetik (cosm-pics.ts, emote-pic.ts, avatar-pic.ts) nur nach', () => {
    // cosm-pics.ts reicht emote-pic und avatar-pic weiter, sie fahren im selben nachgeladenen Stück
    const own = (f: string) => f === 'ui/cosm-pics.ts';
    expect(staticImports(/(?:^|\/)(?:cosm-pics|emote-pic|avatar-pic)$/).filter((h) => !own(h.split(':')[0]!))).toEqual(
      [],
    );
  });

  it('lädt die Tischsprache (src/native/tisch, W78) samt ihren Texten nur per import() aus bridge.ts nach', () => {
    // Die Dateien des Stücks dürfen sich gegenseitig importieren
    const own = (f: string) => f.startsWith('native/tisch/');
    const hits = staticImports(/(?:^|\/)(?:tisch\/[a-z-]+|texts\/tisch(?:-[a-z]+)?)$/).filter(
      (h) => !own(h.split(':')[0]!),
    );
    expect(hits).toEqual([]);
    expect(SOURCES.find((s) => s.f === 'native/bridge.ts')?.text).toMatch(/import\('\.\/tisch\/index'\)/);
  });

  it('lädt die Wache für klemmende Tische (klemmt.ts) nie statisch', () => {
    expect(staticImports(/(?:^|\/)klemmt$/)).toEqual([]);
    expect(SOURCES.find((s) => s.f === 'native/bridge.ts')?.text).toMatch(/import\('\.\/klemmt'\)/);
  });

  it('lädt die Bilder der Zustandszeichen (sign-pics.ts) nur per import() aus sign.ts nach', () => {
    expect(staticImports(/(?:^|\/)sign-pics$/)).toEqual([]);
    // Sonst prüfte der Fall nichts mehr, wenn das Stück umbenannt würde
    expect(SOURCES.find((s) => s.f === 'ui/sign.ts')?.text).toMatch(/import\('\.\/sign-pics'\)/);
  });

  it('lädt die Texte der Würfe nur aus der App (toss-app.ts samt Zwilling) nur mit cosm-pics.ts nach', () => {
    const own = (f: string) => f === 'ui/cosm-pics.ts';
    expect(staticImports(/(?:^|\/)toss-app(?:\.en)?(?:\.ts)?$/).filter((h) => !own(h.split(':')[0]!))).toEqual([]);
    // Sonst prüfte der Fall nichts mehr, wenn cosm-pics.ts die Texte nicht mehr weiterreichte
    expect(staticImports(/(?:^|\/)toss-app$/)).toEqual([
      "ui/cosm-pics.ts: export { TOSS_APP_TEXT } from '../content/texts/toss-app'",
    ]);
  });

  it('lädt den Hinweis im leeren Reiter (W75, cosm-empty.ts) nur mit cosm-pics.ts oder dem Stück open nach', () => {
    const own = (f: string) => f === 'ui/cosm-pics.ts' || f === 'open/quick.ts';
    expect(staticImports(/(?:^|\/)cosm-empty$/).filter((h) => !own(h.split(':')[0]!))).toEqual([]);
  });

  it('lädt die Spruchtöpfe (src/content/taunts.ts und ihre JSON) nur über src/content/taunt-pots.ts nach', () => {
    // Aus src/content heißt das Stück './taunts', anderswo meint './taunts' die Spruchauswahl ui/taunts.ts
    const inContent = staticImports(/^\.\/taunts$/).filter((h) => h.startsWith('content/'));
    expect([...staticImports(/(?:^|\/)content\/taunts$/), ...inContent]).toEqual([]);
    const own = (f: string) => f === 'content/taunts.ts';
    const hits = staticImports(/taunts\/(?:common|shithead|durak|cabo|schnautz)\.json$/).filter(
      (h) => !own(h.split(':')[0]!),
    );
    expect(hits).toEqual([]);
  });

  it('lädt die Sprüche der KI (botlines.json) nur mit den Spruchtöpfen nach', () => {
    expect(staticImports(/(?:^|\/)botlines(?:\.en)?\.json$/)).toEqual([
      "content/taunts.ts: import botlines from './botlines.json'",
    ]);
  });

  it('nimmt aus package.json nur die Version in den Bau', async () => {
    const { default: config } = await import('../../vite.config');
    const slim = (config as { plugins: { name: string; load?: (id: string) => string | null }[] }).plugins.find(
      (p) => p.name === 'nur-version',
    )!;
    const pkg = join(SRC, '../package.json');
    expect(JSON.parse(slim.load!(pkg)!)).toEqual({ version: APP_VERSION });
    expect(slim.load!(join(SRC, 'content/games.json'))).toBeNull();
  });

  it('lädt die Symbole (src/ui/symbols-map.ts mit den Bildern) nur über src/ui/symbols.ts nach', () => {
    expect(staticImports(/(?:^|\/)symbols-map$/)).toEqual([]);
    // Deckelhut, Packesel, Bollen, Hamster, Fußmatte und Sofa hängen am Stück der Zustandszeichen, das selbst nachlädt
    expect(staticImports(/assets\/symbole\//)).toEqual([
      // Karte „Schwein gehabt“, im nachgeladenen Stück von Gierschlund
      "ui/gier/table.ts: import schwein from '../../assets/symbole/schwein.webp'",
      "ui/sign-pics.ts: import lidhat from '../assets/symbole/deckelhut.webp'",
      "ui/sign-pics.ts: import mule from '../assets/symbole/packesel.webp'",
      "ui/sign-pics.ts: import dung from '../assets/symbole/bollen.webp'",
      "ui/sign-pics.ts: import hamster from '../assets/symbole/hamster.webp'",
      "ui/sign-pics.ts: import doormat from '../assets/symbole/fussmatte.webp'",
      "ui/sign-pics.ts: import sofa from '../assets/symbole/sofa.webp'",
    ]);
  });

  it('lädt den Gastgeber-Wechsel (W27, src/net/handover.ts) nur nach', () => {
    expect(staticImports(/(?:^|\/)handover$/)).toEqual([]);
    // Die Messung zu Frage 106 gehört zum selben Stück
    expect([...new Set(staticImports(/(?:^|\/)outage$/).map((h) => h.split(':')[0]))]).toEqual(['net/handover.ts']);
  });

  it('lädt die Uhren um den Einsatz (W100, src/net/call.ts) nur nach', () => {
    expect(staticImports(/(?:^|\/)call$/)).toEqual([]);
    expect(readFileSync(join(SRC, 'net/host.ts'), 'utf8')).toContain("import('./call')");
  });

  it('lädt die Schlüssel fürs Verzeichnis (2.30, src/net/dirkeys.ts) nur mit Verzeichnis und Übergabe', () => {
    expect(staticImports(/(?:^|\/)dirkeys$/).map((h) => h.split(':')[0])).toEqual([
      'net/directory.ts',
      'net/handover.ts',
    ]);
  });

  it('lädt die KI von Spicker (2.30, src/bots/cabo.ts) nur mit dem Tisch', () => {
    expect(staticImports(/(?:^|\/)bots\/cabo$/).map((h) => h.split(':')[0])).toEqual(['ui/cabo/index.ts']);
    expect(readFileSync(join(SRC, 'bots/index.ts'), 'utf8')).not.toContain("'./cabo'");
    expect(readFileSync(join(SRC, 'ui/cabo/index.ts'), 'utf8')).toContain("registerBot('cabo', botCabo)");
  });

  it('lädt die Frage nach fehlenden Einsätzen (2.30, src/net/unpaid.ts) nur mit den Uhren', () => {
    expect(staticImports(/(?:^|\/)unpaid$/).map((h) => h.split(':')[0])).toEqual(['net/call.ts']);
  });

  it('lädt den Beweis fürs Konto (2.30, src/net/beleg.ts) nur nach', () => {
    // Die Uhren laden selbst nur nach
    expect(staticImports(/(?:^|\/)beleg$/).map((h) => h.split(':')[0])).toEqual(['net/call.ts']);
    expect(readFileSync(join(SRC, 'net/host.ts'), 'utf8')).toContain("import('./beleg')");
  });

  it('lädt das Siegel je Platz (W101, src/net/siegel.ts) nur nach', () => {
    expect(staticImports(/(?:^|\/)siegel$/)).toEqual([]);
    // Ohne den dynamischen Import wäre der Wächter leer
    for (const f of ['net/guest.ts', 'net/host.ts'])
      expect(readFileSync(join(SRC, f), 'utf8'), f).toContain("import('./siegel')");
  });
});
