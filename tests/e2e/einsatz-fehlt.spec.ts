/*
 * 2.30: Wessen Einsatz nicht ankommt, dessen Platz spielt die KI, so wie zwei Apps es sehen. Die Fristen laufen mit
 * `callms` in einem Zehntel der Zeit (3 und 4,5 Sekunden). Alle Fälle im Einzelnen prüft einsatz-fehlt.test.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { closeAll, desktop, Errors, hostTable, menuConfirm, mustView } from './helpers';
import { accOf, frameSend, G_ACC, H_ACC, msgs, noLeak, results, stakeTable } from './stake-table';

test.afterEach(closeAll);

const codes = async (p: Page): Promise<unknown[]> => (await msgs(p)).filter((m) => m.e === 'error').map((m) => m.code);
const role = (p: Page) => p.evaluate(() => window.__schnautz?.App.role);
const seat = (p: Page, id: string) =>
  p.evaluate((i) => window.__schnautz?.App.view?.players.find((x) => x.id === i), id);

test('Der Einsatz des Gasts fehlt: Die KI spielt seinen Platz, er landet mit Grund in der Halle und darf danach wieder dazu', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, gid, match, net } = await stakeTable(browser, '', [G_ACC]);
  // W124: Vorher hat niemand Karten gesehen
  expect((await mustView(guest)).sh).toBeNull();
  await expect.poll(() => codes(guest), { timeout: 20_000 }).toEqual(['stake.unpaid']);
  await expect(guest.locator('#scr-start')).toBeVisible();
  // Zweimal gefragt, das zweite Mal endgültig und nur noch nach ihm
  expect(net.gefragt.slice(-2)).toEqual([
    { n: match.n, konten: expect.arrayContaining([H_ACC, G_ACC]) as string[], end: false },
    { n: match.n, konten: [G_ACC], end: true },
  ]);
  await expect.poll(async () => (await seat(host, gid))?.bot).toBe(true);
  await expect.poll(async () => (await mustView(host)).phase).toBe('swap');
  const v = await mustView(host);
  expect(accOf(v, gid)).toBe(G_ACC);
  expect(v.log.find((e) => e.k === 'tobot')).toMatchObject({ p: gid, pay: true });
  // In dieser Partie nicht mehr, in der nächsten Lobby ohne Sperre
  const code = match.table.split('-')[0];
  await menuConfirm(host, '#menu-lobby');
  await expect.poll(async () => (await results(host)).length).toBe(1);
  const [r] = await results(host);
  expect(r).toMatchObject({ abort: true, ...match, of: 2, humans: 1, bots: 1 });
  expect(r.ranking.find((x) => x.id === gid)).toEqual({ id: gid, place: 1, acc: G_ACC });
  expect(await results(guest)).toEqual([]);
  net.ohne.clear();
  await frameSend(guest, { t: 'join', name: 'Kalle', code });
  await expect.poll(async () => (await mustView(host)).players.filter((p) => !p.bot).length).toBe(2);
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Der Einsatz des Gastgebers fehlt: Der Gast führt dieselbe Partie weiter, die KI spielt für den alten', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, hid, match, net } = await stakeTable(browser, '', [H_ACC]);
  await expect.poll(() => codes(host), { timeout: 20_000 }).toEqual(['stake.unpaid']);
  await expect(host.locator('#scr-start')).toBeVisible();
  await expect.poll(() => role(guest), { timeout: 30_000 }).toBe('host');
  await expect.poll(async () => (await seat(guest, hid))?.bot).toBe(true);
  await expect.poll(async () => (await mustView(guest)).phase).toBe('swap');
  const v = await mustView(guest);
  expect(accOf(v, hid)).toBe(H_ACC);
  // Der Neue prüft dieselbe Partie nicht noch einmal
  const asked = net.gefragt.length;
  await guest.waitForTimeout(6000);
  expect(net.gefragt).toHaveLength(asked);
  await menuConfirm(guest, '#menu-lobby');
  await expect.poll(async () => (await results(guest)).length).toBe(1);
  const [r] = await results(guest);
  expect(r).toMatchObject({ abort: true, ...match, of: 2, humans: 1, bots: 1 });
  expect(r.ranking.find((x) => x.id === hid)).toEqual({ id: hid, place: 1, acc: H_ACC });
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Lädt das Stück von Spicker zweimal nicht, geht die Partie danach von selbst weiter', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const ctx = await desktop(browser);
  // Wie in der App, dort lädt nach einem Fehler niemand die Seite neu
  await ctx.addInitScript(() => {
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
    };
    // Daran erkennt @capacitor/core die App, sobald es geladen ist (wie in stake-table.ts), sonst lädt die Seite doch neu
    (window as unknown as { webkit: unknown }).webkit = {
      messageHandlers: { bridge: { postMessage: () => undefined } },
    };
  });
  // Fünf Sekunden ohne Netz ab dem ersten Versuch, der zweite nach drei Sekunden scheitert also auch
  let ab = 0;
  const weg = { nein: 0, ja: 0 };
  await ctx.route(/\/assets\/cabo-[^/]*\.js$/, (r) => {
    ab ||= Date.now();
    const nein = Date.now() - ab < 5000;
    weg[nein ? 'nein' : 'ja']++;
    return nein ? r.abort() : r.continue();
  });
  await ctx.route(
    (u) => !['127.0.0.1', 'localhost'].includes(u.hostname),
    (r) => r.abort(),
  );
  const page = await ctx.newPage();
  await hostTable(page, 'Mia');
  await page.evaluate(() => {
    const s = window.__schnautz!;
    for (const a of [
      { type: 'game', game: 'cabo' },
      { type: 'addbot' },
      { type: 'addbot' },
      { type: 'start' },
    ] as const) {
      const e = s.act(s.H.st!, s.App.me, a);
      if (e) throw new Error(JSON.stringify(e));
    }
    s.hostCommit();
  });
  await expect.poll(() => weg.ja, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(weg.nein).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(() => window.__schnautz?.App.view?.game)).toBe('cabo');
  // Beide KIs sehen ihre Karten an, ohne dass jemand tippt
  await expect
    .poll(() => page.evaluate(() => window.__schnautz?.H.st?.players.filter((p) => p.bot && p.ready).length))
    .toBe(2);
  expect(errors.list).toEqual([]);
});
