/*
 * Rausschmiss am Tisch der Webseite mit einem echten Browser: Das Brett passt in jeder Größe, nichts liegt aufeinander,
 * nichts ist abgeschnitten. Dazu ein Zug per Tipp, per Tipp auf das Feld und per Ziehen, ein Wurf durch Wischen und die
 * Sicht eines Gasts. Regeln und Zeiten prüfen tests/unit/raus*.test.ts. Mit RAUS_SHOTS=<ordner> legt er je Größe eine
 * Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { RaState } from '../../src/game/raus-typen';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  phone,
  startGame,
  view,
} from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const PHONE = ['390x844', '430x740', '393x660', '375x548', '360x640', '320x568'];
const PC = ['1280x860', '1280x720', '1024x768'];
const SHOTS = process.env.RAUS_SHOTS;

/** Vor 2.41.0 steht Rausschmiss nur mit dem Dev-Schalter zur Wahl */
const frei = async (ctx: BrowserContext): Promise<BrowserContext> => {
  await ctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  return ctx;
};

interface Lage {
  /** Schritte der Figuren je Platz der Reihe nach, -1 wartet, `z0` steht auf dem ersten Zielfeld */
  figs: (number | string)[][];
  /** Dieser Platz ist dran */
  wer: number;
  /** Er hat schon gewürfelt und muss ziehen */
  wurf?: number;
  hart?: boolean;
}

/** Läuft in der Seite des Gastgebers */
const stelleLage = (l: Lage): void => {
  const s = window.__schnautz!;
  const st = s.H.st!;
  const S = st.ra!;
  delete S.s;
  delete S.pick;
  delete S.mid;
  S.ids.forEach((id, i) => {
    const P = (l.figs[i % l.figs.length] ?? []).map((x) => (typeof x === 'string' ? S.W + Number(x[1]) : x));
    // Spielt der Tisch mit vier Figuren, wartet die vierte
    S.P[id] = S.P[id].map((_, k) => P[k] ?? -1);
  });
  st.turn = st.players.findIndex((p) => p.id === S.ids[l.wer]);
  S.t++;
  // Ein neuer Zug, daran hängen die Sätze beim ersten Mal
  S.z++;
  S.left = 1;
  S.d = l.wurf ?? S.d;
  if (l.wurf) S.pick = S.mid = true;
  if (l.hart) {
    st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
    st.reigns = { raus: { win: S.ids[0], lose: S.ids[1], game: 'raus' } };
    st.players[0].cosm = { vis: true, avatar: 'narr', badge: true };
    // Sofa und Siegel an einem Platz
    st.players[1].cosm = { vis: true, badge: true };
  }
  s.hostCommit();
};
const stelle = (host: Page, l: Lage): Promise<void> => host.evaluate(stelleLage, l);
const S = (host: Page): Promise<RaState> => host.evaluate(() => window.__schnautz!.H.st!.ra!);

/** Bei 2 bis 8 Leuten kein Feld doppelt. Eine 1 trifft zu siebt und acht jemanden, eine 2 zu sechst */
const VOLL = [
  [2, 8, -1],
  [3, 'z2', -1],
  [4, 'z1', 'z2'],
  [1, -1, -1],
  [2, 'z0', -1],
  [5, -1, -1],
  [3, 'z1', -1],
  [4, -1, 'z2'],
];
const LAGEN: [name: string, l: Lage][] = [
  ['wahl', { figs: VOLL, wer: 0, wurf: 1 }],
  ['wurf', { figs: VOLL, wer: 0 }],
  ['andere', { figs: VOLL, wer: 1 }],
  ['warten', { figs: [[-1, -1, -1]], wer: 0 }],
];

