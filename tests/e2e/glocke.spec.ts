/*
 * Klingelstreich am Tisch der Webseite mit einem echten Browser: in jeder Größe sind alle offenen Karten zugleich zu
 * sehen, ohne Scrollen und ohne dass etwas aufeinander liegt. Dazu ein Rennen zwischen Gastgeber und Gast, falsches
 * Klingeln und Umdrehen per Tipp. Die Zeitrechnung selbst prüfen tests/unit/glocke-*.test.ts. Mit GLOCKE_SHOTS=<ordner>
 * legt er je Größe eine Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { GL_ALL } from '../../src/game/glocke';
import type { GlState } from '../../src/game/glocke-typen';
import { GL_GRACE_MS } from '../../src/game/glocke-zeit';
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
import { overlapFindings } from './overlap';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const PHONE = ['390x844', '430x740', '393x660', '375x548', '360x640', '320x568'];
const PC = ['1280x860', '1280x720', '1024x768'];
const SHOTS = process.env.GLOCKE_SHOTS;

interface Lage {
  /** Offene Karten je Platz der Reihe nach, die letzte liegt oben */
  offen: string[][];
  /** Karten in der Mitte */
  mitte?: number;
  /** Dieser Platz hat gerade umgedreht */
  neu?: number;
  /** Dieser Platz ist raus, einer davon ich */
  raus?: number;
  /** So viele verdeckte Karten hat jeder */
  n?: number;
  hart?: boolean;
}

/** Läuft in der Seite des Gastgebers. Jede Karte gibt es einmal, was fehlt, liegt verdeckt */
const stelleLage = ([l, alle]: readonly [Lage, readonly string[]]): void => {
  const s = window.__schnautz!;
  const st = s.H.st!;
  const S = st.gl!;
  const ids = st.players.map((p) => p.id);
  const offen = l.offen.flat();
  const frei = alle.filter((c) => !offen.includes(c));
  S.pot = frei.slice(0, l.mitte ?? 0);
  const n = Math.floor((alle.length - offen.length - S.pot.length) / ids.length);
  ids.forEach((id, i) => {
    const raus = l.raus === i;
    S.P[id] = { n: raus ? 0 : (l.n ?? n), o: raus ? [] : [...(l.offen[i] ?? [])], ...(raus ? { out: 1 } : {}) };
  });
  S.t++;
  const zahl: Record<string, number> = {};
  for (const id of ids) {
    const c = S.P[id].o.at(-1);
    if (c) zahl[c[0]] = (zahl[c[0]] ?? 0) + Number(c[1]);
  }
  // Lag schon eine Fünf, bleibt es wie im Spiel (show in glocke.ts) dasselbe Bild: Jede 14. gezogene Karte ist eine
  const five = S.five ?? S.t;
  delete S.was;
  delete S.five;
  if (Object.values(zahl).includes(5)) S.five = five;
  if (l.neu !== undefined) {
    const p = ids[l.neu];
    st.log.push({ k: 'glcard', p, c: S.P[p].o.at(-1)!, t: S.t, n: ++st.n } as never);
  }
  S.turn = ids[((l.neu ?? -1) + 1) % ids.length];
  st.turn = ids.indexOf(S.turn);
  if (l.hart) {
    st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
    st.reigns = { glocke: { win: ids[0], lose: ids[1], game: 'glocke' } };
    st.players[0].cosm = { vis: true, avatar: 'narr', badge: true };
  }
  s.hostCommit();
};
const stelle = (host: Page, l: Lage): Promise<void> => host.evaluate(stelleLage, [l, GL_ALL] as const);
const S = (host: Page): Promise<GlState> => host.evaluate(() => window.__schnautz!.H.st!.gl!);

const ACHT = [['a11', 'a21'], ['b31'], ['c41', 'c12'], ['d11'], ['a12'], ['b12'], ['d21', 'd31'], ['c13']];
const LAGEN: [name: string, l: Lage][] = [
  ['ruhig', { offen: ACHT }],
  ['mitte', { offen: ACHT, mitte: 9 }],
  ['leer', { offen: [], mitte: 0 }],
  ['letzte', { offen: ACHT, n: 0 }],
  ['raus', { offen: ACHT, raus: 0 }],
];

