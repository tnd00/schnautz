/* Nur zum Messen: kleine Sätze der 0.32.0 am Web-Tisch (10 in Shithead, gleich gelegt um Coins, Rückkehr) */
import { appendFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { chooseGame, closeAll, fillWithBots, hostTable, joinTable, phone, startGame, waitForPhase, START } from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });
const schreib = (t: string): void => appendFileSync('bilder/saetze.txt', t + '\n');
const EN = process.env.VITE_LANG === 'en';

/** Wartet auf einen Satz am Tisch, misst ihn und macht ein Bild */
async function satz(p: Page, name: string, text: RegExp): Promise<void> {
  const el = p.locator('#fly .mid, #announce .ann').filter({ hasText: text }).first();
  const da = await el.waitFor({ state: 'visible', timeout: 12_000 }).then(() => true, () => false);
  if (da) await p.waitForTimeout(350);
  const z = da
    ? await el.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const cut = r.left < 0 || r.right > innerWidth || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2;
        return `${(e as HTMLElement).innerText.replace(/\s+/g, ' ')} [${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]${cut ? ' ABGESCHNITTEN' : ''}`;
      }).catch(() => 'schon weg')
    : 'FEHLT';
  schreib(`${name}: ${z}`);
  await p.screenshot({ path: `bilder/${name}.png` });
}

for (const s of ['320x568', '390x844', '1280x860']) {
  const [width, height] = s.split('x').map(Number);
  for (const viele of [false, true])
    test(`Zehn ${s} ${viele}`, async ({ browser }) => {
      const p = await (await phone(browser)).newPage();
      await hostTable(p, 'Mia');
      await chooseGame(p, 'shithead');
      await fillWithBots(p, 8);
      await p.evaluate(() => Object.assign(window.__schnautz!.BOTS, { hold: true, tossAll: Infinity }));
      await startGame(p);
      await waitForPhase(p, ['swap', 'play']);
      await p.setViewportSize({ width, height });
      await p.evaluate((viele) => {
        const w = window.__schnautz!;
        const st = w.H.st!;
        const S = st.sh!;
        st.phase = 'play';
        st.turn = 0;
        delete (S as { win?: unknown }).win;
        S.P[st.players[0].id].hand = ['H10', 'SK', 'C9', 'D8'];
        S.pile = viele ? ['H4', 'S5', 'C6', 'D7', 'H7', 'S8', 'C8', 'D9', 'H9', 'SB', 'CB', 'DD'] : ['H4', 'S5'];
        w.hostCommit();
      }, viele);
      await p.waitForTimeout(2500);
      const e = await p.evaluate(() => {
        const w = window.__schnautz!;
        const r = w.act(w.H.st!, w.App.me, { type: 'shplay', from: 'hand', idx: [0] } as never);
        w.hostCommit();
        return JSON.stringify(r);
      });
      if (e !== 'null') schreib(`Zug ging nicht: ${e}`);
      await satz(p, `zehn-${viele ? 'gross' : 'klein'}-${s}`, EN ? /You go again/ : /Noch mal du/);
    });

  test(`Gelegt ${s}`, async ({ browser }) => {
    const p = await (await phone(browser)).newPage();
    await hostTable(p, 'Mia');
    await chooseGame(p, 'bunt');
    await fillWithBots(p, 5);
    await p.evaluate(() => Object.assign(window.__schnautz!.BOTS, { hold: true, tossAll: Infinity }));
    await startGame(p);
    await p.waitForTimeout(3000);
    await p.setViewportSize({ width, height });
    const wie = await p.evaluate(() => {
      const w = window.__schnautz!;
      const st = w.H.st!;
      const S = st.bu!;
      Object.assign(st.rules, { open: true, stake: 100 });
      st.turn = 0;
      S.pile = ['u15:0'];
      S.P[st.players[0].id] = ['u28:0', 'u29:0', 'u37:0'];
      S.deck = [...S.deck.filter((c) => c !== 'u12:0'), 'u12:0'];
      const r = w.act(st, w.App.me, { type: 'budraw' } as never);
      if (r) throw new Error(JSON.stringify(r));
      w.hostCommit();
      return st.log.slice(-3).map((e) => e.k).join() + ' stake ' + st.rules.stake;
    });
    schreib(`gelegt-${s} Verlauf: ${wie}`);
    await satz(p, `gelegt-${s}`, EN ? /It fits/ : /Passt, also/);
  });

  for (const wie of ['netz', 'weg'] as const)
    test(`Rückkehr ${wie} ${s}`, async ({ browser }) => {
      test.setTimeout(3 * 60_000);
      const h = await (await phone(browser)).newPage();
      const g = await (await phone(browser)).newPage();
      const code = await hostTable(h, 'Mia');
      await chooseGame(h, 'shithead');
      await joinTable(g, code, 'Tilda');
      await fillWithBots(h, 4);
      await h.evaluate(() => Object.assign(window.__schnautz!.BOTS, { tossAll: Infinity }));
      await startGame(h);
      await waitForPhase(h, ['swap', 'play']);
      const id = await g.evaluate(() => window.__schnautz!.App.me);
      await h.evaluate(() => {
        const w = window.__schnautz!;
        for (const q of w.H.st!.players) w.H.st!.phase === 'swap' && w.act(w.H.st!, q.id, { type: 'shready' } as never);
        w.hostCommit();
      });
      await g.waitForTimeout(4000);
      await g.setViewportSize({ width, height });
      if (wie === 'weg') {
        await g.click('#btn-menu');
        await g.click('#menu-leave');
        await g.click('#cfm-ok');
      }
      const n = await h.evaluate(() => window.__schnautz!.H.st!.n);
      await g.goto('about:blank');
      await h.waitForTimeout(3000);
      // Tilda ist dran und die Zeit läuft ab (oder die KI spielt an ihrem Platz)
      await h.evaluate((id) => {
        const w = window.__schnautz!;
        const st = w.H.st!;
        st.turn = st.players.findIndex((q) => q.id === id);
        st.rules.turnSecs = 5;
        w.hostCommit();
      }, id);
      await expect
        .poll(() => h.evaluate(({ id, n }) => window.__schnautz!.H.st!.log.filter((e) => e.n > n && e.p === id).map((e) => e.k).join(), { id, n }), { timeout: 40_000 })
        .toMatch(/shp|shblind/);
      await h.evaluate(() => {
        Object.assign(window.__schnautz!.BOTS, { hold: true });
        window.__schnautz!.H.st!.rules.turnSecs = 0;
        window.__schnautz!.hostCommit();
      });
      schreib(`rueckkehr-${wie}-${s} Verlauf: ${await h.evaluate(({ id, n }) => window.__schnautz!.H.st!.log.filter((e) => e.n > n && e.p === id).map((e) => e.k).join(), { id, n })}`);
      await g.goto(`${START}#${code}`);
      const join = g.locator('#btn-join, #btn-resume').first();
      if (await join.isVisible().catch(() => false)) await join.click({ timeout: 3000 }).catch(() => undefined);
      await satz(g, `rueckkehr-${wie}-${s}`, EN ? /The AI played for you/ : /Die KI hat für dich gespielt/);
    });
}
