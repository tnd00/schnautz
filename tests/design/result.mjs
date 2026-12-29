/*
 * Ergebnisblätter der Spiele bei Partieende und Rundenende, gemessen auf mehreren Größen, beim Gastgeber und
 * bei einem Gast. Der Weg dorthin ist der Zeitraffer aus dem Dev-Menü (src/dev/menu.ts), wie ihn ein Mensch antippen
 * würde.
 *
 *   node tests/design/result.mjs [--games=shithead,durak,cabo,schnautz,pasch] [--states=over,overwin,overlose,round]
 *     [--seats=8] [--sizes=360x640,375x548,390x844] [--roles=host,guest] [--ready|--guest-ready] [--hard] [--long]
 *     [--look=sticker,legacy] [--theme=light,dark] [--shots] [--out=DIR] [--port=5173] [--peer=9000] [--serve]
 *
 * `--ready`: danach meldet sich der Gastgeber bereit, der Gast noch nicht. Gemessen wird der Gastgeber mit Wartetext
 * und „Nicht warten“ (`host-ready`), das ist die vollste Fußzeile. Dazu zwei nachgestellte Lagen, bei denen nur die
 * Ansicht der gemessenen Seite geändert wird: Fünf Leute fehlen noch (`host-crowd`, vier KIs gelten dafür als
 * Menschen) und der Gast ist bereit, der Gastgeber nicht (`guest-fake`). `--guest-ready` statt `--ready`: echt
 * gemeldet hat sich nur der Gast (`guest-ready`), zusammen geht es nicht, sonst beginnt die nächste Runde.
 * Gekürzter Wartetext ist ein Befund, auch wenn er erst mit einer späteren Zahl des Countdowns kippen würde.
 * `--call`: nachgestellt, der Tisch spielt um Coins und die Uhr läuft gegen die gemessene Person (W100, `host-call`,
 * `guest-call`), dazu mit offener Revanche (`host-rv-call`, `guest-rv-call`), das ist die engste Knopfreihe. Die Frist
 * muss am Knopf zu sehen sein. Ohne `--ready`.
 * `--badge`: alle Plätze tragen das Premium-Abzeichen (W69), ein abgeschnittenes Siegel ist ein Befund.
 * `--kit`: alle Plätze tragen den ganzen Katalog als eigene Listen (Emotes, Würfe, Klänge), das Menü zeigt davon so
 * viele, wie MENU_MAX erlaubt (src/ui/toss.ts). `--tab=emo|snd|toss` öffnet vor dem Messen diesen Reiter der
 * Reaktionsreihe im Blatt.
 * `--marks`: jede Zeile trägt 🫧 vor dem Namen und den breitesten Wert des Blatts (vor dem Messen ins Blatt gesetzt,
 * danach neu eingepasst), so steht die engste Zeile fest da.
 * `--hard`: Härtefälle im Spielstand des Gastgebers nachstellen, die der Zufall selten trifft (Shithead und Durak
 * mit 12 Restkarten und drei Tipps, Cabo daneben mit 6 Karten beim Rufer, `--cbcards=N` für mehr Strafkarten). Mit
 * `--long` heißt auch der Gastgeber 16 Zeichen lang, mit `--long --wide` heißen alle 16 mal W.
 *
 * Schnautz und Cabo starten die nächste Runde nach 10 Sekunden. Was danach noch fehlt, steht als „nicht gemessen“
 * in der Liste. Mit `--ready` deshalb je Größe ein Lauf (`--sizes=360x640`, dann `--sizes=375x548` und so weiter).
 */
import {
  arg,
  chooseGame,
  context,
  devJump,
  fillSeats,
  flag,
  hostTable,
  isPhoneSize,
  joinTable,
  launch,
  LONG_GUEST,
  longNames,
  parseSize,
  poll,
  save,
  serve,
  sheetInfo,
  shot,
  sizeList,
  sleep,
  startGame,
  variants,
  view,
  waitResult,
  watchErrors,
} from './lib.mjs';

