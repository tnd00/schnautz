#!/usr/bin/env node
/*
 * Größengrenze ohne eigene Abhängigkeit: liest einen fertigen Build, sucht in index.html das Einstiegsstück und das
 * Stylesheet, packt beide mit gzip (Stufe 9) und bricht mit Code 1 ab, wenn eine Grenze überschritten ist. Stücke,
 * die index.html per modulepreload mitlädt, zählen zum Einstieg (Rolldown lagert gemeinsame Module dorthin aus).
 *
 *   node tests/size.mjs [ordner] [--clean]
 *
 * Ohne Ordner gilt dist. Mit --clean wird der Ordner danach gelöscht (für npm run size, das in dist-size baut).
 * Die Grenzen stehen unten, angehoben werden sie nur mit gutem Grund (etwa wenn ein Teil nachgeladen wird).
 *
 * Das Legacy-Stück (assets/legacy-*.css aus src/styles/looks/legacy.css) hat eine eigene Grenze, fehlt es, ist das
 * ein Befund. Die übrigen nachgeladenen CSS-Stücke meldet es ohne Grenze.
 */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Grenzen in kB (1000 Bytes) nach gzip */
// CSS 44 kB: vom User am 27.11.2026 freigegeben, damit Sticker und Vinyl ohne Nachladen im Haupt-CSS stehen (Runde 6)
// legacy 4 kB: Tokens und Filz-Dekor des Legacy-Designs, nachgeladen (Plan 2.8 legacy.md 13.5)
// JS 176 kB: Look, Deck und Paletten (Runde 6 von 2.8) brauchen 0,4 kB. Notfalls bis 185 kB freigegeben (User 25.11.2026),
// Abnahme 1 (27.11.2026): Ladebildschirm, Ziehen und Decks brauchen 0,5 kB, deshalb 180 kB aus der Freigabe
// 2.9.1 (28.11.2026): Gegner-Uhr und stilles Nachladen des Spiel-Logs, 182 kB aus der Freigabe bis 185 kB
// 2.11 (01.12.2026): Schnautz-Rundenende und Stapelhand, 184,4 kB, damit ist die Freigabe von 185 kB ausgeschöpft
// 2.12 (02.12.2026): Schlüsselnachweis beim Zurückkehren (Audit 13), vom User freigegeben, 185,5 kB
// 2.12 (02.12.2026): Musik mit eigenen Schaltern, Pausen bei Jingles und Tipp-Töne, vom User freigegeben, 186,5 kB
// 2.13 (02.12.2026): Cambio-Hausregeln für Cabo, 189,5 kB; 2.14 (03.12.2026): neue Klänge und Auslöser, vom User freigegeben, 190 kB;
// 2.15 (07.12.2026): App-Anbindung (App erkennen, Vibration, Nachladen), vom User freigegeben, 191 kB
// Hub Stufe 0 (08.12.2026): PeerJS lädt nach (169 kB belegt), CSS von Regeln, Bestenliste und Updates lädt mit ihrem
// Fenster (42,4 kB belegt). Die Grenzen bleiben, der Platz ist für Hub und neue Spiele
// 2.21 (10.12.2026): Spicker-Tisch lädt nach wie Pasch (182,0 kB, mit der Abbruch-Wertung aus 2.21.1 rund 182,4 kB),
// Grenze gesenkt, damit der Platz für Kosmetik Stufe 3 nicht unbemerkt wieder verbraucht wird (Absprache mit der
// Hauptsitzung), 184 kB
// 2.22.1 (10.12.2026): Sprüche laden nach (173,0 kB), Grenze gesenkt, Luft für Wurfdinge und Emotes in 2.23, 176 kB
// 2.25 (14.12.2026): Premium-Krone (W69) braucht 82 Bytes im Einstieg, das Rendern ist synchron. Grenze 177 kB, im
// Rahmen der Freigabe bis 185 kB (User 25.11.2026)
// 2.26 Englisch: Texte als Module mit Schlüsseln (+2,9 kB), Freigabe des Users bis 185 kB (25.11.)
// 2.26 (14.12.2026): W75-Hinweis, W76 und Farbe als data-s an jeder Karte, rund 180,1 kB. Grenze 181 kB im Rahmen
// der Freigabe bis 185 kB (User 25.11.2026)
// 2.26.3 (15.12.2026): Zeichen wieder bunt (sign.ts), neue Würfe und Klänge aus der App (aw3-r3), Plätze je Menü,
// rund 181,3 kB. Grenze 182 kB (User 15.12.2026)
// 2.27 (23.12.2026): Szenen für den nativen Tisch (W78) laden nach, im Einstieg bleiben nur ihre Haken (182,0 kB).
// Freigabe bis 190 kB (User 23.12.2026), Grenze knapp darüber, damit Zuwachs auffällt
// 2.28 (23.12.2026): KI-Sprüche laden mit den Spruchtöpfen nach (176,5 kB), Grenze gesenkt, knapp darüber
// 2.29 (23.12.2026): Regeln und Haken zu „Bereit oder raus“ (W100, +1,1 kB), die Uhren laden nach. Grenze 180 kB
// 2.31 (25.12.2026): Korrekturen an Plätzen, Uhr, Spicker und Namensfilter (180,1 kB). Grenze 182 kB
// Vite 8.4 (26.12.2026) packt den Einstieg in ein Stück statt in zehn (175,3 kB), Grenze gesenkt, knapp darüber
// 2.33.0 (26.12.2026): 16 Zusatzregeln für alle Spiele, 181,4 kB belegt, Grenze 183 kB (bis 190 kB vom User am 23.12.2026 freigegeben)
// 2.34.0 (26.12.2026): Schocken mit Weichen, Zählregeln, KI-Sprüchen und Topf (W124), 185,7 kB belegt, Grenze 187 kB
// 2.35.0 (26.12.2026): Rommé, vor allem die Prüfung beim Gast, Regelschalter und KI-Takt, 188,4 kB belegt. Sätze, Gründe
// und Legende laden mit dem Stück. Mit der Spielshow (+0,9) sind 189,3 kB belegt. Grenze 190 kB, damit ist die
// Freigabe des Users vom 23.12.2026 ausgeschöpft
// 27.12.2026: Seit Tisch und KI von Durak nachladen, sind 183,1 kB belegt, mit der nachgeladenen Legende 179 kB
// 28.12.2026: CSS von Durak und Spicker lädt mit ihrem Tisch, Haupt-CSS 41,1 kB belegt. Grenze gesenkt, knapp darüber
// 28.12.2026: Die Lobby lädt nach, 177,6 kB und Haupt-CSS 36,2 kB belegt. Grenzen gesenkt, knapp darüber
// 29.12.2026: Gerüst für das zwölfte Spiel (Prüfung beim Gast, Codes, Legende), 179,2 kB, Grenze 180
const LIMITS = { js: 180, css: 37, legacy: 4 };

