/*
 * W100: „Bereit oder raus“ an einem Tisch mit Einsatz, so wie zwei Apps es sehen. Die Uhren laufen mit `callms` in einem
 * Zehntel der Zeit. Regeln und Fristen im Einzelnen prüfen die Unit-Tests (bereit-einsatz, uhren-einsatz, bridge-w100).
 */
import { expect, test, type Page } from '@playwright/test';
import { closeAll, desktop, Errors, mustView, START, startGame, startReady, view } from './helpers';
import {
  appPage,
  FAST,
  frameSend,
  G_ACC,
  H_ACC,
  lastMatch,
  msgs,
  noLeak,
  REAL,
  stakeLobby,
  stakeTable,
  type Msg,
  type Net,
} from './stake-table';

test.afterEach(closeAll);

const codes = async (p: Page): Promise<unknown[]> => (await msgs(p)).filter((m) => m.e === 'error').map((m) => m.code);
type Call = { who: string; secs: number; wait: string[] };
const calls = async (p: Page): Promise<Call[]> =>
  (await msgs(p))
    .filter((m): m is Msg & { state: { lobby?: { call?: Call } } } => m.e === 'state')
    .flatMap((m) => m.state.lobby?.call ?? []);
const phase = async (p: Page) => (await mustView(p)).phase;
const role = (p: Page) => p.evaluate(() => window.__schnautz?.App.role);

