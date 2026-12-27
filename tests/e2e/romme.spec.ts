/*
 * Rommé am Tisch der Webseite mit einem echten Browser: Das Feld mit allen Figuren, die große Hand und die vier Knöpfe
 * passen in jeder Größe ohne Scrollen, leer, voll zu sechst und mit zwanzig Handkarten. Dazu ein Zug per Tippen. Ganze
 * Partien spielt tests/unit/tisch-romme-wache.test.ts. Mit ROMME_SHOTS=<ordner> legt er je Größe eine Aufnahme ab.
 */
import { expect, test, type Page } from '@playwright/test';
import { drag, dragIdle, dragReady } from './drag';
import {
  chooseGame,
  closeAll,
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
const SHOTS = process.env.ROMME_SHOTS;
type Fall = 'leer' | 'voll' | 'hand' | 'klopfen';

/**
 * Tisch zu sechst, ich bin dran und habe gezogen. `leer`: alle anderen mit einer Karte, also Etikett an jeder Kachel. `voll`: 18
 * Figuren mit 72 Karten, `hand`: 20 Handkarten. Diese beiden in Runde 5 von 5 mit dreistelligen Punkten und Bollen bei
 * allen, ich trage dazu Krone, Avatar und Premium-Zeichen
 */
const stelle = (page: Page, fall: Fall): Promise<void> =>
  page.evaluate((fall) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.ro!;
    const ids = st.players.map((p) => p.id);
    const R = 'A 2 3 4 5 6 7 8 9 10 B D K'.split(' ');
    const alle = [...'CSHD'].flatMap((f) => R.flatMap((r) => [f + r, `${f}${r}:2`]));
    for (let i = 1; i <= 6; i++) alle.push(`X${i}`);
    const figs: typeof S.figs = [];
    const lege = (k: 'run' | 'set', c: string[], at?: number): void =>
      void figs.push({ id: figs.length + 1, by: ids[figs.length % 6], k, c, ...(at ? { at } : {}) });
    if (fall !== 'leer')
      for (const f of 'CSHD')
        for (const at of [2, 6, 10])
          lege(
            'run',
            [0, 1, 2, 3].map((i) => f + R[at - 1 + i]),
            at,
          );
    if (fall === 'voll' || fall === 'klopfen')
      for (let r = 1; r <= 6; r++)
        lege(
          'set',
          [...'CSHD'].map((f) => `${f}${R[r]}:2`),
        );
    const liegt = figs.flatMap((f) => f.c);
    const rest = alle.filter((c) => !liegt.includes(c)).reverse();
    const n = fall === 'hand' ? 20 : 14;
    S.P = Object.fromEntries(
      ids.map((id, i) => [id, rest.splice(0, id === s.App.me ? n : i === 1 || fall === 'leer' ? 1 : 4)]),
    );
    S.pile = rest.splice(0, 1);
    S.deck = rest;
    S.figs = figs;
    S.fid = figs.length;
    S.open = fall === 'leer' ? [] : ids;
    S.ops = [];
    S.pts = 0;
    S.owe = 0;
    const spaet = fall === 'voll' || fall === 'hand';
    const je = (n: number): Record<string, number> => Object.fromEntries(ids.map((id) => [id, n]));
    st.rules.ro = { ...st.rules.ro!, rounds: spaet ? 5 : 1 };
    Object.assign(S, { r: spaet ? 5 : 1, sum: je(spaet ? 345 : 0), bollen: je(spaet ? 4 : 0) });
    st.reigns = spaet ? { romme: { win: s.App.me, lose: null, game: 'romme' } } : {};
    const ich = st.players.find((p) => p.id === s.App.me)!;
    if (spaet) ich.cosm = { vis: true, avatar: 'narr', badge: true };
    else delete ich.cosm;
    S.drew = { from: 'deck' };
    S.base = { hand: [...S.P[s.App.me]], figs: structuredClone(figs) };
    S.t++;
    st.turn = ids.indexOf(s.App.me);
    if (fall === 'klopfen') {
      // Jemand anders ist dran und hat noch nicht gezogen, ich darf die Ablage wollen
      st.rules.ro = { ...st.rules.ro!, klopfen: true };
      st.turn = (st.turn + 1) % 6;
      S.top = ids[(st.turn + 1) % 6];
      delete S.drew;
    }
    s.hostCommit();
  }, fall);

