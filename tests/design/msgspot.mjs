/**
 * Lage der Meldungen am Stapel (Shithead, Schnautz) und der Sprechblasen unter den Gegnern.
 *
 *   node tests/design/msgspot.mjs [--serve] [--port=5173] [--peer=9000] [--sizes=375x548,390x844] [--shots]
 *
 * Shithead nicht am Zug: ein Kurzhinweis bei leerem Stapel mit 4er-Fenster und derselbe mit einer Karte, beide müssen
 * gleich hoch stehen. Schnautz nicht am Zug und am eigenen Zug: Kurzhinweise stehen oben an der Tischmitte. Dazu je
 * Spiel eine Sprechblase an jedem Gegner, sie darf Kachel und Pille nicht berühren. Durak wartend und am eigenen
 * Angriff: Hinweis und Grund stehen auf der Tischmitte in ihrer oberen Hälfte, also an der Pille „Trumpf“ und nie im
 * Band zwischen Tisch und eigenem Platz. Befund endet mit Code 1.
 */
import {
  arg,
  context,
  chooseGame,
  fillSeats,
  hostAct,
  hostTable,
  launch,
  parseSize,
  poll,
  save,
  serve,
  setRules,
  shot,
  sleep,
  startGame,
  view,
} from './lib.mjs';

/** Look für alle Spiele, sticker oder legacy */
const LOOK = arg('look', null);
const sizes = arg('sizes', '375x548,360x640,390x844,430x932,1280x860').split(',');
const findings = [];
const rows = [];
const note = (row) => {
  rows.push(row);
  console.log(JSON.stringify(row));
};

/** Feste Lage im Spielstand setzen: KI oder ich am Zug, Stapel, Fenster. Danach zeichnet der Gastgeber. */
const setSt = (page, o) =>
  page.evaluate((o) => {
    const s = window.__schnautz;
    const st = s.H.st;
    st.turn = o.mine ? st.players.findIndex((p) => p.id === s.App.me) : st.players.findIndex((p) => p.bot);
    if (st.sh) {
      st.sh.pile = o.pile ?? st.sh.pile;
      st.sh.win = o.win ? { r: '4', by: [], id: st.n, lock: true, until: Date.now() + 60_000 } : null;
    }
    st.n++;
    s.hostCommit();
  }, o);

/** Kurzhinweis eines Gegners zeigen und seine Lage samt Tischmitte messen. */
const hint = (page, text) =>
  page.evaluate(async (text) => {
    const s = window.__schnautz;
    const fb = await import(/* @vite-ignore */ '/src/ui/feedback.ts');
    for (const o of document.querySelectorAll('#fly .mid')) o.remove();
    const bot = s.App.view.players.find((p) => p.bot && p.id !== s.App.me);
    // Die Pillen-Pause (PILL_GAP_MS) der vorigen Messung abwarten, sonst fällt der Hinweis weg
    await new Promise((r) => setTimeout(r, fb.PILL_GAP_MS + 100));
    fb.floatLabel(bot.id, text);
    await new Promise((r) => setTimeout(r, 450));
    const r = (sel) => {
      const b = document.querySelector(sel)?.getBoundingClientRect();
      return b && b.height ? { top: Math.round(b.top), bottom: Math.round(b.bottom) } : null;
    };
    const el = document.querySelector('#fly .fieldlbl');
    return {
      msg: el
        ? {
            top: parseFloat(el.style.top),
            left: parseFloat(el.style.left),
            h: el.offsetHeight,
            band: el.classList.contains('band'),
          }
        : null,
      cap: r('#center .cap'),
      center: r('#center'),
      pile: r('#center .pile, #center [data-k="pile"]'),
      ring: r('#wincd'),
      me: r('#me'),
    };
  }, text);