/** Was fitFindings nicht sieht: Karten und Klingel aufeinander, abgeschnitten oder zu klein */
const tischFunde = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element): DOMRect => e.getBoundingClientRect();
    const alle = (q: string): HTMLElement[] =>
      [...document.querySelectorAll<HTMLElement>(q)].filter(
        (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
      );
    const heisst = (e: Element): string =>
      `${[...e.classList].join('.')}${e.closest('.opp') ? ` von ${e.closest('.opp')!.querySelector('.nm')?.textContent}` : ''}`;
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const auf = (oben: string, unten: string): void => {
      for (const a of alle(oben))
        for (const b of alle(unten))
          if (a !== b && !a.contains(b) && !b.contains(a) && cut(box(a), box(b)))
            out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
    };
    auf('#opps > .opp', '#opps > .opp, #center .glbell, #me');
    auf('#opps .glopen', '#opps :is(.nm, .tag, .val, .marks, .botb, .avi)');
    auf('#opps .val', '#opps .tag');
    auf('#opps .tag', '#opps .tag');
    auf('#center .glbell', '#center .cap, #center .cnt, #me, .fab');
    auf('#me .glopen', '#me .gldeck, #me .actions .btn, #me .mehead');
    auf('#me .gldeck', '#me .actions .btn, #me .mehead');
    for (const e of alle('.glopen, .gldeck, .glbell')) {
      const r = box(e);
      if (r.left < -1 || r.right > innerWidth + 1) out.push(`${heisst(e)} ragt aus dem Bild`);
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const k = box(a);
        if (r.top < k.top - 1 || r.bottom > k.bottom + 1)
          out.push(`${heisst(e)} abgeschnitten von ${a.id || a.className}`);
      }
    }
    // Ein Tippziel im Rennen und Motive, die man auf einen Blick zählt
    for (const b of alle('.glbell')) if (box(b).width < 88) out.push(`Klingel nur ${box(b).width.toFixed(0)} px`);
    for (const c of alle('.glopen')) if (c.offsetWidth < 32) out.push(`${heisst(c)} nur ${c.offsetWidth} px breit`);
    if (alle('#opps > .opp').length !== document.querySelectorAll('#opps > .opp').length) out.push('Kachel fehlt');
    return out;
  });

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

async function tischMitKi(page: Page, leute: number): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'glocke');
  await fillWithBots(page, leute);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=glocke] #glbell img').first()).toBeVisible({ timeout: 15_000 });
}

const mitLook = async (ctx: BrowserContext, look: string): Promise<BrowserContext> => {
  await ctx.addInitScript((l) => {
    localStorage.setItem('schnautz:design', JSON.stringify(l === 'dunkel' ? 'sticker' : l));
    if (l === 'dunkel') localStorage.setItem('schnautz:theme', '"dark"');
  }, look);
  return ctx;
};

for (const look of ['sticker', 'legacy', 'dunkel'])
  test(`Klingelstreich zu acht zeigt am Handy alle Karten zugleich, ohne Scrollen [${look}]`, async ({ browser }) => {
    test.setTimeout(4 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await mitLook(await phone(browser), look)).newPage(), 'handy');
    await tischMitKi(page, 8);
    for (const [name, l] of LAGEN) {
      await stelle(page, { ...l, hart: true });
      await miss(page, PHONE, `acht-${look}-${name}`, ['#me', '#center']);
    }
    expect(errors.list).toEqual([]);
  });

for (const leute of [2, 4, 5])
  test(`Klingelstreich zu ${leute} passt am Handy und am PC`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
    await tischMitKi(page, leute);
    await stelle(page, { offen: ACHT.slice(0, leute), mitte: 5 });
    await miss(page, [...PHONE, ...PC], `zu${leute}`, ['#me', '#center']);
    expect(errors.list).toEqual([]);
  });

test('Klingelstreich zu acht passt am PC', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await desktop(browser)).newPage(), 'pc');
  await tischMitKi(page, 8);
  for (const [name, l] of LAGEN) {
    await stelle(page, { ...l, hart: true });
    await miss(page, PC, `pc-${name}`, ['#me', '#center']);
  }
  expect(errors.list).toEqual([]);
});

