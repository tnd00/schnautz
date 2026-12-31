/* Nur zum Messen: „etwa 30 s“ im Einstellungsbogen von Pasch */
import { appendFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { chooseGame, closeAll, hostTable, phone, withSettings } from './helpers';

test.afterEach(closeAll);
for (const s of ['320x568', '390x844'])
  test(`Zeit ${s}`, async ({ browser }) => {
    const [width, height] = s.split('x').map(Number);
    const p = await (await phone(browser)).newPage();
    await hostTable(p, 'Mia');
    await chooseGame(p, 'pasch');
    await p.setViewportSize({ width, height });
    await withSettings(p, 'pasch', async (sheet) => {
      for (const n of [0, 2, 4, 6]) {
        await sheet.locator('[data-range=turnSecs]').evaluate((el: HTMLInputElement, n) => {
          el.value = String(n);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }, n);
        await p.waitForTimeout(500);
        const z = await p.locator('#tval').evaluate((e) => {
          const r = e.getBoundingClientRect();
          const q = e.parentElement!.getBoundingClientRect();
          const g = e.parentElement!.querySelector('input')!.getBoundingClientRect();
          return `${e.textContent} [${Math.round(r.width)}x${Math.round(r.height)}] Regler ${Math.round(g.width)}${r.right > q.right + 1 || e.scrollWidth > e.clientWidth + 1 || r.height > 40 ? ' ENG' : ''}`;
        });
        appendFileSync('bilder/tval.txt', `${s} Stufe ${n}: ${z}\n`);
      }
      await p.locator('#tval').scrollIntoViewIfNeeded();
      await p.screenshot({ path: `bilder/tval-${s}.png` });
    });
  });