/** Was fitFindings nicht sieht: Felder, Figuren und Becher aufeinander, abgeschnitten oder zu klein */
const tischFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element): DOMRect => e.getBoundingClientRect();
    const alle = (q: string): HTMLElement[] =>
      [...document.querySelectorAll<HTMLElement>(q)].filter(
        (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
      );
    const heisst = (e: HTMLElement): string =>
      e.dataset.fig ??
      e.dataset.o ??
      `${[...e.classList].join('.')} ${e.closest('.opp')?.querySelector('.nm')?.textContent ?? ''}`;
    // Kreise überdecken sich, wenn ihre Mitten zu nah sind, zwei Figuren dürfen sich am Rand berühren
    const kreise = alle('#center :is(.rafeld, .rabecher)');
    kreise.forEach((a, i) =>
      kreise.slice(0, i).forEach((b) => {
        const [p, q] = [box(a), box(b)];
        const d = Math.hypot(p.left + p.width / 2 - q.left - q.width / 2, p.top + p.height / 2 - q.top - q.height / 2);
        if (d < (p.width + q.width) / 2 - 2) out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
      }),
    );
    // Jede Figur steht genau auf ihrem Feld
    const felder = alle('#center .rafeld').map(box);
    for (const f of alle('#center .rabrett > .rafig')) {
      const r = box(f);
      const nah = felder.some(
        (k) =>
          Math.hypot(k.left + k.width / 2 - r.left - r.width / 2, k.top + k.height / 2 - r.top - r.height / 2) < 1.5,
      );
      if (!nah) out.push(`${heisst(f)} steht auf keinem Feld`);
      if (r.width < 19) out.push(`${heisst(f)} nur ${r.width.toFixed(0)} px breit`);
    }
    // Auf einem Feld steht nie mehr als eine Figur, sonst stimmt schon die Lage nicht
    const figuren = alle('#center .rabrett > .rafig');
    figuren.forEach((a, i) =>
      figuren.slice(0, i).forEach((b) => {
        const [p, q] = [box(a), box(b)];
        const d = Math.hypot(p.left + p.width / 2 - q.left - q.width / 2, p.top + p.height / 2 - q.top - q.height / 2);
        if (d < p.width / 2) out.push(`${heisst(a)} und ${heisst(b)} stehen auf demselben Feld`);
      }),
    );
    // Jede bedrohte Figur trägt ein Kreuz, und keine Figur liegt darüber
    const ebene = (e: Element): number => Number(getComputedStyle(e).zIndex) || 0;
    const kreuze = alle('#center .rakreuz');
    if (kreuze.length !== alle('#center .rafig.opfer').length) out.push('bedrohte Figur ohne Kreuz');
    for (const k of kreuze)
      for (const f of figuren) if (ebene(f) >= ebene(k)) out.push(`${heisst(f)} liegt über dem Kreuz`);
    // Zu siebt und zu acht deckt keine Figur samt Ring und Schein eine andere, ihr Kreuz oder das Feld, auf das ich ziehen kann
    if (alle('#opps > .opp').length > 5) {
      const weit = (a: Element, b: Element): number => {
        const [p, q] = [box(a), box(b)];
        return Math.hypot(p.left + p.width / 2 - q.left - q.width / 2, p.top + p.height / 2 - q.top - q.height / 2);
      };
      /** Wie weit Ringe und Schein über den Kasten ragen, ohne Weichzeichner. Schlagschatten zählen nicht */
      const ring = (e: Element): number =>
        Math.max(
          0,
          ...getComputedStyle(e)
            .boxShadow.split(/,(?![^(]*\))/)
            .filter((s) => !s.includes('inset'))
            .map((s) => [...s.replace(/[a-z-]+\([^)]*\)/g, '').matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1])))
            .map(([x, y, , mehr]) => (x || y ? 0 : (mehr ?? 0))),
        );
      const kreis = (e: Element): number => box(e).width / 2 + ring(e);
      // In den engsten Ecken streifen Zeichen (gerechnet bis 1,4 px) und Kreuz (bis 1) den Rand der Nachbarin
      const STREIFT = 1.5;
      const frei = (a: HTMLElement, b: HTMLElement, erlaubt = 0.5): void => {
        const d = weit(a, b);
        const ueber = kreis(a) + box(b).width / 2 - d;
        // Unter 2 px steht die Figur selbst auf dem Feld, etwa die, die gleich rausfliegt
        if (d > 2 && ueber > erlaubt) out.push(`${heisst(a)} deckt ${heisst(b)} um ${ueber.toFixed(1)} px`);
      };
      for (const a of figuren) for (const b of [...figuren, ...alle('#center .rafeld.hin')]) if (a !== b) frei(a, b);
      // Das Kreuz gehört zu der Figur, der es am nächsten ist, alle anderen lässt es frei und sie das Kreuz
      for (const k of kreuze) {
        const [, ...andere] = [...figuren].sort((a, b) => weit(a, k) - weit(b, k));
        for (const f of andere) frei(f, k, STREIFT);
      }
      for (const a of figuren)
        for (const m of a.querySelectorAll<HTMLElement>('.ramark'))
          for (const b of figuren) if (a !== b) frei(b, m, STREIFT + ring(b));
      // Die Fläche zum Tippen schrumpft nicht mit: ein Feldabstand und rund 8 px auf jeder Seite, höchstens 50 px
      const schritt = weit(alle('[data-o="ring:0"]')[0], alle('[data-o="ring:1"]')[0]);
      for (const f of alle('#center .rafig.kann')) {
        const tipp = parseFloat(getComputedStyle(f, '::after').width);
        if (!(tipp >= Math.min(schritt + 15.5, 50) - 1)) out.push(`${heisst(f)} nur ${tipp} px zum Tippen`);
      }
    }
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const auf = (oben: string, unten: string): void => {
      for (const a of alle(oben))
        for (const b of alle(unten))
          if (a !== b && !a.contains(b) && !b.contains(a) && cut(box(a), box(b)))
            out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
    };
    auf('#opps > .opp', '#opps > .opp, #center, #me');
    auf('#opps .rakopf', '#opps :is(.nm, .tag, .rawarte)');
    auf('#opps .nm', '#opps :is(.rawarte, .tag)');
    auf('#opps .prem', '#opps :is(.marks, .nm, .ramark)');
    auf('#me .rawarte', '#me .mehead, .fab, #center');
    const brett = box(document.querySelector('#center .rabrett')!);
    for (const e of alle('.rafeld, .rabrett > .rafig, .rabecher, .rakopf, .raplatz')) {
      const r = box(e);
      const rahmen = e.closest('.rabrett') ? brett : new DOMRect(0, 0, innerWidth, innerHeight);
      if (r.left < rahmen.left || r.right > rahmen.right || r.top < rahmen.top || r.bottom > rahmen.bottom)
        out.push(`${heisst(e)} ragt heraus`);
    }
    // Was zu einer Person gehört, bleibt in ihrer Kachel, sonst weiß niemand, wem ein Warteplatz gehört
    for (const e of alle('#opps > .opp :is(.raplatz, .rakopf, .marks, .botb)')) {
      const [r, k] = [box(e), box(e.closest('.opp')!)];
      if (r.left < k.left - 0.5 || r.right > k.right + 0.5) out.push(`${heisst(e)} ragt aus der Kachel`);
    }
    // Kleine Kreise mit krummem Maß rundet der Browser beim Zeichnen in Breite und Höhe verschieden, sie werden oval
    for (const e of alle('#opps .raplatz, #opps .raplatz .rafig')) {
      const r = box(e);
      if (Math.abs(r.width - r.height) > 0.1 || Math.abs(r.width - Math.round(r.width)) > 0.05 || r.width < 5)
        out.push(`${heisst(e)} wird oval oder winzig (${r.width.toFixed(2)} x ${r.height.toFixed(2)})`);
    }
    // Das Schild KI tragen alle KIs oder keine, an diesem Tisch sind alle anderen welche
    const ki = alle('#opps .botb').length;
    if (ki && ki !== alle('#opps > .opp').length) out.push(`nur ${ki} Mal das Schild KI`);
    // Spielname oben: Die Fläche des Stickers ragt 7 px über den Text, dazu der Stanzrand
    const knopf = alle('.top :is(button, .chip)').map((e) => box(e).left);
    const marke = box(document.querySelector('.top .brand')!).right + 11;
    if (marke > Math.min(...knopf)) out.push(`Spielname stößt an den Knopf (${marke.toFixed(0)})`);
    // Namen nie abgeschnitten
    for (const n of alle('#opps .nm'))
      if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2)
        out.push(`Name ${n.textContent} abgeschnitten`);
    for (const b of alle('#center .rabecher'))
      if (box(b).width < 56) out.push(`Becher nur ${box(b).width.toFixed(0)} px`);
    return out;
  });