// Jemand anderes ist dran, der Platz zwischen Gegnern und eigenem Platz ist flach: Zwei Zeilen Spruch rutschten unter
// dem Hinweis auf den eigenen Platz, „Gleichzeitig!“ stand auf den Zahlen der Gegner und war unten angeschnitten
for (const s of ['375x548', '320x568', '360x640'])
  test(`Klingelstreich zu acht: Meldungen mit langen Namen decken keinen Platz, ${s}`, async ({ browser }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
    await tischMitKi(page, 8);
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    await page.evaluate(() => void (window.__schnautz!.BOTS.tossAll = Infinity));
    await stelle(page, { offen: ACHT, neu: 0, n: 12, hart: true });
    await page.waitForTimeout(1500);
    for (const [art, was] of [
      ['Hinweis und Spruch', '#fly .tauntlbl'],
      ['Gleichzeitig', '#announce .ann'],
    ] as const) {
      await expect(page.locator('#fly .mid, #announce .ann')).toHaveCount(0, { timeout: 9000 });
      await page.evaluate((gleich) => {
        const st = window.__schnautz!.H.st!;
        const [, a, b] = st.players.map((p) => p.id);
        const e = gleich ? { k: 'gltie', ps: [a, b], cnt: 24, ms: 640 } : { k: 'glwin', p: a, cnt: 12, ms: 640 };
        st.log.push({ ...e, n: ++st.n } as never);
        window.__schnautz!.hostCommit();
      }, art === 'Gleichzeitig');
      await expect(page.locator(was)).toBeVisible();
      await page.waitForTimeout(600);
      const funde = await page.evaluate((was) => {
        const m = document.querySelector<HTMLElement>(was)!;
        const ich = document.querySelector('#me')!.getBoundingClientRect().top;
        return [
          ...(m.getBoundingClientRect().bottom > ich + 1 ? ['steht auf dem eigenen Platz'] : []),
          ...(m.scrollHeight > m.clientHeight + 1 ? ['unten angeschnitten'] : []),
        ];
      }, was);
      const alle = [...funde, ...(await page.evaluate(overlapFindings))];
      if (SHOTS || alle.length) {
        const body = await page.screenshot(SHOTS ? { path: `${SHOTS}/meldung-${s}-${was.slice(1, 4)}.png` } : {});
        await test.info().attach(`meldung-${s}`, { body, contentType: 'image/png' });
      }
      expect.soft(alle, `${art}: ${await page.locator(was).textContent()}`).toEqual([]);
    }
    expect(errors.list).toEqual([]);
  });

/** Gastgeber am PC, Gast am Handy, dazu eine KI, die stillhält */
for (const leute of [2, 4, 8])
  test(`Klingelstreich zu ${leute}: Die offene Wurfleiste verdeckt die Klingel nie`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
    await tischMitKi(page, leute);
    await stelle(page, { offen: ACHT.slice(0, leute), mitte: 5 });
    for (const s of [...PHONE, ...PC]) {
      const [width, height] = s.split('x').map(Number);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(450);
      for (const opp of await page.locator('#opps > .opp').all()) {
        await opp.click({ position: { x: 12, y: 12 } });
        await expect(page.locator('#tosspick')).toBeVisible();
        const zu = await page.evaluate(() => {
          const leiste = document.querySelector('#tosspick')!;
          // Sie steigt beim Einblenden von unten auf
          for (const a of leiste.getAnimations()) a.finish();
          const k = document.querySelector('#glbell')!.getBoundingClientRect();
          const w = leiste.getBoundingClientRect();
          const frei = w.left >= k.right || w.right <= k.left || w.top >= k.bottom || w.bottom <= k.top;
          const drin = w.left >= 0 && w.top >= 0 && w.right <= innerWidth && w.bottom <= innerHeight;
          return [frei ? '' : 'auf der Klingel', drin ? '' : 'aus dem Bild'].filter(Boolean).join(', ');
        });
        expect.soft(zu, `${s}, ${await opp.getAttribute('data-pid')}`).toBe('');
        await page.keyboard.press('Escape');
        await expect(page.locator('#tosspick')).toHaveCount(0);
      }
    }
    expect(errors.list).toEqual([]);
  });

