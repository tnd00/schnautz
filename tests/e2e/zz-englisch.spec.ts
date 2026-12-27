/* Nur Prüfzweig, nur mit PW_LANG=en: Regeln, Einstellungen, Bestenliste und Mau-Mau zu zweit auf Englisch, mit Bildern */
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { chooseGame, closeAll, fillWithBots, hostTable, phone, startGame } from './helpers';
import { bericht, wache } from './zz-textwache';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
const SHOTS = process.env.MAUMAU_SHOTS!;
const SIZES = [
  [390, 844],
  [320, 568],
];

for (const game of ['maumau', 'gier'] as const)
  for (const an of [false, true])
    test(`Englisch ${game}: Regeln und Einstellungen, ${an ? 'alle Schalter um' : 'Standard'}`, async ({ browser }) => {
      const ctx = await phone(browser);
      await ctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
      await wache(ctx);
      const page = await ctx.newPage();
      await hostTable(page, 'Tahna');
      await chooseGame(page, game);
      const name = `en-${game}-${an ? 'um' : 'std'}`;
      if (an)
        await page.evaluate((g) => {
          const s = window.__schnautz!;
          const r = s.H.st!.rules as unknown as Record<string, Record<string, unknown>>;
          const o = r[g === 'maumau' ? 'mm' : 'gi'];
          for (const k of Object.keys(o)) if (typeof o[k] === 'boolean') o[k] = !o[k];
          s.hostCommit();
        }, game);
      await page.click(`[data-act=gsettings][data-g=${game}]`);
      await expect(page.locator(`#modal .gset[data-g=${game}]`)).toBeVisible();
      await page.waitForTimeout(600);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/${name}-einst-${width}.png` });
      }
      await page.setViewportSize({ width: 390, height: 1900 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/${name}-einst-lang.png` });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#modal [data-act=closemodal]').first().click();
      await expect(page.locator('#modal .gset')).toHaveCount(0);
      await fillWithBots(page, 3);
      await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
      await startGame(page);
      await page.waitForTimeout(2500);
      await page.click('#btn-rules');
      await expect(page.locator('#modal [data-act=closemodal]').first()).toBeVisible();
      await page.waitForTimeout(600);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/${name}-regeln-${width}.png` });
        await page.setViewportSize({ width, height: 5200 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/${name}-regeln-lang-${width}.png` });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('#modal [data-act=closemodal]').first().click();
      await page.waitForTimeout(500);
      await page.click('#btn-board', { timeout: 3000 }).catch(() => undefined);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/${name}-liste-390.png` });
      const funde = await bericht(page, name);
      expect.soft(funde).toEqual([]);
    });

/** Alle Bilder einer Gruppe auf einen Bogen, vier je Zeile. Läuft als letzter Schritt in einem eigenen Aufruf */
test('Bogen', async ({ browser }) => {
  test.skip(!process.env.BOGEN, 'nur zum Zusammenlegen');
  test.setTimeout(5 * 60_000);
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const gruppen = new Map<string, string[]>();
  for (const f of readdirSync(SHOTS)
    .filter((f) => /\.png$/.test(f) && !/^bogen|lang|393x660|375x|360x|430x/.test(f))
    .sort()) {
    const g = `${/320/.test(f) ? 320 : 390}-${f.split('-').slice(0, 3).join('-')}`;
    gruppen.set(g, [...(gruppen.get(g) ?? []), f]);
  }
  for (const [g, fs] of gruppen)
    for (let i = 0; i < fs.length; i += 8) {
      const html = fs
        .slice(i, i + 8)
        .map(
          (f) =>
            `<figure><img src="data:image/png;base64,${readFileSync(`${SHOTS}/${f}`).toString('base64')}"><figcaption>${f}</figcaption></figure>`,
        )
        .join('');
      await page.setContent(
        `<style>body{margin:0;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0;width:390px}img{width:390px}figcaption{font:13px sans-serif}</style>${html}`,
      );
      await page.screenshot({ path: `${SHOTS}/bogen-${g}-${i / 8}.png`, fullPage: true });
    }
});
