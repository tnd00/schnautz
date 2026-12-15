/*
 * Menüs mit eigenen Listen aus der App (plaetze-app, MENU_MAX in src/ui/toss.ts). Lobby: eigener Platz (Reaktionen)
 * und Platz des Gasts (Würfe plus „Gastgeber weitergeben“). Tisch: Wurfreihe unter jeder sichtbaren Gegnerkachel,
 * Reaktionsmenü #emotes mit allen drei Reitern. Befund: Knöpfe außerhalb des Kastens oder des Bildes, unter 36 px,
 * gekürzte Namen, Überlappung, Scrollen, eine andere Zahl Reihen als geplant (`want`, gleich volle Reihen) und am Handy
 * Reihen, die nicht als Block mittig im Menü stehen (mehr als 4 px), oder mehr als 16 px zwischen zwei Reihen. Der
 * Anteil leerer Fläche steht nur in der Ausgabe. `--game=durak` misst an einem anderen Tisch (Standard shithead).
 *   node tests/design/menus.mjs [--sizes=360x640,375x548] [--look=sticker,legacy] [--kit=21,12,12|--nokit]
 *     [--shots] [--port] [--peer] [--out]
 * `--kit=e,w,k`: so viele Teile des Katalogs als Liste für Emotes, Würfe und Klänge (Standard alles, MENU_MAX kürzt),
 * `--nokit`: ohne Listen wie auf der Webseite. `GEGEN='<css>'` fügt für Gegenproben einen Stil ein.
 */
import {
  arg,
  chooseGame,
  context,
  fillSeats,
  flag,
  isPhoneSize,
  hostTable,
  joinTable,
  launch,
  lobbyTab,
  longNames,
  OUT,
  parseSize,
  poll,
  save,
  sizeList,
  sleep,
  startGame,
  variants,
  view,
  watchErrors,
} from './lib.mjs';

const sizes = sizeList(arg('sizes', '360x640,375x548,390x844,430x740,1280x860'));
const kit = flag('nokit') ? null : arg('kit', '21,12,12').split(',').map(Number);
const rows = [];
const errors = [];

const KIT = ([e, w, k]) => {
  const s = window.__schnautz;
  const all = (n) => [...Array(n).keys()].map((i) => i.toString(36)).join('');
  for (const p of s.H.st.players) p.cosm = { ...p.cosm, emote: all(e), wurf: all(w), klang: all(k) };
  s.H.st.n++;
  s.hostCommit();
};

/** Kasten `sel`: Knöpfe, Reihen, kleinste Größe, Knöpfe außerhalb des Kastens oder des Bildes, gekürzte Namen */
const boxInfo = (page, sel) =>
  page.evaluate((sel) => {
    const box = document.querySelector(sel);
    if (!box || !box.getClientRects().length) return null;
    const br = box.getBoundingClientRect();
    const bs = [...box.querySelectorAll('button')].filter(
      (b) => b.getClientRects().length && !b.matches('.etab, .emox'),
    );
    const rs = bs.map((b) => b.getBoundingClientRect());
    const W = innerWidth;
    const H = innerHeight;
    const outBox = rs.filter(
      (r) => r.left < br.left - 1 || r.right > br.right + 1 || r.top < br.top - 1 || r.bottom > br.bottom + 1,
    ).length;
    const outView = rs.filter((r) => r.left < 0 || r.right > W || r.top < 0 || r.bottom > H).length;
    const cut = bs
      .map((b) => b.querySelector('small'))
      .filter((s) => s && s.scrollWidth > s.clientWidth + 1)
      .map((s) => s.textContent);
    const overlap = [];
    for (let i = 0; i < rs.length; i++)
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i];
        const b = rs[j];
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
          overlap.push(`${i}/${j}`);
      }
    // Leere Fläche im Menü: Abstand von den Reitern zur ersten Reihe und von der letzten Reihe zum Rand, als Anteil
    const head = box.querySelector(':scope > :is(.etabs, .ehead)')?.getBoundingClientRect();
    const top = Math.min(...rs.map((r) => r.top));
    const bottom = Math.max(...rs.map((r) => r.bottom));
    const empty = head && rs.length ? (top - head.bottom + (br.bottom - bottom)) / br.height : 0;
    // Reihen als Block mittig in ihrer Fläche (.erow) und der Abstand zwischen zwei Reihen
    const er = box.querySelector(':scope > .erow')?.getBoundingClientRect();
    const off = er && rs.length ? Math.round(top - er.top - (er.bottom - bottom)) : 0;
    const tops = [...new Set(rs.map((r) => Math.round(r.top)))].sort((a, b) => a - b);
    const rowGap =
      tops.length > 1
        ? Math.round(tops[1] - Math.max(...rs.filter((r) => Math.round(r.top) === tops[0]).map((r) => r.bottom)))
        : 0;
    return {
      n: bs.length,
      empty: +empty.toFixed(2),
      off,
      rowGap,
      host: !!box.querySelector('.pkhost'),
      tab: box.querySelector('.erow')?.className.match(/e-(\w+)/)?.[1] ?? null,
      rows: new Set(rs.map((r) => Math.round(r.top))).size,
      minW: Math.round(Math.min(...rs.map((r) => r.width))),
      minH: Math.round(Math.min(...rs.map((r) => r.height))),
      w: Math.round(br.width),
      h: Math.round(br.height),
      outBox,
      outView,
      cut,
      overlap: overlap.length,
      scroll: document.scrollingElement.scrollHeight > H + 2,
    };
  }, sel);