async function tischMitGast(browser: Browser, errors: Errors): Promise<{ host: Page; gast: Page; ids: string[] }> {
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'glocke');
  await fillWithBots(host, 3);
  const gast = errors.watch(await (await phone(browser)).newPage(), 'gast');
  await joinTable(gast, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  for (const p of [host, gast]) await expect(p.locator('#glbell img').first()).toBeVisible({ timeout: 15_000 });
  const ich = await gast.evaluate(() => window.__schnautz!.App.me);
  const alle = (await view(host))!.players.map((p) => p.id);
  const wirt = await host.evaluate(() => window.__schnautz!.App.me);
  return { host, gast, ids: [wirt, ich, alle.find((id) => id !== wirt && id !== ich)!] };
}
/** Reihenfolge der Plätze im Stand, die Karten stehen je Person */
const fuer = async (host: Page, ids: string[], o: string[][]): Promise<string[][]> => {
  const alle = (await view(host))!.players.map((p) => p.id);
  return alle.map((id) => o[ids.indexOf(id)]);
};

/** Die Karte liegt offen, und so lange, dass ein Schlag ihr gilt und nicht mehr der davor (GL_GRACE_MS) */
async function offen(page: Page, c: string): Promise<void> {
  await expect(page.locator(`#table .glopen .glc[data-fk="gl:${c}"]:not(.zu)`)).toBeVisible();
  // Ab dem Bild gerechnet, das die Seite wirklich zeichnet: Kommt es spät, meint ein Tipp in der Schonfrist noch das alte
  await page.evaluate(
    (ms) => new Promise<void>((ok) => requestAnimationFrame(() => setTimeout(ok, ms))),
    GL_GRACE_MS + 100,
  );
}

type Schlag = { auf?: number; tipp?: number };

/** Merkt sich auf der Uhr der Seite, wann sie die Karte zeigt und wann der erste Finger kommt. Gezählt wird je Gerät ab dort */
const merke = (page: Page, c: string): Promise<void> =>
  page.evaluate((k) => {
    const z: Schlag = ((window as unknown as { __schlag: Schlag }).__schlag = {});
    const bild = (ts: number): void => {
      if (document.querySelector(`#table .glopen .glc[data-fk="gl:${k}"]:not(.zu)`)) z.auf = ts;
      else requestAnimationFrame(bild);
    };
    requestAnimationFrame(bild);
    addEventListener('pointerdown', (e) => (z.tipp ??= e.timeStamp), { capture: true });
  }, c);

/** Trifft ein Finger auf der Klingel auch wirklich die Klingel? Playwright wartet sonst still, bis nichts mehr darüber liegt */
const klingelFrei = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const r = document.querySelector('#glbell')!.getBoundingClientRect();
    return [0.25, 0.5, 0.75].every(
      (y) => !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height * y)?.closest('#glbell'),
    );
  });

