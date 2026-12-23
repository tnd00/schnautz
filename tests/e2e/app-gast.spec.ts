/* 2.28: Was die App am eigenen Tisch und beim Beitreten zusätzlich erfährt (W84, W85, W90, W91), mit nachgebauter App */
import { expect, test, type Page } from '@playwright/test';
import type { Action } from '../../src/game/types';
import { appPage, msgs, scenes, send } from './app-tisch';
import {
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  hostTable,
  joinTable,
  myId,
  START,
  startGame,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

type M = { e: string; [k: string]: unknown };
const of = async (p: Page, e: string): Promise<M[]> =>
  (await msgs(p)).map((x) => x.m as M).filter((m) => typeof m === 'object' && m.e === e);
const hostAct = (p: Page, a: Action): Promise<void> =>
  p.evaluate((a) => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, a);
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  }, a);
const ready = (host: Page, id: string) =>
  host.evaluate((id) => window.__schnautz!.H.st!.players.find((p) => p.id === id)?.ready, id);

test('W90, W84, W85: App-Gast meldet sich in der Lobby bereit, hört am Tisch, von wem ein Klang kommt, und liest den Verlauf', async ({
  browser,
}) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await joinTable(app, code, 'Kalle-App');
  const [hid, aid] = [await myId(host), await myId(app)];
  await send(app, { t: 'act', a: { type: 'ready' } });
  await expect.poll(() => ready(host, aid)).toBe(true);
  // Bereit heißt nur bereit: Die Partie beginnt nicht von selbst
  expect((await view(host))?.phase).toBe('lobby');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await startGame(host);
  await expect.poll(async () => (await scenes(app)).length).toBeGreaterThan(0);
  await hostAct(host, { type: 'sound', s: 'horn' });
  await expect.poll(async () => (await of(app, 'klang')).map(({ from, id }) => [from, id])).toEqual([[hid, 'horn']]);

  await send(app, { t: 'get', what: 'verlauf' });
  await expect.poll(async () => (await of(app, 'data')).length).toBe(1);
  const { zeilen } = (await of(app, 'data'))[0].data as { zeilen: { id: number; text: string }[] };
  expect(zeilen.length).toBeGreaterThan(0);
  for (const z of zeilen) expect(z.text).not.toMatch(/[<>]|undefined|null/);
  expect(new Set(zeilen.map((z) => z.id)).size).toBe(zeilen.length);
  expect(await of(app, 'error')).toEqual([]);
  expect(errors.list).toEqual([]);
});

test('W91: Klopft die App mitten in der Partie an, erfährt sie es mit der Frist und sitzt danach am Tisch', async ({
  browser,
}) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await fillWithBots(host, 3);
  await startGame(host);
  await app.goto(START);
  await startReady(app);
  await expect.poll(async () => (await of(app, 'ready')).length).toBe(1);
  await send(app, { t: 'join', code, name: 'Lena' });
  await expect.poll(() => of(app, 'knocking')).toEqual([{ e: 'knocking', secs: 30 }]);
  expect(await of(app, 'connected')).toEqual([]);
  await host.locator('#knockbar [data-k="1"]').click();
  await expect.poll(async () => (await of(app, 'connected')).map((m) => m.role)).toEqual(['guest']);
  expect(await of(app, 'knocking')).toHaveLength(1);
  expect(errors.list).toEqual([]);
});