async function miss(page: Page, sizes: string[], label: string): Promise<void> {
  for (const s of sizes) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    let last: string[] = [];
    await expect
      .poll(async () => (last = [...(await fitFindings(page, ['#me', '#center'])), ...(await tischFunde(page))]), {
        timeout: 3000,
      })
      .toEqual([])
      .catch(() => undefined);
    if (SHOTS || last.length) {
      const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${label}-${s}.png` } : {});
      if (last.length) await test.info().attach(`${label}-${s}`, { body, contentType: 'image/png' });
    }
    expect.soft(last, `${label} ${s}`).toEqual([]);
  }
}

async function tischMitKi(page: Page, leute: number, figs = 3): Promise<void> {
  await hostTable(page, 'Mia');
  await chooseGame(page, 'raus');
  await fillWithBots(page, leute);
  await page.evaluate((n) => {
    const s = window.__schnautz!;
    s.BOTS.hold = true;
    s.H.st!.rules.ra!.figs = n;
    s.hostCommit();
  }, figs);
  await startGame(page);
  await expect(page.locator('#table[data-game=raus] .rabrett .rafeld').first()).toBeVisible({ timeout: 15_000 });
  // Der Sticker aus der Lobby zieht erst noch ab, er läge sonst auf der ersten Aufnahme
  await expect(page.locator('.st-peel')).toHaveCount(0);
}

const mitLook = async (ctx: BrowserContext, look: string): Promise<BrowserContext> => {
  await ctx.addInitScript((l) => {
    localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
    if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
  }, look);
  return ctx;
};

for (const look of ['sticker', 'legacy', 'dunkel'])
  test(`Rausschmiss zu acht passt am Handy, ohne Scrollen [${look}]`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await mitLook(await frei(await phone(browser)), look)).newPage(), 'handy');
    await tischMitKi(page, 8);
    for (const [name, l] of LAGEN) {
      await stelle(page, { ...l, hart: true });
      // Figuren, Ringe und Schein sieht man in jedem Design auch groß
      await miss(page, name === 'wahl' ? [...PHONE, PC[0]] : PHONE, `acht-${look}-${name}`);
    }
    expect(errors.list).toEqual([]);
  });

for (const leute of [2, 4, 5, 6, 7])
  test(`Rausschmiss zu ${leute} passt am Handy und am PC`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await frei(await phone(browser))).newPage(), 'handy');
    await tischMitKi(page, leute);
    await stelle(page, { figs: VOLL, wer: 0, wurf: 2 });
    await miss(page, [...PHONE, ...PC], `zu${leute}`);
    expect(errors.list).toEqual([]);
  });

for (const leute of [7, 8])
  test(`Rausschmiss zu ${leute} mit vier Figuren passt am Handy und am PC`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await frei(await phone(browser))).newPage(), 'handy');
    await tischMitKi(page, leute, 4);
    expect((await S(page)).P[(await S(page)).ids[0]]).toHaveLength(4);
    for (const [name, l] of LAGEN.filter(([n]) => n === 'wahl' || n === 'warten')) {
      await stelle(page, { ...l, hart: true });
      await miss(page, [...PHONE, ...PC], `vier${leute}-${name}`);
    }
    expect(errors.list).toEqual([]);
  });

/** Zwei Ecken des Rings voll besetzt, Feld 17 bis 20 und 41 bis 44. Meine Figur auf 18 wirft die auf 19 raus */
const ECKE: Lage = {
  figs: [
    [18, -1, -1],
    [13, -1, -1],
    [5, -1, -1],
    [2, -1, -1],
    [18, -1, -1],
    [13, -1, -1],
    [5, -1, -1],
    [2, -1, -1],
  ],
  wer: 0,
  wurf: 1,
  hart: true,
};
test('Rausschmiss zu acht: Nachbarn in den Ecken des Rings', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await frei(await phone(browser))).newPage(), 'handy');
  await tischMitKi(page, 8);
  await stelle(page, ECKE);
  await expect(page.locator('#center [data-o="ring:19"].hin')).toHaveCount(1);
  await expect(page.locator('#center .rakreuz')).toHaveCount(1);
  await miss(page, ['320x568', '375x548', '390x844'], 'ecke');
  expect(errors.list).toEqual([]);
});

test('Rausschmiss zu acht passt am PC', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await frei(await desktop(browser))).newPage(), 'pc');
  await tischMitKi(page, 8);
  for (const [name, l] of LAGEN) {
    await stelle(page, { ...l, hart: true });
    await miss(page, PC, `pc-${name}`);
  }
  expect(errors.list).toEqual([]);
});

/**
 * Meldungen mit echten Zügen: Die Lagen oben haben keinen Verlauf, dort steht nie eine. `i` zieht `wurf` Felder. Zu acht
 * liegen die Tore 6 Felder auseinander, kein Feld ist doppelt belegt
 */
const RUHE = [
  [2, 8, -1],
  [8, 'z2', -1],
  [4, 'z1', 'z2'],
  [1, -1, -1],
  [2, 'z0', -1],
  [5, -1, -1],
  [3, 'z1', -1],
];
const ZUEGE: [name: string, l: Lage, text: RegExp][] = [
  // Zu Beginn meines Zugs, noch ohne Wurf
  ['satz', { figs: [...RUHE, [4, -1, 'z2']], wer: 0 }, /Wirf alle raus|Mit einer Sechs|Dein Ziel liegt/],
  ['anderer', { figs: [...RUHE, [4, -1, 'z2']], wer: 1, wurf: 2 }, /Ros1 wirft Maximiliane-Ros2 raus/],
  ['mich', { figs: [...RUHE, [12, -1, 'z2']], wer: 7, wurf: 2 }, /Rausschmiss!/],
  ['heim', { figs: [[22, 8, -1], ...RUHE.slice(1), [4, -1, 'z2']], wer: 0, wurf: 2 }, /Du bringst eine Figur ins Ziel/],
];
const MELDUNG = '#announce .ann:not(.out), #fly .mid:not(.out)';

/** Worauf eine Meldung liegt und ob ihr Text abgeschnitten ist */
const meldungFunde = (page: Page): Promise<string[]> =>
  page.evaluate((q) => {
    const out: string[] = [];
    const auf: [string, string][] = [
      ['Gegnerkachel', '#opps > .opp'],
      ['eigener Platz', '#me .mehead, #me .rawarte'],
      ['Knopf', '.fab'],
      // Der Kreis um den Becher ist nur die Fläche zum Tippen
      ['Becher', '#center .rabecher .pcupi'],
      ['Würfel', '#center .rabecher .pdie'],
      ['mein Tor', '#center [data-o="ring:0"]'],
      ['Zielfeld', '#center .rafeld.hin'],
      ['Kreuz', '#center .rakreuz'],
      // Ab fünf Leuten liegt mein Ziel oben, dort deckt die Meldung kurz auch, wer gerade angekommen ist
      ['meine Figur', `#center .rabrett > .rafig[data-fig^="${window.__schnautz!.App.me}:"][class*=" ralr"]`],
    ];
    for (const m of document.querySelectorAll<HTMLElement>(q)) {
      const r = m.getBoundingClientRect();
      const wer = `${m.classList[0]} „${(m.textContent ?? '').slice(0, 30)}“`;
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push(`${wer} ragt heraus`);
      for (const e of [m, ...m.querySelectorAll<HTMLElement>('*')])
        if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible')
          out.push(`${wer} abgeschnitten`);
      for (const [name, sel] of auf)
        for (const e of document.querySelectorAll(sel)) {
          const b = e.getBoundingClientRect();
          const w = Math.min(r.right, b.right) - Math.max(r.left, b.left);
          const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
          if (b.width && w > 2 && h > 2) out.push(`${wer} deckt ${name} um ${w.toFixed(0)} x ${h.toFixed(0)}`);
        }
    }
    return [...new Set(out)];
  }, MELDUNG);

