/*
 * Spiele-Hub: Alle Spiele dieser Version stehen in der Leiste der Startseite. Ein nachgeladenes Spiel (Pasch) lädt
 * beim Gastgeber vor der Wahl und beim Gast mit der ersten Ansicht, und nach dem Neuladen holt der Gastgeber es selbst
 * wieder.
 */
import { expect, test, type Page } from '@playwright/test';
import { appPage, msgs, send } from './app-tisch';
import { chooseGame, closeAll, desktop, Errors, hostTable, joinTable, START, startReady, view } from './helpers';

test.afterEach(closeAll);

const shown = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('#st-games [data-g]')].map((e) => (e as HTMLElement).dataset.g));

test('Alle Spiele dieser Version sind ohne Dev-Schalter zu sehen', async ({ browser }) => {
  const page = await (await desktop(browser)).newPage();
  await page.goto(START);
  await startReady(page);
  expect(await shown(page)).toEqual([
    'schnautz',
    'shithead',
    'durak',
    'cabo',
    'romme',
    'maumau',
    'gier',
    'glocke',
    'bunt',
    'pasch',
    'schocken',
    'raus',
  ]);
});

test('mit Dev-Schalter: Gastgeber wählt Pasch, ein Gast ohne Schalter lädt es mit, Neuladen holt es zurück', async ({
  browser,
}) => {
  const errors = new Errors();
  const hctx = await desktop(browser);
  await hctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  const host = errors.watch(await hctx.newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  expect(await host.evaluate(() => document.querySelectorAll('#scr-lobby [data-act=game][data-g=pasch]').length)).toBe(
    1,
  );
  await chooseGame(host, 'pasch');

  const guest = errors.watch(await (await desktop(browser)).newPage(), 'guest');
  await joinTable(guest, code, 'Lena');
  await expect.poll(async () => (await view(guest))?.game).toBe('pasch');
  await expect(guest.locator('#scr-lobby')).toBeVisible();
  // Der Gast hat Pasch nicht im Angebot, sieht die Wahl des Gastgebers aber trotzdem
  await expect(guest.locator('#scr-lobby .lgc.g-pasch')).toHaveCount(1);

  await host.reload();
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await expect.poll(async () => (await view(host))?.game).toBe('pasch');
  expect(errors.list).toEqual([]);
});

test('Einladungslink bei wackligem Netz: Der Gast liest, woran es liegt, dann kommt die Lobby von selbst', async ({
  browser,
}) => {
  const host = await (await desktop(browser)).newPage();
  const code = await hostTable(host, 'Mia');

  const ctx = await desktop(browser);
  let down = true;
  let blocked = 0;
  await ctx.route(/\/assets\/lobby-[^/]*\.(?:css|js)$/, (r) => {
    if (!down) return r.continue();
    blocked++;
    return r.abort();
  });
  const guest = await ctx.newPage();
  await guest.goto(`${START}#${code}`);
  await startReady(guest);
  await guest.fill('#name', 'Lena');
  await guest.click('#btn-join');
  await expect(guest.locator('#scr-wait')).toContainText('Das Netz hakt gerade.', { timeout: 45_000 });
  await expect(guest.locator('#scr-lobby')).toBeHidden();
  expect(blocked).toBeGreaterThan(0);

  down = false;
  await expect(guest.locator('#scr-lobby .lgc').first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  // Auch die Stile kamen mit: Ohne sie stünde die Startleiste nicht unten
  expect(await guest.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
});

test('App: Lädt die Lobby nicht, meldet die Brücke Warten, Verlassen geht und der nächste Tisch klappt', async ({
  browser,
}) => {
  const app = await appPage(browser, new Errors());
  let down = true;
  await app.context().route(/\/assets\/lobby-[^/]*\.(?:css|js)$/, (r) => (down ? r.abort() : r.continue()));
  await app.goto(START);
  await startReady(app);
  type M = { e?: string; op?: string; state?: { screen: string; lobby?: unknown } };
  const all = async (): Promise<M[]> => (await msgs(app)).map((x) => x.m as M);
  const now = async () => (await all()).filter((m) => m.state).at(-1)?.state;
  await expect.poll(async () => (await all()).some((m) => m.e === 'ready')).toBe(true);

  await send(app, { t: 'host', name: 'Tina', game: 'schnautz' });
  await expect(app.locator('#scr-wait')).toContainText('Das Netz hakt gerade.', { timeout: 45_000 });
  expect((await now())?.screen).toBe('wait');
  expect((await now())?.lobby).toBeUndefined();
  // Die App deckt den Weg zu, bis `connected` kommt: erst mit der Lobby, nicht schon mit der Verbindung
  const da = async () => (await all()).filter((m) => m.e === 'connected').length;
  expect(await da()).toBe(0);
  await send(app, { t: 'leave' });
  await expect.poll(async () => (await all()).filter((m) => m.e === 'ask' && m.op === 'leave').length).toBe(1);
  await send(app, { t: 'answer', yes: true });
  await expect.poll(async () => (await now())?.screen).toBe('start');

  down = false;
  await send(app, { t: 'host', name: 'Tina', game: 'schnautz' });
  await expect.poll(async () => (await now())?.screen, { timeout: 15_000 }).toBe('lobby');
  expect((await now())?.lobby).toBeTruthy();
  await expect.poll(da).toBe(1);
});

test('Abbrechen, während nur die Lobby fehlt: Der Gastgeber wird gefragt, der Tisch geht an den Gast', async ({
  browser,
}) => {
  const ctx = await desktop(browser);
  await ctx.route(/\/assets\/lobby-[^/]*\.(?:css|js)$/, (r) => r.abort());
  const host = await ctx.newPage();
  await host.goto(START);
  await startReady(host);
  // Fehlt nur die Lobby, lädt die Seite nicht neu, sonst stünde man ohne Tisch wieder am Anfang
  let neu = 0;
  host.on('load', () => neu++);
  await host.fill('#name', 'Mia');
  await host.click('#btn-host');
  await expect(host.locator('#scr-wait')).toContainText('Das Netz hakt gerade.', { timeout: 45_000 });
  const code = await host.evaluate(() => window.__schnautz?.App.code ?? '');

  const guest = await (await desktop(browser)).newPage();
  await joinTable(guest, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);

  await host.click('#btn-cancel');
  await expect(host.locator('#modal')).toContainText('Lena');
  await host.click('#cfm-ok');
  await expect(host.locator('#scr-start')).toBeVisible();
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.App.role), { timeout: 20_000 }).toBe('host');
  await expect(guest.locator('#scr-lobby')).toBeVisible();
  expect(neu).toBe(0);
});

test('Fehlt die Lobby, weil eine neue Version online ist, lädt die Seite neu und geht zurück an den Tisch', async ({
  browser,
}) => {
  const ctx = await desktop(browser);
  let alt = true;
  await ctx.route(/\/assets\/lobby-[^/]*\.(?:css|js)$/, (r) => (alt ? r.abort() : r.continue()));
  await ctx.route('**/version.json*', (r) => r.fulfill({ json: { version: '99.0.0', build: '99.0.0-zzzzzzzz' } }));
  const host = await ctx.newPage();
  await host.goto(START);
  await startReady(host);
  await host.fill('#name', 'Mia');
  await host.click('#btn-host');
  await expect(host.locator('#scr-wait')).toContainText('Das Netz hakt gerade.', { timeout: 45_000 });
  const code = await host.evaluate(() => window.__schnautz?.App.code ?? '');
  host.on('framenavigated', () => (alt = false));
  await expect(host.locator('#scr-lobby .lgc').first()).toBeVisible({ timeout: 45_000 });
  expect(alt).toBe(false);
  expect(await host.evaluate(() => window.__schnautz?.App.code)).toBe(code);
});
