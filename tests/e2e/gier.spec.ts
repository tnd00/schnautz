/*
 * Gier am Tisch der Webseite mit einem echten Browser: zu acht mit langen Namen passt jede Lage in jeder Größe ohne
 * Scrollen, auch mit voller Reihe und bei der Zielwahl. Dazu Züge mit einem Gast per Tippen und Ziehen, samt Vorwahl,
 * doppelter Karte und Partieende. Ganze Partien spielt tests/unit/tisch-gier-wache.test.ts. Mit GIER_SHOTS=<ordner> legt
 * er je Größe eine Aufnahme ab.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { giAll } from '../../src/game/gier-karten';
import type { GiState } from '../../src/game/gier-typen';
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

type Stand = 'in' | 'done' | 'bust';
interface Lage {
  /** Wessen Reihe `reihe` ist, sonst der Gastgeber. Karten ohne Nummer (`z7`), bei `bust` ist die letzte die doppelte */
  ich?: string;
  reihe: string[];
  s?: Stand;
  /** So viele Zahlen liegen bei den anderen, dazu reihum ihr Stand */
  andere?: number;
  stand?: Stand[];
  /** Nur diese Karten sind noch im Stapel, so steht die nächste fest */
  stapel?: string[];
  /** Diese Sonderkarte vergibt gerade, wer dran ist */
  ask?: string;
  /** „Nachschlag“ trifft mich, diese Sonderkarten warten */
  held?: string[];
  /** Ich bin dran, sonst die Person nach mir */
  dran?: boolean;
  sum?: number;
  /** Härtefall: Namen mit 16 Zeichen, ich mit Krone, Avatar und Premium-Zeichen */
  hart?: boolean;
}

/** Setzt die Lage beim Gastgeber und verschickt sie. Jede Karte gibt es einmal */
const stelle = (host: Page, lage: Lage): Promise<void> =>
  host.evaluate(
    ([l, karten]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.gi!;
      const ids = st.players.map((p) => p.id);
      const ich = l.ich ?? s.App.me;
      const at = ids.indexOf(ich);
      const alle = [...karten];
      const nimm = (k: string): string => {
        const i = alle.findIndex((c) => c.startsWith(`${k}:`));
        if (i < 0) throw new Error(`${k} gibt es nicht mehr`);
        return alle.splice(i, 1)[0];
      };
      /** Zahlen, von denen am meisten übrig sind, sonst reichten sie nicht für acht */
      const zahlen = (n: number): string[] =>
        Array.from({ length: 13 }, (_, v) => `z${v}`)
          .map((k) => [k, alle.filter((c) => c.startsWith(`${k}:`)).length] as const)
          .sort((a, b) => b[1] - a[1])
          .slice(0, n)
          .map(([k]) => nimm(k));
      const platz = (c: string[], z: Stand, pig?: string): (typeof S.P)[string] => ({
        ...{ c, s: z },
        ...(pig ? { pig } : {}),
      });
      const meine = l.reihe.filter((k) => k !== 'schwein').map(nimm);
      const bad = l.s === 'bust' ? meine.pop() : undefined;
      S.P = { [ich]: { ...platz(meine, l.s ?? 'in', l.reihe.includes('schwein') ? nimm('schwein') : undefined) } };
      if (bad) S.P[ich].bad = bad;
      const ask = l.ask ? nimm(l.ask) : undefined;
      const held = l.held?.map(nimm);
      const stapel = l.stapel?.map(nimm);
      let i = 0;
      for (const id of ids) {
        if (id === ich) continue;
        const z = l.stand?.[i++ % l.stand.length] ?? 'in';
        S.P[id] = platz(zahlen(l.andere ?? 2), z);
        if (z === 'bust') S.P[id].bad = nimm(S.P[id].c[0].split(':')[0]);
      }
      delete S.ask;
      delete S.res;
      st.turn = l.dran === false ? (at + 1) % ids.length : at;
      if (ask) S.ask = { c: ask, to: ids.filter((id) => S.P[id].s === 'in') };
      const todo: typeof S.todo = held ? [{ k: 'take', p: ich, by: ich, left: 3, held }] : [];
      Object.assign(S, { used: stapel ? alle : [], deal: [], todo, after: ids[st.turn], t: S.t + 1 });
      if (l.sum !== undefined) S.sum = Object.fromEntries(ids.map((id) => [id, l.sum!]));
      if (l.hart) {
        st.players.forEach((p, k) => (p.name = `Maximiliane-Ros${k}`));
        S.r = 12;
        st.reigns = { gier: { win: ich, lose: ids[(at + 1) % ids.length], game: 'gier' } };
        st.players[at].cosm = { vis: true, avatar: 'narr', badge: true };
      }
      s.hostCommit();
    },
    [lage, giAll(false)] as const,
  );

const S = (host: Page): Promise<GiState> => host.evaluate(() => window.__schnautz!.H.st!.gi!);