test('Tippt der Gast nicht, ist er raus und darf sich neu setzen, gespielt wird erst mit ihm', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, gid, net, code } = await stakeLobby(browser);
  await startGame(host, { open: true });
  await expect.poll(async () => (await calls(guest)).at(-1)).toMatchObject({ who: 'guests', wait: [gid] });
  await expect.poll(() => codes(guest), { timeout: 15_000 }).toEqual(['seat.slow']);
  await expect(guest.locator('#scr-start')).toBeVisible();
  await expect.poll(async () => (await mustView(host)).players.length).toBe(1);
  expect(await phase(host)).toBe('lobby');
  // Ohne Sperre zurück, diesmal bereit
  await frameSend(guest, { t: 'join', name: 'Kalle', code });
  await expect.poll(async () => (await mustView(host)).players.length, { timeout: 30_000 }).toBe(2);
  await expect
    .poll(() => host.evaluate(() => window.__schnautz?.H.st?.players[1]?.acc), { timeout: 15_000 })
    .toBe(G_ACC);
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await expect.poll(() => phase(guest), { timeout: 15_000 }).toBe('swap');
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Tippt der Gastgeber nicht, übernimmt der Gast den Tisch, der alte landet mit Grund in der Halle', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, hid, gid, net, code } = await stakeLobby(browser);
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await expect.poll(async () => (await calls(host)).at(-1)).toMatchObject({ who: 'host', wait: [hid] });
  await expect.poll(() => codes(host), { timeout: 20_000 }).toEqual(['seat.slow']);
  await expect(host.locator('#scr-start')).toBeVisible();
  await expect.poll(() => role(guest), { timeout: 30_000 }).toBe('host');
  await expect.poll(async () => (await mustView(guest)).host, { timeout: 30_000 }).toBe(gid);
  const v = await mustView(guest);
  expect(v.players.map((p) => [p.id, p.ready])).toEqual([[gid, true]]);
  expect(v.log.find((e) => e.k === 'host')).toMatchObject({ why: 'slow', from: hid });
  // Derselbe Tisch steht unter demselben Code wieder offen
  await frameSend(host, { t: 'join', name: 'Tina', code });
  await expect.poll(async () => (await mustView(guest)).players.length, { timeout: 45_000 }).toBe(2);
  await expect
    .poll(() => guest.evaluate(() => !!window.__schnautz?.H.st?.players[1]?.acc), { timeout: 15_000 })
    .toBe(true);
  await frameSend(host, { t: 'act', a: { type: 'ready' } });
  await expect.poll(() => phase(host), { timeout: 20_000 }).toBe('swap');
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Wer bereit ist und neu lädt, bleibt es, ein „Bereit“ ohne eigenen Tipp nimmt die App zurück', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, gid, net } = await stakeLobby(browser, REAL);
  const guestSeat = () =>
    host.evaluate((id) => window.__schnautz?.H.st?.players.find((p) => p.id === id), gid) as Promise<
      { ready: boolean; online: boolean; acc?: string } | undefined
    >;
  // Wie von einem umgebauten Gastgeber: Der Platz steht auf bereit, getippt hat dort niemand
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    s.H.st!.players.find((p) => p.id === id)!.ready = true;
    s.hostCommit();
  }, gid);
  // In der Ansicht steht es nur einen Augenblick, die App hat den Stand trotzdem gesehen
  type Seats = { state?: { lobby?: { seats: { me: boolean; ready: boolean }[] } } };
  const seen = async () =>
    ((await msgs(guest)) as Seats[]).some((m) => m.state?.lobby?.seats.some((s) => s.me && s.ready));
  await expect.poll(seen).toBe(true);
  await expect.poll(async () => (await guestSeat())?.ready).toBe(false);
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await expect.poll(async () => (await guestSeat())?.ready).toBe(true);
  await guest.reload();
  await expect.poll(async () => (await guestSeat())?.online, { timeout: 15_000 }).toBe(false);
  await expect(guest.locator('#scr-lobby')).toBeVisible({ timeout: 30_000 });
  await expect.poll(guestSeat, { timeout: 15_000 }).toMatchObject({ ready: true, online: true, acc: G_ACC });
  await startGame(host, { open: true });
  await expect.poll(() => phase(guest), { timeout: 20_000 }).toBe('swap');
  for (const p of [host, guest]) await expect.poll(async () => (await lastMatch(p))?.own).toBe(true);
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Ohne Bestätigung des Verzeichnisses beginnt nichts, der Gastgeber erfährt den Grund', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, net } = await stakeLobby(browser, '', true);
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await startGame(host, { open: true });
  await expect.poll(() => codes(host), { timeout: 20_000 }).toContain('stake.dir');
  expect(await phase(host)).toBe('lobby');
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Nach der Partie: Wer nicht tippt, fliegt über die Lobby raus', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, hid, net } = await stakeTable(browser);
  // Ergebnis ohne Zeremonie: Der Stand steht am Ende, wie nach dem Neuladen
  await host.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    st.players.forEach((p) => (p.ready = false));
    Object.assign(st, { phase: 'over', winner: st.players[0].id });
    s.hostCommit();
  });
  await expect.poll(() => phase(guest)).toBe('over');
  await frameSend(host, { t: 'act', a: { type: 'ready' } });
  await expect.poll(() => codes(guest), { timeout: 20_000 }).toContain('seat.slow');
  await expect.poll(async () => (await mustView(host)).players.map((p) => [p.id, p.ready])).toEqual([[hid, true]]);
  expect(await phase(host)).toBe('lobby');
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Allein mit KI um Coins geht es los: nach dem Countdown, mit „Neue Partie“ und mit „Spiel starten“', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const net: Net = { seen: [], routed: [] };
  const host = await appPage(browser, errors, 'host', net, { acc: H_ACC });
  await host.goto(START + FAST);
  await startReady(host);
  await expect.poll(async () => (await msgs(host)).some((m) => m.e === 'ready')).toBe(true);
  // „Gleich spielen“ ohne passenden Tisch
  await frameSend(host, {
    t: 'host',
    name: 'Tina',
    game: 'shithead',
    open: true,
    bots: true,
    autostart: 3,
    stake: 400,
  });
  // Ohne Ansicht wirft phase, der Tisch muss erst stehen
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await expect.poll(() => phase(host), { timeout: 20_000 }).toBe('swap');
  const v = await mustView(host);
  expect(v.rules.stake).toBe(400);
  expect(v.players.filter((p) => !p.bot)).toHaveLength(1);
  // Allein setzt niemand, obwohl er getippt hat
  await expect.poll(async () => (await lastMatch(host))?.own).toBe(false);
  const first = (await lastMatch(host))!.n;

  await host.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    st.players.forEach((p) => (p.ready = !!p.bot));
    Object.assign(st, { phase: 'over', winner: st.players[0].id });
    s.hostCommit();
  });
  await expect.poll(() => phase(host)).toBe('over');
  await frameSend(host, { t: 'act', a: { type: 'ready' } });
  await expect.poll(() => phase(host), { timeout: 20_000 }).toBe('swap');
  await expect.poll(() => lastMatch(host)).toMatchObject({ n: first + 1, own: false });

  await frameSend(host, { t: 'act', a: { type: 'tolobby' } });
  await expect.poll(() => phase(host)).toBe('lobby');
  const lobby = async () =>
    (await msgs(host))
      .filter((m): m is Msg & { state: { lobby?: { canStart: boolean; startWhy: string } } } => m.e === 'state')
      .at(-1)?.state.lobby;
  await expect.poll(lobby).toMatchObject({ canStart: true, startWhy: '' });
  await frameSend(host, { t: 'act', a: { type: 'start' } });
  await expect.poll(() => phase(host), { timeout: 20_000 }).toBe('swap');
  await expect.poll(() => lastMatch(host)).toMatchObject({ n: first + 2, own: false });
  expect(await codes(host)).toEqual([]);

  // Neu geladen mitten in der Partie: derselbe Tisch, weiter ohne Einsatz
  await host.reload();
  await expect.poll(async () => (await view(host))?.phase, { timeout: 30_000 }).toBe('swap');
  await expect.poll(() => lastMatch(host)).toMatchObject({ n: first + 2, own: false });
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('Aus dem Browser kommt niemand an einen Tisch mit Einsatz', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, net, code } = await stakeLobby(browser);
  const ctx = await desktop(browser);
  const web = errors.watch(await ctx.newPage(), 'web');
  await web.goto(`${START}#${code}`);
  await startReady(web);
  await web.fill('#name', 'Web');
  await web.click('#btn-join');
  await expect(web.locator('#start-err')).toContainText('nur in der App', { timeout: 30_000 });
  expect((await mustView(host)).players).toHaveLength(2);
  noLeak(net);
  expect(errors.list).toEqual([]);
});
