/*
 * W37 Fall 12: Abbruch einer Partie mit Einsatz, so wie die App ihn über die Brücke sieht. Beide Seiten laufen als
 * vorgetäuschte App (Capacitor-Attrappe, `webkit.messageHandlers.schnautz` sammelt alles, was die Brücke schickt).
 * Als App dürften Spiel-Log und Verzeichnis nach Supabase schreiben, deshalb fängt jeder Kontext alle fremden Hosts
 * ab (auch keepalive) und jeder Test prüft am Ende, dass keine fremde Anfrage an der Route vorbeiging.
 * Fall 1: Der Gastgeber bricht per „Zur Lobby“ ab. Fall 2: Der Gastgeber stürzt ab, der Nachfolger schreibt die Wertung.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { View } from '../../src/game/types';
import {
  closeAll,
  desktop,
  Errors,
  joinTable,
  menuConfirm,
  mustView,
  myId,
  START,
  startGame,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

const H_ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
const G_ACC = '9a1d4c7e-2b3f-4e5a-8c6d-0f1e2d3c4b5a';
const LOCAL = ['127.0.0.1', 'localhost'];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

type Msg = { e: string; [k: string]: unknown };
type Result = Msg & {
  abort?: true;
  game: string;
  table: string;
  n: number;
  place: number;
  of: number;
  humans: number;
  bots: number;
  ranking: { id: string; place: number; left?: true; acc?: string }[];
};

/** Fremde Anfragen aller Seiten eines Tests: `seen` alle, die der Browser stellt, `routed` die abgefangenen */
type Net = { seen: string[]; routed: string[] };

/** Eine Seite als vorgetäuschte App, ihre fremden Anfragen landen in `net` */
async function appPage(browser: Browser, errors: Errors, label: string, net: Net) {
  const ctx = await desktop(browser);
  ctx.on('request', (r) => {
    if (!LOCAL.includes(new URL(r.url()).hostname)) net.seen.push(r.url());
  });
  await ctx.addInitScript(() => {
    // Wie die echte App (Capacitor iOS): Bis @capacitor/core mit dem Updater-Stück nachlädt, gilt die Attrappe, danach
    // rechnet core aus dem Handler `bridge` selbst „ios“, isApp() bleibt also wahr
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
    };
    const msgs: unknown[] = ((window as unknown as { __msgs: unknown[] }).__msgs = []);
    (window as unknown as { webkit: unknown }).webkit = {
      messageHandlers: {
        schnautz: { postMessage: (m: unknown) => msgs.push(JSON.parse(JSON.stringify(m))) },
        bridge: { postMessage: () => undefined },
      },
    };
  });
  await ctx.route(
    (u) => !LOCAL.includes(u.hostname),
    (route) => {
      const req = route.request();
      net.routed.push(req.url());
      // Supabase (Spiel-Log, Verzeichnis) und version.json (Updater, nach jedem ready) bekommen eine leere Antwort,
      // alles andere bricht ab
      if (req.url().includes('/version.json')) return route.fulfill({ json: {}, headers: CORS });
      if (new URL(req.url()).hostname.endsWith('supabase.co')) return route.fulfill({ status: 204, headers: CORS });
      return route.abort();
    },
  );
  const page = errors.watch(await ctx.newPage(), label);
  return page;
}

/**
 * Keine fremde Anfrage ging an der Route vorbei ins echte Netz, und als App gingen Spiel-Log oder Verzeichnis
 * wirklich an die Route (sonst prüfte das nichts)
 */
function noLeak(net: Net): void {
  expect(net.seen.filter((u) => !net.routed.includes(u))).toEqual([]);
  expect(net.routed.some((u) => new URL(u).hostname.endsWith('supabase.co'))).toBe(true);
}

/** Läuft die Seite bis zum Ende als App? (src/ui/native.ts isApp) */
const stillApp = (p: Page): Promise<boolean> =>
  p.evaluate(
    () =>
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ===
      true,
  );

const msgs = (p: Page): Promise<Msg[]> => p.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);
const results = async (p: Page): Promise<Result[]> => (await msgs(p)).filter((m): m is Result => m.e === 'result');
/** Schlüssel der laufenden Partie aus dem letzten Stand, den die Brücke geschickt hat */
const lastMatch = async (p: Page) =>
  (await msgs(p))
    .filter((m) => m.e === 'state' || m.e === 'ready')
    .map((m) => (m.state as { match?: { table: string; n: number } }).match)
    .filter((x) => !!x)
    .at(-1);