/** Sprechblase an jedem sichtbaren Gegner: Abstand ihres Zipfels zu Kachel und Pille (negativ heißt Überlappung). */
const bubbles = (page) =>
  page.evaluate(async () => {
    const fb = await import(/* @vite-ignore */ '/src/ui/bubble.ts');
    const out = [];
    for (const o of document.querySelectorAll('#opps .opp')) {
      const r = o.getBoundingClientRect();
      if (r.right < 0 || r.left > innerWidth || !r.width) continue;
      for (const b of document.querySelectorAll('#fly .bubble')) b.remove();
      fb.chatBubble(o.dataset.pid, 'Na, wer traut sich?');
      const b = document.querySelector('#fly .bubble');
      if (!b) continue;
      // Ohne Einblendung messen: die gesetzte Lage, Zipfel als gedrehtes Quadrat
      b.style.animation = 'none';
      const top = b.getBoundingClientRect().top;
      const tip = top - Math.SQRT2 * 6 + 0; // Spitze des Zipfels (12 px Quadrat, 45 Grad, Mitte auf der Oberkante)
      const val = o.querySelector(':scope > .val')?.getBoundingClientRect();
      out.push({
        pid: o.dataset.pid,
        tile: Math.round(tip - r.bottom),
        pill: val && val.height ? Math.round(tip - val.bottom) : null,
      });
    }
    return out;
  });

async function shithead(browser, size) {
  const ctx = await context(browser, size, { look: LOOK });
  const page = await ctx.newPage();
  try {
    await hostTable(page);
    await chooseGame(page, 'shithead');
    // 4er reinwerfen ist seit 2.11.0 aus, das Fenster gibt es nur mit Regel an
    await setRules(page, { sh: { four: true } });
    await fillSeats(page, 4);
    await startGame(page);
    await poll(async () => (await view(page))?.phase === 'swap', { what: 'Tauschrunde' });
    await page.evaluate(() => (window.__schnautz.BOTS.hold = true));
    await hostAct(page, null, { type: 'force' });
    await poll(async () => (await view(page))?.phase === 'play', { what: 'Spiel' });
    await poll(() => page.evaluate(() => !window.__schnautz.SEQ.busy), { what: 'Ablauf' });
    const res = {};
    for (const [k, o] of Object.entries({
      leer: { pile: [], win: true },
      karte: { pile: ['4H'], win: false },
      leerZug: { pile: [], win: true, mine: true },
      karteZug: { pile: ['4H'], win: false, mine: true },
    })) {
      await setSt(page, o);
      await sleep(500);
      res[k] = await hint(page, 'wirft 4er rein');
      await shot(page, `msgspot-sh-${k}-${size}`);
      await checkReason(page, 'shithead', size, k);
    }
    const gap = (a, b) => Math.max(Math.abs((a?.top ?? 0) - (b?.top ?? 0)), Math.abs((a?.left ?? 0) - (b?.left ?? 0)));
    const d = gap(res.leer.msg, res.karte.msg);
    note({ game: 'shithead', size, leer: res.leer, karte: res.karte, d });
    if (d > 2) findings.push(`shithead ${size}: Hinweis leer ${res.leer.msg?.top} / Karte ${res.karte.msg?.top}`);
    const dz = gap(res.leerZug.msg, res.karteZug.msg);
    note({ game: 'shithead', size, zug: true, leer: res.leerZug.msg, karte: res.karteZug.msg, d: dz });
    if (dz > 2) findings.push(`shithead ${size} am Zug: leer ${res.leerZug.msg?.top} / Karte ${res.karteZug.msg?.top}`);
    await setSt(page, { pile: ['4H'] });
    await sleep(400);
    for (const b of await bubbles(page)) {
      note({ game: 'shithead', size, bubble: b });
      if (b.tile < 0 || (b.pill !== null && b.pill < 2)) findings.push(`shithead ${size}: Blase ${JSON.stringify(b)}`);
    }
    await page.evaluate(async () => {
      const fb = await import(/* @vite-ignore */ '/src/ui/bubble.ts');
      const o = document.querySelector('#opps .opp');
      fb.chatBubble(o?.dataset.pid, 'Na, wer traut sich?');
    });
    await sleep(400);
    await shot(page, `msgspot-sh-bubble-${size}`);
  } finally {
    await ctx.close();
  }
}

