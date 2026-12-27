/*
 * Gier am Tisch der Webseite mit einem echten Browser: zu acht mit langen Namen passt jede Lage in jeder Größe ohne
 * Scrollen, auch mit voller Reihe und bei der Zielwahl. Dazu Züge mit einem Gast per Tippen und Ziehen, samt Vorwahl,
 * doppelter Karte und Partieende. Ganze Partien spielt tests/unit/tisch-gier-wache.test.ts. Mit GIER_SHOTS=<ordner> legt
 * er je Größe eine Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { giAll } from '../../src/game/gier-karten';
import type { GiState } from '../../src/game/gier-typen';
import { ALLES, LAGEN, stelleLage, type Lage, type Stand } from './gier-lage';
import { drag, dragIdle, dragReady, GUARD_MS } from './drag';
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

const PHONE = ['390x844', '375x780', '430x740', '393x660', '375x548', '360x640'];
const PC = ['1280x860', '1280x720', '1024x768'];
const SHOTS = process.env.GIER_SHOTS;

/** Bis zu seiner Version (`since`) bietet die Seite das Spiel nur mit dem Dev-Schalter an */
const imBau = async (ctx: BrowserContext): Promise<BrowserContext> => {
  await ctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  return ctx;
};

/** Setzt die Lage beim Gastgeber und verschickt sie */
const stelle = (host: Page, lage: Lage): Promise<void> => host.evaluate(stelleLage, [lage, giAll(false)] as const);

const S = (host: Page): Promise<GiState> => host.evaluate(() => window.__schnautz!.H.st!.gi!);

/**
 * Was fitFindings nicht sieht: Karten, Zähler und Etiketten am Kasten abgeschnitten oder aufeinander, Karten außerhalb
 * ihrer Reihe, übereinander oder zu klein, Zeilen zu flach oder nicht alle da, Beschriftung breiter als ihr Knopf
 */
const tischFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element): DOMRect => e.getBoundingClientRect();
    const alle = (q: string, in_: ParentNode = document): HTMLElement[] =>
      [...in_.querySelectorAll<HTMLElement>(q)].filter(
        (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
      );
    const heisst = (e: Element): string => `${[...e.classList].join('.')} „${e.textContent?.trim()}“`;
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    for (const e of alle('#center :is(.gic, .cnt, .cap), #opps > .opp :is(.tag, .gic), #me .gic')) {
      const r = box(e);
      if (r.left < -1 || r.right > innerWidth + 1) out.push(`${heisst(e)} ragt aus dem Bild`);
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const k = box(a);
        if (r.top < k.top - 1 || r.bottom > k.bottom + 1)
          out.push(`${heisst(e)} von ${a.id || a.className} oben oder unten abgeschnitten`);
      }
    }
    const auf = (oben: string, unten: string): void => {
      for (const a of alle(oben))
        for (const b of alle(unten)) if (cut(box(a), box(b))) out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
    };
    auf('#center .cap', '#center .gic');
    auf('#center .gic', '#opps > .opp, #me');
    auf('#center .gideck', '#center :is(.giopen, .gilater)');
    auf('#center .giopen', '#center .gilater');
    auf('#me .gic', '#me :is(.actions .btn, .mehead .pill, .gipts)');
    auf('#me .mehead .pill', '.fab');
    auf('#opps > .opp', '#center, #me');
    const schilder = alle('#center .cnt');
    schilder.forEach((a, i) =>
      schilder.slice(i + 1).forEach((b) => cut(box(a), box(b)) && out.push(`${heisst(a)} liegt auf ${heisst(b)}`)),
    );
    // Das Schild ist im Sticker-Look links und rechts 7 px breiter als der Name (base.css)
    const schild = box(document.querySelector('.top .brand')!);
    if (schild.right + 7 > box(document.querySelector('#netchip')!).left + 1)
      out.push('Titelschild liegt auf dem Punkt');
    const C = box(document.querySelector('#center')!);
    for (const c of alle('#center .gic')) {
      const r = box(c);
      if (r.top < C.top - 1 || r.bottom > C.bottom + 1 || r.left < C.left - 1 || r.right > C.right + 1)
        out.push(`${heisst(c)} ragt aus der Mitte`);
      if (c.offsetWidth < (c.closest('.gilater') ? 20 : 28)) out.push(`${heisst(c)} nur ${c.offsetWidth} px breit`);
    }
    // Zielwahl: umrandet ist nur, wen man wählen kann, und die Karten liegen innerhalb der Linie
    for (const e of alle('#opps .gipick')) {
      const zeile = e.closest('.opp')!;
      const wer = zeile.querySelector('.nm')?.textContent;
      const s = getComputedStyle(e).boxShadow;
      if ((s === 'none') !== (e.getAttribute('aria-disabled') === 'true')) out.push(`Umriss falsch bei ${wer}`);
      const dick = Math.max(0, ...[...s.matchAll(/0px 0px 0px ([\d.]+)px/g)].map((m) => Number(m[1])));
      const p = box(e);
      for (const c of alle('.girow .gic', zeile))
        if (box(c).top < p.top + dick || box(c).bottom > p.bottom - dick) out.push(`Umriss schneidet Karte bei ${wer}`);
    }
    // Eine Zeile je Person, alle zugleich zu sehen
    const T = box(document.querySelector('#opps')!);
    const zeilen = document.querySelectorAll('#opps > .opp').length;
    if (alle('#opps > .opp').length !== zeilen) out.push('Nicht alle Zeilen zu sehen');
    for (const o of alle('#opps > .opp')) {
      const r = box(o);
      const wo = o.querySelector('.nm')?.textContent;
      if (r.height < 27) out.push(`Zeile von ${wo} nur ${r.height.toFixed(0)} px hoch`);
      if (r.top < T.top - 1 || r.bottom > T.bottom + 1) out.push(`Zeile von ${wo} ragt hinaus`);
      const nm = o.querySelector('.nm')!;
      if (nm.scrollWidth > nm.clientWidth && getComputedStyle(nm).overflowX === 'visible')
        out.push(`Name ${wo} läuft über seinen Platz`);
      const teile = alle('.nm, .tag, .girow, .gipts, .val, .avi', o);
      teile.forEach((x, i) => {
        const q = box(x);
        if (q.top < r.top - 1 || q.bottom > r.bottom + 1 || q.right > r.right + 1)
          out.push(`${heisst(x)} ragt aus der Zeile`);
        for (const y of teile.slice(i + 1)) if (cut(q, box(y))) out.push(`${heisst(x)} liegt auf ${heisst(y)}`);
      });
    }
    // Der Umriss der Zielwahl schneidet nicht in die Punkte
    for (const p of alle('#opps .gipick:not([aria-disabled])')) {
      const ring = Math.max(
        ...[...getComputedStyle(p).boxShadow.matchAll(/([\d.]+)px inset/g)].map((m) => Number(m[1])),
      );
      const o = p.closest('.opp')!;
      const oben = box(o.querySelector('.gipts')!).top - box(p).top - ring;
      const unten = box(p).bottom - ring - box(o.querySelector('.val')!).bottom;
      if (oben < -0.5 || unten < -1.5)
        out.push(
          `Umriss liegt auf den Punkten von ${o.querySelector('.nm')?.textContent}: ${oben} oben, ${unten} unten`,
        );
    }
    // Karten überdecken sich nie und bleiben lesbar
    for (const reihe of alle('.girow')) {
      const k = alle('.gic', reihe);
      const R = box(reihe);
      const wo = reihe.closest('.opp')?.querySelector('.nm')?.textContent ?? 'mir';
      k.forEach((c, i) => {
        const r = box(c);
        if (r.left < R.left - 1 || r.right > R.right + 1 || r.top < R.top - 1 || r.bottom > R.bottom + 1)
          out.push(`${heisst(c)} bei ${wo} ragt aus der Reihe`);
        if (c.dataset.art === 'zahl' && r.width < 14.5)
          out.push(`${heisst(c)} bei ${wo} nur ${r.width.toFixed(1)} px breit`);
        for (const d of k.slice(i + 1)) if (cut(r, box(d))) out.push(`${heisst(c)} bei ${wo} liegt auf ${heisst(d)}`);
      });
    }
    // Was bei der Zielwahl zu tun ist, steht ganz in der Knopfzeile
    for (const h of alle('#me .actions .hint')) {
      const r = box(h);
      const a = box(h.parentElement!);
      if (r.top < a.top - 1 || r.bottom > a.bottom + 1 || r.right > a.right + 1) out.push('Satz zur Wahl ragt hinaus');
      if (a.height > 60) out.push(`Satz zur Wahl macht die Knopfzeile ${a.height.toFixed(0)} px hoch`);
    }
    // Jeder Text in Knopf und Pille für sich: Unter dem Ruf steht gewollt eine zweite Zeile
    for (const b of alle('#me .actions .btn, #me .mehead .pill')) {
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const r = document.createRange();
        r.selectNodeContents(w.currentNode);
        const t = [...r.getClientRects()].filter((x) => x.width);
        if (t.some((x) => x.left < box(b).left - 1 || x.right > box(b).right + 1))
          out.push(`Beschriftung ragt hinaus: ${heisst(b)}`);
        if (t.some((x) => x.top < box(b).top + 1 || x.bottom > box(b).bottom - 1))
          out.push(`Beschriftung höher als: ${heisst(b)}`);
        if (new Set(t.map((x) => Math.round(x.top))).size > 1) out.push(`Beschriftung bricht um: ${heisst(b)}`);
      }
    }
    return out;
  });

