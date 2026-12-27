/* Nur zum Ansehen (Bilder-Zweig): Wollknäuel in fünf Momenten, Fußabtreter am Platz, Schwein auf der Karte */
import { expect, test } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, hostTable, phone, startGame } from './helpers';
import { giAll } from '../../src/game/gier-karten';
import { stelleLage } from './gier-lage';

const OUT = process.env.GLOCKE_SHOTS ?? 'bilder';
test.afterEach(closeAll);

for (const look of ['sticker', 'legacy'])
  test(`Wolle und Fußmatte ${look}`, async ({ browser }) => {
    const ctx = await phone(browser);
    await ctx.addInitScript((l) => localStorage.setItem('schnautz:design', JSON.stringify(l)), look);
    const p = await ctx.newPage();
    await hostTable(p, 'Tahna');
    await chooseGame(p, 'glocke');
    await fillWithBots(p, 4);
    await p.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
    await startGame(p);
    await expect(p.locator('#glbell img').first()).toBeVisible({ timeout: 15_000 });
    await p.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      st.reigns = { glocke: { win: st.players[0].id, lose: st.players[1].id, game: 'glocke' } } as never;
      st.players[0].cosm = { vis: true, wurf: '0123456789abcdefghi' } as never;
      s.hostCommit();
    });
    await p.waitForTimeout(900);
    await p.screenshot({ path: `${OUT}/fussmatte-${look}.png` });
    for (const ziel of [1, 3]) {
      await p.evaluate((i) => {
        const s = window.__schnautz!;
        const st = s.H.st!;
        st.log.push({ k: 'toss', p: st.players[0].id, to: st.players[i].id, item: 'wolle', n: ++st.n } as never);
        s.hostCommit();
      }, ziel);
      await expect(p.locator('.tossfly.wolle')).toBeAttached();
      for (const ms of [40, 325, 600]) {
        const da = await p.evaluate((t) => {
          const el = document.querySelector('.tossfly.wolle');
          if (!el) return false;
          for (const a of el.getAnimations({ subtree: true })) {
            a.pause();
            a.currentTime = t;
          }
          return true;
        }, ms);
        if (da) await p.screenshot({ path: `${OUT}/wolle-${look}-${ziel}-${ms}.png` });
      }
      await expect(p.locator('.tossmark, .landfx').first()).toBeAttached({ timeout: 5000 });
      await p.waitForTimeout(350);
      await p.screenshot({ path: `${OUT}/wolle-${look}-${ziel}-landung.png` });
      await p.waitForTimeout(3500);
    }
  });

test('Schwein auf der Karte', async ({ browser }) => {
  const p = await (await phone(browser)).newPage();
  await hostTable(p, 'Tahna');
  await chooseGame(p, 'gier');
  await fillWithBots(p, 4);
  await p.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(p);
  await expect(p.locator('#table[data-game=gier] .gic').first()).toBeVisible({ timeout: 15_000 });
  const lagen = { wenig: ['schwein', 'z5', 'z9'], voll: ['schwein', 'z5', 'z6', 'z7', 'z8', 'z9', 'z12', 'p4', 'mal2'] };
  for (const [name, reihe] of Object.entries(lagen)) {
    await p.evaluate(stelleLage, [{ reihe, andere: 3, dran: true }, giAll(false)] as const);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${OUT}/schwein-${name}.png` });
  }
});