async function schnautz(browser, size) {
  const ctx = await context(browser, size, { look: LOOK });
  const page = await ctx.newPage();
  try {
    await hostTable(page);
    await chooseGame(page, 'schnautz');
    await fillSeats(page, 4);
    await startGame(page);
    await poll(
      async () => {
        const v = await view(page);
        if (v?.phase === 'choose' && (await page.locator('[data-act=keep]').isVisible()))
          await page.click('[data-act=keep]');
        return v?.phase === 'play';
      },
      { timeout: 40_000, what: 'Schnautz Spiel' },
    );
    await page.evaluate(() => (window.__schnautz.BOTS.hold = true));
    await poll(() => page.evaluate(() => !window.__schnautz.SEQ.busy), { what: 'Ablauf' });
    for (const mine of [false, true]) {
      await setSt(page, { mine });
      await sleep(500);
      const m = await hint(page, 'tauscht eine Karte');
      const k = mine ? 'zug' : 'warten';
      note({ game: 'schnautz', size, k, ...m });
      await shot(page, `msgspot-sz-${k}-${size}`);
      await checkReason(page, 'schnautz', size, k);
      // Oben heißt: die Meldung beginnt über der Mitte der Tischmitte
      if (m.msg && m.center && m.msg.top + m.msg.h / 2 > (m.center.top + m.center.bottom) / 2)
        findings.push(`schnautz ${size} ${k}: Hinweis unten (${m.msg.top}, Mitte ${m.center.top}-${m.center.bottom})`);
    }
  } finally {
    await ctx.close();
  }
}

/** Längster Grund aus src/content/texts/reject.ts */
const LONG = 'Du hast gepasst. Nachlegen geht erst wieder bei einem neuen Wert oder wenn aufgenommen wird.';

/**
 * Grund wie nach einem Tipp auf eine ausgegraute Karte. Misst Lage, Breite im Fenster und Abstand zu den Pillen der
 * Gegner und zum Ring des 4er-Fensters (negativ heißt Überlappung).
 */
const reason = (page, text = LONG) =>
  page.evaluate(async (text) => {
    const fb = await import(/* @vite-ignore */ '/src/ui/feedback.ts');
    for (const o of document.querySelectorAll('#fly .mid')) o.remove();
    await new Promise((r) => setTimeout(r, fb.PILL_GAP_MS + 100));
    fb.fixedLabel(
      'nopelbl',
      text,
      document.querySelector('#center .pile') ?? document.querySelector('#center'),
      2600,
      14,
    );
    await new Promise((r) => setTimeout(r, 450));
    const el = document.querySelector('#fly .nopelbl');
    if (!el) return null;
    el.style.animation = 'none';
    const b = el.getBoundingClientRect();
    const gap = (o) => {
      const r = o.getBoundingClientRect();
      if (!r.width) return null;
      const dx = Math.max(r.left - b.right, b.left - r.right);
      const dy = Math.max(r.top - b.bottom, b.top - r.bottom);
      return Math.round(Math.max(dx, dy));
    };
    const vals = [...document.querySelectorAll('#opps .opp > .val, #opps .opp .ometa')]
      .map(gap)
      .filter((x) => x !== null);
    const ring = document.querySelector('#wincd');
    return {
      top: Math.round(b.top),
      h: Math.round(b.height),
      left: Math.round(b.left),
      right: Math.round(innerWidth - b.right),
      opp: vals.length ? Math.min(...vals) : null,
      ring: ring ? gap(ring) : null,
    };
  }, text);

/** Grund prüfen: ganz im Fenster, frei von Gegnerpillen und Ring, obere Hälfte der Tischmitte */
async function checkReason(page, game, size, k) {
  const r = await reason(page);
  const c = await page.evaluate(() => {
    const b = document.querySelector('#center')?.getBoundingClientRect();
    return b && { top: Math.round(b.top), bottom: Math.round(b.bottom) };
  });
  note({ game, size, k, reason: r, center: c });
  await shot(page, `msgspot-${game}-grund-${k}-${size}`);
  if (!r || !c) return findings.push(`${game} ${size} ${k}: Grund fehlt`);
  if (r.left < 4 || r.right < 4)
    findings.push(`${game} ${size} ${k}: Grund ragt aus dem Fenster (${r.left}/${r.right})`);
  if (r.opp !== null && r.opp < 2) findings.push(`${game} ${size} ${k}: Grund auf einer Gegnerkachel (${r.opp})`);
  if (r.ring !== null && r.ring < 2) findings.push(`${game} ${size} ${k}: Grund auf dem 4er-Ring (${r.ring})`);
  if (r.top + r.h / 2 > (c.top + c.bottom) / 2 || r.top + r.h < c.top)
    findings.push(`${game} ${size} ${k}: Grund bei ${r.top}+${r.h}, Tischmitte ${c.top}-${c.bottom}`);
}

