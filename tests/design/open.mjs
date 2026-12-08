/*
 * Offene Tische (2.16): Startseite mit Link, Bogen „Offene Tische“ (leer, 3, 20), Lobby als Gastgeber und Gast am
 * offenen Tisch, Bogen „Melden oder blockieren“ mit 8 Leuten, Bogen „Kurzsprüche“ am Tisch. Misst Scrollen,
 * Überlappen und Abschneiden (measure und verdict aus lib.mjs, dazu die Prüfung der Bögen unten) in vier Größen und
 * drei Looks. Das Verzeichnis ist per page.route ersetzt, es geht nie etwas ins echte Netz.
 *
 *   node tests/design/open.mjs --serve --port=4332 --peer=9132 --out=DIR [--sizes=390x844,...] [--only=tables3,quick]
 *
 * Ohne --look und --theme laufen Sticker, Sticker dunkel und Legacy. Ausgabe: summary.txt (Zustand, Größe, Look,
 * Befund), open.json und shots/ (je Zustand ein Bild in 390x844 Sticker, sonst nur zu Befunden).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LONG_GUEST,
  LOOKS,
  START,
  OUT,
  THEMES,
  arg,
  context,
  fillSeats,
  hostTable,
  joinTable,
  launch,
  lobbyTab,
  longNames,
  measure,
  isPhoneSize,
  poll,
  save,
  serve,
  sizeList,
  sleep,
  startGame,
  verdict,
  view,
  watchErrors,
} from './lib.mjs';

const sizes = sizeList(arg('sizes', '390x844,375x548,360x640,1280x860'));
const only = arg('only', '').split(',').filter(Boolean);
const want = (s) => !only.length || only.includes(s);
const looks =
  LOOKS[0] || THEMES[0]
    ? LOOKS.flatMap((look) => THEMES.map((theme) => ({ look, theme, tag: [look, theme].filter(Boolean).join('-') })))
    : [
        { look: 'sticker', theme: 'light', tag: 'sticker' },
        { look: 'sticker', theme: 'dark', tag: 'sticker-dunkel' },
        { look: 'legacy', theme: 'light', tag: 'legacy' },
      ];

const GAMES_ = ['shithead', 'durak', 'cabo', 'schnautz'];
const LONGHOST = (i) => `Gastgeber-Name${String(i).padStart(2, '0')}`.slice(0, 16);
const stubRows = (n) =>
  Array.from({ length: n }, (_, i) => ({
    code: `T${String(i).padStart(4, '0')}`,
    spiel: GAMES_[i % 4],
    frei: 1 + (i % 6),
    plaetze: 8,
    laeuft: i % 3 === 2,
    gastgeber: LONGHOST(i),
    kennung: `k${i}`,
  }));

/** Prüfung eines offenen Bogens in #modal: Lage, Scrollen, abgeschnittene Texte, Überlappung in einer Zeile */
const sheetCheck = (_expectScroll) =>
  function inPage(expect) {
    const out = [];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const paper = document.querySelector('#modal .paper');
    if (!paper) return ['Bogen fehlt'];
    const name = (el) =>
      el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')}`;
    const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const pr = paper.getBoundingClientRect();
    if (pr.top < -1 || pr.bottom > H + 4 || pr.left < -1 || pr.right > W + 1)
      out.push(
        `Bogen ragt aus dem Bild (${Math.round(pr.top)} bis ${Math.round(pr.bottom)}, ${Math.round(pr.left)} bis ${Math.round(pr.right)})`,
      );
    for (const el of [paper, ...paper.querySelectorAll('*')]) {
      if (!shown(el)) continue;
      const oy = getComputedStyle(el).overflowY;
      const over = el.scrollHeight - el.clientHeight;
      if (over > 1 && oy !== 'visible' && !(oy === 'hidden' && el !== paper && over <= 1))
        out.push(
          expect && ['auto', 'scroll'].includes(oy)
            ? `info: ${name(el)} scrollt ${over} px (erwartet)`
            : `${name(el)} ${['auto', 'scroll'].includes(oy) ? 'scrollt' : 'schneidet'} ${over} px`,
        );
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).display !== 'inline')
        out.push(`${name(el)} quer ${el.scrollWidth}>${el.clientWidth}`);
    }
    const texts = paper.querySelectorAll('button, .oname, .rl small, .ogame, .oempty, .onote, .ofoot, h2, h3');
    for (const el of texts) {
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1) continue;
      if (r.left < pr.left - 1 || r.right > pr.right + 1)
        out.push(`${name(el)} "${el.textContent.trim().slice(0, 16)}" ragt seitlich aus dem Bogen`);
      let scroller = el.parentElement;
      while (scroller && scroller !== paper && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY))
        scroller = scroller.parentElement;
      const inScroll = scroller && scroller !== paper;
      if (!inScroll && (r.top < pr.top - 1 || r.bottom > pr.bottom + 1))
        out.push(`${name(el)} ragt oben oder unten aus dem Bogen`);
    }
    for (const row of paper.querySelectorAll('.orow')) {
      const parts = [...row.querySelectorAll('.ojoin, .oname, .oacts > button, .owhy:not([hidden]) button')].filter(
        shown,
      );
      const rects = parts.map((p) => [p, p.getBoundingClientRect()]);
      for (let a = 0; a < rects.length; a++)
        for (let b = a + 1; b < rects.length; b++) {
          const [pa, ra] = rects[a];
          const [pb, rb] = rects[b];
          if (pa.contains(pb) || pb.contains(pa)) continue;
          const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (w > 1 && h > 1)
            out.push(
              `Überlappung ${name(pa)} / ${name(pb)} ${Math.round(w)}x${Math.round(h)} px in ${row.dataset.code ?? row.dataset.id}`,
            );
        }
    }
    return out;
  };