/** Härtefall: auch der Gastgeber mit 16 Zeichen */
const TAB = arg('tab', '');
/** Härtefall Spicker: so viele Karten beim Rufer, der daneben lag */
const CB_N = Number(arg('cbcards', '6'));
const LONG_HOST = flag('wide') ? 'W'.repeat(16) : 'Tahna-Kristoffer';

const games = arg('games', 'shithead,durak,cabo,schnautz,pasch').split(',');
const states = arg('states', 'over').split(',');
const seats = Number(arg('seats', '8'));
const sizes = sizeList(arg('sizes', '360x640,375x548,390x844'));
const roles = arg('roles', 'host').split(',');

/** Welcher Sprung zu welchem Zustand führt. Ein Rundenende gibt es nur bei Schnautz und Cabo. */
const JUMP = {
  over: {
    shithead: 'sh-any',
    durak: 'dk-any',
    cabo: 'cb-lose',
    schnautz: 'sz-lose',
    pasch: 'pa-lose',
    schocken: 'sc-lose',
    romme: 'ro-lose',
    maumau: 'mm-lose',
    gier: 'gi-lose',
    glocke: 'gl-lose',
    raus: 'ra-lose',
    bunt: 'bu-lose',
  },
  overwin: {
    shithead: 'sh-win',
    durak: 'dk-win',
    cabo: 'cb-win',
    schnautz: 'sz-win',
    pasch: 'pa-win',
    schocken: 'sc-win',
    romme: 'ro-win',
    maumau: 'mm-win',
    gier: 'gi-win',
    glocke: 'gl-win',
    raus: 'ra-win',
    bunt: 'bu-win',
  },
  overlose: { shithead: 'sh-lose' },
  round: { cabo: 'cb-round', schnautz: 'sz-round', bunt: 'bu-round' },
};

