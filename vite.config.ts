import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };
import { BRIDGE_VERSION } from './src/native/bridge-version.ts';

const PKG = fileURLToPath(new URL('./package.json', import.meta.url));

/** Wohin Seite und App sich verbinden dürfen (CSP, W43): Verzeichnis und Spiel-Log, TURN-Worker, PeerJS, Updates */
const CONNECT = [
  "'self'",
  // Kleine Klänge bettet Vite als data: ein, samples.ts holt sie per fetch
  'data:',
  'https://qmaepdlgaqsdhfbeowih.supabase.co',
  'https://schnautz.tahnadoetsch.workers.dev',
  'https://0.peerjs.com',
  'wss://0.peerjs.com',
  // version.json der Live-Seite für die App (src/ui/update.ts), in Tests auch eine andere Basis
  new URL(process.env.VITE_UPDATE_BASE || 'https://tnd00.github.io/').origin,
  'http://127.0.0.1:*',
  'ws://127.0.0.1:*',
  'http://localhost:*',
  'ws://localhost:*',
];
export const CSP = [
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  `connect-src ${[...new Set(CONNECT)].join(' ')}`,
].join('; ');

/**
 * Jeder Build bekommt eine eigene Kennung. Offene Seiten vergleichen sie mit version.json und melden Updates. Die App
 * baut Deutsch und Englisch mit derselben Kennung (BUILD_ID aus der Umgebung), sonst hielten sie sich für verschieden
 */
const BUILD_ID = process.env.BUILD_ID || `${pkg.version}-${Date.now().toString(36)}`;

/** Sprache des Baus (Englisch am Tisch für die App, Weg A mit bau 14.12.2026). Ohne Angabe Deutsch wie immer */
const LANG = process.env.VITE_LANG === 'en' ? 'en' : 'de';

/**
 * Englischer Bau: Neben jeder Datei mit Text kann ein Zwilling liegen (`reject.ts` und `reject.en.ts`,
 * `botlines.json` und `botlines.en.json`). Im englischen Bau lädt jeder Import den Zwilling, er hat dieselben
 * Exporte und dieselben relativen Importe. Der Zwilling selbst darf sein Original laden (zum Weiterreichen). index.html
 * bekommt lang="en" und die Texte aus index.en.json (deutsch → englisch, jeder Eintrag muss genau passen).
 */
function langTwins(): Plugin {
  const twinOf = (id: string): string | null => {
    const m = /^(.*)\.(ts|json)$/.exec(id);
    if (!m || /\.en$/.test(m[1]) || id.includes('/node_modules/')) return null;
    const twin = `${m[1]}.en.${m[2]}`;
    return existsSync(twin) ? twin : null;
  };
  return {
    name: 'lang-twins',
    enforce: 'pre',
    async resolveId(source, importer, opts) {
      if (LANG !== 'en' || !importer) return null;
      const r = await this.resolve(source, importer, { ...opts, skipSelf: true });
      const twin = r && !r.external ? twinOf(r.id.split('?')[0]) : null;
      if (!twin || twin === importer.split('?')[0]) return null;
      return twin;
    },
    transformIndexHtml(html) {
      if (LANG !== 'en') return html;
      const map = JSON.parse(readFileSync(new URL('./index.en.json', import.meta.url), 'utf8')) as Record<
        string,
        string
      >;
      let out = html.replace('<html lang="de">', '<html lang="en">');
      for (const [de, en] of Object.entries(map)) {
        if (!out.includes(de)) throw new Error(`index.en.json: „${de}“ steht nicht in index.html`);
        out = out.split(de).join(en);
      }
      return out;
    },
  };
}

export default defineConfig({
  // Relative Pfade, damit die Seite unter https://tnd00.github.io/schnautz/ und lokal gleich funktioniert
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    langTwins(),
    // src/content/version.ts liest nur die Version, sonst führe die ganze package.json im Einstieg mit (0,6 kB gzip)
    {
      name: 'nur-version',
      apply: 'build',
      enforce: 'pre',
      load: (id: string) => (id === PKG ? JSON.stringify({ version: pkg.version }) : null),
    },
    /*
     * Haupt-CSS ohne Blockieren laden: Sonst bleibt die Seite bei langsamem Netz leer, bis es da ist, obwohl der
     * Ladebildschirm aus index.html schon stehen könnte. Ohne Inline-Handler (CSP, W43): cssReady in
     * src/ui/loading.ts schaltet den vorgeladenen Link auf stylesheet, main.ts startet erst, wenn es angekommen ist.
     */
    {
      name: 'css-preload',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html) =>
          html.replace(
            /<link rel="stylesheet"( crossorigin)? href="([^"]+\.css)">/g,
            (_, co: string | undefined, href: string) =>
              `<link rel="preload" as="style"${co ?? ''} href="${href}" data-css>` +
              `<noscript><link rel="stylesheet"${co ?? ''} href="${href}"></noscript>`,
          ),
      },
    },
    /*
     * Content Security Policy (W43), nur im Bau, der Dev-Server bleibt frei. Kein Skript außer eigenen Dateien, keine
     * Rahmen, Formulare oder Plugins. Netz nur zu den eigenen Diensten. Die Rückschleife bleibt offen für die Tests mit
     * eigenem PeerServer (?peerhost=127.0.0.1), damit sie genau diesen Bau prüfen. Stile bleiben inline erlaubt.
     */
    {
      name: 'csp',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html) =>
          html.replace(
            '<meta charset="utf-8" />',
            `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
          ),
      },
    },
    {
      name: 'version-json',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version: pkg.version, build: BUILD_ID, bridge: BRIDGE_VERSION }),
        });
      },
    },
  ],
  build: {
    target: 'es2022',
    // Ohne Source Maps, auch im Bau der App (W49). Zum Messen: npx vite build --sourcemap
    sourcemap: false,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // Die Zufallspartien (tausende ganze Spiele) rechnen synchron, Vitest kann sie nicht abbrechen und vergleicht nur
    // hinterher mit der Grenze. Unter Last (andere Sitzungen, Simulator) brauchen sie ein Vielfaches, eine knappe
    // Grenze meldet dann falsch rot. Gegen Hänger schützen die Schrittgrenzen in den Schleifen
    testTimeout: 600_000,
  },
});