/**
 * Was fitFindings nicht sieht: Karten, Zähler und Etiketten am Kasten abgeschnitten oder aufeinander, Karten außerhalb
 * ihrer Reihe oder so weit überdeckt, dass man ihren Wert nicht liest, Beschriftung breiter als ihr Knopf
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
    /** Das Karussell schiebt Kacheln gewollt seitlich hinaus */
    const draussen = (e: Element): boolean => {
      const o = e.closest('.opp');
      return !!o && (box(o).left < 0 || box(o).right > innerWidth);
    };
    const cut = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    for (const e of alle('#center :is(.gic, .cnt, .cap), #opps > .opp :is(.tag, .gic), #me .gic')) {
      if (draussen(e)) continue;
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
        for (const b of alle(unten))
          if (!draussen(a) && !draussen(b) && cut(box(a), box(b))) out.push(`${heisst(a)} liegt auf ${heisst(b)}`);
    };
    auf('#center .cap', '#center .gic');
    auf('#center .gic', '#opps > .opp, #me');
    auf('#center .gideck', '#center :is(.giopen, .gilater)');
    auf('#center .giopen', '#center .gilater');
    auf('#me .gic', '#me :is(.actions .btn, .mehead .pill, .gipts)');
    auf('#me .mehead .pill', '.fab');
    for (const o of alle('#opps > .opp'))
      for (const t of alle('.tag, .ometa', o))
        for (const c of alle('.gic', o))
          if (!draussen(o) && cut(box(t), box(c))) out.push(`${heisst(t)} liegt auf Karte`);
    const C = box(document.querySelector('#center')!);
    for (const c of alle('#center .gic')) {
      const r = box(c);
      if (r.top < C.top - 1 || r.bottom > C.bottom + 1 || r.left < C.left - 1 || r.right > C.right + 1)
        out.push(`${heisst(c)} ragt aus der Mitte`);
      if (c.offsetWidth < 28) out.push(`${heisst(c)} nur ${c.offsetWidth} px breit`);
    }
    for (const reihe of alle('.girow')) {
      if (draussen(reihe)) continue;
      const k = alle('.gic', reihe);
      const wo = reihe.closest('.opp')?.getAttribute('data-pid') ?? 'mir';
      // Mit offsetLeft, die Kachel ist leicht gedreht
      k.forEach((c, i) => {
        const l = c.offsetLeft - (c.offsetParent === reihe ? 0 : reihe.offsetLeft);
        if (l < -1 || l + c.offsetWidth > reihe.clientWidth + 1) out.push(`${heisst(c)} bei ${wo} ragt aus der Reihe`);
        const frei = k[i + 1] ? k[i + 1].offsetLeft - c.offsetLeft : c.offsetWidth;
        if (frei < 11) out.push(`${heisst(c)} bei ${wo} nur ${frei} px zu sehen`);
      });
      if (new Set(k.map((c) => c.offsetTop)).size > 1) out.push(`Reihe bei ${wo} bricht um`);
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
        if (t.some((x) => x.top < box(b).top - 1 || x.bottom > box(b).bottom + 1))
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

const ALLES = ['z0', 'z1', 'z2', 'z3', 'z4', 'z5', 'p2', 'p4', 'p6', 'p8', 'p10', 'mal2', 'schwein'];
/** Die Lagen zum Messen und woran man sieht, dass sie wirklich da sind */
const LAGEN: [name: string, lage: Lage, da: string][] = [
  ['zug', { reihe: ['z5', 'z9'], andere: 3, stand: ['in', 'done', 'bust'] }, '#me [data-act=gidraw]'],
  ['voll', { reihe: ALLES, andere: 6, stand: ['in', 'done'] }, '#me .gimine .gic:nth-child(13)'],
  ['vorwahl', { reihe: ALLES, andere: 6, dran: false }, '#me [data-act=gipredraw]'],
  ['wahl', { reihe: ['z5', 'z9', 'schwein'], andere: 4, ask: 'heim' }, '#opps .gipick'],
  ['wahl-schwein', { reihe: ['z5', 'z9', 'schwein'], andere: 5, ask: 'schwein' }, '#center .giopen .gic'],
  ['nachschlag', { reihe: ALLES, andere: 5, held: ['heim', 'drei'] }, '#center .gilater .gic'],
  ['futsch', { reihe: ['z1', 'z2', 'z3', 'z4', 'z5', 'z8', 'z8'], s: 'bust', andere: 4, dran: false }, '#me .gic.bad'],
];

async function tischZuAcht(page: Page): Promise<void> {
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'gier');
  await fillWithBots(page, 8);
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

for (const ende of [false, true]) {
  test(`Gier: Blatt am ${ende ? 'Partieende' : 'Rundenende'} zu acht mit langen Namen`, async ({ browser }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await imBau(await phone(browser))).newPage(), 'handy');
    await tischZuAcht(page);
    await stelle(page, { reihe: ALLES, andere: 6, stand: ['done', 'bust'], hart: true, sum: ende ? 188 : 50 });
    await page.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'gistop' });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    expect((await view(page))?.phase).toBe(ende ? 'over' : 'end');
    await aufBlatt(page);
    await miss(page, ['390x844', '375x548', '360x640'], ende ? 'blatt-partie' : 'blatt-runde', [
      '#overlay .paper.result',
    ]);
    expect(errors.list).toEqual([]);
  });
}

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