/** Karten, Punkte und Bollen in einer Zeile: an der Kachel nicht breiter als sie, am eigenen Platz nicht abgeschnitten */
const pillenFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const { App } = window.__schnautz!;
    const mit = !!App.view?.ro?.bollen?.[App.me];
    for (const x of document.querySelectorAll<HTMLElement>('#opps > .opp .val, #me .mehead .pill')) {
      const o = x.closest<HTMLElement>('.opp, .mehead')!;
      // Das Zeichen ist ein Bild, bis es geladen ist ein Emoji, beides im selben Kasten
      if (mit && !/class="sg".*<\/i>\d/.test(x.innerHTML)) out.push(`Bollen fehlen: „${x.textContent}“`);
      if (x.offsetWidth > o.clientWidth || x.scrollWidth > x.clientWidth + 1)
        out.push(`„${x.textContent}“ ${x.offsetWidth} px breit, Platz ist ${o.clientWidth}`);
      const bild = x.querySelector<HTMLElement>('.sg');
      if (bild && Math.abs(bild.offsetWidth - bild.offsetHeight) > 1)
        out.push(`Bild gestaucht, ${bild.offsetWidth} mal ${bild.offsetHeight}`);
      const r = document.createRange();
      r.selectNodeContents(x);
      // Nach der Mitte: Bild und Text enden in derselben Zeile verschieden tief
      const zeilen = [...r.getClientRects()].filter((y) => y.height);
      const mitten = zeilen.map((y) => y.top + y.height / 2);
      if (Math.max(...mitten) - Math.min(...mitten) > Math.min(...zeilen.map((y) => y.height)) / 2)
        out.push(`„${x.textContent}“ bricht um`);
    }
    return out;
  });

/** Was fitFindings nicht sieht: Figuren außerhalb des Felds oder übereinander, Karten zu klein oder auf Stapel und Knopf */
const feldFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element): DOMRect => e.getBoundingClientRect();
    const feld = document.querySelector('#center .rofigs');
    if (!feld) return ['Feld fehlt'];
    const F = box(feld);
    const figs = [...document.querySelectorAll('#center .rofig')].map(box);
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    figs.forEach((a, i) => {
      if (a.left < F.left - 2 || a.right > F.right + 2 || a.top < F.top - 2 || a.bottom > F.bottom + 2)
        out.push(`Figur ${i + 1} ragt aus dem Feld`);
      if (figs.some((b, j) => j > i && cut(a, b))) out.push(`Figur ${i + 1} liegt auf einer anderen`);
      for (const s of document.querySelectorAll('#center .deck'))
        if (cut(a, box(s))) out.push(`Figur ${i + 1} am Stapel`);
    });
    const w = document.querySelector<HTMLElement>('#center .rofig .card')?.offsetWidth;
    if (w && w < 16) out.push(`Karten im Feld nur ${w} px breit`);
    // Nur am Handy schneidet der Tisch ab
    const T = document.querySelector('#table')!;
    const tisch = getComputedStyle(T).overflowY === 'visible' ? -Infinity : box(T).top;
    for (const t of document.querySelectorAll('#opps > .opp .tag')) {
      if (getComputedStyle(t).visibility === 'hidden') continue;
      const o = t.closest('.opp')!;
      const im = [...o.querySelectorAll('.botb, .ometa .avi')].map(box);
      if (im.some((x) => cut(box(t), x))) out.push(`Etikett „${t.textContent}“ liegt auf dem Zeichen`);
      if (box(t).top < tisch - 1) out.push(`Etikett „${t.textContent}“ oben ${tisch - box(t).top} px abgeschnitten`);
    }
    const M = box(document.querySelector('#me')!);
    const hand = [...document.querySelectorAll('#me .rohand .card')].map(box);
    if (hand.some((c) => c.left < M.left - 1 || c.right > M.right + 1)) out.push('Hand ragt aus dem Platz');
    const bar = box(document.querySelector('#me .actions')!);
    if (hand.some((c) => cut(c, bar))) out.push('Hand liegt auf den Knöpfen');
    const zeilen = [...document.querySelectorAll<HTMLElement>('#me .actions .btn')].filter((b) => {
      const r = document.createRange();
      r.selectNodeContents(b);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top / 6))).size > 1;
    });
    if (zeilen.length) out.push(`Knopf bricht um: ${zeilen.map((b) => b.textContent).join(', ')}`);
    const klopf = document.querySelector('#center .roknock');
    if (klopf) {
      const k = box(klopf);
      if (k.right > innerWidth - 4) out.push('Klopfen ragt hinaus');
      const im = [...document.querySelectorAll('#center .rofig, #center .cnt, #center .card')].map(box);
      if (im.some((x) => cut(k, x))) out.push('Klopfen verdeckt Karten oder Zähler');
    }
    return out;
  });

