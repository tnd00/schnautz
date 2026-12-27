import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/*
 * Ende-zu-Ende-Tests: echte Browser spielen über WebRTC gegeneinander.
 * Ein lokaler PeerServer ersetzt den öffentlichen Vermittlungsserver, damit die Tests offline laufen.
 * Lokal kann PW_CHROME auf ein installiertes Chrome zeigen, sonst nimmt Playwright sein eigenes Chromium.
 * PW_PORT, PEER_PORT und PW_DIST erlauben mehrere Läufe nebeneinander (eigene Ports, eigener Build-Ordner).
 * PW_FAST=1 baut ohne Typprüfung, damit halbfertige Dateien anderer Arbeiten einen Einzellauf nicht blockieren.
 * PW_LOOK, PW_DECK und PW_THEME legen schnautz:design, schnautz:deck und schnautz:theme für alle Specs vorab in
 * localStorage (fit.spec prüft zusätzlich, ob der Look ankommt). Ohne sie gilt der Standard, Sticker mit Vinyl.
 * PW_LANG=en baut den englischen Web-Teil (VITE_LANG, Zwillinge *.en.ts), am besten mit eigenem PW_DIST.
 *
 * Lokal liegen Build und Ausgaben ohne PW_DIST und PW_OUT im temporären Ordner des Systems, je Port getrennt: Das Repo
 * kann in einem synchronisierten Ordner liegen (iCloud), der jeden Build sonst mitschreibt. Die CI bleibt bei dist.
 */
const LOCAL = process.env.CI ? null : join(tmpdir(), 'schnautz-pw');
const PORT = Number(process.env.PW_PORT ?? 4173);
const PEER_PORT = Number(process.env.PEER_PORT ?? 9000);
const DIST = process.env.PW_DIST ?? (LOCAL ? join(LOCAL, `dist-${PORT}`) : 'dist');
const LANG = process.env.PW_LANG === 'en' ? 'VITE_LANG=en ' : '';
const BUILD = process.env.PW_FAST
  ? `${LANG}npx vite build --outDir ${DIST} --emptyOutDir`
  : `${LANG}npm run build -- --outDir ${DIST}`;
// Chrome verweigert seine Sandbox als root (CI-Container); auf dem Mac bleibt sie an
const noSandbox = !!process.env.CI || process.getuid?.() === 0;
const PRESET = [
  ['schnautz:design', process.env.PW_LOOK],
  ['schnautz:deck', process.env.PW_DECK],
  ['schnautz:theme', process.env.PW_THEME],
  // Kosmetik Stufe 3 (Name ohne Präfix, etwa PW_KD=gold PW_KR=holo), dazu PW_THEME und PW_DECK passend setzen
  ['schnautz:kd', process.env.PW_KD],
  ['schnautz:kr', process.env.PW_KR],
].flatMap(([name, v]) => (v ? [{ name: name as string, value: JSON.stringify(v) }] : []));

export default defineConfig({
  testDir: 'tests/e2e',
  // Eigener Ordner je Lauf, damit parallele Läufe sich nicht die Ausgaben löschen (PW_OUT)
  outputDir: process.env.PW_OUT ?? (LOCAL ? join(LOCAL, `out-${PORT}`) : 'test-results'),
  timeout: 5 * 60_000,
  expect: { timeout: 20_000 },
  // Dateien laufen nebeneinander, Tests einer Datei nacheinander. Lokal vier Worker (12 Kerne), in der CI zwei
  // (öffentliche Runner haben vier Kerne). Mehr kippt unter Last die Tests, die auf Zeit spielen (4er-Fenster,
  // Werfen, Vorspulen). PW_WORKERS stellt es um.
  fullyParallel: false,
  workers: Number(process.env.PW_WORKERS ?? (process.env.CI ? 2 : 4)),
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    ...(PRESET.length
      ? { storageState: { cookies: [], origins: [{ origin: `http://127.0.0.1:${PORT}`, localStorage: PRESET }] } }
      : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PW_CHROME || undefined,
      // Lokale IP-Adressen statt mDNS-Namen, sonst finden sich die Browser ohne STUN nicht
      args: [
        '--disable-features=WebRtcHideLocalIpsWithMdns',
        // Damit der Audio-Kontext fürs Soundboard auch ohne echten Tipp läuft
        '--autoplay-policy=no-user-gesture-required',
        ...(noSandbox ? ['--no-sandbox'] : []),
      ],
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Ziehen zusätzlich in WebKit (Plan 2.8 Tor G4), lokal wie in der CI nur mit PW_WEBKIT=1 (dazu einmalig
    // `npx playwright install webkit`): nur Dateien mit „drag“ im Namen und Tests mit @drag, ohne die
    // Chromium-Schalter. Zeigerereignisse gehen dort synthetisch (tests/e2e/drag.ts), npm run test:e2e bleibt Chromium
    ...(!process.env.PW_WEBKIT
      ? []
      : [
          {
            name: 'webkit',
            // Nur Prüfzweig: PW_WEBKIT=voll fährt alle Tests, ihre Kontexte setzen Größe und Touch selbst
            ...(process.env.PW_WEBKIT === 'voll'
              ? { use: { ...devices['Desktop Safari'], launchOptions: {} } }
              : {
                  use: { ...devices['iPhone 13'], launchOptions: {} },
                  grep: [/@drag\b/, /drag[\w-]*\.spec\.ts/],
                }),
          },
        ]),
  ],
  webServer: [
    {
      command: 'node tests/e2e/peer-server.js',
      port: PEER_PORT,
      env: { PEER_PORT: String(PEER_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      // --bypass-lock: Seit Vite 8.4 ginge sonst nur ein Lauf je Ordner, auch mit eigenen Ports
      command: `${BUILD} && npx vite preview --outDir ${DIST} --host 127.0.0.1 --port ${PORT} --strictPort --bypass-lock`,
      port: PORT,
      // Immer frisch bauen, sonst testet man womöglich einen alten Stand
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
