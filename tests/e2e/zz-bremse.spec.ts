/* Nur zum Messen: Notbremse mit acht langen Namen, Vorwarnung, Schlussmeldung und Blatt */
import { appendFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { buTurns } from '../../src/game/constants';
import { mmBrake } from '../../src/game/maumau';
import { chooseGame, closeAll, fillWithBots, fitFindings, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
const schreib = (t: string): void => appendFileSync('bilder/bremse.txt', t + '\n');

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
    return `${(el as HTMLElement).innerText.replace(/\s+/g, ' ')} [${Math.round(r.width)}x${Math.round(r.height)}]${cut ? ' ABGESCHNITTEN' : ''}`;
  });
  schreib(`${was}: ${z}`);
  await p.screenshot({ path: `bilder/${name}-${was}.png` });
}

for (const runden of [1, 3])
  for (const g of ['bunt', 'maumau'] as const)
    for (const s of ['320x568', '360x640', '375x548', '390x844', '1280x860'])
      test(`Bremse ${g} ${runden} ${s}`, async ({ browser }) => {
        test.setTimeout(3 * 60_000);
        const [width, height] = s.split('x').map(Number);
        const mau = g === 'maumau';
        const p = await (await phone(browser)).newPage();
        await hostTable(p, 'Mia');
        await chooseGame(p, g);
        await fillWithBots(p, 8);
        await p.evaluate((runden) => {
          const w = window.__schnautz!;
          Object.assign(w.BOTS, { hold: true, tossAll: Infinity });
          w.H.st!.rules.bu.rounds = runden;
          w.H.st!.rules.mm.rounds = runden;
          w.hostCommit();
        }, runden);
        await startGame(p);
        await expect(p.locator(`#table[data-game=${g}]`)).toBeVisible({ timeout: 15_000 });
        await p.setViewportSize({ width, height });
        await p.waitForTimeout(4000);
        const draw = await p.evaluate(() => window.__schnautz!.H.st!.rules.bu.draw);
        const max = 8 * (mau ? mmBrake(8) : buTurns(8, draw));
        const zug = (n: number, i: number): Promise<void> =>
          p.evaluate(
            ({ mau, n, i }) => {
              const w = window.__schnautz!;
              const st = w.H.st!;
              const S = (mau ? st.mm! : st.bu!) as unknown as { n: number; sum: Record<string, number>; pile: string[]; P: Record<string, string[]>; wish?: unknown };
              const ids = st.players.map((q) => q.id);
              if (!i) {
                st.players.forEach((q, j) => (q.name = `Maximiliane-Ros${j}`));
                S.sum = Object.fromEntries(ids.map((id, j) => [id, 100 + 7 * j]));
                S.pile = [mau ? 'H10' : 'u15:0'];
                S.P = Object.fromEntries(ids.map((id) => [id, mau ? ['C10', 'S10', 'D10'] : ['u28:0', 'u39:0']]));
              }
              const hand = mau ? ['HK', 'HD', 'C9', 'S9'] : ['u16:0', 'u17:0', 'u33:0', 'u44:0'];
              S.P[ids[0]] = hand.slice(i);
              delete S.wish;
              S.n = n;
              st.turn = 0;
              const e = w.act(st, ids[0], { type: mau ? 'mmplay' : 'buplay', card: hand[i] } as never);
              if (e) throw new Error(JSON.stringify(e));
              w.hostCommit();
            },
            { mau, n, i },
          );
        const name = `${g}-${runden}-${s}`;
        schreib(`== ${name}`);
        await zug(max - 17, 0);
        await meldung(p, 'vorher', name);
        await p.waitForTimeout(3000);
        await zug(max - 1, 1);
        await meldung(p, 'schluss', name);
        await expect(p.locator('#overlay .paper.result')).toBeVisible({ timeout: 40_000 });
        await p.waitForTimeout(3500);
        const z = await p.evaluate(() => {
          const rows = [...document.querySelectorAll<HTMLElement>('#overlay .row')];
          const weg = rows.filter((r) => {
            const b = r.getBoundingClientRect();
            return document.elementFromPoint(b.left + 90, b.bottom - 5)?.closest('.row') !== r;
          }).length;
          return `${rows.length} Zeilen, verdeckt ${weg} | ${document.querySelector<HTMLElement>('#overlay .paper.result')!.innerText.replace(/\s+/g, ' ').slice(0, 260)}`;
        });
        schreib(`blatt: ${z} | ${(await fitFindings(p)).join('; ') || 'passt'}`);
        await p.screenshot({ path: `bilder/${name}-blatt.png` });
      });