async function miss(page: Page, sizes: string[], label: string): Promise<void> {
  for (const fall of ['leer', 'voll', 'hand', 'klopfen'] as const) {
    await stelle(page, fall);
    for (const s of sizes) {
      const [width, height] = s.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(450);
      let last: string[] = [];
      const all = async (): Promise<string[]> =>
        (last = [
          ...(await fitFindings(page, ['#me .actions', '#me .rohand', '#center'])),
          ...(await feldFunde(page)),
          ...(await pillenFunde(page)),
        ]);
      await expect
        .poll(all, { timeout: 3000 })
        .toEqual([])
        .catch(() => undefined);
      if (fall === 'klopfen') await expect(page.locator('#center .roknock')).toBeVisible();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${label}-${fall}-${s}.png` });
      if (last.length)
        await test.info().attach(`${label}-${fall}-${s}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect.soft(last, `${label} ${fall} ${s}`).toEqual([]);
    }
  }
}

async function tischZuSechst(page: Page): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'romme');
  await fillWithBots(page, 6);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=romme] .rohand .card').first()).toBeVisible({ timeout: 15_000 });
}

type Ende = 'aus' | 'hand' | 'leer';
/**
 * Ich beende Runde `r`: ausgemacht, mit Hand-Rommé oder weil der Stapel leer ist. Die anderen sitzen auf vollen Händen und
 * tragen lange Namen, bei mehreren Runden alle auch Bollen
 */
const machAus = (page: Page, rounds: number, r: number, wie: Ende = 'aus'): Promise<void> =>
  page.evaluate(
    ([rounds, r, wie]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ro!;
      const me = s.App.me;
      st.rules.ro = { ...st.rules.ro!, rounds };
      st.players.forEach((p, i) => {
        if (p.id !== me) p.name = `Maximiliane-Ros${i}`;
      });
      const alle = [...Object.values(S.P).flat(), ...S.pile, ...S.deck, ...S.figs.flatMap((f) => f.c)];
      const hand = alle.splice(alle.indexOf('H4'), 1);
      S.P = Object.fromEntries(st.players.map((p) => [p.id, p.id === me ? hand : alle.splice(0, 19)]));
      S.pile = alle.splice(0, 1);
      const je = (n: number): Record<string, number> => Object.fromEntries(st.players.map((p) => [p.id, n]));
      if (rounds > 1) Object.assign(S, { r, sum: je(123), bollen: je(2) });
      Object.assign(S, { deck: alle, figs: [], ops: [], owe: 0, pts: 0, open: st.players.map((p) => p.id) });
      S.drew = { from: 'deck' };
      // Hand-Rommé: Vor diesem Zug lag von mir noch nichts
      if (wie === 'hand') S.open = S.open.filter((id) => id !== me);
      if (wie === 'leer') {
        hand.push(S.deck[0]);
        Object.assign(S, { deck: [], mixed: true });
      }
      S.base = { hand: [...hand], figs: [] };
      st.turn = st.players.findIndex((p) => p.id === me);
      const e = s.act(st, me, { type: 'rodrop', card: 'H4' });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    },
    [rounds, r, wie] as const,
  );

