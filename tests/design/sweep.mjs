/*
 * Sweep über Spiele, Rollen, Zustände und Größen, mit Urteil pro Messung, JSON und Aufnahmen.
 *
 *   node tests/design/sweep.mjs [--games=shithead,durak,cabo,schnautz,pasch] [--roles=host,guest]
 *     [--states=lobby,swap,turn,menu,modal,cbup,round,over] [--sizes=all|phone|desktop|390x844,...] [--seats=8] [--long]
 *     [--reign] [--badge] [--offline] [--clock=60] [--defend]
 *     [--look=sticker,legacy] [--theme=light,dark] [--shots] [--out=DIR] [--port=5173] [--peer=9000] [--serve]
 *
 * Pro Spiel, Rolle und Gerät (Handy oder PC) entsteht ein Tisch. Gemessen wird beim Gastgeber oder beim Gast, die
 * Zustände kommen der Reihe nach, pro Zustand alle Größen per setViewportSize. Handy und PC laufen in getrennten
 * Kontexten, weil isMobile und hasTouch sich nicht umschalten lassen. Ausgangscode 1, wenn es einen Befund gibt.
 * Mit `--look` oder `--theme` läuft alles je Paar aus Look und Thema, die Ausgabe heißt dann etwa
 * `sweep-legacy-dark.json` und die Aufnahmen enden auf `-legacy-dark`. Ohne beides bleibt alles wie bisher.
 * Schlimmster Fall am Tisch: Das Zeitlimit läuft (`--clock` Sekunden, 0 schaltet es aus) und vor jeder Messung in
 * Tauschrunde und eigenem Zug tippt die Seite eine ausgegraute Karte oder einen ausgegrauten Knopf an, damit ein
 * Kurzhinweis in der Spielfläche steht.
 * `cbup` (nur Spicker): Die erste Karte jedes Platzes liegt offen, die KIs halten an. Befund ist, wenn ein Schild
 * „offen“ (.cbup) mehr als 5 % des Eckzeichens oben links (.ix), der Wertmarke (.cbv), des Etiketts (.tag) oder der
 * Namenszeile deckt oder über die Kachel ragt. Gemessen per elementsFromPoint in einem Punkteraster, es zählt also nur,
 * was oben liegt. Das gespiegelte Eckzeichen unten rechts (.ix.br) darf am Handy unter dem Schild liegen.
 */
import {
  LONG_GUEST,
  arg,
  chooseGame,
  context,
  devJump,
  fillSeats,
  flag,
  hostAct,
  hostTable,
  isPhoneSize,
  joinTable,
  launch,
  lobbyTab,
  longNames,
  measure,
  menuInfo,
  parseSize,
  poll,
  save,
  serve,
  setRules,
  sheetInfo,
  shot,
  sizeList,
  sleep,
  startGame,
  variants,
  verdict,
  view,
  waitResult,
  watchErrors,
} from './lib.mjs';

const games = arg('games', 'shithead,durak,cabo,schnautz,pasch').split(',');
const roles = arg('roles', 'host').split(',');
const states = arg('states', 'lobby,swap,turn,menu,modal,cbup,round,over').split(',');
const sizes = sizeList(arg('sizes', 'all'));
const seats = Number(arg('seats', '8'));
const long = flag('long');
/** Härtefall wie die Fixture sh-reign-4: Krone und Verlierer-Zeichen an zwei KI-Plätzen */
const reign = flag('reign');
/** W69: alle Plätze mit Premium-Abzeichen, auch KIs (mit --reign Krone, KI und Abzeichen am selben Namen) */
const badge = flag('badge');
/** Härtefall: eine KI offline */
const offline = flag('offline');
/** Zeitlimit in Sekunden, lang genug, dass es während der Messungen nicht abläuft */
const clock = Number(arg('clock', '60'));
/** Durak: als eigenen Zug nur die Verteidigung gegen eine offene Angriffskarte messen */
const defend = flag('defend');

const ROUND = { cabo: 'cb-round', schnautz: 'sz-round', maumau: 'mm-round', gier: 'gi-round', bunt: 'bu-round' };
const OVER = {
  shithead: 'sh-any',
  durak: 'dk-any',
  cabo: 'cb-win',
  schnautz: 'sz-win',
  pasch: 'pa-win',
  schocken: 'sc-lose',
  romme: 'ro-any',
  maumau: 'mm-lose',
  gier: 'gi-lose',
  glocke: 'gl-lose',
  raus: 'ra-lose',
  bunt: 'bu-lose',
};