for (const [art, sizes] of [
  ['handy', ['320x568', '390x844', '375x548']],
  ['pc', ['1280x860', '1024x768', '1280x720']],
] as const)
  test(`Rausschmiss zu acht: Meldungen decken nichts Wichtiges [${art}]`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await frei(await (art === 'pc' ? desktop : phone)(browser))).newPage(), art);
    await tischMitKi(page, 8);
    // Würfe der KI legten sich sonst dazwischen
    await page.evaluate(() => void (window.__schnautz!.BOTS.tossAll = Infinity));
    for (const s of sizes) {
      const [width, height] = s.split('x').map(Number);
      await page.setViewportSize({ width, height });
      for (const [name, l, text] of ZUEGE) {
        await expect(page.locator(MELDUNG)).toHaveCount(0, { timeout: 10_000 });
        await stelle(page, { ...l, hart: true });
        if (l.wurf)
          await page.evaluate((nr) => {
            const w = window.__schnautz!;
            const st = w.H.st!;
            const r = w.act(st, st.ra!.ids[nr], { type: 'ramove', i: 0, t: st.ra!.t });
            if (r) throw new Error(JSON.stringify(r));
            w.hostCommit();
          }, l.wer);
        await expect(page.locator(MELDUNG).filter({ hasText: text }).first()).toBeVisible({ timeout: 8000 });
        // Beim Einblenden kommt sie von oben über die Kacheln. Gemessen an der Animation selbst, WebKit beginnt sie später
        await page.waitForFunction(
          (q) =>
            [...document.querySelectorAll(q)].every((m) =>
              m.getAnimations({ subtree: true }).every((a) => Number(a.currentTime) >= 300),
            ),
          MELDUNG,
        );
        const funde = await meldungFunde(page);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/meldung-${name}-${s}.png` });
        expect.soft(funde, `${name} ${s}`).toEqual([]);
      }
    }
    expect(errors.list).toEqual([]);
  });

async function tischMitGast(browser: Browser, errors: Errors): Promise<{ host: Page; gast: Page; gastNr: number }> {
  const host = errors.watch(await (await frei(await desktop(browser))).newPage(), 'host');
  const code = await hostTable(host, 'Mia');
  await chooseGame(host, 'raus');
  await fillWithBots(host, 3);
  const gast = errors.watch(await (await phone(browser)).newPage(), 'gast');
  await joinTable(gast, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  for (const p of [host, gast]) await expect(p.locator('.rabrett .rafeld').first()).toBeVisible({ timeout: 15_000 });
  const ich = await gast.evaluate(() => window.__schnautz!.App.me);
  return { host, gast, gastNr: (await S(host)).ids.indexOf(ich) };
}
/** Schritte der ersten Figur eines Platzes beim Gastgeber */
const steht = async (host: Page, nr: number, i = 0): Promise<number> => {
  const s = await S(host);
  return s.P[s.ids[nr]][i];
};

test('Rausschmiss mit Gast: würfeln durch Wischen, ziehen per Tipp, Tipp aufs Feld und mit dem Finger', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, gastNr } = await tischMitGast(browser, errors);
  const figs = [
    [2, 6, -1],
    [2, 6, -1],
    [2, 6, -1],
  ];

  // Mein Tor liegt bei mir unten in der Mitte, auch als Gast
  const tor = await gast.evaluate(() => {
    const r = document.querySelector('#center [data-o="ring:0"]')!.getBoundingClientRect();
    const b = document.querySelector('#center')!.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - b.left) / b.width, y: (r.top + r.height / 2 - b.top) / b.height };
  });
  expect(tor.x).toBeCloseTo(0.5, 1);
  expect(tor.y).toBeGreaterThan(0.85);

  // Tipp auf die Figur
  await stelle(host, { figs, wer: gastNr, wurf: 3 });
  await gast.locator('#center .rafig.kann[data-i="0"]').click();
  await expect.poll(() => steht(host, gastNr)).toBe(5);

  // Tipp auf das leuchtende Feld
  await stelle(host, { figs, wer: gastNr, wurf: 3 });
  await gast.locator('#center .rafeld.hin[data-i="1"]').click();
  await expect.poll(() => steht(host, gastNr, 1)).toBe(9);

  // Ziehen mit dem Zeiger
  await stelle(host, { figs, wer: gastNr, wurf: 3 });
  const von = (await gast.locator('#center .rafig.kann[data-i="0"]').boundingBox())!;
  const nach = (await gast.locator('#center .rafeld.hin[data-i="0"]').boundingBox())!;
  await gast.mouse.move(von.x + von.width / 2, von.y + von.height / 2);
  await gast.mouse.down();
  await gast.mouse.move(nach.x + nach.width / 2, nach.y + nach.height / 2, { steps: 12 });
  await gast.mouse.up();
  await expect.poll(() => steht(host, gastNr)).toBe(5);

  // Aus dem Becher wischen würfelt
  await stelle(host, { figs, wer: gastNr });
  await expect(gast.locator('#center .rabecher.dran')).toBeVisible();
  const vorher = (await S(host)).t;
  const b = (await gast.locator('#center .rabecher').boundingBox())!;
  await gast.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await gast.mouse.down();
  await gast.mouse.move(b.x + b.width / 2, b.y - 20, { steps: 6 });
  await gast.mouse.up();
  await expect.poll(async () => (await S(host)).t).toBeGreaterThan(vorher);
  expect(errors.list).toEqual([]);
});
