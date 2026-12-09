/*
 * W27 Gastgeber-Wechsel mit drei Fenstern: Verlassen in der Lobby, von Hand weitergeben mitten in der Partie (die
 * Partie läuft weiter, die Hände bleiben gleich) und Absturz des Gastgebers, der nach der verkürzten Frist
 * (?hostlost=) beim Nachfolger in der Lobby endet. W31: Wer nach einer Übergabe sofort startet, räumt niemandem den Platz.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { State } from '../../src/game/types';
import { closeAll, desktop, Errors, hostTable, joinTable, menuConfirm, myId, START, startGame, view } from './helpers';

test.afterEach(closeAll);

const role = (p: Page) => p.evaluate(() => window.__schnautz?.App.role ?? null);
const hostState = (p: Page) =>
  p.evaluate(() => {
    const st = window.__schnautz?.H.st;
    return st ? (JSON.parse(JSON.stringify(st)) as State) : null;
  });
/** Toasts mitschreiben, sie verschwinden nach 2,6 s wieder */
const watchToasts = (p: Page) =>
  p.evaluate(() => {
    const w = window as unknown as { __toasts: string[] };
    w.__toasts = [];
    new MutationObserver((ms) =>
      ms.forEach((m) => m.addedNodes.forEach((n) => w.__toasts.push(n.textContent ?? ''))),
    ).observe(document.querySelector('#toasts')!, { childList: true });
  });
const toasts = (p: Page) => p.evaluate(() => (window as unknown as { __toasts?: string[] }).__toasts ?? []);
/** Menschen, die beim Gastgeber `p` gerade verbunden sind */
const online = async (p: Page) => (await hostState(p))?.players.filter((x) => !x.bot && x.online).length ?? 0;

/**
 * Lena macht auf, Mia und danach Tom setzen sich dazu (Mia ist also länger da). `hold`: handover.ts kommt bei Lena nie
 * an, so bleibt das Verlassen in der Lücke vor dem Nachladen stehen.
 */
async function three(browser: Browser, query = '', hold = false) {
  const errors = new Errors();
  const ctx = await desktop(browser);
  const host = errors.watch(await ctx.newPage(), 'lena');
  if (hold) await host.route('**/handover-*.js', () => undefined);
  const mia = errors.watch(await (await desktop(browser)).newPage(), 'mia');
  const tom = errors.watch(await (await desktop(browser)).newPage(), 'tom');
  const code = await hostTable(host, 'Lena');
  await joinTable(mia, code, 'Mia', query);
  await expect.poll(async () => (await view(host))?.players.length).toBe(2);
  await joinTable(tom, code, 'Tom', query);
  await expect.poll(async () => (await view(host))?.players.length).toBe(3);
  return { errors, ctx, host, mia, tom };
}

test('Verlassen in der Lobby: wer am längsten da ist, übernimmt, niemand fliegt raus', async ({ browser }) => {
  const { errors, host, mia, tom } = await three(browser);
  const miaId = await myId(mia);
  await menuConfirm(host, '#menu-leave');
  await expect(host.locator('#scr-start')).toBeVisible();
  await expect.poll(() => role(mia)).toBe('host');
  await expect.poll(async () => (await view(tom))?.host).toBe(miaId);
  await expect.poll(() => online(mia)).toBe(2);
  expect((await hostState(mia))?.players.map((p) => p.name)).toEqual(['Mia', 'Tom']);
  // Mia sieht, was nur der Gastgeber hat
  await expect(mia.locator('#seats .addseat').first()).toBeVisible();
  // Der alte Gastgeber kann den Tisch nicht mehr fortsetzen
  expect(await host.evaluate(() => localStorage.getItem('schnautz:host'))).toBeNull();
  await expect(host.locator('[data-act=resumehost]')).toHaveCount(0);
  expect(errors.list).toEqual([]);
});