async function missBlatt(page: Page, sizes: string[], label: string): Promise<void> {
  const blatt = page.locator('#overlay .paper.result');
  await expect(async () => {
    if (!(await blatt.isVisible())) await page.mouse.click(5, 5);
    await expect(blatt).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 40_000 });
  for (const s of sizes) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const last = await fitFindings(page, ['#overlay .paper.result']);
    const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${label}-${s}.png` } : {});
    if (last.length) await test.info().attach(`${label}-${s}`, { body, contentType: 'image/png' });
    expect.soft(last, `${label} ${s}`).toEqual([]);
  }
}

/** Hinter dem Blatt liegen die Resthände offen in den Kacheln, bei 19 Karten sechs und eine Zahl, nichts davon abgeschnitten */
async function missReste(page: Page, sizes: string[], label: string): Promise<void> {
  await page.locator('#overlay [data-act=peek]').click();
  await expect(page.locator('#opps .roshow').first()).toBeVisible();
  for (const s of sizes) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const last = [
      ...(await fitFindings(page, ['#center'])),
      ...(await pillenFunde(page)),
      ...(await page.evaluate(() => {
        const out: string[] = [];
        for (const o of document.querySelectorAll<HTMLElement>('#opps > .opp')) {
          const a = o.getBoundingClientRect();
          if (a.left < 0 || a.right > innerWidth) continue;
          const teile = [...o.querySelectorAll<HTMLElement>('.roshow > *')];
          if (teile.length !== 7) out.push(`${o.dataset.pid}: ${teile.length} Teile`);
          // Abgeschnitten wird am Kasten selbst, nicht erst an der Kachel. Mit offsetLeft, die Kachel ist leicht gedreht
          for (const x of teile) {
            const k = x.parentElement!;
            const l = x.offsetLeft - (x.offsetParent === k ? 0 : k.offsetLeft);
            const r = l + x.offsetWidth;
            if (l < -0.5 || r > k.clientWidth + 0.5)
              out.push(`${o.dataset.pid}: „${x.textContent}“ bei ${l} bis ${r} von ${k.clientWidth}`);
          }
        }
        // Nur am Handy schneidet der Tisch ab
        const T = document.querySelector('#table')!;
        const tisch = getComputedStyle(T).overflowY === 'visible' ? -Infinity : T.getBoundingClientRect().top;
        for (const t of document.querySelectorAll('#opps > .opp .tag')) {
          const fehlt = tisch - t.getBoundingClientRect().top;
          if (fehlt > 1) out.push(`Etikett „${t.textContent}“ oben ${fehlt} px abgeschnitten`);
        }
        const zeile = document.querySelector('#me .mehead')!.getBoundingClientRect();
        const leiste = document.querySelector('.peek')!.getBoundingClientRect();
        if (zeile.bottom > leiste.top) out.push(`Leiste ab ${leiste.top} auf der eigenen Zeile bis ${zeile.bottom}`);
        return out;
      })),
    ];
    const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/${label}-${s}.png` } : {});
    if (last.length) await test.info().attach(`${label}-${s}`, { body, contentType: 'image/png' });
    expect.soft(last, `${label} ${s}`).toEqual([]);
  }
}