/** Härtefall im Spielstand des Gastgebers, danach eine neue Ansicht an alle. Gibt zurück, was geändert wurde. */
async function hardCase(page, game) {
  const ctx = [game, CB_N];
  return page.evaluate(([g, cbn]) => {
    const s = window.__schnautz;
    const st = s.H.st;
    const r = st.result;
    if (!r) return '';
    const deck = ['C', 'S', 'H', 'D'].flatMap((x) => ['2', '5', '7', '9', 'B', 'K'].map((y) => x + y));
    let what = '';
    if (g === 'shithead' && r.shithead && st.sh?.P[r.shithead]) {
      const P = st.sh.P[r.shithead];
      P.hand = deck.slice(0, 12);
      P.up = [];
      P.down = [];
      what = 'Shithead mit 12 Karten';
    }
    if (g === 'durak' && r.durak && st.dk?.P[r.durak]) {
      st.dk.P[r.durak] = deck.slice(0, 12);
      what = 'Durak mit 12 Karten';
    }
    // Längste Tippzeile: drei KIs mit langen Namen richtig, der Gastgeber auch, der Gast daneben
    const loser = g === 'shithead' ? r.shithead : g === 'durak' ? r.durak : null;
    if (loser) {
      const bots = st.players.filter((p) => p.bot && p.id !== loser).slice(0, 3);
      const humans = st.players.filter((p) => !p.bot && p.id !== loser);
      r.bets = [
        ...bots.map((p) => ({ p: p.id, on: loser, q: 2, ok: true })),
        ...humans.map((p) => ({ p: p.id, on: p.id === st.host ? loser : bots[0]?.id, q: 2, ok: p.id === st.host })),
      ];
      what += ', Tipps mit eigenem';
    }
    // Breiteste Kernzahlen: Zähler früherer Partien, Shithead auch beim Ersten mit Krone
    if (g === 'shithead' && r.ranking?.length) {
      r.ranking.forEach((id) => {
        const p = st.players.find((x) => x.id === id);
        if (p) p.shc = 2;
      });
      what += ', 2× Shithead an allen';
    }
    // Durak: Krone mit „zuerst fertig“, daneben ein geteilter Platz 1 („gleichzeitig fertig“), der Rest mit Zähler
    if (g === 'durak' && r.ranking?.length > 2) {
      r.ranking.forEach((id, i) => {
        const p = st.players.find((x) => x.id === id);
        if (!p) return;
        if (i === 1) p.place = 1;
        if (i >= 2) p.dkc = 2;
      });
      st.winner = r.ranking[0];
      what += ', geteilter Platz 1, 2× Durak';
    }
    // Schnautz: jede Art Zeile einmal, mit dem breitesten Handwert (30,5) und dem Gast in der engsten Zeile
    if (g === 'schnautz' && r.changes) {
      const drei = (x) => ['H', 'S', 'C'].map((s) => s + x);
      const guest = st.players.find((p) => !p.bot && p.id !== st.host);
      const host = st.players.find((p) => p.id === st.host);
      const bots = st.players.filter((p) => p.bot);
      if (st.phase === 'end' && guest && bots.length >= 6) {
        st.rules.lives = 6;
        for (const p of st.players) {
          r.hands[p.id] = drei(['K', 'D', 'B', '10', '9', '8', '7', 'A'][st.players.indexOf(p) % 8]);
          r.vals[p.id] = { v: 20, kind: 'normal', suit: null };
          p.out = false;
          p.lives = 6;
        }
        const [k, l1, sw, out, best, knock] = bots;
        r.changes = {
          [k.id]: { n: 1, to: 'life' },
          [l1.id]: { n: 1, to: 'life' },
          [guest.id]: { n: 1, to: 'life' },
          [sw.id]: { n: 1, to: 'swim' },
          [out.id]: { n: 1, to: 'out' },
        };
        sw.lives = 0;
        out.lives = 0;
        r.losers = [k.id, l1.id, guest.id, sw.id, out.id];
        r.vals[best.id] = { v: 30.5, kind: 'drei', suit: null };
        r.reason = 'knock';
        r.by = null;
        r.knocker = knock.id;
        what = `Rundenende mit 💔 🛟 🫧 👑, ${host?.name ?? 'Gastgeber'} mit 6 Leben, geklopft`;
      }
      if (st.phase === 'over' && guest) {
        const down = [guest, ...bots].filter((p) => p.id !== st.winner).slice(0, 2);
        r.changes = Object.fromEntries(down.map((p) => [p.id, { n: 1, to: 'out' }]));
        down.forEach((p, i) => (r.hands[p.id] = drei(['K', 'D'][i])));
        let round = 21;
        for (const p of st.players) {
          if (p.id === st.winner) continue;
          p.out = true;
          p.outRound = down.includes(p) ? 21 : --round;
        }
        what = 'Partieende, zuletzt untergegangen mit 30,5, Runden zweistellig';
      }
    }
    if (g === 'cabo' && st.phase === 'end') {
      const c = Object.keys(r.sums).find((id) => st.players.find((p) => p.id === id)?.bot);
      if (c) {
        r.kami = null;
        r.caller = c;
        r.ok = false;
        r.hands[c] = deck.slice(0, cbn);
        r.scores[c] = r.sums[c] + 10;
        what = `Cabo daneben mit ${cbn} Karten`;
      }
    }
    if (!what) return '';
    st.n++;
    s.hostCommit();
    return what;
  }, ctx);
}

