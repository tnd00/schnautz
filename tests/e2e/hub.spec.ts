/*
 * Spiele-Hub: Alle Spiele dieser Version stehen in der Leiste der Startseite. Ein nachgeladenes Spiel (Pasch) lädt
 * beim Gastgeber vor der Wahl und beim Gast mit der ersten Ansicht, und nach dem Neuladen holt der Gastgeber es selbst
 * wieder.
 */
import { expect, test, type Page } from '@playwright/test';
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