for (const look of ['sticker', 'legacy', 'dunkel']) {
  test(`Rommé passt am Handy ohne Scrollen, leer, voll und mit großer Hand [${look}]`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const ctx = await phone(browser);
    await ctx.addInitScript((l) => {
      localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
      if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
    }, look);
    const page = errors.watch(await ctx.newPage(), 'handy');
    await tischZuSechst(page);
    await miss(page, PHONE, `handy-${look}`);
    // Nur die Zeilen mit Karten, Punkten und Bollen: Anzeigezoom am iPhone, dazwischen und das breiteste mit Wörtern
    await stelle(page, 'hand');
    for (const [width, height, worte] of [
      [320, 568, false],
      [384, 700, false],
      [440, 956, true],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('#me .mehead :is(.reign, .avi, .prem)')).toHaveCount(3);
      await expect(page.locator('#me .rolong')).toBeVisible({ visible: worte });
      await expect.poll(() => pillenFunde(page), { message: `Zeilen bei ${width}`, timeout: 3000 }).toEqual([]);
    }
    expect(errors.list).toEqual([]);
  });
}

test('Rommé passt am PC ohne Scrollen, leer, voll und mit großer Hand', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = errors.watch(await ctx.newPage(), 'pc');
  await tischZuSechst(page);
  await miss(page, PC, 'pc');
  expect(errors.list).toEqual([]);
});

for (const [rounds, r] of [
  [3, 1],
  [1, 1],
  [3, 3],
]) {
  const ende = r === rounds;
  test(`Rommé: Blatt am ${ende ? 'Partieende' : 'Rundenende'} mit vollen Händen und langen Namen, Runde ${r} von ${rounds}`, async ({
    browser,
  }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
    await tischZuSechst(page);
    await machAus(page, rounds, r);
    await missBlatt(page, ['390x844', '375x548', '360x640'], `blatt-${rounds}-${r}`);
    // Nach einer Runde liefe hier schon die Uhr zur nächsten
    if (ende) await missReste(page, ['360x640', '375x548', '390x844', '1280x860'], `reste-${rounds}`);
    expect(errors.list).toEqual([]);
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 860],
])
  for (const wie of ['aus', 'hand', 'leer'] as const)
    test(`Rommé: Das Rundenblatt wartet auf die letzte Meldung, ${wie}, ${width}x${height}`, async ({ browser }) => {
      const errors = new Errors();
      const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
      await tischZuSechst(page);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      // Merkt sich jede Meldung und jede, die zugleich mit dem Blatt dasteht
      await page.evaluate(() => {
        const M = ((window as unknown as { __m: object }).__m = { alle: [] as string[], beides: [] as string[] });
        new MutationObserver(() => {
          const da = [...document.querySelectorAll('#fly .mid:not(.out), #announce .ann:not(.out)')];
          for (const m of da) {
            const t = m.textContent ?? '';
            if (!M.alle.includes(t)) M.alle.push(t);
            if (document.querySelector('#overlay .paper.result') && !M.beides.includes(t)) M.beides.push(t);
          }
        }).observe(document.body, { childList: true, subtree: true });
      });
      await machAus(page, 3, 1, wie);
      expect((await view(page))?.phase).toBe('end');
      await expect(page.locator('#overlay .paper.result')).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => (window as unknown as { __m: { alle: string[]; beides: string[] } }).__m);
      // Ohne Meldung hätte der Test nichts geprüft
      expect(m.alle.length, 'keine Meldung gesehen').toBeGreaterThan(0);
      if (wie === 'aus') expect(m.alle.join(' | '), 'Spruch ohne Zahl').toMatch(/\d+ Punkte/);
      expect(m.beides, `gesehen: ${m.alle.join(' | ')}`).toEqual([]);
      expect(errors.list).toEqual([]);
    });

