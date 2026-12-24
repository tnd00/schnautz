/*
 * W37 Fall 12: Abbruch einer Partie mit Einsatz, so wie die App ihn über die Brücke sieht. Beide Seiten laufen als
 * vorgetäuschte App (Capacitor-Attrappe, `webkit.messageHandlers.schnautz` sammelt alles, was die Brücke schickt).
 * Als App dürften Spiel-Log und Verzeichnis nach Supabase schreiben, deshalb fängt jeder Kontext alle fremden Hosts
 * ab (auch keepalive) und jeder Test prüft am Ende, dass keine fremde Anfrage an der Route vorbeiging.
 * Fall 1: Der Gastgeber bricht per „Zur Lobby“ ab. Fall 2: Der Gastgeber stürzt ab, der Nachfolger schreibt die Wertung.
 */
import { expect, test, type Page } from '@playwright/test';
import { closeAll, menuConfirm, mustView, START, startReady } from './helpers';
import {
  accOf,
  appPage,
  frameSend,
  G_ACC,
  H_ACC,
  msgs,
  noLeak,
  results,
  stakeTable,
  stillApp,
  type Result,
} from './stake-table';

test.afterEach(closeAll);

/** Der Gastgeber `host` schickt ein Emote, damit danach noch ein Stand mit neuem Verlauf über die Brücke geht */
const emote = (host: Page): Promise<void> =>
  host.evaluate(() => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'emote', e: '👏' });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  });

/**
 * Genau ein Abbruch-Ergebnis. Ein doppeltes käme mit einem späteren Stand, deshalb wird erst gezählt, wenn die Brücke
 * das Emote gemeldet hat, das `host` nach dem Ergebnis schickt (in der Lobby meldet sie Emotes als `emote`)
 */
async function oneAbort(p: Page, host: Page, timeout = 30_000): Promise<Result> {
  await expect.poll(async () => (await results(p)).length, { timeout }).toBeGreaterThan(0);
  const after = (await msgs(p)).length;
  await emote(host);
  await expect.poll(async () => (await msgs(p)).slice(after).some((m) => m.e === 'emote')).toBe(true);
  const r = await results(p);
  expect(r).toHaveLength(1);
  return r[0];
}

function checkAbort(r: Result, match: { table: string; n: number }, hid: string, gid: string, place: number): void {
  expect(r).toMatchObject({ e: 'result', abort: true, game: 'shithead', ...match, place, of: 2, humans: 2, bots: 0 });
  // Wer abbricht (oder abstürzt), steht zuletzt und gilt als gegangen
  expect(r.ranking).toEqual([
    { id: gid, place: 1, acc: G_ACC },
    { id: hid, place: 2, left: true, acc: H_ACC },
  ]);
}

test('Abbruch mit Einsatz: Gastgeber und Gast melden dasselbe result mit abort, der Gastgeber steht zuletzt', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, hid, gid, match, net } = await stakeTable(browser);
  await menuConfirm(host, '#menu-lobby');
  await expect.poll(async () => (await mustView(guest)).phase).toBe('lobby');

  checkAbort(await oneAbort(host, host), match, hid, gid, 2);
  checkAbort(await oneAbort(guest, host), match, hid, gid, 1);
  // Zurück in der Lobby sieht der Gast fremde Konten wieder nicht
  const v = await mustView(guest);
  expect(accOf(v, hid)).toBeUndefined();
  expect(accOf(v, gid)).toBe(G_ACC);
  noLeak(net);
  for (const p of [host, guest]) expect(await stillApp(p)).toBe(true);
  expect(errors.list).toEqual([]);
});

test('Absturz mit Einsatz: der Nachfolger schreibt die Wertung und meldet result mit abort', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const { errors, host, guest, hid, gid, match, net } = await stakeTable(browser, '&hostlost=3000');
  await host.close();
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.App.role), { timeout: 60_000 }).toBe('host');
  await expect.poll(async () => (await mustView(guest)).phase, { timeout: 30_000 }).toBe('lobby');

  checkAbort(await oneAbort(guest, guest, 60_000), match, hid, gid, 1);
  noLeak(net);
  expect(await stillApp(guest)).toBe(true);
  expect(errors.list.filter((e) => !e.startsWith('[host]'))).toEqual([]);
});

test('W94: Der abgestürzte Gastgeber kommt mit der neu geöffneten App zurück und meldet dieselbe Wertung einmal', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const { errors, host, guest, hid, gid, match, net } = await stakeTable(browser, '&hostlost=3000');
  const code = match.table.split('-')[0];
  const ctx = host.context();
  await host.close();
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.App.role), { timeout: 60_000 }).toBe('host');
  await expect.poll(async () => (await mustView(guest)).phase, { timeout: 30_000 }).toBe('lobby');
  // W101: Ein fremdes Gerät nennt Platz-ID und Namen des alten Gastgebers, beides steht in jeder Ansicht
  const thief = await appPage(browser, errors, 'fremd', net);
  await thief.goto(START);
  await thief.evaluate(
    ([c, id]) => {
      sessionStorage.setItem(`schnautz:pid:${c}`, JSON.stringify(id));
      sessionStorage.setItem(`schnautz:key:${c}`, JSON.stringify('k-geraten'));
    },
    [code, hid],
  );
  await thief.goto(`${START}&neu=1#${code}`);
  await startReady(thief);
  await thief.fill('#name', 'Tina');
  await thief.click('#btn-join');
  await expect
    .poll(async () => (await msgs(thief)).filter((m) => m.e === 'error').map((m) => m.code), { timeout: 30_000 })
    .toEqual(['seat.taken']);
  const seatOf = () => guest.evaluate((id) => window.__schnautz?.H.st?.players.find((p) => p.id === id), hid);
  // 2.30: Ihr Konto hat dieser Gastgeber nie geprüft, es fehlt am Platz, bis sie es selbst neu beweist
  expect(await seatOf()).toMatchObject({ name: 'Tina', online: false });
  expect((await seatOf())?.acc).toBeUndefined();
  await thief.close();

  const back = errors.watch(await ctx.newPage(), 'zurueck');
  await back.goto(START);
  await startReady(back);
  await expect.poll(async () => (await msgs(back)).some((m) => m.e === 'ready')).toBe(true);
  await frameSend(back, { t: 'resume', code });
  await expect
    .poll(async () => (await msgs(back)).filter((m) => m.e === 'connected').map((m) => m.role), { timeout: 60_000 })
    .toEqual(['guest']);
  await expect.poll(seatOf, { timeout: 30_000 }).toMatchObject({ name: 'Tina', online: true, acc: H_ACC });
  // Beide Geräte melden dieselbe Rangliste, je genau einmal, der alte Gastgeber steht zuletzt
  const late = await oneAbort(back, guest, 60_000);
  checkAbort(late, match, hid, gid, 2);
  expect(late).toMatchObject({ late: true });
  checkAbort(await oneAbort(guest, guest), match, hid, gid, 1);
  noLeak(net);
  expect(errors.list.filter((e) => !e.startsWith('[host]'))).toEqual([]);
});