test('Verlassen mit Nachfolger und sofort neu laden: nie zurück als Gastgeber, Mia übernimmt', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, mia, tom } = await three(browser, '&hostlost=3000', true);
  const miaId = await myId(mia);
  await host.click('#btn-menu');
  await host.click('#menu-leave');
  // Bestätigen und im selben Zug neu laden, bevor handover.ts da ist
  await host
    .evaluate(() => {
      document.querySelector<HTMLElement>('#cfm-ok')!.click();
      location.reload();
    })
    .catch(() => undefined);
  await host.waitForLoadState('load');
  await expect(host.locator('#scr-start')).toBeVisible();
  await host.waitForTimeout(1500);
  expect(await role(host)).not.toBe('host');
  expect(await host.evaluate(() => localStorage.getItem('schnautz:host'))).toBeNull();
  await expect(host.locator('[data-act=resumehost]')).toHaveCount(0);
  await expect.poll(() => role(mia), { timeout: 60_000 }).toBe('host');
  await expect.poll(async () => (await view(tom))?.host, { timeout: 60_000 }).toBe(miaId);
  expect(await role(host)).not.toBe('host');
  expect(errors.list.filter((e) => !e.startsWith('[lena]'))).toEqual([]);
});

test('Von Hand weitergeben mitten in der Partie: es geht ohne Unterbrechung weiter', async ({ browser }) => {
  const { errors, host, mia, tom } = await three(browser);
  await startGame(host);
  await expect.poll(async () => (await view(tom))?.phase).not.toBe('lobby');
  const before = (await hostState(host))!;
  const lena = await myId(host);
  const tomId = await myId(tom);
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'host', id });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  }, tomId);
  await expect.poll(() => role(tom)).toBe('host');
  await expect.poll(() => role(host)).toBe('guest');
  // Alle drei sitzen wieder verbunden am Tisch, der alte Gastgeber auf seinem Platz
  await expect.poll(() => online(tom), { timeout: 30_000 }).toBe(3);
  expect(await myId(host)).toBe(lena);
  const after = (await hostState(tom))!;
  expect(after.host).toBe(tomId);
  expect(after.phase).toBe(before.phase);
  expect(after.turn).toBe(before.turn);
  expect(after.hands).toEqual(before.hands);
  for (const p of [host, mia]) await expect.poll(async () => (await view(p))?.host).toBe(tomId);
  await expect.poll(async () => (await view(host))?.hands[lena]).toEqual(before.hands[lena]);
  expect(await host.evaluate(() => localStorage.getItem('schnautz:host'))).toBeNull();
  // „Zur Lobby“ im Menü gehört jetzt Tom
  await expect(host.locator('#menu-lobby')).toHaveJSProperty('hidden', true);
  await expect(tom.locator('#menu-lobby')).toHaveJSProperty('hidden', false);
  // Was Tom jetzt rechnet, kommt bei allen an
  await tom.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'chat', text: 'Weiter gehts' });
    s.hostCommit();
  });
  for (const p of [host, mia])
    await expect
      .poll(async () => (await view(p))?.log.some((e) => e.k === 'chat' && e.text === 'Weiter gehts'))
      .toBe(true);
  expect(errors.list).toEqual([]);
});

test('W31 Von Hand weitergeben, der Neue startet sofort: alle behalten ihren Platz und ihre Kennung', async ({
  browser,
}) => {
  const { errors, host, mia, tom } = await three(browser);
  const ids = (await hostState(host))!.players.map((p) => p.id);
  const [lena, miaId, tomId] = await Promise.all([myId(host), myId(mia), myId(tom)]);
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'host', id });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  }, tomId);
  // Tom startet, sobald der Tisch bei ihm offen ist, bevor die anderen sich neu gemeldet haben
  await tom.waitForFunction(() => window.__schnautz?.App.role === 'host' && window.__schnautz.H.live);
  const away = await tom.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const off = st.players.filter((p) => !p.bot && !p.online).length;
    const e = s.act(st, s.App.me, { type: 'start' });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
    return off;
  });
  expect(away).toBeGreaterThan(0);
  // Alle sitzen mit derselben Kennung auf ihrem Platz, niemand kam über einen KI-Platz zurück
  await expect.poll(() => online(tom), { timeout: 30_000 }).toBe(3);
  const st = (await hostState(tom))!;
  expect(st.phase).not.toBe('lobby');
  expect(st.players.map((p) => p.id)).toEqual(ids);
  expect(st.players.some((p) => p.bot)).toBe(false);
  expect(await myId(host)).toBe(lena);
  expect(await myId(mia)).toBe(miaId);
  // Und Tom kann den Tisch gleich an Lena zurückgeben (vorher: host.unknown)
  await tom.evaluate((id) => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'host', id });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  }, lena);
  await expect.poll(() => role(host), { timeout: 30_000 }).toBe('host');
  expect(errors.list).toEqual([]);
});