test('Rommé: Ein Tipp auf Hand-Rommé holt das Rundenblatt sofort, ohne Meldung darüber', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
  await tischZuSechst(page);
  await machAus(page, 3, 1, 'hand');
  await page.locator('#announce .ann').click();
  const blatt = page.locator('#overlay .paper.result');
  // Ohne Tipp stünde die Meldung fast zwei Sekunden
  await expect(blatt).toBeVisible({ timeout: 1000 });
  for (let i = 0; i < 10; i++) {
    await expect(page.locator('#fly .mid:not(.out), #announce .ann:not(.out)')).toHaveCount(0, { timeout: 1 });
    await page.waitForTimeout(200);
  }
  await expect(blatt).toBeVisible();
  expect(errors.list).toEqual([]);
});

test('Rommé: Beim Vorspulen wartet das Rundenblatt auf nichts', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
  await tischZuSechst(page);
  const wartet = async (wie: Ende): Promise<number> => {
    await machAus(page, 5, 1, wie);
    return page.evaluate(() => window.__schnautz!.App.holdUntil - Date.now());
  };
  expect(await wartet('hand')).toBeGreaterThan(1500);
  await page.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    st.phase = 'play';
    st.log.push({ n: ++st.n, k: 'ffwd', p: s.App.me } as (typeof st.log)[number]);
    s.hostCommit();
    s.App.holdUntil = 0;
  });
  for (const wie of ['hand', 'aus'] as const) {
    expect(await wartet(wie), wie).toBeLessThanOrEqual(0);
    await page.evaluate(() => {
      const s = window.__schnautz!;
      s.H.st!.phase = 'play';
      s.hostCommit();
    });
  }
  expect(errors.list).toEqual([]);
});

test('Rommé per Ziehen als Gast: Ablage nehmen, an beide Enden anlegen, Joker tauschen, ablegen', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await browser.newContext()).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'romme');
  await fillWithBots(host, 4);
  const page = errors.watch(await (await phone(browser)).newPage(), 'gast');
  await joinTable(page, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await dragReady(page);
  const me = await page.evaluate(() => window.__schnautz!.App.me);
  await host.evaluate((me) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.ro!;
    const alle = [...Object.values(S.P).flat(), ...S.pile, ...S.deck, ...S.figs.flatMap((f) => f.c)];
    const nimm = (cs: string[]): string[] => cs.map((c) => alle.splice(alle.indexOf(c), 1)[0]);
    const hand = nimm(['C6:2', 'CA', 'S6:2', 'H9:2', 'D3']);
    S.figs = [
      { id: 1, by: me, k: 'run', c: nimm(['C2', 'C3', 'C4', 'C5']), at: 2 },
      { id: 2, by: me, k: 'run', c: nimm(['S5', 'X1', 'S7']), at: 5 },
    ];
    S.pile = nimm(['D9']);
    S.P = Object.fromEntries(st.players.map((p) => [p.id, p.id === me ? hand : alle.splice(0, 6)]));
    Object.assign(S, { deck: alle, fid: 2, ops: [], owe: 0, pts: 0, open: st.players.map((p) => p.id) });
    delete S.drew;
    delete S.base;
    S.t++;
    st.turn = st.players.findIndex((p) => p.id === me);
    s.hostCommit();
  }, me);
  const S = () => host.evaluate(() => window.__schnautz!.H.st!.ro!);
  const hand = (c: string) => page.locator(`#me .card[data-fk="hand:${c}"]`);
  const reihe = page.locator('#center .rofig[data-f="1"]');
  await expect(hand('C6:2')).toBeVisible();
  const zieh = async (a: Parameters<typeof drag>[1], b: Parameters<typeof drag>[2], x = 0.5): Promise<void> => {
    await dragIdle(page);
    // Karten gleiten 380 ms an ihre neue Stelle
    await page.waitForTimeout(500);
    await drag(page, a, b, { at: { x, y: 0.5 } });
  };
  await zieh(page.locator('#center .ropile .card'), page.locator('#me .rohand'));
  await expect.poll(async () => (await S()).P[me]).toContain('D9');
  // Die Sechs passt nur oben, das Ass nur unten: Die ganze Reihe nimmt sie, auch in der falschen Hälfte
  await zieh(hand('C6:2'), reihe, 0.2);
  await expect.poll(async () => (await S()).figs[0].c.at(-1)).toBe('C6:2');
  await zieh(hand('CA'), reihe, 0.8);
  await expect.poll(async () => (await S()).figs[0].c[0]).toBe('CA');
  await zieh(hand('S6:2'), page.locator('#center .card[data-fk="fig:X1"]'), 0.3);
  await expect.poll(async () => (await S()).figs[1].c).toEqual(['S5', 'S6:2', 'S7']);
  // Der Joker liegt wieder auf der Hand und muss noch in diesem Zug hinaus, er passt an beide Enden: Hier unten
  await zieh(hand('X1'), page.locator('#center .rofig[data-f="2"]'), 0.15);
  await expect.poll(async () => (await S()).figs[1].c[0]).toBe('X1');
  await zieh(hand('H9:2'), page.locator('#center .ropile'));
  await expect.poll(async () => (await S()).pile.at(-1)).toBe('H9:2');
  expect(errors.list).toEqual([]);
});