/** Wartetext in der Knopfreihe: Text, Breite und ob er gekürzt ist, dazu ob die Knopfreihe umbricht. */
async function waitInfo(page) {
  return page.evaluate(() => {
    // Wie `overflows` in src/ui/render/result.ts mit Bruchteilen: `scrollWidth` ist gerundet und gleicht
    // `clientWidth` oft auch dann, wenn schon Auslassungspunkte stehen
    const overBy = (e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return r.getBoundingClientRect().width - e.getBoundingClientRect().width;
    };
    const el = document.querySelector('#overlay .paper.result .foot.rbtns .waittxt');
    if (!el) return null;
    // Umbruch heißt: ein Kind beginnt unter dem ersten. Die Höhe der Reihe taugt nicht, sie hat oben Innenabstand
    const tops = [...el.parentElement.children].map((c) => c.getBoundingClientRect());
    // Der Countdown zählt weiter herunter: Mit welchen noch kommenden Zahlen liefe die sichtbare Fassung über?
    const cd = [...el.children].find((f) => !f.hidden)?.querySelector('.nextcd');
    const now = cd?.textContent ?? '';
    const cdCut = [];
    for (let k = Math.max(10, Number(now) || 0); cd && k >= 0; k--) {
      cd.textContent = String(k);
      if (overBy(el) > 0.01) cdCut.push(k);
    }
    if (cd) cd.textContent = now;
    return {
      // Sichtbare Fassung, die übrigen sind hidden (fitWait in src/ui/render/result.ts)
      text: el.innerText,
      forms: el.children.length,
      cw: el.clientWidth,
      sw: el.scrollWidth,
      // Streng: schon ein Bruchteil zu viel zeigt Auslassungspunkte
      cut: overBy(el) > 0.01,
      wraps: tops.some((r) => r.top >= tops[0].bottom - 1),
      cdCut,
    };
  });
}

/**
 * Zeilen des Blatts: gekürzte Namen (mit Bruchteilen gemessen), knappste Luft neben einem Namen, welche Stufe fitRows
 * gewählt hat (kurz, klein, darunter), Zeilen ohne sichtbare Kernzahl und sichtbare ⏳ gegen die, auf die gewartet wird.
 */
async function rowInfo(page) {
  return page.evaluate(() => {
    const overBy = (e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      return r.getBoundingClientRect().width - e.getBoundingClientRect().width;
    };
    const s = window.__schnautz;
    const v = s?.App.view;
    const me = v?.players.find((p) => p.id === s.App.me);
    const sheet = document.querySelector('#overlay .paper.result');
    const rows = [...sheet.querySelectorAll('.row.rr')];
    const nm = (row) => row.querySelector(':scope > .rnm');
    const cutNames = rows
      .filter((row) => overBy(nm(row)) > 0.01)
      .map((row) => `${nm(row).innerText.trim()} (${overBy(nm(row)).toFixed(1)} px)`);
    // Wo fehlt die Breite? Je gekürzter Zeile die Spalten (Platz, Zeichen vor dem Namen, Name, Kernzahl, Wert)
    const w = (e) => Math.round(e?.getBoundingClientRect().width ?? 0);
    const cutWhy = rows
      .filter((row) => overBy(nm(row)) > 0.01)
      .map((row) => {
        const n = nm(row);
        const marks = [...n.querySelectorAll(':scope > .hat:not([hidden])')].reduce((a, e) => a + w(e), 0);
        const stage = ['snug', 'under', 'key'].filter((c) => row.classList.contains(c)).join('+') || '-';
        return `Zeile ${w(row)}: Platz ${w(row.querySelector(':scope > .rpl'))}, Zeichen ${marks}, Name ${w(n.querySelector(':scope > b'))}/${Math.round(n.querySelector(':scope > b')?.scrollWidth ?? 0)}, Kern ${w(row.querySelector(':scope > .rcore'))}, Wert ${w(row.querySelector(':scope > .rval'))}, Stufe ${stage}`;
      });
    const nameRoom = Math.min(...rows.map((row) => Math.floor(-overBy(nm(row)))));
    const isShort = (row) => row.querySelector(':scope > .rcore > .cf + .cf:not([hidden])') != null;
    const fit = {
      kurz: rows.filter(isShort).length,
      klein: rows.filter((r) => r.classList.contains('snug')).length,
      darunter: rows.filter((r) => r.classList.contains('under')).length,
    };
    // Ohne sichtbare Kernzahl, Deckel und Zeichen zählen mit, sie haben keinen Text
    const empty = rows
      .filter((row) => (row.querySelector(':scope > .rcore')?.getBoundingClientRect().width ?? 0) < 1)
      .map((row) => nm(row).innerText.trim());
    const marks = [...sheet.querySelectorAll('.rwait')].filter((w) => !w.hidden && w.getClientRects().length).length;
    const waits = me?.ready
      ? v.players.filter((p) => p.online && !p.ready && !p.bot && p.id !== me.id && (v.phase === 'over' || !p.out))
          .length
      : 0;
    // Höhe aller Zeilen zusammen, zum Vergleich vor und nach dem Bereitmelden
    const rowsH = Math.round(sheet.querySelector('.rows').getBoundingClientRect().height);
    // W69: Siegel, das über den Rand seiner Namenszelle ragt
    const premCut = rows.filter((row) => {
      const p = row.querySelector(':scope > .rnm .prem')?.getBoundingClientRect();
      return p && p.right > nm(row).getBoundingClientRect().right + 0.5;
    }).length;
    const prems = sheet.querySelectorAll('.prem').length;
    return { cutNames, cutWhy, nameRoom, fit, empty, marks, waits, rowsH, premCut, prems, rowsN: rows.length };
  });
}

