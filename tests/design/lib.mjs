/*
 * Gemeinsame Bausteine für die Mess-Skripte in tests/design. Sie laufen ohne Testrunner gegen einen Dev-Server und
 * einen lokalen PeerServer und messen, ob am Bildschirm etwas scrollt oder abgeschnitten wird. Aufrufe stehen in
 * README.md im selben Ordner.
 *
 * Einstellungen per Argument oder Umgebung (Argument gewinnt):
 *   --app=URL   APP        Seite, sonst http://127.0.0.1:<port>/
 *   --port=N    PORT       Port des Dev-Servers, Standard 5173
 *   --peer=N    PEER_PORT  Port des PeerServers, Standard 9000
 *   --out=DIR   OUT        Ausgabeordner für JSON und Aufnahmen, Standard im Temp-Ordner des Systems
 *   --serve     SERVE=1    Dev-Server und PeerServer selbst starten und am Ende beenden
 *   --reduce    REDUCE=1   „Bewegung reduzieren“ einschalten
 *   --headed    HEADED=1   Browser sichtbar
 *   --look=L    LOOK       Look vor dem Laden setzen (schnautz:design), Liste wie sticker,legacy erlaubt
 *   --deck=D    DECK       Kartendeck vor dem Laden setzen (schnautz:deck), vinyl oder classic
 *   --theme=T   THEME      Thema vor dem Laden setzen (schnautz:theme), Liste wie light,dark erlaubt
 *   --kd=N      KD         Kosmetik-Design vor dem Laden setzen (schnautz:kd), etwa gold
 *   --kr=N      KR         Kosmetik-Rücken vor dem Laden setzen (schnautz:kr), etwa holo
 *               PW_CHROME  eigenes Chrome statt des Chromiums von Playwright
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overlapFindings } from '../e2e/overlap.ts';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Wert eines Arguments `--name=wert`, sonst der Standard. */
export const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
/** Schalter `--name` oder Umgebungsvariable. */
export const flag = (name, env) => process.argv.includes(`--${name}`) || (!!env && !!process.env[env]);

export const PORT = Number(arg('port', process.env.PORT ?? 5173));
export const PEER_PORT = Number(arg('peer', process.env.PEER_PORT ?? 9000));
export const APP = arg('app', process.env.APP ?? `http://127.0.0.1:${PORT}/`);
export const START = `${APP}?peerhost=127.0.0.1&peerport=${PEER_PORT}&noice=1`;
export const OUT = resolve(arg('out', process.env.OUT ?? join(tmpdir(), 'schnautz-design')));
const REDUCE = flag('reduce', 'REDUCE');

/**
 * Look und Thema als Liste aus `--look=sticker,legacy` und `--theme=light,dark`. Ohne Angabe steht dort `null`, dann
 * setzt `context()` nichts und die Seite nimmt ihren Standard (so laufen alte Aufrufe unverändert).
 */
const list = (name, env) => {
  const v = arg(name, process.env[env] ?? '');
  return v ? v.split(',').filter(Boolean) : [null];
};
export const LOOKS = list('look', 'LOOK');
/** Ein Deck für den ganzen Lauf, ohne Angabe der Standard der Seite */
export const DECK = arg('deck', process.env.DECK ?? '') || null;
export const THEMES = list('theme', 'THEME');
/** Kosmetik Stufe 3: Design und Rücken ohne Präfix (`--kd=gold`, `--kr=holo`), Thema und Deck passend dazu setzen */
export const KD = arg('kd', process.env.KD ?? '') || null;
export const KR = arg('kr', process.env.KR ?? '') || null;

/**
 * Alle Paare aus Look und Thema. `tag` hängt an Dateinamen (leer, wenn beides fehlt), etwa `legacy-dark`.
 */
export function variants() {
  const out = [];
  for (const look of LOOKS)
    for (const theme of THEMES) out.push({ look, theme, tag: [look, theme].filter(Boolean).join('-') });
  return out;
}

if (!relative(REPO, OUT).startsWith('..')) console.warn(`Achtung: Ausgabe ${OUT} liegt im Repo`);

/** Messreihe aus Plan 1.4, dazu die älteren Handygrößen aus der Memory. */
export const SIZES = {
  phone: ['390x844', '390x740', '412x760', '375x780', '375x548', '360x640'],
  phoneAll: ['390x844', '390x740', '390x700', '390x664', '412x760', '375x780', '375x600', '375x548', '360x640'],
  desktop: ['1280x860', '1280x720', '1024x768'],
};