test('Rommé per Tippen: ziehen, wählen, anlegen, zurücknehmen, ablegen', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
  await tischZuSechst(page);
  await stelle(page, 'voll');
  const ro = () => page.evaluate(() => window.__schnautz!.H.st!.ro!);
  const me = await page.evaluate(() => window.__schnautz!.App.me);
  // Eine Handkarte, die an eine Reihe passt
  const { c, f } = await page.evaluate(() => {
    const s = window.__schnautz!;
    const S = s.H.st!.ro!;
    const c = 'C6:2';
    const f = S.figs.find((x) => x.k === 'run' && x.c[0] === 'C2')!.id;
    const satz = S.figs.find((x) => x.c.includes(c))!;
    S.figs = S.figs.filter((x) => x !== satz);
    S.P[s.App.me] = [c, 'CA', 'S8:2'];
    S.base = { hand: [...S.P[s.App.me]], figs: structuredClone(S.figs) };
    s.hostCommit();
    return { c, f };
  });
  await page.locator(`#me .card[data-fk="hand:${c}"]`).click();
  await expect(page.locator(`#me .card[data-fk="hand:${c}"]`)).toHaveClass(/sel/);
  await page.locator(`#center .rofig[data-f="${f}"]`).click();
  await expect.poll(async () => (await ro()).figs.find((x) => x.id === f)!.c.length).toBe(5);
  await page.locator('#me [data-act=roback]').click();
  await expect.poll(async () => (await ro()).P[me].length).toBe(3);
  await page.locator('#me .card[data-fk="hand:S8:2"]').click();
  await page.locator('#me [data-act=rodrop]').click();
  await expect.poll(async () => (await ro()).pile.at(-1)).toBe('S8:2');
  expect(errors.list).toEqual([]);
});

/**
 * Führt einen Zug aus und hält jeden Flug aus `soll` an fünf Stellen an: Über der Mitte der Karte darf dort keine andere Karte
 * und keine Fläche der Mitte liegen. Karten in #fly heißen „flug:offen“ oder „flug:Rücken“
 */
