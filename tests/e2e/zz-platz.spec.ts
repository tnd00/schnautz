/* Nur zum Messen: KI-Taktung als eigenes Stück. Spät geladen und danach ohne Netz */
import { appendFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { chooseGame, closeAll, hostTable, mustView, phone, startGame } from './helpers';

test.afterEach(closeAll);
const log = (s: string) => appendFileSync('bilder/platz.txt', `${s}\n`);
const bots = (p: Page, n: number) =>
  p.evaluate((n) => {
    const s = window.__schnautz!;
    for (let i = 0; i < n; i++) {
      const e = s.act(s.H.st!, s.App.me, { type: 'addbot' });
      if (e) throw new Error(JSON.stringify(e));
    }
    s.hostCommit();
  }, n);
/** Ich ziehe wie die KI, die anderen ziehen selbst. Zählt fremde Züge ab jetzt bis zum Ende */
const spielen = async (p: Page, ms: number) => {
  const n0 = (await mustView(p)).n;
  const zug = () =>
    p.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      if (st.phase === 'over') return 'over';
      if (s.SEQ.busy) return st.phase;
      const a = s.botDecide(s.viewFor(st, s.App.me), Math.random, 'normal');
      if (a && !s.act(st, s.App.me, a)) s.hostCommit();
      return st.phase;
    });
  const bis = Date.now() + ms;
  let ph = '';
  while (Date.now() < bis && ph !== 'over') {
    ph = await zug();
    await p.waitForTimeout(250);
  }
  return p.evaluate(
    ({ n0, ph }) => {
      const s = window.__schnautz!;
      const l = s.H.st!.log.filter((e) => e.n > n0 && !['chat', 'emote', 'toss', 'sound'].includes(e.k));
      return { ph, live: s.H.live, n: s.H.st!.n - n0, ki: l.filter((e) => 'p' in e && e.p && e.p !== s.App.me).length };
    },
    { n0, ph },
  );
};

const FAELLE = [
  ...(['shithead', 'schnautz', 'durak', 'pasch'] as const).map((g) => ({ g, ruhe: true, k: 0 })),
  ...[1, 2, 3, 4, 5, 6].map((k) => ({ g: 'shithead' as const, ruhe: false, k })),
];
for (const { g, ruhe, k } of FAELLE)
  test(`ohne Netz ${g} ${ruhe ? 'nach dem Laden' : `sofort ${k}`}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const c = await phone(browser);
    const p = await c.newPage();
    const da: string[] = [];
    const fehlt: string[] = [];
    let neu = 0;
    const name = (u: string) => u.split('/').pop()!.split('?')[0]!;
    p.on('response', (r) => /\/(bots|kino)-[^/]*\.js/.test(r.url()) && da.push(name(r.url())));
    p.on('requestfailed', (r) => fehlt.push(name(r.url())));
    await hostTable(p, 'Mia');
    await chooseGame(p, g);
    await bots(p, 2);
    await startGame(p);
    if (ruhe) await p.waitForTimeout(8000);
    p.on('framenavigated', () => neu++);
    await c.setOffline(true);
    const r = await spielen(p, 25_000).catch((e: Error) => ({ ki: -1, fehler: e.message.slice(0, 60) }));
    log(`${ruhe ? 'geladen' : `sofort ${k}`} ${g}: ${JSON.stringify(r)} neu geladen ${neu}x, da ${da.join()}, fehlt ${fehlt.join() || 'nichts'}`);
    if (ruhe) expect(r.ki).toBeGreaterThan(2);
  });

test('spät geladen', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await (await phone(browser)).newPage();
  let spaet = 0;
  await p.route(/\/bots-[^/]*\.js/, async (r) => {
    spaet++;
    await new Promise((f) => setTimeout(f, 4000));
    await r.continue();
  });
  const t0 = Date.now();
  await hostTable(p, 'Mia');
  const lobby = Date.now() - t0;
  const live0 = await p.evaluate(() => window.__schnautz!.H.live);
  await expect.poll(() => p.evaluate(() => window.__schnautz!.H.live), { timeout: 20_000 }).toBe(true);
  const live = Date.now() - t0;
  await bots(p, 2);
  await startGame(p);
  const r = await spielen(p, 20_000);
  log(`spät: verzögert ${spaet}x, Lobby ${lobby} ms (offen ${live0}), offen nach ${live} ms, ${JSON.stringify(r)}`);
  expect(r.ki).toBeGreaterThan(2);
});