async function durak(browser, size) {
  const ctx = await context(browser, size, { look: LOOK });
  const page = await ctx.newPage();
  try {
    await hostTable(page);
    await chooseGame(page, 'durak');
    await fillSeats(page, 4);
    await startGame(page);
    await poll(async () => (await view(page))?.phase === 'play', { timeout: 40_000, what: 'Durak Spiel' });
    await page.evaluate(() => (window.__schnautz.BOTS.hold = true));
    await poll(() => page.evaluate(() => !window.__schnautz.SEQ.busy), { what: 'Ablauf' });
    for (const mine of [false, true]) {
      await page.evaluate((mine) => {
        const s = window.__schnautz;
        const st = s.H.st;
        const bots = st.players.filter((p) => p.bot).map((p) => p.id);
        st.dk.table = [];
        st.dk.done = [];
        st.dk.take = false;
        st.dk.att = mine ? s.App.me : bots[0];
        st.dk.def = mine ? bots[0] : bots[1];
        st.n++;
        s.hostCommit();
      }, mine);
      await sleep(700);
      const k = mine ? 'zug' : 'warten';
      const m = await hint(page, 'legt nach');
      await shot(page, `msgspot-dk-hint-${k}-${size}`);
      const r = await reason(page);
      await shot(page, `msgspot-dk-grund-${k}-${size}`);
      note({ game: 'durak', size, k, msg: m.msg, reason: r, cap: m.cap, center: m.center });
      const mid = m.center && (m.center.top + m.center.bottom) / 2;
      for (const [what, o] of [
        ['Hinweis', m.msg && { top: m.msg.top, h: m.msg.h }],
        ['Grund', r],
      ]) {
        if (!o || !m.center) {
          findings.push(`durak ${size} ${k}: ${what} fehlt`);
          continue;
        }
        if (o.top + o.h / 2 > mid || o.top + o.h < m.center.top)
          findings.push(
            `durak ${size} ${k}: ${what} bei ${o.top}+${o.h}, Tischmitte ${m.center.top}-${m.center.bottom}`,
          );
      }
    }
  } finally {
    await ctx.close();
  }
}

async function cabo(browser, size) {
  const ctx = await context(browser, size, { look: LOOK });
  const page = await ctx.newPage();
  try {
    await hostTable(page);
    await chooseGame(page, 'cabo');
    await fillSeats(page, 4);
    await startGame(page);
    await poll(async () => (await view(page))?.phase === 'peek', { timeout: 40_000, what: 'Cabo Ansehen' });
    await page.evaluate(() => (window.__schnautz.BOTS.hold = true));
    await hostAct(page, null, { type: 'force' });
    await poll(async () => (await view(page))?.phase === 'play', { what: 'Cabo Spiel' });
    for (const mine of [false, true]) {
      await setSt(page, { mine });
      await sleep(600);
      await checkReason(page, 'cabo', size, mine ? 'zug' : 'warten');
    }
  } finally {
    await ctx.close();
  }
}

const stop = await serve();
const browser = await launch();
try {
  for (const size of sizes) {
    parseSize(size);
    await shithead(browser, size).catch((e) => findings.push(`shithead ${size}: FEHLER ${e.message}`));
    await schnautz(browser, size).catch((e) => findings.push(`schnautz ${size}: FEHLER ${e.message}`));
    await durak(browser, size).catch((e) => findings.push(`durak ${size}: FEHLER ${e.message}`));
    await cabo(browser, size).catch((e) => findings.push(`cabo ${size}: FEHLER ${e.message}`));
  }
} finally {
  await browser.close();
  await stop();
}
save('msgspot.json', { rows, findings });
console.log(findings.length ? `\n${findings.length} Befunde:\n${findings.join('\n')}` : '\nkeine Befunde');
process.exitCode = findings.length ? 1 : 0;