/** Geplante Reihen: Reaktionen 5 bzw. ab 11 6 breit, Würfe und Klänge im Menü 3 bzw. ab 7 4 breit, unter der Kachel
 * 6 bzw. ab 7 4 breit plus „Gastgeber weitergeben“. Am PC ist #emotes eine Leiste */
function want(m, what, size) {
  const items = m.n - (m.host ? 1 : 0);
  const up = (per) => Math.ceil(items / per);
  if (what === 'lobby-eigen') return up(items > 10 ? 6 : 5);
  if (what.startsWith('emotes-')) {
    if (parseSize(size).width > 960) return 1;
    return m.tab === 'emo' ? up(items > 10 ? 6 : 5) : up(items > 6 ? 4 : 3);
  }
  return up(items > 6 ? 4 : 6) + (m.host ? 1 : 0);
}

function judge(m, what, size) {
  if (!m) return 'nicht offen';
  const w = want(m, what, size);
  return (
    [
      m.rows !== w && `${m.rows} Reihen statt ${w}`,
      m.outBox && `${m.outBox} außerhalb des Kastens`,
      m.outView && `${m.outView} außerhalb des Bildes`,
      m.minW < 36 && `schmal ${m.minW}`,
      m.cut.length && `gekürzt ${m.cut.join(' / ')}`,
      m.overlap && `${m.overlap} überlappen`,
      isPhoneSize(size) && Math.abs(m.off) > 4 && `Reihen nicht mittig (${m.off} px)`,
      isPhoneSize(size) && m.rowGap > 16 && `Reihenabstand ${m.rowGap} px`,
      m.scroll && 'Seite scrollt',
    ]
      .filter(Boolean)
      .join(', ') || 'ok'
  );
}

async function rec(page, meta, sel) {
  await page.mouse.move(0, 0);
  await sleep(200);
  const m = await boxInfo(page, sel);
  const v = judge(m, meta.what, meta.size);
  rows.push({ ...meta, ...m, verdict: v });
  console.log(
    `${meta.look.padEnd(8)} ${meta.size.padEnd(9)} ${meta.what.padEnd(14)} ${m ? `${m.n} in ${m.rows}R min${m.minW}x${m.minH} ${m.w}x${m.h}` : ''} ${m?.empty ? ` leer${Math.round(m.empty * 100)}% ab${m.rowGap} mitte${m.off}` : ''} => ${v}`,
  );
  if (flag('shots')) await page.screenshot({ path: `${OUT}/${meta.what}-${meta.look}-${meta.size}.png` });
}