/** `all`, `phone`, `phoneAll`, `desktop` oder eine Liste wie `390x844,1280x720`. */
export function sizeList(s) {
  if (s === 'all') return [...SIZES.phone, ...SIZES.desktop];
  return SIZES[s] ?? s.split(',');
}

export const parseSize = (s) => {
  const [width, height] = s.split('x').map(Number);
  return { width, height };
};
/** Bis 960 px gilt die Handy-Aufteilung am Tisch. */
export const isPhoneSize = (s) => parseSize(s).width <= 960;

/** Härtefall: 16 Zeichen lange Namen */
export const LONG_GUEST = flag('wide') ? 'W'.repeat(16) : 'Bartholomäus-Kim';

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function poll(fn, { timeout = 20_000, every = 150, what = 'Bedingung' } = {}) {
  const t0 = Date.now();
  for (;;) {
    const r = await fn();
    if (r) return r;
    if (Date.now() - t0 > timeout) throw new Error(`Zeitgrenze: ${what}`);
    await sleep(every);
  }
}

const portOpen = (port) =>
  new Promise((ok) => {
    const s = connect(port, '127.0.0.1');
    s.once('connect', () => {
      s.destroy();
      ok(true);
    });
    s.once('error', () => ok(false));
  });

/**
 * Dev-Server und PeerServer auf den eingestellten Ports starten, wenn `--serve` gesetzt ist. Gibt eine Funktion
 * zurück, die beide wieder beendet. Ohne `--serve` müssen beide schon laufen.
 */
export async function serve() {
  if (!flag('serve', 'SERVE')) return async () => undefined;
  const procs = [
    spawn('node', ['tests/e2e/peer-server.js'], {
      cwd: REPO,
      env: { ...process.env, PEER_PORT: String(PEER_PORT) },
      stdio: 'ignore',
      detached: true,
    }),
    spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
      cwd: REPO,
      stdio: 'ignore',
      detached: true,
    }),
  ];
  const stop = async () => {
    for (const p of procs) {
      try {
        process.kill(-p.pid, 'SIGTERM');
      } catch {
        // schon beendet
      }
    }
  };
  try {
    await poll(async () => (await portOpen(PEER_PORT)) && (await portOpen(PORT)), {
      timeout: 30_000,
      every: 250,
      what: `Server auf ${PORT} und ${PEER_PORT}`,
    });
  } catch (e) {
    await stop();
    throw e;
  }
  return stop;
}

export async function launch() {
  return chromium.launch({
    executablePath: process.env.PW_CHROME || undefined,
    headless: !flag('headed', 'HEADED'),
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'],
  });
}

/**
 * Kontext passend zur Größe: bis 960 px wie ein Handy (Touch, isMobile), sonst wie ein PC. Dev-Menü frei. Mit
 * `look`, `deck` oder `theme` stehen `schnautz:design`, `schnautz:deck` und `schnautz:theme` vor dem ersten Laden im
 * Speicher (als JSON wie bei `LS.set`), ohne bleibt der Speicher, wie er ist. `all` zeigt auch Spiele im Bau.
 */
export async function context(browser, size, { look = null, theme = null, deck = DECK, all = false } = {}) {
  const phone = isPhoneSize(size);
  const ctx = await browser.newContext({
    viewport: parseSize(size),
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: REDUCE ? 'reduce' : 'no-preference',
  });
  await ctx.addInitScript(
    ([l, k, t, kd, kr, all]) => {
      localStorage.setItem('schnautz:dev', 'true');
      if (l) localStorage.setItem('schnautz:design', JSON.stringify(l));
      if (k) localStorage.setItem('schnautz:deck', JSON.stringify(k));
      if (t) localStorage.setItem('schnautz:theme', JSON.stringify(t));
      if (kd) localStorage.setItem('schnautz:kd', JSON.stringify(kd));
      if (kr) localStorage.setItem('schnautz:kr', JSON.stringify(kr));
      if (all) localStorage.setItem('schnautz:allgames', 'true');
    },
    [look, deck, theme, KD, KR, all],
  );
  return ctx;
}