const frameSend = (p: Page, cmd: unknown) =>
  p.evaluate((c) => (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send(c), cmd);
const accOf = (v: View, id: string) => v.players.find((p) => p.id === id)?.acc;

/**
 * Gastgeber und Gast an einem offenen Tisch mit Einsatz 400, beide mit Konto, Shithead läuft (Tauschrunde). Zurück
 * kommt erst, wenn beide Brücken einen Stand mit `match` geschickt haben, sonst gliche der erste Stand nur ab
 */
async function stakeTable(browser: Browser, query = '') {
  const errors = new Errors();
  const net: Net = { seen: [], routed: [] };
  const host = await appPage(browser, errors, 'host', net);
  const guest = await appPage(browser, errors, 'gast', net);
  // Aufmachen wie die App: host mit open und Einsatz (lädt den Wächter vorher, sonst open.names)
  await host.goto(START);
  await startReady(host);
  await expect.poll(async () => (await msgs(host)).some((m) => m.e === 'ready')).toBe(true);
  await frameSend(host, { t: 'host', name: 'Tina', game: 'shithead', open: true, stake: 400 });
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await expect.poll(async () => (await view(host))?.rules.stake).toBe(400);
  const code = await host.evaluate(() => window.__schnautz!.App.code);
  // Ohne Auffüllen wie in hostTable, der Einsatz steht nicht im Payload und bleibt. Ohne Zeitlimit geht am offenen
  // Tisch nicht (W62), also die längste Stufe
  await host.evaluate(() => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 30, fill: false } });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  });
  await expect.poll(async () => (await mustView(host)).rules.fill).toBe(false);
  expect((await mustView(host)).rules).toMatchObject({ open: true, stake: 400, turnSecs: 30 });
  await joinTable(guest, code, 'Kalle', query);
  await expect.poll(async () => (await mustView(host)).players.length).toBe(2);
  const [hid, gid] = [await myId(host), await myId(guest)];
  await expect.poll(async () => (await msgs(guest)).some((m) => m.e === 'ready')).toBe(true);
  await frameSend(host, { t: 'account', id: H_ACC });
  await frameSend(guest, { t: 'account', id: G_ACC });
  // Beim Gastgeber im Stand, denn in der Lobby zeigt auch seine Ansicht fremde Konten nicht
  const stAcc = (id: string) => host.evaluate((i) => window.__schnautz?.H.st?.players.find((p) => p.id === i)?.acc, id);
  await expect.poll(() => stAcc(gid)).toBe(G_ACC);
  await expect.poll(() => stAcc(hid)).toBe(H_ACC);
  // In der Lobby sieht der Gast nur sein eigenes Konto
  await expect.poll(async () => accOf(await mustView(guest), gid)).toBe(G_ACC);
  expect(accOf(await mustView(guest), hid)).toBeUndefined();

  await startGame(host);
  await expect.poll(async () => (await mustView(guest)).phase).not.toBe('lobby');
  // Mit Einsatz stehen die Konten aller Plätze während der Partie in der Ansicht des Gasts
  await expect.poll(async () => accOf(await mustView(guest), hid)).toBe(H_ACC);
  expect(accOf(await mustView(guest), gid)).toBe(G_ACC);
  for (const p of [host, guest]) await expect.poll(() => lastMatch(p)).toBeTruthy();
  const match = (await lastMatch(host))!;
  expect(await lastMatch(guest)).toEqual(match);
  expect(match.n).toBeGreaterThan(0);
  expect(await results(host)).toEqual([]);
  expect(await results(guest)).toEqual([]);
  return { errors, host, guest, hid, gid, match, net };
}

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
  expect(await seatOf()).toMatchObject({ name: 'Tina', online: false, acc: H_ACC });
  await thief.close();

  const back = errors.watch(await ctx.newPage(), 'zurueck');
  await back.goto(START);
  await startReady(back);
  await expect.poll(async () => (await msgs(back)).some((m) => m.e === 'ready')).toBe(true);
  await frameSend(back, { t: 'resume', code });
  await expect
    .poll(async () => (await msgs(back)).filter((m) => m.e === 'connected').map((m) => m.role), { timeout: 60_000 })
    .toEqual(['guest']);
  // Beide Geräte melden dieselbe Rangliste, je genau einmal, der alte Gastgeber steht zuletzt
  const late = await oneAbort(back, guest, 60_000);
  checkAbort(late, match, hid, gid, 2);
  expect(late).toMatchObject({ late: true });
  checkAbort(await oneAbort(guest, guest), match, hid, gid, 1);
  noLeak(net);
  expect(errors.list.filter((e) => !e.startsWith('[host]'))).toEqual([]);
});
