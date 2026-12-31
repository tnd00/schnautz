/* Nur zum Messen: Kommt ein Stück nach dem Ausfall mit seinem CSS zurück? */
import { appendFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import { chooseGame, closeAll, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);
const zug = (p: Page) =>
  p
    .evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      if (st.phase === 'over' || s.SEQ.busy) return st.phase;
      const a = s.botDecide(s.viewFor(st, s.App.me), Math.random, 'normal');
      if (a && !s.act(st, s.App.me, a)) s.hostCommit();
      return st.phase;
    })
    .catch(() => 'neu geladen');
for (const sperre of [true, false])
  for (const g of ['durak', 'schnautz'] as const)
    test(`css ${g} ${sperre}`, async ({ browser }) => {
      const ctx = await phone(browser);
      const p = await ctx.newPage();
      await hostTable(p, 'Mia');
      await chooseGame(p, g);
      await p.evaluate(() => {
        const s = window.__schnautz!;
        for (let i = 0; i < 2; i++) s.act(s.H.st!, s.App.me, { type: 'addbot' });
        s.hostCommit();
      });
      const kino = /\/assets\/kino-[^/]+\.(js|css)/;
      const ok: string[] = [];
      const weg: string[] = [];
      p.on('response', (r) => kino.test(r.url()) && ok.push(r.url().split('/').pop()!));
      p.on('requestfailed', (r) => kino.test(r.url()) && weg.push(r.url().split('/').pop()!));
      if (sperre) await ctx.route(kino, (r) => r.abort());
      await startGame(p);
      let ph = '';
      for (let i = 0; i < 30; i++) ((ph = await zug(p)), await p.waitForTimeout(250));
      const vorher = [ok.length, weg.length];
      if (sperre) await ctx.unroute(kino);
      for (let i = 0; i < 60; i++) ((ph = await zug(p)), await p.waitForTimeout(250));
      const links = await p.evaluate(() =>
        [...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')]
          .filter((l) => l.href.includes('/kino-'))
          .map((l) => `${l.href.split('/').pop()} ${l.sheet ? l.sheet.cssRules.length : 'LEER'}`),
      );
      appendFileSync(
        'bilder/css.txt',
        `${test.info().project.name} ${g} ${sperre ? 'gesperrt' : 'frei'}: ${ph}, bis Freigabe da ${vorher[0]} weg ${vorher[1]}, danach da ${[...new Set(ok)].join()}, links ${links.join(' | ') || 'keine'}\n`,
      );
    });