/** Fehler der Seite sammeln. */
export function watchErrors(page, label, list) {
  page.on('pageerror', (e) => list.push(`[${label}] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') list.push(`[${label}] console: ${m.text()}`);
  });
  page.on('dialog', (d) => {
    list.push(`[${label}] Dialog: ${d.message()}`);
    void d.dismiss();
  });
  return page;
}

export const view = (page) =>
  page.evaluate(() => {
    const v = window.__schnautz?.App.view;
    return v ? JSON.parse(JSON.stringify(v)) : null;
  });

export async function lobbyTab(page, tab) {
  if (await page.locator('#lobby-tabs').isVisible()) await page.click(`[data-act=ltab][data-t=${tab}]`);
  await sleep(120);
}

/** Aktion beim Gastgeber für einen Platz (sonst für sich selbst), wie sie über das Netz käme. */
export async function hostAct(page, pid, a) {
  return page.evaluate(
    ([p, x]) => {
      const s = window.__schnautz;
      const e = s.act(s.H.st, p ?? s.App.me, x);
      if (!e) s.hostCommit();
      return e ? String(e) : null;
    },
    [pid, a],
  );
}

/** Tisch aufmachen wie hostTable in tests/e2e/helpers.ts, Zeitlimit aus. */
export async function hostTable(page, name = 'Tahna', { clockOff = true } = {}) {
  await page.goto(START);
  if (await page.locator('.playbtn').isVisible()) await page.click('.playbtn');
  await page.fill('#name', name);
  await page.click('#btn-host');
  await page.locator('#scr-lobby').waitFor({ state: 'visible' });
  const code = await page.evaluate(() => window.__schnautz?.App.code ?? '');
  if (clockOff) await setRules(page, { turnSecs: 0 });
  return code;
}

/** Regeln direkt beim Gastgeber setzen, ohne den Bogen Einstellungen. */
export async function setRules(page, rules) {
  const e = await hostAct(page, null, { type: 'rules', rules });
  if (e) throw new Error(`Regeln: ${e}`);
  await sleep(150);
}

export async function chooseGame(page, game) {
  const e = await hostAct(page, null, { type: 'game', game });
  if (e) throw new Error(`Spiel ${game}: ${e}`);
  await poll(async () => (await view(page))?.game === game, { what: `Spiel ${game}` });
}

/** n Plätze einstellen und mit KIs füllen, ohne sich auf das Auffüllen freier Plätze zu verlassen. */
export async function fillSeats(page, n) {
  await setRules(page, { seats: n });
  for (let i = 0; i < 20 && ((await view(page))?.players.length ?? 0) < n; i++) {
    const e = await hostAct(page, null, { type: 'addbot' });
    if (e) throw new Error(`KI dazu: ${e}`);
  }
  await poll(async () => (await view(page))?.players.length === n, { what: `${n} Plätze` });
}

/** Härtefall: alle KIs bekommen 16 Zeichen lange Namen (nur zum Messen, direkt im Spielstand). */
export async function longNames(page, wide = flag('wide')) {
  await page.evaluate((w) => {
    const s = window.__schnautz;
    let k = 0;
    // `--wide`: 16 mal W, der breiteste Name, den das Feld zulässt
    for (const p of s.H.st.players) if (p.bot) p.name = w ? 'W'.repeat(16) : `Wolfgang-Amadeu${k++}`.slice(0, 16);
    s.H.st.n++;
    s.hostCommit();
  }, wide);
  await sleep(150);
}

export async function startGame(page) {
  const e = await hostAct(page, null, { type: 'start' });
  if (e) throw new Error(`Start: ${e}`);
  await poll(async () => (await view(page))?.phase !== 'lobby', { what: 'Start' });
}

/** Gast tritt per Einladungslink bei. */
export async function joinTable(page, code, name = 'Lena') {
  await page.goto(`${START}#${code}`);
  await page.fill('#name', name);
  await page.click('#btn-join');
  await page.locator('#scr-lobby, #scr-game').first().waitFor({ state: 'visible' });
}

/**
 * Zeitraffer aus dem Dev-Menü (src/dev/menu.ts), etwa sh-any, dk-any, cb-win, sz-win, sz-round oder cb-round. Sucht
 * höchstens 9 Sekunden, deshalb bis zu drei Versuche, bis die Phase passt.
 */
export async function devJump(page, id, phases = ['end', 'over'], watch = page) {
  for (let k = 0; k < 3; k++) {
    await page.click('#btn-menu');
    await page.click('#menu-dev');
    await page.locator(`#modal [data-act=dev][data-dev=${id}]`).click();
    const ok = await poll(async () => phases.includes((await view(watch))?.phase ?? ''), {
      timeout: 15_000,
      what: id,
    }).catch(() => false);
    if (ok) return;
  }
  throw new Error(`Zeitraffer ${id} fand keine passende Partie`);
}

/** Ergebnisblatt abwarten, die Zeremonie notfalls mit einem Tipp überspringen. */
export async function waitResult(page, timeout = 45_000) {
  const t0 = Date.now();
  let tapped = false;
  for (;;) {
    if (
      await page
        .locator('#overlay .result')
        .isVisible()
        .catch(() => false)
    ) {
      await sleep(700);
      return true;
    }
    if (!tapped && Date.now() - t0 > 12_000) {
      await page.mouse.click(10, 10);
      tapped = true;
    }
    if (Date.now() - t0 > timeout) return false;
    await sleep(250);
  }
}

/**
 * Was am Bildschirm zählt, in einem Rutsch gemessen. `doc`: Seite höher oder breiter als das Fenster (bei body
 * overflow hidden heißt das abgeschnitten). `boxes`: Kanten wichtiger Elemente. `inner`: Bereiche, die in sich
 * scrollen oder überlaufen. `panes`: Stufe der Lobby-Bereiche. `tableBottom`: tiefstes sichtbares Element im Tisch.
 * `overlaps`: Überschneidungen am Tisch aus tests/e2e/overlap.ts (wie fitFindings).
 */
export async function measure(page, extra = []) {
  const overlaps = await page.evaluate(overlapFindings);
  const m = await page.evaluate((extraSel) => {
    const H = window.innerHeight;
    const W = window.innerWidth;
    const se = document.scrollingElement;
    const name = (el) =>
      el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')}`;
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        h: Math.round(r.height),
        w: Math.round(r.width),
        inView: r.top >= -1 && r.bottom <= H + 1 && r.left >= -1 && r.right <= W + 1,
      };
    };
    const sels = [
      '.top',
      '#lobby-tabs',
      '.lpane.on',
      '.lfoot',
      '.lgo-start',
      '.lnext',
      '#me',
      '#me .actions',
      '#emotes',
      '#modal .paper',
      '#overlay .result',
      '#overlay .result .rfoot',
      ...extraSel,
    ];
    const boxes = {};
    for (const s of sels) boxes[s] = box(s);
    const inner = [];
    document
      .querySelectorAll('.lpane, .seats, .lgames, .lgc, #overlay .paper, #modal .paper, .side, #opps, #menu')
      .forEach((el) => {
        if (!el.getClientRects().length) return;
        const over = el.scrollHeight - el.clientHeight;
        if (over > 1)
          inner.push({ el: name(el), over, scrolls: ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) });
      });
    const panes = [...document.querySelectorAll('#scr-lobby .lpane')]
      .filter((p) => p.getClientRects().length)
      .map((p) => ({
        pane: p.dataset.pane,
        level: Math.max(0, ...[...p.classList].filter((c) => /^f\d$/.test(c)).map((c) => Number(c.slice(1)))),
        fscroll: p.classList.contains('fscroll'),
        hidden: p.scrollHeight - p.clientHeight,
      }));
    let tableBottom = null;
    const table = document.querySelector('#table');
    if (document.querySelector('#scr-game')?.getClientRects().length && table) {
      tableBottom = { bottom: 0, who: '' };
      table.querySelectorAll('*').forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none' || cs.position === 'fixed') return;
        const r = el.getBoundingClientRect();
        if (r.width && r.height && r.bottom > tableBottom.bottom)
          tableBottom = { bottom: Math.round(r.bottom), who: name(el) };
      });
    }
    // Eckaufkleber und Etiketten über der Gegnerkachel: oben oder unten abgeschnitten oder übereinander (wie fitFindings)
    const marks = [];
    document.querySelectorAll('.opp .ometa .marks, .opp > .tag').forEach((el) => {
      if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      // Außerhalb des Bildes (Karussell schiebt Kacheln seitlich hinaus) sieht es niemand
      if (r.right <= 0 || r.left >= W) return;
      const who = `${name(el)} an ${el.parentElement?.dataset.pid ?? '?'}`;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const ar = a.getBoundingClientRect();
        if (r.right <= ar.left || r.left >= ar.right) return;
        if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1) {
          marks.push(
            `${who} von ${name(a)} um ${Math.round(Math.max(ar.top - r.top, r.bottom - ar.bottom))} px abgeschnitten`,
          );
          break;
        }
      }
      const tag = el.classList.contains('rmark') && el.parentElement?.querySelector(':scope > .tag');
      if (!tag || !tag.getClientRects().length) return;
      const t = tag.getBoundingClientRect();
      if (r.left < t.right - 1 && t.left < r.right - 1 && r.top < t.bottom - 1 && t.top < r.bottom - 1)
        marks.push(`${who} liegt auf dem Etikett`);
    });
    // Tippfläche: Knöpfe der Knopfreihe nehmen 44 x 44 px an (table.css ::before), gemessen
    // mit elementFromPoint je 1 px innerhalb der Kanten der vergrößerten Fläche. Nur am Handy (Touch): Am PC verkleinert
    // fitDesktop den Tisch, dort zählt die Maus und WCAG 2.5.8 verlangt 24 px
    const taps = [];
    if (W <= 960)
      document.querySelectorAll('#table .actions .btn').forEach((b) => {
        if (!b.getClientRects().length || getComputedStyle(b).visibility === 'hidden') return;
        const r = b.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        // Liegt ein Fenster oder Menü über dem Knopf, gibt es nichts zu tippen
        if (document.elementFromPoint(cx, cy)?.closest('button, .btn') !== b) return;
        const hw = Math.max(r.width, 44) / 2 - 1;
        const hh = Math.max(r.height, 44) / 2 - 1;
        const miss = [
          ['oben', cx, cy - hh],
          ['unten', cx, cy + hh],
          ['links', cx - hw, cy],
          ['rechts', cx + hw, cy],
        ].filter(([, x, y]) => {
          if (x < 0 || y < 0 || x >= W || y >= H) return false;
          return document.elementFromPoint(x, y)?.closest('button, .btn') !== b;
        });
        if (miss.length)
          taps.push(
            `Tippfläche ${b.dataset.act ?? name(b)} ${Math.round(r.height)} px, ${miss.map((m) => m[0]).join('/')} daneben`,
          );
      });
    // Runde Knöpfe am eigenen Platz (Reaktionen, Chat) gegen Kopf und Pille: unter 2 px Abstand ist ein Befund
    document.querySelectorAll('.fab').forEach((f) => {
      const a = f.getBoundingClientRect();
      if (!a.width || getComputedStyle(f).visibility === 'hidden') return;
      document.querySelectorAll('#me :is(.pill, .nm, .marks, .tag)').forEach((p) => {
        const b = p.getBoundingClientRect();
        if (!b.width) return;
        const gap = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
        if (gap < 2) taps.push(`Abstand ${name(f)} / ${name(p)} ${Math.round(gap)} px`);
      });
    });
    return {
      taps,
      marks,
      w: W,
      h: H,
      docH: se.scrollHeight,
      docW: se.scrollWidth,
      vScroll: se.scrollHeight > H + 2,
      hScroll: se.scrollWidth > W + 2,
      boxes,
      inner,
      panes,
      tableBottom,
      tableScale: table?.style.transform || '',
    };
  }, extra);
  return { ...m, overlaps };
}

