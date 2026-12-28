/*
 * Party als Spielshow (2.35) mit nachgebauter App: Die Stücke der Show laden im gebauten Bündel wirklich nach (Brücke,
 * Fortsetzen, Übergabe), der Gast an der Webseite kommt ohne Oberfläche für die Show überall mit.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Show, State } from '../../src/game/types';
import type { BridgeState } from '../../src/native/bridge';
import { appPage, msgs, send } from './app-tisch';
import { closeAll, desktop, Errors, hostTable, joinTable, START, startReady, view } from './helpers';

test.afterEach(closeAll);

/** Spielshow im letzten Stand, den die App bekommen hat */
const show = async (p: Page) =>
  (await msgs(p))
    .map((x) => x.m as { e?: string; state?: BridgeState })
    .filter((m) => typeof m === 'object' && m.e === 'state')
    .at(-1)?.state?.lobby?.evening.show;
/** Spielshow im Stand des Gastgebers, auch mitten in der Partie */
const kern = (p: Page): Promise<Show | null> =>
  p.evaluate(() => (window.__schnautz?.H.st as State | null)?.evening?.show ?? null);

/** Spiel-Log und Verzeichnis sperrt die Attrappe selbst (appPage), das ist kein Fehler der Seite */
const real = (errors: Errors): string[] =>
  errors.list.filter((e) => !/^\[app2?\] console: Failed to load resource: net::ERR_FAILED$/.test(e));

test('App führt die Show, das Rad übersteht den Neustart der App, nach einem Absturz wartet dasselbe Spiel', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const app = await appPage(browser, errors);
  const code = await hostTable(app, 'Tina');
  const guest = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  // Übernimmt der Gast schon beim Neustart der App, wird er danach wieder Gast und behält trotzdem die Show
  await joinTable(guest, code, 'Kalle', '&hostlost=3000');
  await expect.poll(async () => (await view(app))?.players.length).toBe(2);

  await send(app, { t: 'show', of: 3 });
  await expect.poll(async () => (await show(app))?.at).toBe('start');
  await send(app, { t: 'spin' });
  await expect.poll(async () => (await show(app))?.at).toBe('rad');
  const { next, spin } = (await show(app))!;
  expect(next).toBeTruthy();
  expect(spin).toBe(1);

  // Die App startet neu, während sich das Rad dreht: Nach dem Fortsetzen läuft seine Zeit neu an
  const ctx = app.context();
  await app.close();
  const back = errors.watch(await ctx.newPage(), 'app2');
  await back.goto(START);
  await startReady(back);
  await send(back, { t: 'resume', code });
  await expect.poll(async () => (await kern(back))?.at, { timeout: 60_000 }).toBe('halt');
  expect(await kern(back)).toMatchObject({ next, dreh: 1 });
  // Von allein beginnt nichts: Alle sitzen mit dem gezogenen Spiel in der Lobby, bis der Gastgeber startet
  await expect.poll(async () => (await show(back))?.at).toBe('halt');
  await expect
    .poll(async () => (await view(back))?.players.filter((x) => x.online).length, { timeout: 30_000 })
    .toBe(2);
  expect((await view(guest))?.phase).toBe('lobby');
  await send(back, { t: 'act', a: { type: 'start' } });
  await expect.poll(async () => (await kern(back))?.at, { timeout: 30_000 }).toBe('spiel');
  await expect.poll(async () => (await view(guest))?.phase, { timeout: 30_000 }).not.toBe('lobby');
  expect((await view(guest))?.game).toBe(next);

  // Der Gastgeber ist mitten in der Partie weg: Der Gast übernimmt, allein geht es nicht weiter
  await back.close();
  await expect.poll(async () => (await kern(guest))?.at, { timeout: 60_000 }).toBe('halt');
  expect(await kern(guest)).toMatchObject({ next, done: [] });
  expect((await view(guest))?.phase).toBe('lobby');
  expect(real(errors)).toEqual([]);
});