test('Absturz: der Nachfolger macht als Lobby wieder auf, der alte Gastgeber kommt als Gast zurück', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const { errors, ctx, host, mia, tom } = await three(browser, '&hostlost=3000');
  await startGame(host);
  await expect.poll(async () => (await view(tom))?.phase).not.toBe('lobby');
  const lena = await myId(host);
  const miaId = await myId(mia);
  const tomId = await myId(tom);
  for (const p of [mia, tom]) await watchToasts(p);
  // Seite des Gastgebers hart schließen, sein Speicher bleibt
  await host.close();
  await expect.poll(() => role(mia), { timeout: 60_000 }).toBe('host');
  await expect.poll(async () => (await view(mia))?.phase, { timeout: 30_000 }).toBe('lobby');
  await expect.poll(async () => (await view(tom))?.host, { timeout: 60_000 }).toBe(miaId);
  // Tom landet auf seinem alten Platz, der alte Gastgeber sitzt offline weiter da
  expect(await myId(tom)).toBe(tomId);
  await expect.poll(() => online(mia)).toBe(2);
  const st = (await hostState(mia))!;
  expect(st.players.map((p) => p.name)).toEqual(['Lena', 'Mia', 'Tom']);
  expect(st.log.some((e) => e.k === 'host' && e.p === miaId && e.why === 'lost')).toBe(true);
  await expect(mia.locator('#seats .addseat').first()).toBeVisible();
  // Alle wissen, was passiert ist
  await expect.poll(() => toasts(mia)).toContain('Du übernimmst den Tisch, die Partie ist zurück in der Lobby.');
  await expect.poll(() => toasts(tom)).toContain('Mia übernimmt den Tisch, die Partie ist zurück in der Lobby.');

  // Der alte Gastgeber setzt fort. Den Code hat jetzt Mia, also sitzt er als Gast auf seinem alten Platz
  const back = errors.watch(await ctx.newPage(), 'lena2');
  await back.goto(START);
  await watchToasts(back);
  await back.click('[data-act=resumehost]');
  await expect.poll(() => role(back), { timeout: 60_000 }).toBe('guest');
  await expect.poll(() => online(mia), { timeout: 30_000 }).toBe(3);
  expect(await myId(back)).toBe(lena);
  expect((await hostState(mia))!.players.map((p) => p.name)).toEqual(['Lena', 'Mia', 'Tom']);
  expect(await back.evaluate(() => localStorage.getItem('schnautz:host'))).toBeNull();
  await expect.poll(() => toasts(back)).toContain('Mia hat den Tisch übernommen, du sitzt wieder mit am Tisch.');
  expect(errors.list.filter((e) => !e.startsWith('[lena]'))).toEqual([]);
});

test('Absturz, der Nachfolger lädt in der Wartezeit neu: der Nächste übernimmt, alle behalten ihren Platz', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const { errors, host, mia, tom } = await three(browser, '&hostlost=3000');
  await startGame(host);
  await expect.poll(async () => (await view(tom))?.phase).not.toBe('lobby');
  const miaId = await myId(mia);
  const tomId = await myId(tom);
  await host.close();
  // Mia wäre dran, kennt nach dem Neuladen aber keine Ansicht mehr. Tom übernimmt 30 s nach der Frist
  await mia.reload();
  await expect.poll(() => role(mia)).toBe('guest');
  await watchToasts(mia);
  await expect.poll(() => role(tom), { timeout: 90_000 }).toBe('host');
  await expect.poll(async () => (await view(tom))?.phase).toBe('lobby');
  // Mia sitzt mit frischem Schlüssel auf ihrem alten Platz
  await expect.poll(() => online(tom), { timeout: 60_000 }).toBe(2);
  expect(await myId(mia)).toBe(miaId);
  expect(await role(mia)).toBe('guest');
  const st = (await hostState(tom))!;
  expect(st.host).toBe(tomId);
  expect(st.players.map((p) => p.name)).toEqual(['Lena', 'Mia', 'Tom']);
  expect(st.log.some((e) => e.k === 'host' && e.p === tomId && e.why === 'lost')).toBe(true);
  await expect.poll(() => toasts(mia)).toContain('Tom hat den Tisch übernommen, du sitzt wieder mit am Tisch.');
  expect(errors.list.filter((e) => !e.startsWith('[lena]'))).toEqual([]);
});