/** Ergebnisblatt: Überlauf, sichtbare Zeilen über der angehefteten Fußleiste, eigene Zeile und Verlierer. */
export async function sheetInfo(page) {
  return page.evaluate(() => {
    const p = document.querySelector('#overlay .paper.result');
    if (!p) return null;
    const pr = p.getBoundingClientRect();
    const fr = p.querySelector('.rfoot')?.getBoundingClientRect();
    const bottom = fr ? Math.min(pr.bottom, fr.top) : pr.bottom;
    const vis = (el) => (el ? el.getBoundingClientRect().bottom <= bottom + 1 : null);
    const rows = [...p.querySelectorAll('.row')];
    // Kernzahl unter den Minikarten oder über den Rand der Zeile hinaus (Spicker: Wertzeile neben dem Kartenfächer)
    const cover = [];
    for (const row of rows) {
      const core = row.querySelector(':scope > .rcore');
      if (!core?.textContent.trim()) continue;
      const rg = document.createRange();
      rg.selectNodeContents(core);
      const lines = [...rg.getClientRects()].filter((t) => t.width > 0);
      const c = row.querySelector(':scope > .rcards')?.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      const hit =
        c &&
        lines.some(
          (t) => t.right > c.left + 0.5 && t.left < c.right - 0.5 && t.bottom > c.top + 0.5 && t.top < c.bottom - 0.5,
        );
      const out = lines.some((t) => t.right > rr.right + 0.5);
      if (hit || out) cover.push(`Kernzahl ${row.dataset.pid} ${hit ? 'unter Karten' : 'über den Rand'}`);
    }
    return {
      cover,
      over: p.scrollHeight - p.clientHeight,
      rows: `${rows.filter(vis).length}/${rows.length}`,
      me: vis(p.querySelector(`.row[data-pid="${window.__schnautz?.App.me}"]`)),
      loser: vis(p.querySelector('.row.lose')),
      paperBottom: Math.round(pr.bottom),
    };
  });
}