/**
 * Nur die Ansicht der gemessenen Seite ändern und neu zeichnen, wie sie der Gastgeber in dieser Lage schicken würde:
 * `meReady` meldet mich bereit, `extra` KIs gelten als Menschen, die noch nicht bereit sind. Die nächste echte Ansicht
 * überschreibt das wieder, deshalb vor jeder Größe neu. Gibt zurück, auf wie viele das Blatt dann wartet.
 */
async function fakeWait(page, { meReady = false, extra = 0 } = {}) {
  return page.evaluate(
    ([ready, more]) => {
      const s = window.__schnautz;
      const v = JSON.parse(JSON.stringify(s.App.view));
      const me = v.players.find((p) => p.id === s.App.me);
      if (!me) return -1;
      if (ready) me.ready = true;
      // Die Ansicht kann schon von der letzten Größe nachgestellt sein: nur so viele dazu, bis es `more` sind
      let k = v.players.filter((p) => p.fake).length;
      for (const p of v.players) {
        if (p.id === me.id) continue;
        if (!p.bot) p.ready = false;
        else if (k < more && (v.phase === 'over' || !p.out)) {
          p.bot = false;
          p.online = true;
          p.ready = false;
          p.fake = true;
          k++;
        }
      }
      s.applyView(v);
      return v.players.filter((p) => p.online && !p.ready && !p.bot && p.id !== me.id && (v.phase === 'over' || !p.out))
        .length;
    },
    [meReady, extra],
  );
}

/** W100: Um Coins fehlt nur noch, wer hier gemessen wird, seine Frist steht am Knopf. Nur in der Ansicht der Seite */
async function fakeCall(page, rv) {
  return page.evaluate((again) => {
    const s = window.__schnautz;
    const v = JSON.parse(JSON.stringify(s.App.view));
    v.rules.stake = 400;
    v.players.forEach((p) => (p.ready = p.id !== s.App.me));
    v.call = { ms: 20_000, wait: [s.App.me] };
    v.rematch = again ? { game: v.games, can: [s.App.me], by: null } : null;
    v.rematchDuel = null;
    s.applyView(v);
    return 0;
  }, rv);
}

/** Knopfreihe mit Frist: Ist die Zahl zu sehen, bricht die Reihe um, ragt ein Knopftext hinaus? */
function callInfo(page) {
  return page.evaluate(() => {
    const foot = document.querySelector('#overlay .paper.result .foot.rbtns');
    const seen = [...(foot?.querySelectorAll('.callcd') ?? [])].filter((e) => e.getClientRects().length);
    const bs = [...(foot?.children ?? [])];
    const tops = bs.map((c) => c.getBoundingClientRect());
    return {
      text: bs.map((b) => b.innerText.trim()).join(' | '),
      secs: seen[0]?.textContent ?? '',
      wraps: tops.some((r) => r.top >= tops[0].bottom - 1),
      cut: bs.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText.trim()),
    };
  });
}

/** Alle Größen auf einer Seite messen, solange die Phase noch stimmt. `prep` läuft vor jeder Messung. */
/**
 * Reaktionsreihe im Blatt (Reiter, der gerade offen ist): Knöpfe, Reihen, kleinste Breite, Knöpfe außerhalb der Reihe
 * oder des Blatts und gekürzte Klangnamen
 */
