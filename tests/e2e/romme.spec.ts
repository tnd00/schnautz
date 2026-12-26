/*
 * Rommé am Tisch der Webseite mit einem echten Browser: Das Feld mit allen Figuren, die große Hand und die vier Knöpfe
 * passen in jeder Größe ohne Scrollen, leer, voll zu sechst und mit zwanzig Handkarten. Dazu ein Zug per Tippen. Ganze
 * Partien spielt tests/unit/tisch-romme-wache.test.ts. Mit ROMME_SHOTS=<ordner> legt er je Größe eine Aufnahme ab.
 */
import { expect, test, type Page } from '@playwright/test';
import { chooseGame, closeAll, Errors, fillWithBots, fitFindings, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const PHONE = ['390x844', '375x780', '430x740', '393x660', '375x548', '360x640'];
const PC = ['1280x860', '1280x720', '1024x768'];
const SHOTS = process.env.ROMME_SHOTS;
type Fall = 'leer' | 'voll' | 'hand' | 'klopfen';

/** Tisch zu sechst, ich bin dran und habe gezogen. `voll`: 18 Figuren mit 72 Karten, `hand`: 20 Handkarten */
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
    S.P = Object.fromEntries(ids.map((id, i) => [id, rest.splice(0, id === s.App.me ? n : i === 1 ? 1 : 4)]));
    S.pile = rest.splice(0, 1);
    S.deck = rest;
    S.figs = figs;
    S.fid = figs.length;
    S.open = fall === 'leer' ? [] : ids;
    S.ops = [];
    S.pts = 0;
    S.owe = 0;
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
        (last = [...(await fitFindings(page, ['#me .actions', '#me .rohand', '#center'])), ...(await feldFunde(page))]);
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
  await page.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'romme');
  await fillWithBots(page, 6);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await expect(page.locator('#table[data-game=romme] .rohand .card').first()).toBeVisible({ timeout: 15_000 });
}

for (const look of ['sticker', 'legacy']) {
  test(`Rommé passt am Handy ohne Scrollen, leer, voll und mit großer Hand [${look}]`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const ctx = await phone(browser);
    await ctx.addInitScript((l) => localStorage.setItem('schnautz:design', JSON.stringify(l)), look);
    const page = errors.watch(await ctx.newPage(), 'handy');
    await tischZuSechst(page);
    await miss(page, PHONE, `handy-${look}`);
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