/**
 * Menü ⋯: Lage des Bogens, Überlauf in sich (`over`, bei `overflow: hidden` heißt das abgeschnitten) und jeder
 * sichtbare Eintrag, der nicht ganz im Bogen oder im Fenster liegt (`cut`). `null`, wenn das Menü zu ist.
 */
export async function menuInfo(page) {
  return page.evaluate(() => {
    const m = document.querySelector('#menu');
    if (!m || m.hidden || !m.getClientRects().length) return null;
    const H = window.innerHeight;
    const W = window.innerWidth;
    const r = m.getBoundingClientRect();
    const cut = [];
    for (const b of m.querySelectorAll('.mi')) {
      if (!b.getClientRects().length) continue;
      const q = b.getBoundingClientRect();
      const out =
        q.top < r.top - 1 ||
        q.bottom > r.bottom + 1 ||
        q.top < -1 ||
        q.bottom > H + 1 ||
        q.left < -1 ||
        q.right > W + 1;
      if (out || b.scrollWidth > b.clientWidth + 1) cut.push(b.dataset.act || b.id || b.textContent.trim());
    }
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      h: Math.round(r.height),
      over: m.scrollHeight - m.clientHeight,
      items: [...m.querySelectorAll('.mi')].filter((b) => b.getClientRects().length).length,
      cut,
    };
  });
}