const browser = await launch();
try {
  for (const vari of variants()) {
    const look = vari.look ?? 'sticker';
    const hctx = await context(browser, sizes[0], vari);
    const host = watchErrors(await hctx.newPage(), 'host', errors);
    const code = await hostTable(host, 'Tahna-Kristoffer');
    // Gegenprobe: Stil, der die neuen Regeln überstimmt (Umgebung GEGEN)
    if (process.env.GEGEN) await host.addStyleTag({ content: process.env.GEGEN });
    await chooseGame(host, arg('game', 'shithead'));
    const gctx = await context(browser, sizes[0], vari);
    const guest = watchErrors(await gctx.newPage(), 'gast', errors);
    await joinTable(guest, code, 'Bartholomäus-Kim');
    await poll(async () => (await view(host))?.players.filter((p) => !p.bot).length === 2, { what: 'Gast' });
    await fillSeats(host, 8);
    await longNames(host);
    if (kit) await host.evaluate(KIT, kit);
    await sleep(600);
    const me = (await view(host)).me;
    const gid = (await view(host)).players.find((p) => !p.bot && p.id !== me).id;
    for (const size of sizes) {
      await host.setViewportSize(parseSize(size));
      await sleep(400);
      const meta = (what) => ({ look, size, what });
      // Lobby: eigener Platz (Reaktionen), Platz des Gasts (Würfe und Gastgeber weitergeben)
      await lobbyTab(host, 'table');
      await sleep(200);
      for (const [pid, what] of [
        [me, 'lobby-eigen'],
        [gid, 'lobby-gast'],
      ]) {
        await host.click(`#scr-lobby [data-act=laim][data-pid="${pid}"]`, { timeout: 3000 }).catch(() => {});
        await sleep(350);
        await rec(host, meta(what), '#tosspick');
        await host.keyboard.press('Escape');
        await host.evaluate(() => document.getElementById('tosspick')?.remove());
        await sleep(200);
      }
    }
    await host.setViewportSize(parseSize(sizes[0]));
    await startGame(host);
    if (kit) await host.evaluate(KIT, kit);
    await sleep(2500);
    for (const size of sizes) {
      await host.setViewportSize(parseSize(size));
      await sleep(500);
      const meta = (what) => ({ look, size, what });
      // Wurfreihe unter jeder sichtbaren Gegnerkachel, die schlechteste zählt
      const pids = await host.$$eval('#opps [data-act=aim][data-pid]', (els) =>
        els
          .filter((e) => {
            // Nur Kacheln, deren Mitte wirklich getippt werden kann: Die Nachbarn am Rand des Karussells schauen nur
            // ein Stück hervor (links aus dem Bild, rechts hinter der Seitenleiste)
            const r = e.getBoundingClientRect();
            return r.width && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
          })
          .map((e) => e.dataset.pid),
      );
      for (const pid of pids) {
        await host.evaluate(() => document.getElementById('tosspick')?.remove());
        await host.click(`#opps [data-act=aim][data-pid="${pid}"]`, { timeout: 3000 }).catch(() => {});
        await sleep(350);
        await rec(host, meta(`wurf-${pids.indexOf(pid)}`), '#tosspick');
      }
      await host.evaluate(() => document.getElementById('tosspick')?.remove());
      // Reaktionsmenü (am Handy #emotes in der Spielfläche, am PC die Leiste)
      const open = await host.evaluate(() => document.body.classList.contains('emoopen'));
      if (!open) await host.click('[data-act=emotes]:not(.emox)').catch(() => {});
      await sleep(300);
      for (const t of ['emo', 'snd', 'toss']) {
        await host.click(`#emotes [data-act=etab][data-t=${t}]`).catch(() => {});
        await sleep(300);
        await rec(host, meta(`emotes-${t}`), '#emotes');
      }
      await host.click('#emotes .emox').catch(() => {});
      await host.evaluate(() => document.body.classList.remove('emoopen'));
      await sleep(200);
    }
    await hctx.close();
    await gctx.close();
  }
} finally {
  await browser.close();
}
save('menus.json', { rows, errors });
const bad = rows.filter((r) => r.verdict !== 'ok');
console.log(`${rows.length} Messungen, ${bad.length} mit Befund, ${errors.length} Fehler der Seite`);
for (const e of errors.slice(0, 5)) console.log('Fehler:', e);
process.exit(bad.length || errors.length ? 1 : 0);