function emoInfo(page) {
  return page.evaluate(() => {
    const row = document.querySelector('#overlay .oemotes .erow');
    if (!row) return null;
    const pr = document.querySelector('#overlay .paper.result')?.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const bs = [...row.querySelectorAll('button')].map((b) => ({ b, r: b.getBoundingClientRect() }));
    const lo = Math.min(rr.left, pr?.right ?? Infinity) - 1;
    const hi = Math.min(rr.right, pr?.right ?? Infinity) + 1;
    const sides = bs.map(({ r }) =>
      [r.left < lo && 'links', r.right > hi && 'rechts', r.bottom > rr.bottom + 1 && 'unten'].filter(Boolean),
    );
    const out = sides.filter((x) => x.length).length;
    const outWhy = [...new Set(sides.flat())].join('/');
    const minW = Math.round(Math.min(...bs.map(({ r }) => r.width)));
    const cut = bs
      .map(({ b }) => b.querySelector('small'))
      .filter((sm) => sm && sm.scrollWidth > sm.clientWidth + 1)
      .map((sm) => sm.textContent);
    return {
      tab: row.className.match(/e-(\w+)/)?.[1],
      n: bs.length,
      rows: new Set(bs.map(({ r }) => Math.round(r.top))).size,
      minW,
      small: minW < 36,
      out,
      outWhy,
      rowH: Math.round(rr.height),
      btnH: Math.round(Math.max(...bs.map(({ r }) => r.height))),
      cut,
    };
  });
}