/**
 * Kurzurteil: `ok`, wenn nichts scrollt, nichts unter der Startleiste liegt, die Schlüsselelemente ganz im Bild sind
 * und am Tisch nichts unter den Rand ragt. Fehlt ein Schlüsselelement, ist das ein Befund.
 */
export function verdict(m, keys, { table = true, sheet = null, menu } = {}) {
  const bad = [];
  if (m.vScroll) bad.push(`Seite ${m.docH}>${m.h}`);
  if (m.hScroll) bad.push(`quer ${m.docW}>${m.w}`);
  for (const k of keys) {
    const b = m.boxes[k];
    if (!b) bad.push(`${k} fehlt`);
    else if (!b.inView) bad.push(`${k} ${b.top} bis ${b.bottom}`);
  }
  for (const p of m.panes) {
    if (p.fscroll) bad.push(`${p.pane} fscroll`);
    else if (p.hidden > 1) bad.push(`${p.pane} ${p.hidden}px unter der Startleiste`);
  }
  if (m.marks?.length) bad.push(...m.marks);
  if (m.taps?.length) bad.push(...m.taps);
  if (m.overlaps?.length) bad.push(...m.overlaps);
  if (table && m.tableBottom && m.tableBottom.bottom > m.h + 1)
    bad.push(`Tisch bis ${m.tableBottom.bottom} (${m.tableBottom.who})`);
  if (sheet) {
    if (sheet.over > 1) bad.push(`Blatt scrollt ${sheet.over}px`);
    if (sheet.cover?.length) bad.push(...sheet.cover);
    if (sheet.me === false) bad.push('eigene Zeile verdeckt');
    if (sheet.loser === false) bad.push('Verlierer verdeckt');
  }
  if (menu === null) bad.push('Menü zu');
  else if (menu) {
    if (menu.over > 1) bad.push(`Menü ${menu.over}px abgeschnitten`);
    if (menu.cut.length) bad.push(`Menü schneidet ${menu.cut.join(', ')}`);
  }
  return bad.length ? bad.join(', ') : 'ok';
}

/** Datei im Ausgabeordner schreiben (Ordner wird angelegt). Gibt den Pfad zurück. */
export function save(name, data) {
  const file = join(OUT, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  return file;
}

/** Aufnahme im Ausgabeordner unter shots/, nur mit `--shots`. */
export async function shot(page, name) {
  if (!flag('shots')) return;
  mkdirSync(join(OUT, 'shots'), { recursive: true });
  await page.screenshot({ path: join(OUT, 'shots', `${name}.png`) });
}