/** Warten, bis die gemessene Seite selbst am Zug ist. Die KIs spielen von allein. */
async function waitMyMove(page, host) {
  return poll(
    async () => {
      const v = await view(page);
      if (!v || v.phase !== 'play') {
        // Schnautz: Der Geber wählt zuerst und behält sein Blatt, Tauschrunde und Ansehen schließt der Gastgeber
        if (v?.phase === 'choose' && (await page.locator('[data-act=keep]').isVisible()))
          await page.click('[data-act=keep]');
        if (v?.phase === 'swap' || v?.phase === 'peek') await hostAct(host, null, { type: 'force' });
        return false;
      }
      return page.evaluate((defend) => {
        const s = window.__schnautz;
        const w = s.App.view;
        if (s.SEQ.busy) return false;
        if (w.game === 'durak') {
          if (!defend) return w.dk?.att === w.me || w.dk?.def === w.me;
          if (w.dk?.def === w.me) return !!w.dk.table?.some((p) => !p.d);
          // Bis zur Verteidigung zieht die KI-Logik für mich, sonst wartet der Tisch jedes Mal die Uhr ab
          const a = s.botDecide(s.viewFor(s.H.st, w.me));
          if (a && !s.act(s.H.st, w.me, a)) s.hostCommit();
          return false;
        }
        return w.players[w.turn]?.id === w.me;
      }, defend);
    },
    { timeout: defend ? 90_000 : 30_000, every: 300, what: 'eigener Zug' },
  ).catch(() => {
    console.log('  (nicht am Zug, gemessen wird der laufende Tisch)');
    return false;
  });
}

/** Ausgegraute Karte (sonst Knopf) antippen, ihr Grund steht dann als Kurzhinweis in der Spielfläche */
async function poke(page) {
  for (const sel of [
    '#me .tb-hand .card[aria-disabled="true"]',
    '#me .tb-hand .card.dim',
    '#table [aria-disabled="true"]',
  ]) {
    const el = page.locator(sel).first();
    if (!(await el.isVisible().catch(() => false))) continue;
    // force: Karten wackeln oder fliegen gerade, ein Tipp kommt trotzdem an
    await el.click({ timeout: 1000, force: true }).catch(() => undefined);
    await sleep(300);
    return;
  }
}

const rows = [];
const errors = [];

/**
 * Spicker: Was liegt unter den Schildern „offen“ (.cbup)? Je Schild der Anteil von Eckzeichen oben links, Wertmarke,
 * Etikett und Namenszeile, über dem das Schild oben liegt (elementsFromPoint auf einem Raster von 6 x 6 Punkten), und ob
 * es über die Kachel ragt. Das gespiegelte Eckzeichen unten rechts zählt nicht.
 */
function cbupInfo(page) {
  return page.evaluate(() => {
    const vis = (e) => {
      const r = e?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' ? r : null;
    };
    // Anteil der Punkte von `el`, an denen `lab` im Stapel über `el` liegt
    const under = (lab, el) => {
      const r = vis(el);
      if (!r) return 0;
      let hit = 0;
      let all = 0;
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 6; j++) {
          const x = r.left + ((i + 0.5) * r.width) / 6;
          const y = r.top + ((j + 0.5) * r.height) / 6;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          all++;
          const stack = document.elementsFromPoint(x, y);
          const a = stack.findIndex((n) => lab.contains(n));
          const b = stack.findIndex((n) => el.contains(n));
          if (a >= 0 && (b < 0 || a < b)) hit++;
        }
      return all ? hit / all : 0;
    };
    // elementsFromPoint übergeht Elemente mit pointer-events: none, und so ist .cbup gesetzt, also für die Messung kurz an
    const pe = document.createElement('style');
    pe.textContent = '#scr-game, #scr-game * { pointer-events: auto !important; }';
    document.head.append(pe);
    const out = { n: 0, worst: 0, bad: [], labels: [] };
    for (const lab of document.querySelectorAll('.cbup')) {
      const r = vis(lab);
      if (!r || r.right < 0 || r.left > innerWidth) continue;
      out.n++;
      const slot = lab.closest('.cbslot');
      const opp = lab.closest('.opp');
      const where = opp ? `Kachel ${opp.dataset.pid}` : 'eigener Platz';
      const max = (q, root) => Math.max(0, ...[...(root?.querySelectorAll(q) ?? [])].map((e) => under(lab, e)));
      const parts = {
        Eckzeichen: under(lab, slot?.querySelector('.card > .ix:not(.br)')),
        Wertmarke: under(lab, slot?.querySelector('.cbv')),
        Etikett: opp ? max('.tag', opp) : 0,
        Name: opp ? max('.ometa', opp) : 0,
      };
      const over = opp ? opp.getBoundingClientRect().top - r.top : 0;
      const row = { where, ...Object.fromEntries(Object.entries(parts).map(([k, x]) => [k, +x.toFixed(2)])), over };
      out.labels.push(row);
      for (const [k, x] of Object.entries(parts)) {
        out.worst = Math.max(out.worst, x);
        if (x > 0.05) out.bad.push(`${k} ${Math.round(x * 100)} % (${where})`);
      }
      if (over > 0.5) out.bad.push(`ragt ${over.toFixed(1)} px über die Kachel (${where})`);
    }
    pe.remove();
    return out;
  });
}