const rows = [];
const errors = [];
const shotsDir = join(OUT, 'shots');
mkdirSync(shotsDir, { recursive: true });

/** Eine Messung: Befunde sammeln, Bild bei Befund oder (390x844, Sticker hell) immer */
async function check(page, st, state, keys, { sheet = false, expectScroll = false } = {}) {
  const m = await measure(page, ['#btn-open', '#lc-note', '#btn-open-list', '#chatquick']);
  const bad = verdict(m, keys, { table: true });
  const found = bad === 'ok' ? [] : bad.split(', ');
  if (sheet) found.push(...(await page.evaluate(sheetCheck(expectScroll), expectScroll)));
  const real = found.filter((f) => !f.startsWith('info:'));
  const r = { state, size: st.size, look: st.tag, befund: real, info: found.filter((f) => f.startsWith('info:')) };
  rows.push(r);
  const hero = st.size === '390x844' && st.tag === 'sticker';
  if (real.length || hero) {
    const file = `${state}-${st.size}-${st.tag}.png`;
    await page.screenshot({ path: join(shotsDir, file) });
    r.shot = file;
  }
  console.log(`${state.padEnd(16)} ${st.size.padEnd(9)} ${st.tag.padEnd(14)} ${real.length ? real.join(' | ') : 'ok'}`);
  return m;
}

/** Zustand sicher ausführen, ein Fehler dort ist selbst ein Befund */
async function step(st, state, fn) {
  if (!want(state)) return;
  try {
    await fn();
  } catch (e) {
    rows.push({
      state,
      size: st.size,
      look: st.tag,
      befund: [`Zustand nicht erreicht: ${String(e.message).split('\n')[0]}`],
      info: [],
    });
    console.log(
      `${state.padEnd(16)} ${st.size.padEnd(9)} ${st.tag.padEnd(14)} FEHLER ${String(e.message).split('\n')[0]}`,
    );
  }
}

async function stubNet(ctx, ref) {
  await ctx.route('**/rest/v1/rpc/**', (route) => {
    const url = route.request().url();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'content-type': 'application/json',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const fn = url.split('/rpc/')[1];
    const body = fn === 'offene_tische' ? ref.rows : fn === 'tisch_melden' ? { gesperrt: [] } : {};
    return route.fulfill({ status: 200, headers, body: JSON.stringify(body) });
  });
  // Nur localhost mit Schlüssel darf das Verzeichnis rufen (dirAllowed)
  await ctx.addInitScript(() => localStorage.setItem('schnautz:dirtest', JSON.stringify('1')));
}