/** Misst in allen Größen. Unter Last dauert das Einpassen länger, erst was nach 3 s noch da ist, zählt */
async function miss(page: Page, sizes: string[], label: string, keys: string[]): Promise<void> {
  for (const s of sizes) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(450);
    let last: string[] = [];
    await expect
      .poll(async () => (last = [...(await fitFindings(page, keys)), ...(await tischFunde(page))]), { timeout: 3000 })
      .toEqual([])
      .catch(() => undefined);
    if (SHOTS || last.length) {
      const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${label}-${s}.png` } : {});
      if (last.length) await test.info().attach(`${label}-${s}`, { body, contentType: 'image/png' });
    }
    expect.soft(last, `${label} ${s}`).toEqual([]);
  }
}

async function tischZuAcht(page: Page, leute = 8): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'gier');
  await fillWithBots(page, leute);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=gier] #me .gimine')).toBeAttached({ timeout: 15_000 });
}

async function missLagen(page: Page, sizes: string[], label: string): Promise<void> {
  for (const [name, lage, da] of LAGEN) {
    await stelle(page, { ...lage, hart: true, sum: 188 });
    await expect(page.locator(da).first()).toBeAttached();
    await expect(page.locator('#opps > .opp .girow .gic')).not.toHaveCount(0);
    await miss(page, sizes, `${label}-${name}`, ['#me .actions', '#me .gimine', '#center']);
  }
  // „pappsatt“ steht nur, bis das Blatt kommt. Im Kern ist die Runde dann schon vorbei, deshalb nicht in LAGEN
  const ich = await page.evaluate(() => window.__schnautz!.H.st!.players[1].id);
  await stelle(page, { ich, reihe: ['z4', 'z5', 'z6', 'z7', 'z8', 'z9', 'z12', 'p4', 'mal2'], andere: 4, hart: true });
  await expect(page.locator('#opps .opp .tag.king')).toHaveCount(1);
  await miss(page, sizes, `${label}-pappsatt`, ['#me .gimine', '#center']);
}

for (const look of ['sticker', 'legacy', 'dunkel']) {
  test(`Gier zu acht passt am Handy ohne Scrollen, in jeder Lage und mit voller Reihe [${look}]`, async ({
    browser,
  }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const ctx = await imBau(await phone(browser));
    await ctx.addInitScript((l) => {
      localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
      if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
    }, look);
    const page = errors.watch(await ctx.newPage(), 'handy');
    await tischZuAcht(page);
    await missLagen(page, PHONE, `handy-${look}`);
    expect(errors.list).toEqual([]);
  });
}

test('Gier zu acht passt am PC ohne Scrollen, in jeder Lage und mit voller Reihe', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await imBau(await desktop(browser))).newPage(), 'pc');
  await tischZuAcht(page);
  await missLagen(page, PC, 'pc');
  expect(errors.list).toEqual([]);
});

const blatt = (page: Page) => page.locator('#overlay .paper.result');
/** Ein Tipp überspringt die Zeremonie */
const aufBlatt = (page: Page): Promise<void> =>
  expect(async () => {
    if (!(await blatt(page).isVisible())) await page.mouse.click(5, 5);
    await expect(blatt(page)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 40_000 });

type Gesehen = { alle: string[]; beides: string[] };
/** Merkt sich ab jetzt jede Meldung und jede, die zugleich mit dem Blatt dasteht, auch wenn es nur kurz war */
const merkMeldungen = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const M: Gesehen = ((window as unknown as { __m: Gesehen }).__m = { alle: [], beides: [] });
    new MutationObserver(() => {
      for (const m of document.querySelectorAll('#fly .mid:not(.out), #announce .ann:not(.out)')) {
        const t = m.textContent ?? '';
        if (!M.alle.includes(t)) M.alle.push(t);
        if (document.querySelector('#overlay .paper.result') && !M.beides.includes(t)) M.beides.push(t);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
/** Erst die Meldung, dann das Blatt, nie beides. Auch danach kommt nichts mehr nach */
async function nieBeides(page: Page): Promise<void> {
  await expect(blatt(page)).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(2000);
  const m = await page.evaluate(() => (window as unknown as { __m: Gesehen }).__m);
  expect(m.alle.length, 'keine Meldung gesehen').toBeGreaterThan(0);
  expect(m.beides, `gesehen: ${m.alle.join(' | ')}`).toEqual([]);
}

for (const [width, height] of [
  [390, 844],
  [1280, 860],
])
  for (const [wie, act, reihe, stapel] of [
    ['satt', 'gistop', ['z5', 'z9'], []],
    ['futsch', 'gidraw', ['z5', 'z9'], ['z9']],
    ['sieben', 'gidraw', ['z1', 'z3', 'z5', 'z8', 'z9', 'z12'], ['z11']],
  ] as const)
    test(`Gier: Das Rundenblatt wartet auf die letzte Meldung, ${wie}, ${width}x${height}`, async ({ browser }) => {
      const errors = new Errors();
      const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
      await tischZuAcht(page, 4);
      await page.setViewportSize({ width, height });
      await stelle(page, {
        reihe: [...reihe],
        andere: 3,
        stand: ['done'],
        ...(stapel.length ? { stapel: [...stapel] } : {}),
      });
      await page.waitForTimeout(500);
      await merkMeldungen(page);
      await druck(page, act);
      await expect.poll(async () => (await view(page))?.phase).toBe('end');
      await nieBeides(page);
      expect(errors.list).toEqual([]);
    });

for (const ende of [false, true]) {
  test(`Gier: Blatt am ${ende ? 'Partieende' : 'Rundenende'} zu acht mit langen Namen`, async ({ browser }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
    await tischZuAcht(page);
    await stelle(page, { reihe: ALLES, andere: 6, stand: ['done', 'bust'], hart: true, sum: ende ? 188 : 50 });
    await merkMeldungen(page);
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'gistop' });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    expect((await view(page))?.phase).toBe(ende ? 'over' : 'end');
    if (!ende) {
      await nieBeides(page);
      // Sonst beginnt beim Messen auf einem langsamen Rechner schon die nächste Runde
      await page.evaluate(() => void (window.__schnautz!.H.st!.phase = 'over'));
    }
    await aufBlatt(page);
    await miss(page, ['390x844', '375x548', '360x640'], ende ? 'blatt-partie' : 'blatt-runde', [
      '#overlay .paper.result',
    ]);
    expect(errors.list).toEqual([]);
  });
}

for (const leute of [2, 3, 4])
  test(`Gier mit wenigen (${leute}) nutzt den Platz und passt überall`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    for (const [art, sizes] of [
      ['handy', [...PHONE, '320x568', '430x932']],
      ['pc', PC],
    ] as const) {
      const ctx = await imBau(await (art === 'pc' ? desktop : phone)(browser));
      const page = errors.watch(await ctx.newPage(), art);
      await tischZuAcht(page, leute);
      await missLagen(page, [...sizes], `wenige-${leute}-${art}`);
      await page.setViewportSize(art === 'pc' ? { width: 1280, height: 860 } : { width: 390, height: 844 });
      await stelle(page, { reihe: ['z5', 'z9', 'z12'], andere: 3 });
      const breit = await page.evaluate(() => document.querySelector('#opps .opp .gic')!.getBoundingClientRect().width);
      expect(breit, `${art}: Karten der anderen`).toBeGreaterThan(50);
      await ctx.close();
    }
    expect(errors.list).toEqual([]);
  });

/** Nur mit GIER_SHOTS: Bilder zum Ansehen, mit 2 bis 8 Leuten in drei Designs */
if (SHOTS)
  for (const look of ['sticker', 'dunkel', 'kreide'])
    for (const leute of [2, 3, 4, 5, 8])
      test(`Gier: Bilder zu ${leute} [${look}]`, async ({ browser }) => {
        test.setTimeout(3 * 60_000);
        const ctx = await imBau(await phone(browser));
        await ctx.addInitScript((l) => {
          localStorage.setItem('schnautz:design', '"sticker"');
          if (l !== 'sticker') localStorage.setItem('schnautz:theme', '"dark"');
          if (l === 'kreide') localStorage.setItem('schnautz:kd', '"kreide"');
        }, look);
        const page = await ctx.newPage();
        await tischZuAcht(page, leute);
        // Der Aufkleber vom Start fliegt noch weg
        await page.waitForTimeout(1500);
        const sizes = leute === 8 ? ['390x844', '320x568', '360x640', '375x548'] : ['390x844'];
        const fuer = { andere: 3, stand: ['in', 'done', 'in'] as Stand[], sum: [88, 41, 120, 63, 17] };
        const bild = (name: string, s: string) =>
          page.screenshot({ path: `${SHOTS}/bild-${look}-${leute}-${name}-${s}.png` });
        for (const [name, l] of [
          ['zug', { reihe: ['z5', 'z9', 'z12', 'p4'] }],
          ['schwein', { reihe: ['z3', 'z8', 'z11', 'schwein'] }],
          ['wahl', { reihe: ['z5', 'z9'], ask: 'heim' }],
        ] as [string, Lage][]) {
          await stelle(page, { ...fuer, ...l });
          await miss(page, sizes, `bild-${look}-${leute}-${name}`, ['#me .actions', '#me .gimine', '#center']);
        }
        for (const s of sizes) {
          const [width, height] = s.split('x').map(Number);
          await page.setViewportSize({ width, height });
          for (const [name, reihe, karte] of [
            ['doppelt', ['z5', 'z9', 'z12'], 'z9'],
            ['sieben', ['z1', 'z3', 'z5', 'z8', 'z9', 'z12'], 'z11'],
          ] as const) {
            // Die zweite Runde hier begänne sonst am Ergebnisblatt der ersten
            await page.evaluate(() => void (window.__schnautz!.H.st!.phase = 'play'));
            await stelle(page, { ...fuer, reihe: [...reihe], stapel: [karte] });
            await page.waitForTimeout(500);
            await druck(page, 'gidraw');
            await expect(page.locator(`#me .gic[data-k=${karte}]`).first()).toBeVisible();
            await page.waitForTimeout(450);
            await bild(name, s);
            await page.waitForTimeout(1200);
            await bild(`${name}-danach`, s);
            // Große Meldungen: ganz zu lesen, nichts abgeschnitten
            const ab = await page.evaluate(() =>
              [...document.querySelectorAll<HTMLElement>('#announce .ann:not(.out)')]
                .filter((a) => a.scrollHeight > a.clientHeight + 2 || a.getBoundingClientRect().bottom > innerHeight)
                .map((a) => a.textContent),
            );
            expect.soft(ab, `${name} ${s}: Meldung abgeschnitten`).toEqual([]);
            // Das Ergebnisblatt wartet, bis die Meldung weg ist
            if (name === 'sieben') {
              await expect.soft(page.locator('#announce .ann:not(.out)'), `${s}: Meldung steht noch`).toHaveCount(1);
              await expect.soft(blatt(page), `${s}: Blatt unter der Meldung`).toHaveCount(0);
            }
          }
          await aufBlatt(page);
          await page.waitForTimeout(500);
          await bild('runde', s);
        }
      });

