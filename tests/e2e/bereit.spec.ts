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
  results,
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
/**
 * Wer sich neu setzt, hat mit `callms` nur gut eine Sekunde zum Tippen. Unter Last kam ein Tipp nach mehreren Abfragen
 * aus dem Test zu spät, deshalb tippt die Seite selbst, sobald ihr Platz ein Konto hat
 */
const readyUp = (p: Page) =>
  p.waitForFunction(
    () => {
      const { view: v, me } = window.__schnautz!.App;
      const seat = v?.players.find((x) => x.id === me);
      if (!v || !seat?.acc) return false;
      if (v.phase !== 'lobby' || seat.ready) return true;
      (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send({
        t: 'act',
        a: { type: 'ready' },
      });
      return false;
    },
    null,
    { polling: 100, timeout: 45_000 },
  );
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
  await readyUp(guest);
  expect(await host.evaluate(() => window.__schnautz?.H.st?.players[1]?.acc)).toBe(G_ACC);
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
  await readyUp(host);
  expect((await mustView(guest)).players).toHaveLength(2);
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
  const net: Net = { seen: [], routed: [], tisch: new Map(), ohne: new Set(), gefragt: [] };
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
  // Die Frage nach fehlenden Einsätzen (nach 3 s, unpaid.ts) stellt an so einer Partie niemand
  await host.waitForTimeout(6000);
  expect(net.gefragt).toEqual([]);
  expect(await phase(host)).not.toBe('lobby');
  noLeak(net);
  expect(errors.list).toEqual([]);
});

/** Meldungen ans Verzeichnis: freie Plätze, Nummer der Partie und Konten, die für sie setzen dürfen */
function merkVerzeichnis(p: Page): { frei: number; laeuft: boolean; n?: number; konten: string[] }[] {
  const out: ReturnType<typeof merkVerzeichnis> = [];
  p.context().on('request', (r) => {
    if (!r.url().endsWith('/rpc/tisch_melden') || r.method() !== 'POST') return;
    const b = r.postDataJSON() as { p_frei: number; p_laeuft: boolean; p_n?: number; p_konten?: string[] };
    out.push({ frei: b.p_frei, laeuft: b.p_laeuft, n: b.p_n, konten: b.p_konten ?? [] });
  });
  return out;
}

