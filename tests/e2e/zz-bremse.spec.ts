/* Nur zum Messen: Notbremse mit acht langen Namen, Vorwarnung, Schlussmeldung und Blatt */
import { appendFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, fitFindings, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
const schreib = (t: string): void => appendFileSync('bilder/bremse2.txt', t + '\n');

async function meldung(p: Page, was: string, name: string): Promise<void> {
  const ann = p.locator('#announce .ann').filter({ hasText: /./ }).last();
  await expect(ann).toBeVisible({ timeout: 8000 });
  await p.waitForTimeout(500);
  const z = await ann.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cut = [el, ...el.querySelectorAll<HTMLElement>('*')].some((e) => {
      const q = e.getBoundingClientRect();
      return q.left < -1 || q.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflow !== 'visible') || (e.scrollHeight > e.clientHeight + 2 && e.clientHeight && getComputedStyle(e).overflow !== 'visible');
    });
    // Was sie gerade verdeckt: Klingel, Becher, eigene Knöpfe
    const deckt = ['.glbell', '.rabecher', '#me .bar'].filter((q) => {
      const x = document.querySelector(q)?.getBoundingClientRect();
      return x && x.width && r.left < x.right - 2 && r.right > x.left + 2 && r.top < x.bottom - 2 && r.bottom > x.top + 2;
    });
    return `${(el as HTMLElement).innerText.replace(/\s+/g, ' ')} [${Math.round(r.width)}x${Math.round(r.height)}]${cut ? ' ABGESCHNITTEN' : ''}${deckt.length ? ' deckt ' + deckt.join(' ') : ''}`;
  });
  schreib(`${was}: ${z}`);
  await p.screenshot({ path: `bilder/${name}-${was}.png` });
}

for (const g of ['glocke', 'raus'] as const)
  for (const s of ['320x568', '360x640', '375x548', '390x844', '1280x860'])
    test(`Bremse ${g} ${s}`, async ({ browser }) => {
      test.setTimeout(3 * 60_000);
      const [width, height] = s.split('x').map(Number);
      const p = await (await phone(browser)).newPage();
      await hostTable(p, 'Mia');
      await chooseGame(p, g);
      await fillWithBots(p, 8);
      await p.evaluate(() => {
        const w = window.__schnautz!;
        Object.assign(w.BOTS, { hold: true, tossAll: Infinity });
        w.hostCommit();
      });
      await startGame(p);
      await expect(p.locator(`#table[data-game=${g}]`)).toBeVisible({ timeout: 15_000 });
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(4000);
      /** Mein Zug, danach fehlen noch `n` */
      const zug = async (n: number): Promise<void> => {
        await p.evaluate(
          ({ g, n }) => {
            const w = window.__schnautz!;
            const st = w.H.st!;
            const ids = st.players.map((q) => q.id);
            st.players.forEach((q, j) => (q.name = `Maximiliane-Ros${j}`));
            const los = (a: object, rng?: () => number): void => {
              const e = w.act(st, ids[0], a as never, rng);
              if (e) throw new Error(JSON.stringify(e));
              w.hostCommit();
            };
            st.turn = 0;
            if (g === 'glocke') {
              const S = st.gl!;
              S.cnt = 900 - n - 1;
              S.turn = ids[0];
              S.pot = [];
              delete S.five;
              delete S.was;
              ids.forEach((id, j) => Object.assign(S.P[id], { n: 10 + j, o: [] }));
              return los({ type: 'glflip' });
            }
            const S = st.ra!;
            delete S.s;
            delete S.pick;
            delete S.mid;
            S.z = 1600 - n - 1;
            S.left = 1;
            ids.forEach((id, j) => (S.P[id] = [j + 1, ...S.P[id].slice(1).map(() => -1)]));
            los({ type: 'raroll', t: S.t }, () => 0.1);
          },
          { g, n },
        );
        if (g === 'glocke') return;
        await p.waitForTimeout(1300);
        await p.evaluate(() => {
          const w = window.__schnautz!;
          const st = w.H.st!;
          if (!st.ra!.pick) return;
          const e = w.act(st, st.players[0].id, { type: 'ramove', i: 0, t: st.ra!.t } as never);
          if (e) throw new Error(JSON.stringify(e));
          w.hostCommit();
        });
      };
      const name = `${g}-${s}`;
      schreib(`== ${name}`);
      await zug(16);
      await meldung(p, 'vorher', name);
      await p.waitForTimeout(3500);
      await zug(0);
      await meldung(p, 'schluss', name);
      await expect(p.locator('#overlay .paper.result')).toBeVisible({ timeout: 40_000 });
      await p.waitForTimeout(3500);
      const z = await p.evaluate(() => {
        const rows = [...document.querySelectorAll<HTMLElement>('#overlay .row')];
        const weg = rows.filter((r) => {
          const b = r.getBoundingClientRect();
          return document.elementFromPoint(b.left + 90, b.bottom - 5)?.closest('.row') !== r;
        }).length;
        const eng = [...document.querySelectorAll<HTMLElement>('#table .opp *')].filter(
          (e) => /place|Platz/.test(e.textContent ?? '') && !e.children.length && e.scrollWidth > e.clientWidth + 1 && e.clientWidth,
        );
        return `${rows.length} Zeilen, verdeckt ${weg} | ${document.querySelector<HTMLElement>('#overlay .paper.result')!.innerText.replace(/\s+/g, ' ').slice(0, 260)} | Etiketten eng: ${eng.map((e) => `${e.textContent} ${e.scrollWidth}>${e.clientWidth}`).join(', ') || 'keine'}`;
      });
      schreib(`blatt: ${z} | ${(await fitFindings(p)).join('; ') || 'passt'}`);
      await p.screenshot({ path: `bilder/${name}-blatt.png` });
    });