/** Gastgeber am PC, Gast am Handy, dazu eine KI, die stillhält */
async function tischMitGast(browser: Browser, errors: Errors): Promise<{ host: Page; gast: Page; ich: string }> {
  const host = errors.watch(await (await imBau(await desktop(browser))).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'gier');
  await fillWithBots(host, 3);
  const gast = errors.watch(await (await imBau(await phone(browser))).newPage(), 'gast');
  await joinTable(gast, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await dragReady(gast);
  return { host, gast, ich: await gast.evaluate(() => window.__schnautz!.App.me) };
}

const meine = (page: Page, k: string) => page.locator(`#me .gimine .gic[data-k=${k}]`);
const seine = (page: Page, id: string, k: string) => page.locator(`#opps .opp[data-pid="${id}"] .gic[data-k=${k}]`);
/** Nach einem Wechsel der Leiste schluckt sie Tipps kurz (barGuard) */
async function druck(page: Page, act: string): Promise<void> {
  const b = page.locator(`#me [data-act=${act}]`);
  await expect(b).toBeVisible();
  await dragIdle(page);
  await page.waitForTimeout(GUARD_MS + 50);
  await b.click();
}

test('Gier per Tippen mit Gast: nehmen, aufhören, doppelt, Feierabend geben, vorwählen, Partie gewinnen', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const wirt = await host.evaluate(() => window.__schnautz!.App.me);

  // Der Gastgeber nimmt eine Karte, der Gast sieht sie
  await stelle(host, { reihe: ['z5'], stapel: ['z9'] });
  await druck(host, 'gidraw');
  await expect(meine(host, 'z9')).toBeVisible();
  await expect(seine(gast, wirt, 'z9')).toBeVisible();

  // Der Gast hört auf und ist satt
  await stelle(host, { ich, reihe: ['z5', 'z9'] });
  await druck(gast, 'gistop');
  await expect.poll(async () => (await S(host)).P[ich].s).toBe('done');
  await expect(host.locator(`#opps .opp[data-pid="${ich}"] .tag`)).toContainText('satt');

  // Doppelte Karte: Beide sehen das Paar und danach „futsch“
  await stelle(host, { ich, reihe: ['z5', 'z9'], stapel: ['z9'] });
  await druck(gast, 'gidraw');
  await expect.poll(async () => (await S(host)).P[ich].s).toBe('bust');
  await expect(host.locator(`#opps .opp[data-pid="${ich}"] .tag`)).toContainText('futsch');
  await expect(gast.locator('#me .gimine[data-s=bust] .gic.bad')).toBeVisible();

  // Feierabend: Der Gast tippt auf den Gastgeber
  await stelle(host, { ich, reihe: ['z5'], ask: 'heim' });
  await dragIdle(gast);
  await gast.locator(`#opps .gipick[data-to="${wirt}"]`).click();
  await expect.poll(async () => (await S(host)).P[wirt].s).toBe('done');

  // Vorwahl: Der Gast tippt „Gib her!“, bevor er dran ist, und bekommt seine Karte, sobald der Gastgeber aufhört
  await stelle(host, { reihe: ['z5'], stapel: ['z0'], stand: ['done'] });
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    s.H.st!.gi!.P[id].s = 'in';
    s.hostCommit();
  }, ich);
  await druck(gast, 'gipredraw');
  await expect(gast.locator('#me [data-act=gipredraw]')).toContainText('vorgemerkt');
  await druck(host, 'gistop');
  await expect.poll(async () => (await S(host)).P[ich].c).toContain('z0:1');

  // Mit 200 Punkten ist die Partie aus, beide bekommen das Blatt
  await stelle(host, { ich, reihe: ['z5', 'z9'], stand: ['bust'], sum: 190 });
  await druck(gast, 'gistop');
  await expect.poll(async () => (await view(gast))?.phase).toBe('over');
  for (const p of [host, gast]) await aufBlatt(p);
  expect((await view(host))?.winner).toBe(ich);
  expect(errors.list).toEqual([]);
});