async function record(page, meta, keys, opts = {}) {
  const m = await measure(page, opts.menu ? ['#menu'] : []);
  const sheet = opts.sheet ? await sheetInfo(page) : null;
  const menu = opts.menu ? await menuInfo(page) : undefined;
  let v = verdict(m, keys, { table: !opts.sheet && meta.state !== 'modal', sheet, menu });
  // W69: sichtbare Abzeichen und wie viele davon über den Rand ihrer Namenszeile oder des Bildes ragen (abgeschnitten)
  const prem = badge
    ? await page.evaluate(() => {
        const out = { n: 0, cut: 0, peek: 0, where: [] };
        for (const el of document.querySelectorAll('.prem')) {
          const r = el.getBoundingClientRect();
          if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
          const box = el.closest('.ometa, .mehead, .rnm, .opp, .row');
          const b = box?.getBoundingClientRect();
          out.n++;
          if (!b) continue;
          // Das Karussell schiebt Kacheln gewollt seitlich hinaus, dann ist die ganze Kachel angeschnitten und nicht ihr
          // Abzeichen (wie in fitFindings). Nur dort zählt der Bildrand nicht, überall sonst wie bisher
          const car = el.closest('.opps.car :is(.opp, .oppme)')?.getBoundingClientRect();
          const inView = !car || (car.left >= -0.5 && car.right <= innerWidth + 0.5);
          const why = [
            r.right > b.right + 0.5 && 'Zeile rechts',
            r.left < b.left - 0.5 && 'Zeile links',
            inView && (r.right > innerWidth + 0.5 || r.left < -0.5) && 'Bildrand',
          ].filter(Boolean);
          // Nur zur Nachvollziehbarkeit: Abzeichen in Karussell-Kacheln am Bildrand
          if (!inView && (r.right > innerWidth + 0.5 || r.left < -0.5)) out.peek++;
          if (!why.length) continue;
          out.cut++;
          const pid = el.closest('[data-pid]')?.dataset.pid ?? '?';
          out.where.push(`${box.className} an ${pid}: ${why.join(', ')}`);
        }
        return out;
      })
    : null;
  if (prem?.cut) v = `${v === 'ok' ? '' : `${v}; `}Abzeichen abgeschnitten ${prem.cut} (${prem.where.join('; ')})`;
  const cbup = opts.cbup ? await cbupInfo(page) : null;
  if (cbup?.bad.length) v = `${v === 'ok' ? '' : `${v}; `}Schild „offen“ deckt ${cbup.bad.join('; ')}`;
  if (cbup && !cbup.n) v = `${v === 'ok' ? '' : `${v}; `}kein Schild „offen“ sichtbar`;
  rows.push({ ...meta, verdict: v, sheet, menu, prem, cbup, ...m });
  const info = sheet
    ? ` Zeilen ${sheet.rows}`
    : menu
      ? ` Menü ${menu.top} bis ${menu.bottom}, ${menu.items} Einträge`
      : m.tableBottom
        ? ` Tisch bis ${m.tableBottom.bottom}`
        : '';
  const vt = meta.variant ? ` ${meta.variant}` : '';
  console.log(
    `${meta.game.padEnd(8)} ${meta.role.padEnd(5)} ${meta.state.padEnd(6)} ${(meta.tab ?? '').padEnd(5)} ` +
      `${meta.size.padEnd(9)}${vt} Seite ${m.docH}/${m.h}${info}${prem ? ` Abzeichen ${prem.n}${prem.peek ? ` (${prem.peek} am Rand im Karussell)` : ''}` : ''} => ${v}`,
  );
  await shot(
    page,
    `${meta.game}-${meta.role}-${meta.state}${meta.tab ? `-${meta.tab}` : ''}-${meta.size}${meta.variant ? `-${meta.variant}` : ''}`,
  );
}