test('R1: Wer allein mit KI um Coins spielt, bleibt in der Liste, gesetzt wird erst ab der nächsten Partie', async ({
  browser,
}) => {
  test.setTimeout(5 * 60_000);
  const errors = new Errors();
  const net: Net = { seen: [], routed: [], tisch: new Map(), ohne: new Set(), gefragt: [] };
  const host = await appPage(browser, errors, 'host', net, { acc: H_ACC });
  const guest = await appPage(browser, errors, 'gast', net, { acc: G_ACC });
  const liste = merkVerzeichnis(host);
  for (const p of [host, guest]) {
    await p.goto(START + FAST);
    await startReady(p);
    await expect.poll(async () => (await msgs(p)).some((m) => m.e === 'ready')).toBe(true);
  }
  await frameSend(host, {
    t: 'host',
    name: 'Tina',
    game: 'schnautz',
    open: true,
    bots: true,
    autostart: 3,
    stake: 400,
  });
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await expect.poll(() => phase(host), { timeout: 20_000 }).not.toBe('lobby');
  await expect.poll(() => lastMatch(host)).toMatchObject({ own: false, solo: true });
  const { n, table } = (await lastMatch(host))!;
  const code = await host.evaluate(() => window.__schnautz!.App.code);
  // Die Liste zeigt den laufenden Tisch mit freien Plätzen, setzen darf für diese Partie niemand
  await expect.poll(() => liste.at(-1), { timeout: 15_000 }).toMatchObject({ laeuft: true, n, konten: [] });
  expect(liste.at(-1)!.frei).toBeGreaterThan(0);

  // So heißt keine KI, sonst hieße der Gast „… 2“
  await frameSend(guest, { t: 'join', name: 'Wilhelmine', code, fromList: true });
  await expect.poll(async () => (await view(guest))?.phase, { timeout: 30_000 }).toBeTruthy();
  const gid = await guest.evaluate(() => window.__schnautz!.App.me);
  expect((await mustView(host)).players.find((p) => p.id === gid)).toMatchObject({ name: 'Wilhelmine', joined: true });
  await expect.poll(() => lastMatch(guest)).toMatchObject({ n, table, own: false, solo: true });

  // Die Partie läuft echt zu Ende, für die beiden Menschen zieht die normale KI
  const ziehen = () =>
    host.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      s.BOTS.quick = true;
      for (const p of st.players) {
        if (p.bot || st.phase === 'over') continue;
        const a =
          st.phase === 'end' ? ({ type: 'ready' } as const) : s.botDecide(s.viewFor(st, p.id), Math.random, 'normal');
        if (a && !(st.phase === 'end' && p.ready)) s.act(st, p.id, a);
      }
      s.hostCommit();
      return st.phase;
    });
  await expect.poll(ziehen, { timeout: 150_000, intervals: [250] }).toBe('over');
  for (const p of [host, guest]) await expect.poll(async () => (await results(p)).length, { timeout: 30_000 }).toBe(1);
  const [rh, rg] = [(await results(host))[0], (await results(guest))[0]];
  expect(rg).toMatchObject({ n, table, place: 0, humans: 1 });
  expect(rh).toMatchObject({ n, table, humans: 1, bots: rg.of - 1 });
  expect(rh.place).toBeGreaterThan(0);
  // Bis hier nannte der Tisch für diese Nummer nie ein Konto, und niemand fragte nach Einsätzen
  expect(liste.filter((m) => m.n === n && m.konten.length)).toEqual([]);
  expect(net.gefragt).toEqual([]);

  // Die nächste geht für beide um Coins
  await guest.waitForFunction(
    () => window.__schnautz!.App.view?.players.find((p) => p.id === window.__schnautz!.App.me)?.acc,
    null,
    { timeout: 45_000 },
  );
  for (const p of [guest, host]) await frameSend(p, { t: 'act', a: { type: 'ready' } });
  for (const p of [host, guest])
    await expect.poll(() => lastMatch(p), { timeout: 30_000 }).toMatchObject({ n: n + 1, own: true });
  expect((await lastMatch(guest))!.solo).toBeUndefined();
  expect(liste.filter((m) => m.n === n + 1 && m.konten.length === 2).length).toBeGreaterThan(0);
  await expect.poll(async () => (await lastMatch(host))?.stakers, { timeout: 30_000 }).toBe(2);
  // Die App setzt je Schlüssel mit `own` einmal: Bei beiden gab es genau einen, für die erste Partie keinen
  for (const p of [host, guest]) {
    const own = (await msgs(p))
      .map((m) => (m.state as { match?: { table: string; n: number; own?: boolean } } | undefined)?.match)
      .flatMap((m) => (m?.own ? [`${m.table}|${m.n}`] : []));
    expect([...new Set(own)]).toEqual([`${table}|${n + 1}`]);
  }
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

