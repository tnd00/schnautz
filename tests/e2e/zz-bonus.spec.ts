/* Nur zum Messen: die Zeile zum Bonus unter dem eigenen Block am Web-Tisch */
import { appendFileSync } from 'node:fs';
import { test } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, hostTable, paSkipOpen, phone, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
for (const s of ['320x568', '360x640', '390x844', '1280x860'])
  for (const low of [false, true])
    test(`Bonus ${s} ${low}`, async ({ browser }) => {
      const [width, height] = s.split('x').map(Number);
      const p = await (await phone(browser)).newPage();
      await hostTable(p, 'Mia');
      await chooseGame(p, 'pasch');
      await fillWithBots(p, 8);
      await p.evaluate(() => Object.assign(window.__schnautz!.BOTS, { hold: true, tossAll: Infinity }));
      await startGame(p);
      await paSkipOpen(p);
      await p.setViewportSize({ width, height });
      for (const got of [false, true]) {
        await p.evaluate(
          ({ low, got }) => {
            const w = window.__schnautz!;
            const st = w.H.st!;
            st.turn = 1;
            st.rules.pa!.low = low;
            st.pa!.P[st.players[0].id] = got ? { n4: 12, n5: 20, n6: 24, n3: 9 } : { n6: 24, n5: 20, n4: 16 };
            w.hostCommit();
          },
          { low, got },
        );
        await p.waitForTimeout(1200);
        const z = await p.evaluate(() => {
          const e = document.querySelector<HTMLElement>('.ppicks.note span');
          if (!e) return 'FEHLT';
          const r = e.getBoundingClientRect();
          const q = e.parentElement!.getBoundingClientRect();
          const zeilen = Math.round(r.height / parseFloat(getComputedStyle(e).lineHeight || '16')) || 1;
          return `${e.innerText} [${Math.round(r.width)}x${Math.round(r.height)} in ${Math.round(q.width)}x${Math.round(q.height)}] Zeilen ${zeilen}${r.left < q.left - 1 || r.right > q.right + 1 || r.bottom > q.bottom + 2 || e.scrollWidth > e.clientWidth + 1 ? ' ENG' : ''}`;
        });
        appendFileSync('bilder/bonus.txt', `${s} low=${low} got=${got}: ${z}\n`);
        await p.screenshot({ path: `bilder/bonus-${s}-${low}-${got}.png` });
      }
    });