async function run(browser, game, role, group, vari) {
  const look = { look: vari.look, theme: vari.theme, all: ['maumau', 'gier', 'bunt'].includes(game) };
  const hctx = await context(browser, role === 'host' ? group[0] : '1280x860', look);
  let gctx = null;
  const host = watchErrors(await hctx.newPage(), 'host', errors);
  try {
    const code = await hostTable(host, 'Tahna', { clockOff: !clock });
    if (clock) await setRules(host, { turnSecs: clock });
    await chooseGame(host, game);
    // Ein Gast übernimmt beim Beitreten einen KI-Platz, also erst alle Plätze füllen
    const full = game === 'romme' ? Math.min(seats, 6) : seats;
    await fillSeats(host, full);
    if (long) await longNames(host);
    let page = host;
    if (role === 'guest') {
      gctx = await context(browser, group[0], look);
      page = watchErrors(await gctx.newPage(), 'gast', errors);
      await joinTable(page, code, long ? LONG_GUEST : 'Lena');
      await poll(async () => (await view(host))?.players.filter((p) => !p.bot).length === 2 && !!(await view(page)), {
        timeout: 45_000,
        what: 'Gast sitzt',
      });
    }
    const meta = (state, size, tab) => ({
      game,
      role,
      state,
      size,
      seats: full,
      long,
      tab,
      ...(vari.tag ? { variant: vari.tag, look: vari.look, theme: vari.theme } : {}),
    });
    const each = async (fn) => {
      for (const size of group) {
        await page.setViewportSize(parseSize(size));
        await sleep(450);
        await fn(size);
      }
    };
    if (states.includes('lobby'))
      await each(async (size) => {
        for (const tab of isPhoneSize(size) ? ['table', 'game'] : ['']) {
          if (tab) await lobbyTab(page, tab);
          // Den Übergang von der Startseite abwarten. Fehlt die Startleiste danach noch, meldet verdict es
          await page
            .locator('#scr-lobby .lfoot')
            .waitFor({ state: 'visible', timeout: 5000 })
            .catch(() => undefined);
          await sleep(250);
          await record(page, meta('lobby', size, tab), ['.lfoot']);
        }
      });
    await startGame(host);
    if (badge)
      await host.evaluate(() => {
        const s = window.__schnautz;
        for (const p of s.H.st.players) p.cosm = { ...p.cosm, badge: true };
        s.H.st.n++;
        s.hostCommit();
      });
    if (reign)
      await host.evaluate((g) => {
        const s = window.__schnautz;
        const [win, lose] = s.H.st.players.filter((p) => p.bot);
        s.H.st.reigns = { ...(s.H.st.reigns ?? {}), [g]: { win: win.id, lose: lose.id, game: g } };
        lose.shc = 2;
        lose.dkc = 2;
        s.H.st.n++;
        s.hostCommit();
      }, game);
    // Härtefall offline: die erste KI gilt als getrennt (Zeichen am Namen, M9)
    if (offline)
      await host.evaluate(() => {
        const s = window.__schnautz;
        s.H.st.players.filter((p) => p.bot)[0].online = false;
        s.H.st.n++;
        s.hostCommit();
      });
    await sleep(1200);
    if (game === 'shithead' && states.includes('swap')) {
      await poll(async () => (await view(page))?.phase === 'swap', { what: 'Tauschrunde' });
      await each(async (size) => {
        await poke(page);
        await record(page, meta('swap', size), ['#me']);
      });
    }
    if (states.includes('turn') || states.includes('menu') || states.includes('modal')) {
      // Flotte KIs bis zum eigenen Zug, sonst reichen 30 Sekunden bei 8 Plätzen oft nicht
      await host.evaluate(() => (window.__schnautz.BOTS.quick = true));
      await waitMyMove(page, host);
      await host.evaluate(() => (window.__schnautz.BOTS.quick = false));
      await sleep(800);
    }
    if (states.includes('turn'))
      await each(async (size) => {
        await poke(page);
        await record(page, meta('turn', size), ['#me']);
      });
    if (states.includes('menu')) {
      // Menü ⋯ am Tisch offen: Der Bogen samt allen Einträgen muss ganz ins Bild, ohne in sich zu scrollen
      await page.click('#btn-menu');
      await sleep(400);
      await each((size) => record(page, meta('menu', size), ['#menu'], { menu: true }));
      await page.keyboard.press('Escape');
      await sleep(200);
    }
    if (states.includes('modal')) {
      await page.click('#btn-rules');
      await sleep(500);
      await each((size) => record(page, meta('modal', size), ['#modal .paper']));
      await page.keyboard.press('Escape');
      await page
        .locator('#modal [data-act=closemodal]')
        .first()
        .click({ timeout: 1000 })
        .catch(() => undefined);
    }
    if (states.includes('cbup') && game === 'cabo') {
      // Erste Karte jedes Platzes offen, auch die eigene, KIs halten an, damit nichts mehr umgedreht wird
      await host.evaluate(() => {
        const s = window.__schnautz;
        s.BOTS.hold = true;
        const st = s.H.st;
        if (st.phase === 'peek') st.phase = 'play';
        for (const row of Object.values(st.cb.P)) if (row[0]) row[0].up = true;
        st.n++;
        s.hostCommit();
      });
      await sleep(1200);
      await each((size) => record(page, meta('cbup', size), ['#me'], { cbup: true }));
      await host.evaluate(() => (window.__schnautz.BOTS.hold = false));
    }
    if (states.includes('round') && ROUND[game]) {
      await devJump(host, ROUND[game], ['end', 'over'], page);
      await waitResult(page);
      await each((size) => record(page, meta('round', size), [], { sheet: true }));
      if ((await view(host))?.phase === 'end') await hostAct(host, null, { type: 'force' });
      await sleep(1500);
    }
    if (states.includes('over')) {
      await devJump(host, OVER[game], ['over'], page);
      await waitResult(page);
      await each((size) => record(page, meta('over', size), [], { sheet: true }));
    }
  } catch (e) {
    console.log(`${game} ${role}${vari.tag ? ` ${vari.tag}` : ''}: FEHLER ${e.message}`);
    rows.push({ game, role, ...(vari.tag ? { variant: vari.tag } : {}), verdict: `FEHLER ${e.message}` });
    await shot(host, `${game}-${role}-FEHLER${vari.tag ? `-${vari.tag}` : ''}`);
  } finally {
    await hctx.close();
    if (gctx) await gctx.close();
  }
}

const stop = await serve();
const browser = await launch();
let bad = 0;
let errs = 0;
try {
  for (const vari of variants()) {
    const from = rows.length;
    const e0 = errors.length;
    for (const game of games)
      for (const role of roles)
        for (const group of [sizes.filter(isPhoneSize), sizes.filter((s) => !isPhoneSize(s))])
          if (group.length) await run(browser, game, role, group, vari);
    // Je Look und Thema eine eigene Datei, ohne beides heißt sie wie bisher sweep.json
    const mine = rows.slice(from);
    const errsHere = errors.slice(e0);
    const file = save(vari.tag ? `sweep-${vari.tag}.json` : 'sweep.json', { rows: mine, errors: errsHere });
    const badHere = mine.filter((r) => r.verdict !== 'ok').length;
    bad += badHere;
    errs += errsHere.length;
    console.log(
      `\n${vari.tag ? `${vari.tag}: ` : ''}${mine.length} Messungen, ${badHere} mit Befund, ` +
        `${errsHere.length} Fehler der Seite. Ergebnis: ${file}`,
    );
    errsHere.forEach((e) => console.log(`  ${e}`));
  }
} finally {
  await browser.close();
  await stop();
}
process.exitCode = bad || errs ? 1 : 0;