test('2.30: Ein fremdes Konto kommt nie an den Platz, das eigene nach dem Beweis wieder', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const { errors, host, guest, gid, net, code } = await stakeLobby(browser, REAL);
  const acc = () => host.evaluate((i) => window.__schnautz!.H.st!.players.find((p) => p.id === i)?.acc ?? null, gid);
  // stakeLobby wartet schon auf das Konto am Platz, bewiesen ist es mit der Anmeldung dieser Verbindung
  expect(net.tisch.get(G_ACC)).toMatch(new RegExp(`^${code}\\|n-[0-9a-f]{12}$`));
  // Eine umgebaute App nennt ein anderes Konto. Beim Server ist sie weiter nur mit ihrem eigenen angemeldet
  await frameSend(guest, { t: 'account', id: '5c5c5c5c-aaaa-4bbb-8ccc-dddddddddddd' });
  await expect.poll(acc).toBeNull();
  await expect
    .poll(async () => (await msgs(guest)).filter((m) => m.e === 'error').map((m) => m.code), { timeout: 30_000 })
    .toEqual(['stake.proof']);
  expect(await acc()).toBeNull();
  await frameSend(guest, { t: 'account', id: G_ACC });
  await expect.poll(acc).toBe(G_ACC);
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('2.30: Stand die Seite des Gastgebers still, meldet er sich erst neu an und dann den Tisch', async ({
  browser,
}) => {
  test.setTimeout(3 * 60_000);
  const { errors, host, guest, gid, net } = await stakeLobby(browser);
  await host.evaluate(() => {
    const w = window as unknown as { __order: string[] };
    w.__order = [];
    const peer = window.__schnautz!.H.peer!;
    peer.on('disconnected', () => w.__order.push('getrennt'));
    peer.on('open', () => w.__order.push('angemeldet'));
    const send = window.fetch;
    window.fetch = (...a) => {
      if (String(a[0]).endsWith('/rpc/tisch_melden')) w.__order.push('Tisch');
      return send(...a);
    };
  });
  const order = () => host.evaluate(() => (window as unknown as { __order: string[] }).__order);
  // Wie ein Handy im Hintergrund: Der Takt der Seite steht. Angehalten wird nur er, denn Chromium ohne Fenster friert
  // eine Seite nicht wirklich ein. Danach weckt sie ein Commit, wie nach dem Aufwachen
  await host.evaluate(() => clearInterval(window.__schnautz!.H.hb!));
  const before = (await order()).length;
  await guest.waitForTimeout(22_000);
  expect((await order()).length).toBe(before);
  const wake = async () => {
    await host.evaluate(() => window.__schnautz!.hostCommit());
    return (await order()).slice(before);
  };
  await expect.poll(wake, { timeout: 30_000 }).toEqual(expect.arrayContaining(['angemeldet', 'Tisch']));
  // Davor ging keine Meldung hinaus, vielleicht hätte den Tisch schon jemand anderes
  expect((await order()).slice(before, before + 3)).toEqual(['getrennt', 'angemeldet', 'Tisch']);
  await expect
    .poll(() => host.evaluate((id) => window.__schnautz?.H.st?.players.find((p) => p.id === id)?.online, gid), {
      timeout: 45_000,
    })
    .toBe(true);
  noLeak(net);
  expect(errors.list).toEqual([]);
});

test('W117: Beginnt die Partie um Coins, während die Frage zum Verlassen offen steht, fragt das Ja noch einmal', async ({
  browser,
}) => {
  const { errors, host, guest, gid, net } = await stakeLobby(browser);
  const fragen = async () => (await msgs(guest)).filter((m) => m.e === 'ask').map((m) => String(m.text));
  await frameSend(guest, { t: 'leave' });
  await expect.poll(fragen).toEqual(['Tisch wirklich verlassen?']);
  await frameSend(guest, { t: 'act', a: { type: 'ready' } });
  await startGame(host);
  await expect.poll(() => phase(guest)).toBe('swap');
  await expect.poll(async () => (await lastMatch(guest))?.own).toBe(true);
  // Das Ja galt der Lobby. Der Einsatz steht jetzt auf dem Spiel, das sagt erst die zweite Frage
  await frameSend(guest, { t: 'answer', yes: true });
  await expect.poll(async () => (await fragen())[1]).toContain('Deine 400 Coins Einsatz sind dann weg');
  expect(await phase(guest)).toBe('swap');
  await frameSend(guest, { t: 'answer', yes: true });
  await expect(guest.locator('#scr-start')).toBeVisible();
  await expect.poll(async () => (await mustView(host)).players.find((p) => p.id === gid)?.bot).toBe(true);
  expect(await fragen()).toHaveLength(2);
  noLeak(net);
  expect(errors.list).toEqual([]);
});
