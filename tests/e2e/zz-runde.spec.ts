/* Nur zum Messen: Zieh Vier, Blatt nach Runde 2 von 3 mit acht langen Namen und hohen Punkten */
import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, fitFindings, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
for (const runden of [3, 1])
for (const g of ['bunt', 'maumau'] as const)
for (const s of ['320x568', '360x640', '375x548', '390x844', '430x740', '1280x860'])
  test(`Runde ${g} ${runden} ${s}`, async ({ browser }) => {
    test.setTimeout(3 * 60_000);
    const [width, height] = s.split('x').map(Number);
    const p = await (await phone(browser)).newPage();
    await hostTable(p, 'Tahna');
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
    await p.waitForTimeout(3000);
    await p.evaluate((g) => {
      const w = window.__schnautz!;
      const st = w.H.st!;
      const mau = g === 'maumau';
      const S = (mau ? st.mm! : st.bu!) as unknown as { r: number; sum: Record<string, number>; pile: string[]; P: Record<string, string[]>; wish?: unknown };
      st.players.forEach((q, j) => (q.name = `Maximiliane-Ros${j}`));
      const ids = st.players.map((q) => q.id);
      if (S.r === 1 && (mau ? st.rules.mm : st.rules.bu).rounds > 1) S.r = 2;
      S.sum = Object.fromEntries(ids.map((id, i) => [id, 100 + 7 * i]));
      S.pile = [mau ? 'H9' : 'u15:0'];
      S.P = Object.fromEntries(ids.map((id, i) => [id, i ? (mau ? ['SA', 'CA', 'DK', 'SB'] : ['uw:0', 'uw4:0', 'u28:0', 'u39:0']).slice(0, 1 + (i % 4)) : [mau ? 'HK' : 'u16:0']]));
      delete S.wish;
      st.turn = 0;
      const e = w.act(st, ids[0], (mau ? { type: 'mmplay', card: 'HK' } : { type: 'buplay', card: 'u16:0' }) as never);
      if (e) throw new Error(JSON.stringify(e));
      w.hostCommit();
    }, g);
    await expect(p.locator('#overlay .paper.result')).toBeVisible({ timeout: 40_000 });
    await p.waitForTimeout(3500);
    const z = await p.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#overlay .row')].map((r) => {
        const unten = (document.elementFromPoint(r.getBoundingClientRect().left + 90, r.getBoundingClientRect().bottom - 5)?.closest('.row') ?? null) !== r;
        const cut = unten || [r, ...r.querySelectorAll('*')].some((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible');
        return `${r.className} | ${(r as HTMLElement).innerText.replace(/\s+/g, ' ')}${cut ? ' ABGESCHNITTEN' : ''}`;
      }),
    );
    const f = await fitFindings(p);
    appendFileSync('bilder/runde.txt', `== ${g} ${runden} ${s} | ${f.join('; ') || 'passt'}\n${z.join('\n')}\n`);
    await p.screenshot({ path: `bilder/runde-${g}-${runden}-${s}.png` });
  });