const flugFunde = (page: Page, wer: 'ich' | 'andere', a: Record<string, unknown>, soll: string[]): Promise<string[]> =>
  page.evaluate(
    async ({ wer, a, soll }) => {
      const s = window.__schnautz!;
      const out: string[] = [];
      const offen = new Set(soll);
      const fluege: { k: string; el: HTMLElement; an: Animation }[] = [];
      const alt = Element.prototype.animate;
      Element.prototype.animate = function (...x) {
        const an = alt.apply(this, x);
        const el = this as HTMLElement;
        const flug = !!el.closest('#fly');
        const k = flug ? `flug:${el.classList.contains('back') ? 'Rücken' : 'offen'}` : (el.dataset.fk ?? '');
        if (offen.delete(k) && !flug && fluege.push({ k, el, an }) === 1)
          // Erst wenn alle Flüge dieses Zugs stehen, dann alle zur selben Zeit. Kreuzen sich zwei, darf eine oben liegen
          queueMicrotask(() => {
            for (const f of fluege) f.an.pause();
            for (const t of [10, 40, 80, 140, 220]) {
              for (const f of fluege) f.an.currentTime = t;
              for (const f of fluege) {
                const r = f.el.getBoundingClientRect();
                const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                if (!top || fluege.some((x) => x.el.contains(top)) || !top.closest('#center, #me .card')) continue;
                out.push(
                  `${f.k} nach ${t} ms unter ${top.closest('[data-fk]')?.getAttribute('data-fk') ?? top.className}`,
                );
              }
            }
            for (const f of fluege) f.an.finish();
          });
        return an;
      };
      const st = s.H.st!;
      const id = wer === 'ich' ? s.App.me : st.players[st.turn].id;
      const why = s.act(st, id, a as never);
      if (why) out.push(`abgelehnt: ${JSON.stringify(why)}`);
      s.hostCommit();
      for (let i = 0; i < 50 && offen.size; i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 600));
      Element.prototype.animate = alt;
      return [...out, ...[...offen].map((k) => `${k} flog nicht`)];
    },
    { wer, a, soll },
  );

for (const [width, height] of [
  [390, 844],
  [1280, 860],
]) {
  test(`Rommé: Karten fliegen über Figuren und Mitte, nicht darunter durch, ${width}x${height}`, async ({
    browser,
  }) => {
    const errors = new Errors();
    const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
    await tischZuSechst(page);
    await page.setViewportSize({ width, height });
    await stelle(page, 'voll');
    // In der ersten Reihe liegt ein Joker, die Karte dafür habe ich
    const ab = await page.evaluate(() => {
      const s = window.__schnautz!;
      const S = s.H.st!.ro!;
      const h = S.P[s.App.me];
      S.figs[0].c[1] = h.find((c) => c.startsWith('X')) ?? 'X1';
      S.P[s.App.me] = ['C3', ...h.filter((c) => !c.startsWith('X'))];
      S.base = { hand: [...S.P[s.App.me]], figs: structuredClone(S.figs) };
      s.hostCommit();
      return { joker: S.figs[0].c[1], weg: S.P[s.App.me].at(-1)! };
    });
    await page.waitForTimeout(600);
    const flug = async (...x: [wer: 'ich' | 'andere', a: Record<string, unknown>, soll: string[]]): Promise<void> =>
      expect.soft(await flugFunde(page, ...x), JSON.stringify(x[1])).toEqual([]);
    await flug('ich', { type: 'roswap', f: 1, card: 'C3' }, ['fig:C3', `hand:${ab.joker}`]);
    await flug('ich', { type: 'roback' }, ['hand:C3', `fig:${ab.joker}`]);
    await flug('ich', { type: 'rodrop', card: ab.weg }, [`pile:${ab.weg}`]);
    await flug('andere', { type: 'rodraw', from: 'pile' }, ['flug:offen']);
    // Und ich ziehe vom Stapel
    const zieh = await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ro!;
      st.turn = st.players.findIndex((p) => p.id === s.App.me);
      delete S.drew;
      delete S.base;
      S.t++;
      s.hostCommit();
      return S.deck.at(-1)!;
    });
    await page.waitForTimeout(600);
    await flug('ich', { type: 'rodraw', from: 'deck' }, [`hand:${zieh}`]);
    expect(errors.list).toEqual([]);
  });
}