test('Klingelstreich mit Gast: umdrehen, Rennen, falsch geklingelt', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const { host, gast, ids } = await tischMitGast(browser, errors);
  const [wirt, ich] = ids;
  const reihe = (await view(host))!.players.map((p) => p.id);

  // Umdrehen per Tipp auf den eigenen Stapel, beim Gast liegt die Karte auch beim Gastgeber
  await stelle(host, { offen: await fuer(host, ids, [[], [], []]), neu: undefined });
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    s.H.st!.gl!.turn = id;
    s.H.st!.turn = s.H.st!.players.findIndex((p) => p.id === id);
    s.hostCommit();
  }, ich);
  const stapel = gast.locator('#me .gldeck:not([aria-disabled])');
  await expect(stapel).toBeVisible();
  await stapel.click();
  await expect.poll(async () => (await S(host)).P[ich].o.length).toBe(1);
  await expect(gast.locator('#me .glopen .glc:not(.zu)')).toHaveCount(1);
  await expect(host.locator(`#opps .opp[data-pid="${ich}"] .glopen .glc:not(.zu)`)).toHaveCount(1);

  // Eine Fünf liegt: Der Gast klingelt, der Gastgeber erst danach. Der Haufen geht an den Gast
  for (const p of [gast, host]) await merke(p, 'a31');
  await stelle(host, {
    offen: await fuer(host, ids, [['a21'], ['a31'], ['d11']]),
    neu: reihe.indexOf(ich),
  });
  await offen(gast, 'a31');
  await offen(host, 'a31');
  await gast.locator('#glbell').tap();
  const ms = await gast.evaluate(() => {
    const z = (window as unknown as { __schlag: Required<Schlag> }).__schlag;
    return z.tipp - z.auf;
  });
  // „Danach“ heißt nach eigener Uhr: Eine langsame Seite zeigt die Karte später und wäre sonst zu Recht schneller
  await host.waitForFunction(
    (m) => performance.now() - (window as unknown as { __schlag: Required<Schlag> }).__schlag.auf > m,
    ms + 250,
  );
  // Meldung und Spruch liegen jetzt über der Klingel und fangen keinen Schlag ab, auch nicht den des Gastgebers
  await Promise.all([
    host.locator('#glbell').click(),
    ...[gast, host].map(async (p) => {
      await expect(p.locator(':is(.fieldlbl, .tauntlbl, .fxboom, #announce .ann)').first()).toBeVisible();
      for (let k = 0; k < 4; k++) {
        expect(await klingelFrei(p)).toBe(true);
        await p.waitForTimeout(150);
      }
    }),
  ]);
  await expect
    .poll(async () => host.evaluate(() => window.__schnautz!.H.st!.log.some((e) => e.k === 'glwin')))
    .toBe(true);
  const win = await host.evaluate(() => window.__schnautz!.H.st!.log.filter((e) => e.k === 'glwin').at(-1));
  expect(win, JSON.stringify(win)).toMatchObject({ p: ich, cnt: 3 });
  // Der zweite Schlag kam zu spät, er kostet nichts
  expect(await host.evaluate(() => window.__schnautz!.H.st!.log.some((e) => e.k === 'glfalse'))).toBe(false);

  // Keine Fünf: Wer klingelt, gibt allen anderen eine Karte
  await stelle(host, { offen: await fuer(host, ids, [['a21'], ['b31'], ['d11']]), neu: reihe.indexOf(wirt), n: 10 });
  await offen(gast, 'a21');
  await gast.locator('#glbell').tap();
  await expect.poll(async () => (await S(host)).P[ich].n).toBe(8);
  expect((await S(host)).P[wirt].n).toBe(11);
  // Neue Fünf, während eine große Meldung über der Klingel liegt: Der Schlag kommt trotzdem an
  await stelle(host, { offen: await fuer(host, ids, [['c21'], ['c31'], ['d11']]), neu: reihe.indexOf(wirt) });
  await offen(gast, 'c21');
  await host.evaluate(
    (ps) => {
      const st = window.__schnautz!.H.st!;
      st.log.push({ k: 'gltie', ps, cnt: 3, ms: 700, n: ++st.n } as never);
      window.__schnautz!.hostCommit();
    },
    ids.slice(0, 2),
  );
  const gross = gast.locator('#announce .ann');
  await expect(gross).toBeVisible();
  const mitte = await gast.evaluate(() => {
    const r = document.querySelector('#glbell')!.getBoundingClientRect();
    const px = (n: number): string => `${n}px`;
    const s = { position: 'fixed', transform: 'none', animation: 'none', minWidth: '0', zIndex: '99' };
    const lage = { left: px(r.left), top: px(r.top), width: px(r.width), height: px(r.height) };
    Object.assign(document.querySelector<HTMLElement>('#announce .ann')!.style, s, lage);
    return [r.left + r.width / 2, r.top + r.height / 2] as const;
  });
  // Der Finger wartet nicht, bis die Klingel frei ist, `locator.tap` täte das
  await gast.touchscreen.tap(...mitte);
  expect(await gross.isVisible()).toBe(true);
  await expect
    .poll(async () => host.evaluate(() => window.__schnautz!.H.st!.log.filter((e) => e.k === 'glwin').length))
    .toBe(2);
  expect(errors.list).toEqual([]);
});