const stop = await serve();
const browser = await launch();
try {
  for (const v of looks)
    for (const size of sizes) {
      const st = { size, tag: v.tag };
      const phone = isPhoneSize(size);
      const ref = { rows: [] };
      // 1. Startseite und Bogen „Offene Tische“
      const c0 = await context(browser, size, v);
      await stubNet(c0, ref);
      const p0 = watchErrors(await c0.newPage(), 'start', errors);
      await p0.goto(START);
      await sleep(600);
      await step(st, 'start', async () => {
        // Am Handy zeigt die Startseite erst den Knopf zum Spielen, der Link steht im Formular dahinter
        const play = await p0.locator('.playbtn').isVisible();
        if (!play) return void (await check(p0, st, 'start', ['#btn-open-list']));
        await check(p0, st, 'start', []);
        await p0.click('.playbtn');
        await sleep(500);
        await check(p0, st, 'start-form', ['#btn-open-list']);
      });
      for (const [n, key] of [
        [0, 'tables0'],
        [3, 'tables3'],
        [20, 'tables20'],
      ])
        await step(st, key, async () => {
          ref.rows = stubRows(n);
          await p0.evaluate(() => (document.querySelector('#modal').innerHTML = ''));
          // Auf dem Handy liegt der Link hinter dem Startformular, notfalls per Klick im Skript
          await p0
            .locator('#btn-open-list')
            .click({ timeout: 5000 })
            .catch(() => p0.evaluate(() => document.querySelector('#btn-open-list').click()));
          await poll(
            () =>
              p0.evaluate(
                () =>
                  !!document.querySelector(
                    '#modal .olist .orow, #modal .olist .oempty:not(:only-child), #modal .olist .oempty',
                  ) && !/Einen Moment/.test(document.querySelector('#modal .olist')?.textContent ?? 'Einen Moment'),
              ),
            { what: 'Liste' },
          );
          await sleep(300);
          await check(p0, st, key, [], { sheet: true, expectScroll: n === 20 });
        });
      await c0.close();

      // 2. Lobby als Gastgeber (offen, 8 Plätze) und als Gast
      const hctx = await context(browser, size, v);
      await stubNet(hctx, { rows: [] });
      const host = watchErrors(await hctx.newPage(), 'host', errors);
      let gctx = null;
      try {
        const code = await hostTable(host, 'Tahna-Kristoffer', { clockOff: true });
        await host
          .click('#btn-open', { timeout: 5000 })
          .catch(() => host.evaluate(() => document.querySelector('#btn-open').click()));
        await poll(async () => (await view(host))?.rules?.open, { what: 'Tisch offen' });
        await fillSeats(host, 8);
        await longNames(host);
        await sleep(300);
        await step(st, 'lobby-host', async () => {
          const seen = new Set();
          for (const tab of phone ? ['table', 'game', 'table'] : ['both']) {
            if (tab !== 'both') await lobbyTab(host, tab);
            const m = await check(host, st, 'lobby-host', ['.lfoot']);
            for (const k of ['#btn-open', '#lc-note']) if (m.boxes[k]) seen.add(k);
          }
          for (const k of ['#btn-open', '#lc-note'])
            if (!seen.has(k))
              rows.push({
                state: 'lobby-host',
                size,
                look: v.tag,
                // Der Satz fällt bei Platznot weg (fitLobby, Stufe f1), das ist gewollt, aber ohne Erklärung
                befund: k === '#lc-note' ? [] : [`${k} in keinem Reiter sichtbar`],
                info: k === '#lc-note' ? ['info: #lc-note entfällt (Stufe f1)'] : [],
              });
        });
        await step(st, 'lobby-guest', async () => {
          gctx = await context(browser, size, v);
          await stubNet(gctx, { rows: [] });
          const guest = watchErrors(await gctx.newPage(), 'gast', errors);
          await joinTable(guest, code, LONG_GUEST);
          await poll(async () => (await view(host))?.players.filter((p) => !p.bot).length === 2, {
            timeout: 45_000,
            what: 'Gast sitzt',
          });
          await sleep(500);
          const seen = new Set();
          for (const tab of phone ? ['table', 'game', 'table'] : ['both']) {
            if (tab !== 'both') await lobbyTab(guest, tab);
            const m = await check(guest, st, 'lobby-guest', ['.lfoot']);
            for (const k of ['#btn-open', '#lc-note']) if (m.boxes[k]) seen.add(k);
          }
          if (!seen.has('#btn-open'))
            rows.push({
              state: 'lobby-guest',
              size,
              look: v.tag,
              befund: ['#btn-open in keinem Reiter sichtbar'],
              info: [],
            });
        });
        // 3. Melden oder blockieren mit 8 Leuten: alle KIs werden zu Menschen mit Gerätekennung (nur zum Messen)
        await step(st, 'report', async () => {
          await host.evaluate(() => {
            const s = window.__schnautz;
            let k = 0;
            for (const p of s.H.st.players)
              if (p.id !== s.H.st.host) {
                p.bot = false;
                p.dh = `dh${k++}`;
              }
            s.H.st.n++;
            s.hostCommit();
          });
          await sleep(400);
          await host.click('#btn-menu');
          await host.click('#menu-report');
          await host.locator('#modal .paper.oreport').waitFor();
          await sleep(300);
          await check(host, st, 'report', [], { sheet: true, expectScroll: true });
          // Auswahl des Grunds an einer Zeile offen
          await host.locator('#modal .orow [data-o="rep"]').first().click();
          await sleep(200);
          await check(host, st, 'report-grund', [], { sheet: true, expectScroll: true });
        });
        // 4. Kurzsprüche am Tisch
        await step(st, 'quick', async () => {
          await host.evaluate(() => (document.querySelector('#modal').innerHTML = ''));
          await host.evaluate(() => {
            const s = window.__schnautz;
            for (const p of s.H.st.players) if (p.id !== s.H.st.host) p.bot = true;
            s.H.st.n++;
            s.hostCommit();
          });
          await startGame(host);
          await sleep(1500);
          await check(host, st, 'tisch-offen', []);
          // Am Handy liegt der Chat hinter dem runden Knopf unten rechts
          if (await host.locator('#logfab').isVisible()) {
            await host.click('#logfab');
            await sleep(500);
            await check(host, st, 'chat-offen', []);
          }
          await host.locator('#chatquick').click();
          await host.locator('#modal .paper.oquicks').waitFor();
          await sleep(300);
          await check(host, st, 'quick', [], { sheet: true });
        });
      } catch (e) {
        rows.push({
          state: 'aufbau',
          size,
          look: v.tag,
          befund: [`Aufbau gescheitert: ${String(e.message).split('\n')[0]}`],
          info: [],
        });
        console.log(`aufbau ${size} ${v.tag} FEHLER ${String(e.message).split('\n')[0]}`);
      }
      await hctx.close();
      if (gctx) await gctx.close();
    }
} finally {
  await browser.close();
  await stop();
}

const bad = rows.filter((r) => r.befund.length);
const lines = [
  `Offene Tische: ${rows.length} Messungen, ${bad.length} mit Befund, ${errors.length} Fehler der Seite`,
  '',
];
for (const r of bad)
  for (const b of r.befund)
    lines.push(`${r.state} | ${r.size} | ${r.look} | ${b}${r.shot ? ` | shots/${r.shot}` : ''}`);
lines.push('', 'Info:');
for (const r of rows) for (const i of r.info) lines.push(`${r.state} | ${r.size} | ${r.look} | ${i}`);
if (errors.length) lines.push('', 'Fehler der Seite:', ...[...new Set(errors)].slice(0, 30));
writeFileSync(join(OUT, 'summary.txt'), lines.join('\n') + '\n');
save('open.json', { rows, errors });
console.log(`\n${lines[0]}. Ergebnis: ${join(OUT, 'summary.txt')}`);
process.exitCode = bad.length || errors.length ? 1 : 0;