async function measureAll(page, role, tag, phase, prep = null) {
  for (const size of sizes) {
    await page.setViewportSize(parseSize(size));
    await sleep(500);
    const v = await view(page);
    if (v?.phase !== phase) {
      console.log(`${tag} ${role} ${size}: Phase schon ${v?.phase}, nicht gemessen`);
      rows.push({ ...meta, role, size, verdict: `nicht gemessen (Phase ${v?.phase})` });
      continue;
    }
    const waits = prep ? await prep() : null;
    if (prep) await sleep(150);
    // --marks: jede Zeile ohne Zeichen vor dem Namen bekommt 🫧 wie die zuletzt Untergegangenen, dann passt fitRows
    // (über resize) das Blatt neu ein. So steht die engste Zeile fest da, statt dass der Zufall sie verteilt
    if (flag('marks')) {
      await page.evaluate(() => {
        const rows = [...document.querySelectorAll('#overlay .paper.result .row.rr:not(.key)')];
        for (const n of rows.map((r) => r.querySelector(':scope > .rnm')))
          if (n && !n.querySelector(':scope > .hat:not(.rwait)'))
            n.insertAdjacentHTML('afterbegin', '<span class="hat">🫧</span>');
        // Dazu der breiteste Wert des Blatts in jeder Zeile, die einen hat (etwa die Bilanz 💔 ⭐ 🔥 bei Schnautz)
        const vals = rows.map((r) => r.querySelector(':scope > .rval')).filter(Boolean);
        const widest = [...vals].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
        for (const v of vals) if (widest) v.innerHTML = widest.innerHTML;
        window.dispatchEvent(new Event('resize'));
      });
      await sleep(200);
    }
    // Maus aus dem Blatt, sonst misst die Reaktionsreihe einen vergrößerten Knopf (Hover)
    await page.mouse.move(0, 0);
    await sleep(250);
    const m = await sheetInfo(page);
    if (!m) {
      rows.push({ ...meta, role, size, verdict: 'kein Ergebnisblatt' });
      continue;
    }
    const w = await waitInfo(page);
    const cl = role.endsWith('-call') ? await callInfo(page) : null;
    const ri = await rowInfo(page);
    const { cutNames } = ri;
    const emo = await emoInfo(page);
    const bad = [
      m.over > 1 && `scrollt ${m.over}px`,
      m.paperBottom > parseSize(size).height + 1 && `Blatt endet bei ${m.paperBottom}`,
      m.me === false && 'eigene Zeile verdeckt',
      m.loser === false && 'Verlierer verdeckt',
      ...m.cover,
      w?.cut && `Wartetext gekürzt (${w.sw}>${w.cw}) „${w.text}“`,
      w?.cdCut.length && `Wartetext kippt bei ${w.cdCut.join(', ')} s`,
      w?.wraps && 'Knopfreihe bricht um',
      prep && !cl && !w && 'kein Wartetext',
      cl && !cl.secs && `Frist nicht zu sehen (${cl.text})`,
      // Um Coins spielt man nur in der App, am PC darf ein langer Name die Revanche in die zweite Reihe schieben
      cl?.wraps && isPhoneSize(size) && `Knopfreihe bricht um (${cl.text})`,
      cl?.cut.length && `Knopftext ragt hinaus: ${cl.cut.join(' / ')}`,
      cutNames.length && `Namen gekürzt: ${cutNames.join(' / ')} [${ri.cutWhy.join(' / ')}]`,
      ri.premCut && `Abzeichen abgeschnitten ${ri.premCut}`,
      flag('badge') && ri.prems < ri.rowsN && `Abzeichen ${ri.prems} statt ${ri.rowsN}`,
      ri.marks !== ri.waits && `⏳ an ${ri.marks} Zeilen, gewartet wird auf ${ri.waits}`,
      emo?.out && `Reaktionsreihe ragt heraus ${emo.out} (${emo.outWhy})`,
      emo?.small && `Reaktionsknopf schmaler als 36 px (${emo.minW})`,
      emo?.cut.length && `Klangnamen gekürzt: ${emo.cut.join(' / ')}`,
    ].filter(Boolean);
    // Gemessener Look (Gegenprobe zu --look), ohne Angabe der Standard der Seite
    const look = await page.evaluate(() => document.documentElement.dataset.look ?? '(ohne)');
    rows.push({
      ...meta,
      role,
      size,
      look,
      waits,
      wait: w,
      call: cl,
      ...ri,
      emo,
      verdict: bad.join(', ') || 'ok',
      ...m,
    });
    const wt = w ? ` „${w.text}“ ${w.sw}/${w.cw}` : cl ? ` „${cl.text}“` : '';
    const fit = Object.entries(ri.fit)
      .filter(([, n]) => n)
      .map(([k, n]) => `${k} ${n}`)
      .join(' ');
    const extra = `${fit ? ` [${fit}]` : ''}${ri.empty.length ? ` leer: ${ri.empty.join(' / ')}` : ''}${ri.marks ? ` ⏳${ri.marks}` : ''}${emo ? ` emo ${emo.tab} ${emo.n}x${emo.rows}R min${emo.minW}` : ''}`;
    console.log(
      `${tag} ${role.padEnd(11)} ${size.padEnd(8)} ${look} Zeilen ${m.rows} h${ri.rowsH}${wt}${extra} => ${bad.join(', ') || 'ok'}`,
    );
    await shot(
      page,
      `result-${meta.game}-${meta.state}${meta.hard ? '-hard' : ''}-${role}-${size}${meta.variant ? `-${meta.variant}` : ''}`,
    );
  }
}