test('Gier per Ziehen als Gast: Stapel auf die eigene Reihe, Sonderkarte auf jemanden', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ich } = await tischMitGast(browser, errors);
  const wirt = await host.evaluate(() => window.__schnautz!.App.me);
  const zieh = async (a: Parameters<typeof drag>[1], b: Parameters<typeof drag>[2]): Promise<void> => {
    await dragIdle(gast);
    // Karten gleiten 380 ms an ihre neue Stelle
    await gast.waitForTimeout(500);
    await drag(gast, a, b);
  };
  await stelle(host, { ich, reihe: ['z5'], stapel: ['z9'] });
  await expect(gast.locator('#center .gideck [data-drag=deck]')).toBeVisible();
  await zieh(gast.locator('#center .gideck .gic'), gast.locator('#me .gimine'));
  await expect(meine(gast, 'z9')).toBeVisible();

  await stelle(host, { ich, reihe: ['z5'], ask: 'heim' });
  await expect(gast.locator('#center .giopen .gic')).toBeVisible();
  await zieh(gast.locator('#center .giopen .gic'), gast.locator(`#opps .opp[data-pid="${wirt}"]`));
  await expect.poll(async () => (await S(host)).P[wirt].s).toBe('done');
  expect(errors.list).toEqual([]);
});