const args = process.argv.slice(2);
const clean = args.includes('--clean');
const flagged = args.indexOf('--dist');
const dir = resolve(flagged >= 0 ? args[flagged + 1] : (args.find((a) => !a.startsWith('--')) ?? 'dist'));

const kB = (n) => (n / 1000).toFixed(1).replace('.', ',');

/** Alle Dateien mit Endung ext unter d, rekursiv */
function filesIn(d, ext) {
  return readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(join(d, e.name), ext) : e.name.endsWith(ext) ? [join(d, e.name)] : [],
  );
}

/** Prüft das Legacy-Stück und meldet die übrigen nachgeladenen CSS-Stücke. main ist das Haupt-Stylesheet. Liefert
 * die Zahl der Befunde */
async function lazyCss(main) {
  const built = filesIn(dir, '.css').filter((f) => f !== main);
  const legacy = built.filter((f) => /^legacy-[\w-]+\.css$/.test(basename(f)));
  let bad = legacy.length === 1 ? 0 : 1;
  if (bad) console.error(`Legacy-Stück: ${legacy.length} statt genau einer Datei legacy-*.css im Build`);
  for (const f of built) {
    const raw = readFileSync(f);
    const gz = gzipSync(raw, { level: 9 }).byteLength;
    const own = legacy.includes(f);
    const over = own && gz > LIMITS.legacy * 1000;
    if (over) bad++;
    const limit = own ? `Grenze ${LIMITS.legacy} kB` : 'ohne Grenze';
    console.log(
      `${over ? 'ZU GROSS' : own ? 'ok' : 'info'}  nachgeladen ${relative(dir, f)}: ${kB(raw.byteLength)} kB roh, ` +
        `${kB(gz)} kB gzip, ${limit}`,
    );
  }
  return bad;
}

async function check() {
  const htmlFile = join(dir, 'index.html');
  if (!existsSync(htmlFile)) {
    console.error(`Kein Build in ${dir} (index.html fehlt). Erst bauen, etwa mit npx vite build.`);
    return 1;
  }
  const html = readFileSync(htmlFile, 'utf8');
  const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]+)"`))?.[1];
  const script = [...html.matchAll(/<script\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => /\stype="module"/.test(t) && attr(t, 'src'));
  const style = [...html.matchAll(/<link\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => /\srel="stylesheet"/.test(t) && attr(t, 'href'));
  const parts = [
    { kind: 'js', what: 'Einstiegsstück', src: script && attr(script, 'src') },
    { kind: 'css', what: 'Stylesheet', src: style && attr(style, 'href') },
  ];
  let bad = 0;
  let mainCss = null;
  for (const p of parts) {
    if (!p.src) {
      console.error(`${p.what} nicht in index.html gefunden`);
      bad++;
      continue;
    }
    const file = join(dir, p.src.replace(/^\.?\//, ''));
    if (!existsSync(file)) {
      console.error(`${p.what} ${p.src} fehlt im Build`);
      bad++;
      continue;
    }
    if (p.kind === 'css') mainCss = file;
    const pre =
      p.kind === 'js'
        ? [...html.matchAll(/<link\b[^>]*>/g)]
            .map((m) => m[0])
            .filter((t) => /\srel="modulepreload"/.test(t))
            .map((t) => join(dir, attr(t, 'href').replace(/^\.?\//, '')))
        : [];
    const files = [file, ...pre];
    const raw = { byteLength: files.reduce((n, f) => n + readFileSync(f).byteLength, 0) };
    const gz = files.reduce((n, f) => n + gzipSync(readFileSync(f), { level: 9 }).byteLength, 0);
    if (pre.length) console.log(`info  vorgeladen: ${pre.map((f) => relative(dir, f)).join(', ')} (zählt mit)`);
    const limit = LIMITS[p.kind] * 1000;
    const over = gz > limit;
    if (over) bad++;
    console.log(
      `${over ? 'ZU GROSS' : 'ok'}  ${p.what} ${p.src}: ${kB(raw.byteLength)} kB roh, ${kB(gz)} kB gzip, ` +
        `Grenze ${LIMITS[p.kind]} kB`,
    );
  }
  bad += await lazyCss(mainCss);
  return bad ? 1 : 0;
}

let code;
try {
  code = await check();
} finally {
  if (clean) rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