const rows = [];
const errors = [];
let meta = {};
const stop = await serve();
const browser = await launch();
try {
  for (const vari of variants()) {
    const look = { look: vari.look, theme: vari.theme };
    for (const game of games) {
      for (const state of states) {
        const id = JUMP[state]?.[game];
        if (!id) continue;
        const ctxs = [];
        const pages = {};
        try {
          const hctx = await context(browser, sizes[0], look);
          ctxs.push(hctx);
          pages.host = watchErrors(await hctx.newPage(), 'host', errors);
          const code = await hostTable(pages.host, flag('long') ? LONG_HOST : 'Tahna');
          await chooseGame(pages.host, game);
          await fillSeats(pages.host, seats);
          if (flag('long')) await longNames(pages.host);
          if (roles.includes('guest')) {
            const gctx = await context(browser, sizes[0], look);
            ctxs.push(gctx);
            pages.guest = watchErrors(await gctx.newPage(), 'gast', errors);
            await joinTable(pages.guest, code, flag('long') ? LONG_GUEST : 'Lena');
            await poll(async () => (await view(pages.host))?.players.filter((p) => !p.bot).length === 2, {
              what: 'Gast am Tisch',
            });
          }
          await startGame(pages.host);
          await sleep(1500);
          const phases = state === 'round' ? ['end'] : ['over'];
          await devJump(pages.host, id, phases);
          const phase = (await view(pages.host))?.phase;
          const hard = flag('hard') ? await hardCase(pages.host, game) : '';
          if (flag('badge'))
            await pages.host.evaluate(() => {
              const s = window.__schnautz;
              for (const p of s.H.st.players) p.cosm = { ...p.cosm, badge: true };
              s.H.st.n++;
              s.hostCommit();
            });
          if (flag('kit'))
            await pages.host.evaluate(() => {
              const s = window.__schnautz;
              // Ganzer Katalog je Art (Stellen 0 bis n-1 in Basis 36), MENU_MAX kürzt
              const all = (n) => [...Array(n).keys()].map((i) => i.toString(36)).join('');
              for (const p of s.H.st.players) p.cosm = { ...p.cosm, emote: all(21), wurf: all(12), klang: all(12) };
              s.H.st.n++;
              s.hostCommit();
            });
          meta = { game, state, seats, hard, ...(vari.tag ? { variant: vari.tag } : {}) };
          const tag = `${game.padEnd(8)} ${state.padEnd(8)}${vari.tag ? ` ${vari.tag}` : ''}${hard ? ` (${hard})` : ''}`;
          for (const role of roles) {
            const page = pages[role];
            if (!page) continue;
            if (!(await waitResult(page))) throw new Error(`kein Ergebnisblatt (${role})`);
            if (TAB) await page.click(`#overlay .oemotes [data-act=etab][data-t=${TAB}]`).catch(() => {});
            await measureAll(page, role, tag, phase);
          }
          if (flag('call'))
            for (const role of roles.filter((r) => pages[r]))
              for (const rv of [false, true])
                await measureAll(pages[role], `${role}${rv ? '-rv' : ''}-call`, tag, phase, () =>
                  fakeCall(pages[role], rv),
                );
          if (flag('guest-ready') && pages.guest) {
            // Echt: der Gast meldet sich bereit, der Gastgeber nicht
            await pages.guest.click('#overlay [data-act=ready]');
            await sleep(400);
            await measureAll(pages.guest, 'guest-ready', tag, phase);
          } else if (flag('ready') && pages.guest) {
            // Gastgeber bereit, der Gast noch nicht: Wartetext und „Nicht warten“ in der Fußzeile
            await pages.host.click('#overlay [data-act=ready]');
            await sleep(400);
            await measureAll(pages.host, 'host-ready', tag, phase);
            // Nachgestellt: fünf fehlen noch, die Kurzform mit Zahl
            await measureAll(pages.host, 'host-crowd', tag, phase, () => fakeWait(pages.host, { extra: 4 }));
            // Nachgestellt: der Gast ist bereit, der Gastgeber noch nicht
            await measureAll(pages.guest, 'guest-fake', tag, phase, () => fakeWait(pages.guest, { meReady: true }));
          }
        } catch (e) {
          console.log(`${game} ${state}${vari.tag ? ` ${vari.tag}` : ''}: FEHLER ${e.message}`);
          rows.push({ game, state, ...(vari.tag ? { variant: vari.tag } : {}), verdict: `FEHLER ${e.message}` });
          if (pages.host) await shot(pages.host, `result-${game}-${state}-FEHLER${vari.tag ? `-${vari.tag}` : ''}`);
        }
        for (const c of ctxs) await c.close();
      }
    }
  }
} finally {
  await browser.close();
  await stop();
}
const file = save('result.json', { rows, errors });
const bad = rows.filter((r) => r.verdict !== 'ok');
console.log(
  `\n${rows.length} Messungen, ${bad.length} mit Befund, ${errors.length} Fehler der Seite. Ergebnis: ${file}`,
);
process.exitCode = bad.length || errors.length ? 1 : 0;
