/* Nur zum Ansehen (Bilder-Zweig): Gierschlund in Grün, Lobby, eigener Zug, Zug eines anderen, Startseite */
import { expect, test } from '@playwright/test';
import { giAll } from '../../src/game/gier-karten';
import { stelleLage } from './gier-lage';
import { chooseGame, closeAll, fillWithBots, hostTable, phone, startGame } from './helpers';

const OUT = process.env.GIER_SHOTS ?? 'bilder';
test.afterEach(closeAll);

for (const [name, look, theme, kd] of [
  ['sticker', 'sticker', '', ''],
  ['dunkel', 'sticker', 'dark', ''],
  ['legacy', 'legacy', '', ''],
  ['kreide', 'sticker', 'dark', 'kreide'],
])
  test(`Gierschlund grün ${name}`, async ({ browser }) => {
    const ctx = await phone(browser);
    await ctx.addInitScript(
      ([l, t, k]) => {
        localStorage.setItem('schnautz:design', JSON.stringify(l));
        if (t) localStorage.setItem('schnautz:theme', JSON.stringify(t));
        if (k) localStorage.setItem('schnautz:kd', JSON.stringify(k));
      },
      [look, theme, kd],
    );
    const p = await ctx.newPage();
    if (name === 'sticker') {
      await p.goto('/');
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${OUT}/gruen-start.png` });
    }
    await hostTable(p, 'Tahna');
    await chooseGame(p, 'gier');
    await fillWithBots(p, 5);
    await p.waitForTimeout(800);
    if (name === 'sticker') await p.screenshot({ path: `${OUT}/gruen-lobby.png` });
    await p.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
    await startGame(p);
    await expect(p.locator('#table[data-game=gier] .gic').first()).toBeVisible({ timeout: 15_000 });
    for (const [lage, dran] of [
      ['ich', true],
      ['andere', false],
    ] as const) {
      await p.evaluate(stelleLage, [
        { reihe: ['schwein', 'z5', 'z9', 'p4', 'mal2'], andere: 3, dran },
        giAll(false),
      ] as const);
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${OUT}/gruen-${name}-${lage}.png` });
    }
  });
