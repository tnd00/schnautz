import { defineConfig } from 'vitest/config';
import pkg from './package.json' with { type: 'json' };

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

/** Jeder Build bekommt eine eigene Kennung. Offene Seiten vergleichen sie mit version.json und melden Updates. */
const BUILD_ID = `${pkg.version}-${Date.now().toString(36)}`;

export default defineConfig({
  // Relative Pfade, damit die Seite unter https://tnd00.github.io/schnautz/ und lokal gleich funktioniert
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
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
          source: JSON.stringify({ version: pkg.version, build: BUILD_ID }),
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
