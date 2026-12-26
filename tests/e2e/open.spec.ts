/*
 * Offene Tische (2.16): Verzeichnis, Beitritt aus der Liste, Namensfilter, Kurzsprüche, Blockieren, Neuladen und
 * Auflösen. Das Verzeichnis in Supabase (src/net/directory.ts) fängt jeder Kontext per Route ab, nichts geht ins
 * echte Netz. Auf localhost ruft das Spiel das Verzeichnis nur mit dem Schlüssel schnautz:dirtest.
 */
import { createHash } from 'node:crypto';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  closeAll,
  desktop,
  Errors,
  hostTable,
  joinTable,
  menuConfirm,
  mustView,
  myId,
  playerCount,
  START,
  startGame,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

interface Rpc {
  name: string;
  body: Record<string, unknown>;
}

/** Was ein Kontext beim Verzeichnis anfragt, und was der Stub antwortet */
interface Stub {
  calls: Rpc[];
  /** Jede Anfrage an supabase.co, auch solche, die die Route nicht sieht */
  net: string[];
  rows: unknown[];
  banned: string[];
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

async function stubDir(ctx: BrowserContext, dirtest = true): Promise<Stub> {
  const s: Stub = { calls: [], net: [], rows: [], banned: [] };
  if (dirtest) await ctx.addInitScript(() => localStorage.setItem('schnautz:dirtest', '"1"'));
  ctx.on('request', (r) => {
    if (r.url().includes('supabase.co') && r.method() !== 'OPTIONS') s.net.push(r.url());
  });
  await ctx.route(
    (u) => u.hostname.endsWith('supabase.co'),
    async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const name = req.url().split('/rpc/')[1] ?? req.url();
      let body: Record<string, unknown> = {};
      try {
        body = (req.postDataJSON() as Record<string, unknown>) ?? {};
      } catch {
        // kein JSON
      }
      s.calls.push({ name, body });
      if (name === 'tisch_melden') return route.fulfill({ headers: CORS, json: { gesperrt: s.banned } });
      if (name === 'offene_tische') return route.fulfill({ headers: CORS, json: s.rows });
      return route.fulfill({ status: 204, headers: CORS });
    },
  );
  return s;
}

const named = (s: Stub, name: string): Rpc[] => s.calls.filter((c) => c.name === name);

/** Gastgeber mit Stub, Tisch eröffnet und offen geschaltet */
async function openHost(browser: Browser, errors?: Errors): Promise<{ host: Page; stub: Stub; code: string }> {
  const ctx = await desktop(browser);
  const stub = await stubDir(ctx);
  const page = await ctx.newPage();
  const host = errors ? errors.watch(page, 'host') : page;
  const code = await hostTable(host, 'Tahna');
  await turnFor(host, 30);
  await host.click('#btn-open');
  await expect(host.locator('#btn-open')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => host.evaluate(() => window.__schnautz?.App.view?.rules.open)).toBe(true);
  return { host, stub, code };
}

/** Ohne Zeitlimit geht ein offener Tisch nicht auf (W62), hostTable schaltet es aber aus: längste Stufe setzen */
async function turnFor(host: Page, secs: number): Promise<void> {
  await host.evaluate((t) => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: t } });
    if (e) throw new Error(JSON.stringify(e));
    s.hostCommit();
  }, secs);
}

/** Gast mit eigenem Kontext und Stub */
async function guestPage(browser: Browser, dirtest = true): Promise<{ page: Page; stub: Stub }> {
  const ctx = await desktop(browser);
  const stub = await stubDir(ctx, dirtest);
  return { page: await ctx.newPage(), stub };
}

/** Partie starten und warten, bis alle am Tisch sind */
async function startAll(host: Page, guests: Page[]): Promise<void> {
  await startGame(host);
  for (const p of [host, ...guests]) await expect(p.locator('#scr-game')).toBeVisible();
}

/** Gerätekennung eines Platzes, wie `page` sie sieht. Der Gastgeber schreibt sie erst beim nächsten Commit in die Ansicht */
async function dhOf(page: Page, name: string, host: Page): Promise<string> {
  let dh = '';
  await expect
    .poll(async () => {
      await host.evaluate(() => window.__schnautz?.hostCommit());
      dh = (await view(page))?.players.find((p) => p.name === name)?.dh ?? '';
      return dh;
    })
    .toMatch(/^[0-9a-f]{16}$/);
  return dh;
}

/** Verlauf und Chat aufmachen, falls er nicht ohnehin daneben steht */
async function openLog(page: Page): Promise<void> {
  if (!(await page.locator('#chatform').isVisible())) await page.click('#logfab');
  await expect(page.locator('#chatform')).toBeVisible();
}

async function sendQuick(page: Page, text: string): Promise<void> {
  await openLog(page);
  await page.click('#chatquick');
  await page.locator('#modal .oquicks button', { hasText: text }).click();
  await expect(page.locator('#modal .oquicks')).toHaveCount(0);
}

const hostChat = (host: Page, text: string): Promise<void> =>
  host.evaluate((t) => {
    const w = window.__schnautz!;
    const e = w.act(w.H.st!, w.App.me, { type: 'chat', text: t });
    if (e) throw new Error(String(e));
    w.hostCommit();
  }, text);

const chatsIn = async (page: Page): Promise<string[]> =>
  ((await view(page))?.log ?? []).flatMap((e) => (e.k === 'chat' ? [e.text] : []));

test('Gastgeber schaltet den Tisch offen, der Eintrag kommt mit allen zwölf Angaben', async ({ browser }) => {
  const errors = new Errors();
  const { host, stub, code } = await openHost(browser, errors);
  await expect(host.locator('#lc-note')).toContainText('Liste');
  await expect.poll(() => named(stub, 'tisch_melden').length, { timeout: 10_000 }).toBeGreaterThan(0);
  const body = named(stub, 'tisch_melden')[0].body;
  expect(Object.keys(body).sort()).toEqual(
    [
      'p_code',
      'p_schluessel',
      'p_spiel',
      'p_frei',
      'p_plaetze',
      'p_laeuft',
      'p_gastgeber',
      'p_version',
      'p_kennung',
      'p_leute',
      'p_geraet',
      // 2.30: Schlüssel der Gäste, die nach einem Absturz übernehmen dürften
      'p_nachfolger',
      // W57: nur mit Abweichungen vom Standard (die Testhilfe schaltet etwa das Zeitlimit aus)
      ...('p_regeln' in body ? ['p_regeln'] : []),
    ].sort(),
  );
  // W45: Der Server rechnet die Kennung aus der Gerätekennung nach (erste 16 Hex von SHA-256)
  expect(body.p_kennung).toBe(createHash('sha256').update(String(body.p_geraet)).digest('hex').slice(0, 16));
  const v = await mustView(host);
  if ('p_regeln' in body)
    expect(body.p_regeln).toEqual(expect.arrayContaining([expect.stringMatching(/^[A-Za-z0-9_.=]{1,24}$/)]));
  expect(body.p_code).toBe(code);
  expect(body.p_frei).toBe(Math.max(2, Math.min(v.rules.seats, 8)) - v.players.filter((p) => !p.bot).length);
  expect(body.p_kennung).toMatch(/^[0-9a-f]{16}$/);
  expect(body.p_schluessel).toMatch(/^[0-9a-f]{24}$/);
  expect(body.p_spiel).toBe(v.game);
  expect(body.p_laeuft).toBe(false);
  expect(body.p_gastgeber).toBe('Tahna');
  expect(body.p_leute).toEqual([body.p_kennung]);
  expect(body.p_nachfolger).toEqual([]);
  expect(errors.list).toEqual([]);
});

test('Gast tritt aus der Liste an den offenen Tisch', async ({ browser }) => {
  const errors = new Errors();
  const { host, code } = await openHost(browser, errors);
  const g = await guestPage(browser);
  const guest = errors.watch(g.page, 'gast');
  const game = (await mustView(host)).game;
  g.stub.rows = [{ code, spiel: game, frei: 1, plaetze: 2, laeuft: false, gastgeber: 'Tahna', kennung: '' }];
  await guest.goto(START);
  await startReady(guest);
  await guest.fill('#name', 'Lena');
  await guest.click('#btn-open-list');
  const row = guest.locator('#modal .otables .orow', { hasText: 'Tahna' });
  await expect(row).toBeVisible();
  expect(named(g.stub, 'offene_tische')[0]?.body).toHaveProperty('p_version');
  await row.locator('[data-o=join]').click();
  await expect(guest.locator('#scr-lobby')).toBeVisible();
  expect(await guest.evaluate(() => window.__schnautz?.App.code)).toBe(code);
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Lena']);
  expect(errors.list).toEqual([]);
});

/** Zumachen über act am Gastgeber, Ergebnis ist der Ablehnungscode oder null */
const closeOpen = (host: Page): Promise<string | null> =>
  host.evaluate(() => {
    const s = window.__schnautz!;
    const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { open: false } });
    s.hostCommit();
    return e ? e.e : null;
  });

test('W70: Freund mit Code sperrt nicht, wer aus der Liste kommt, sperrt bis er geht', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: friend } = await guestPage(browser);
  await joinTable(friend, code, 'Ben');
  await expect.poll(() => playerCount(host)).toBe(2);
  expect((await mustView(host)).rules.locked).toBeUndefined();

  const g = await guestPage(browser);
  const game = (await mustView(host)).game;
  g.stub.rows = [{ code, spiel: game, frei: 1, plaetze: 3, laeuft: false, gastgeber: 'Tahna', kennung: '' }];
  await g.page.goto(START);
  await startReady(g.page);
  await g.page.fill('#name', 'Lena');
  await g.page.click('#btn-open-list');
  await g.page.locator('#modal .otables .orow', { hasText: 'Tahna' }).locator('[data-o=join]').click();
  await expect(g.page.locator('#scr-lobby')).toBeVisible();
  await expect.poll(async () => (await view(host))?.rules.locked).toBe(true);
  const v = await mustView(host);
  expect(v.players.filter((p) => p.stranger).map((p) => p.name)).toEqual(['Lena']);
  expect(await closeOpen(host)).toBe('open.locked');

  await menuConfirm(g.page, '#menu-leave');
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Ben']);
  expect((await mustView(host)).rules.locked).toBeUndefined();
  expect(await closeOpen(host)).toBeNull();
  await expect.poll(async () => (await view(friend))?.rules.open).toBe(false);
});

test('Startseite: Vorschau zeigt offene Tische, ein Tipp tritt bei wie aus der Liste', async ({ browser }) => {
  const errors = new Errors();
  const { host, code } = await openHost(browser, errors);
  const g = await guestPage(browser);
  const guest = errors.watch(g.page, 'gast');
  const game = (await mustView(host)).game;
  const other = { spiel: 'durak', frei: 2, plaetze: 4, laeuft: true, gastgeber: 'Blockiert', kennung: 'aaaa' };
  g.stub.rows = [
    { ...other, code: 'ZZZZ1' },
    { code, spiel: game, frei: 1, plaetze: 2, laeuft: false, gastgeber: 'Tahna', kennung: '' },
    { ...other, code: 'ZZZZ2', gastgeber: 'Mira', kennung: 'bbbb' },
  ];
  // Blockierte Gastgeber fehlen wie im Bogen
  await g.page.addInitScript(() => localStorage.setItem('schnautz:blocked', '["aaaa"]'));
  await guest.goto(START);
  await startReady(guest);
  await expect(guest.locator('#st-open')).toHaveAttribute('data-n', '2');
  await expect(guest.locator('#wg-live')).toContainText('2 offen');
  await expect(guest.locator('#btn-open-list')).toHaveText('Alle 2 ansehen');
  // Lobby vor laufend: der offene Tisch von Tahna steht oben
  const rows = guest.locator('#wg-rows .ojoin');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Tahna');
  await guest.fill('#name', 'Lena');
  await rows.first().click();
  await expect(guest.locator('#scr-lobby')).toBeVisible();
  expect(await guest.evaluate(() => window.__schnautz?.App.code)).toBe(code);
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Lena']);
  expect(errors.list).toEqual([]);
});

test('Startseite ohne Verzeichnis: Leerzustand und keine Anfrage', async ({ browser }) => {
  const g = await guestPage(browser, false);
  await g.page.goto(START);
  await startReady(g.page);
  await expect(g.page.locator('#wg-rows .wg-empty')).toHaveText(
    'Gerade ist kein Tisch offen. Mach doch selbst einen auf!',
  );
  await expect(g.page.locator('#btn-open-list')).toBeHidden();
  expect(g.stub.net).toEqual([]);
});

test('Privater Tisch (W88): gesperrter Name kommt nicht herein, gesperrtes Wort nicht in den Chat', async ({
  browser,
}) => {
  const host = await (await desktop(browser)).newPage();
  const code = await hostTable(host, 'Tahna');
  const { page: guest } = await guestPage(browser);
  await guest.goto(`${START}#${code}`);
  await startReady(guest);
  await guest.fill('#name', 'Hurensohn');
  await guest.click('#btn-join');
  const no = 'So ein Name bleibt hier draußen. Such dir einen anderen aus.';
  await expect(guest.locator('#toasts')).toContainText(no);
  // „Zurück an den Tisch“ prüft hier niemand, das entscheidet der Gastgeber: Ohne eigenen Platz lehnt er ab
  await guest.evaluate((c) => {
    const gs = { code: c, pid: 'p-0123456789ab', key: 'k-0123456789ab', name: 'Hurensohn', ts: Date.now() };
    localStorage.setItem('schnautz:guest', JSON.stringify(gs));
  }, code);
  await guest.reload();
  await startReady(guest);
  await guest.click('[data-act=resumeguest]');
  await expect(guest.locator('#start-err')).toHaveText(no);
  expect(await playerCount(host)).toBe(1);
  // Die Einladung bleibt, mit einem anderen Namen geht es gleich weiter
  await guest.fill('#name', 'Lena');
  await guest.click('#btn-join');
  await expect.poll(() => playerCount(host)).toBe(2);
  await startAll(host, [guest]);

  for (const page of [guest, host]) {
    await openLog(page);
    await page.fill('#chatin', 'du Arschloch');
    await page.press('#chatin', 'Enter');
    await expect(page.locator('#toasts')).toContainText('So ein Wort bleibt hier draußen.');
  }
  await guest.waitForTimeout(700);
  await guest.fill('#chatin', 'Na warte');
  await guest.press('#chatin', 'Enter');
  await expect.poll(() => chatsIn(host)).toEqual(['Na warte']);
});

test('Gastgeber mit gesperrtem Namen (W88): Aufmachen geht nicht, ein Tisch von vorher lässt sich fortsetzen', async ({
  browser,
}) => {
  const ctx = await desktop(browser);
  const host = await ctx.newPage();
  await host.goto(START);
  await startReady(host);
  await host.fill('#name', 'Hurensohn');
  await host.click('#btn-host');
  await expect(host.locator('#toasts')).toContainText('So ein Name bleibt hier draußen.');
  expect(await host.evaluate(() => window.__schnautz?.App.role ?? null)).toBeNull();

  const code = await hostTable(host, 'Tahna');
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.App.name = s.H.st!.players[0].name = 'Hurensohn';
    s.hostCommit();
  });
  await host.close();
  const back = await ctx.newPage();
  await back.goto(START);
  await startReady(back);
  await back.click('[data-act=resumehost]');
  await expect(back.locator('#scr-lobby')).toBeVisible();
  expect(await back.evaluate(() => window.__schnautz?.App.code)).toBe(code);
});

test('Beitritt aus der Liste an einen privaten Tisch wird abgewiesen', async ({ browser }) => {
  const host = await (await desktop(browser)).newPage();
  const code = await hostTable(host, 'Tahna');
  const g = await guestPage(browser);
  const game = (await mustView(host)).game;
  g.stub.rows = [{ code, spiel: game, frei: 1, plaetze: 2, laeuft: false, gastgeber: 'Tahna', kennung: '' }];
  await g.page.goto(START);
  await startReady(g.page);
  await g.page.fill('#name', 'Lena');
  await g.page.click('#btn-open-list');
  await g.page.locator('#modal .otables .orow [data-o=join]').click();
  await expect(g.page.locator('#start-err')).toHaveText('Dieser Tisch ist nicht mehr offen.');
  expect(await playerCount(host)).toBe(1);
});

test('Liste ohne Namen angetippt, Name nachgetragen: ein privater Tisch weist trotzdem ab', async ({ browser }) => {
  const host = await (await desktop(browser)).newPage();
  const code = await hostTable(host, 'Tahna');
  const g = await guestPage(browser);
  const game = (await mustView(host)).game;
  g.stub.rows = [{ code, spiel: game, frei: 1, plaetze: 2, laeuft: false, gastgeber: 'Tahna', kennung: '' }];
  await g.page.goto(START);
  await startReady(g.page);
  await g.page.fill('#name', '');
  await g.page.click('#btn-open-list');
  await g.page.locator('#modal .otables .orow [data-o=join]').click();
  // Ohne Namen kein Beitritt, der Code steht aber im Feld
  await expect(g.page.locator('#joincode')).toHaveValue(code);
  expect(await g.page.evaluate(() => window.__schnautz?.App.role ?? null)).not.toBe('guest');
  await g.page.fill('#name', 'Lena');
  await g.page.click('#btn-join');
  await expect(g.page.locator('#start-err')).toHaveText('Dieser Tisch ist nicht mehr offen.');
});

test('Anstößiger Name kommt nicht an den offenen Tisch, die Einladung bleibt', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: guest } = await guestPage(browser);
  await guest.goto(`${START}#${code}`);
  await startReady(guest);
  await guest.fill('#name', 'Hurensohn');
  await guest.click('#btn-join');
  await expect(guest.locator('#toasts')).toContainText('So ein Name bleibt hier draußen. Such dir einen anderen aus.');
  await expect(guest).toHaveURL(new RegExp(`#${code}$`));
  await expect(guest.locator('#joincode')).toHaveValue(code);
  expect(await playerCount(host)).toBe(1);
});

test('Am offenen Tisch gibt es nur Kurzsprüche', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: guest } = await guestPage(browser);
  await joinTable(guest, code, 'Lena');
  await startAll(host, [guest]);
  await openLog(guest);
  await expect(guest.locator('#chatin')).toBeHidden();
  await expect(guest.locator('#chatquick')).toBeVisible();

  await sendQuick(guest, 'Gut gespielt!');
  await expect(host.locator('#log')).toContainText('Gut gespielt!');
  expect(await chatsIn(host)).toEqual(['Gut gespielt!']);

  // Freier Text an der Oberfläche vorbei: Der Gastgeber lehnt ab, danach ein Kurzspruch als Marke für die Reihenfolge.
  // Zwischen zwei Chats eines Gasts verlangt der Gastgeber 600 ms (src/net/host.ts)
  const send = (text: string) =>
    guest.evaluate((t) => void window.__schnautz!.G.conn!.send({ t: 'act', a: { type: 'chat', text: t } }), text);
  await guest.waitForTimeout(700);
  await send('Freier Text 123');
  await guest.waitForTimeout(700);
  await send('Respekt.');
  await expect.poll(() => chatsIn(host)).toEqual(['Gut gespielt!', 'Respekt.']);
  await expect(host.locator('#log')).not.toContainText('Freier Text');
  await expect.poll(() => chatsIn(guest)).toEqual(['Gut gespielt!', 'Respekt.']);
});

test('Gast blockiert den Gastgeber: dessen Sprüche fehlen bei ihm, nicht bei anderen', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: lena } = await guestPage(browser);
  const { page: kalle } = await guestPage(browser);
  await joinTable(lena, code, 'Lena');
  await joinTable(kalle, code, 'Kalle');
  await expect.poll(() => playerCount(host)).toBe(3);
  await startAll(host, [lena, kalle]);
  await dhOf(lena, 'Tahna', host);

  await lena.click('#btn-menu');
  await lena.click('#menu-report');
  const row = lena.locator('#modal .oreport .orow', { hasText: 'Tahna' });
  await row.locator('[data-o=block]').click();
  await expect(row.locator('[data-o=block]')).toHaveText('Blockiert');
  await lena.locator('#modal [data-act=closemodal]').click();

  await hostChat(host, 'Na warte…');
  await expect(kalle.locator('#log')).toContainText('Na warte…');
  // Bei Lena kommt der Eintrag an, erscheint aber weder im Verlauf noch als Blase
  await expect.poll(() => chatsIn(lena)).toContain('Na warte…');
  await expect(lena.locator('#log')).not.toContainText('Na warte…');
  await expect(lena.locator('#fly .bubble', { hasText: 'Na warte…' })).toHaveCount(0);
});

test('Privater Tisch (W88): melden und blockieren aus dem Menü, auch nach dem Neuladen', async ({ browser }) => {
  const host = await (await desktop(browser)).newPage();
  const code = await hostTable(host, 'Tahna');
  const { page: lena, stub } = await guestPage(browser);
  await joinTable(lena, code, 'Lena');
  await startAll(host, [lena]);
  const dh = await dhOf(lena, 'Tahna', host);
  expect((await mustView(lena)).rules.open).toBeFalsy();

  await lena.click('#btn-menu');
  await lena.click('#menu-report');
  const row = lena.locator('#modal .oreport .orow', { hasText: 'Tahna' });
  const melden = async (): Promise<void> => {
    await row.locator('[data-o=rep]').click();
    await row.locator('[data-why=verhalten]').click();
  };
  await melden();
  await expect(lena.locator('#toasts')).toContainText('Danke, wir schauen es uns an.');
  expect(named(stub, 'meldung')[0].body).toMatchObject({ p_code: code, p_name: 'Tahna', p_gemeldet: dh });
  // Die Grenze der Datenbank ist erreicht
  await lena.route('**/rpc/meldung', (r) => r.fulfill({ status: 403, headers: CORS, json: { code: '42501' } }));
  await melden();
  await expect(lena.locator('#toasts')).toContainText('Du hast gerade schon viel gemeldet.');

  await row.locator('[data-o=block]').click();
  await expect(row.locator('[data-o=block]')).toHaveText('Blockiert');
  await lena.reload();
  await expect(lena.locator('#scr-game')).toBeVisible();
  await hostChat(host, 'Na warte…');
  await expect.poll(() => chatsIn(lena)).toContain('Na warte…');
  await expect(lena.locator('#log')).not.toContainText('Na warte…');
});

test('Gastgeber blockiert einen Gast mitten in der Partie, der Gast spielt weiter', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: guest } = await guestPage(browser);
  await joinTable(guest, code, 'Lena');
  await startAll(host, [guest]);
  await dhOf(host, 'Lena', host);
  const lena = await myId(guest);

  await host.click('#btn-menu');
  await host.click('#menu-report');
  await expect(host.locator('#modal .oreport .onote')).toHaveText(
    'Rauswerfen geht erst wieder vor der nächsten Partie.',
  );
  const row = host.locator('#modal .oreport .orow', { hasText: 'Lena' });
  await row.locator('[data-o=block]').click();
  await expect(row.locator('[data-o=block]')).toHaveText('Blockiert');

  // Ein Commit später sitzt Lena noch als Mensch am Tisch und spielt mit
  await hostChat(host, 'Hallo zusammen!');
  await expect.poll(() => chatsIn(guest)).toContain('Hallo zusammen!');
  const p = (await mustView(host)).players.find((x) => x.id === lena);
  expect(p).toMatchObject({ name: 'Lena', online: true });
  expect(p?.bot).toBeFalsy();
  await expect(guest.locator('#scr-game')).toBeVisible();
  await expect(guest.locator('#start-err')).toBeHidden();
});

test('Gastgeber lädt am offenen Tisch neu, der Gast sitzt wieder auf seinem Platz', async ({ browser }) => {
  const { host, code } = await openHost(browser);
  const { page: guest } = await guestPage(browser);
  await joinTable(guest, code, 'Lena');
  const lena = await myId(guest);
  await expect.poll(() => playerCount(host)).toBe(2);

  await host.reload();
  await expect(host.locator('#scr-lobby')).toBeVisible();
  expect(await host.evaluate(() => window.__schnautz?.App.code)).toBe(code);
  await expect.poll(async () => (await view(host))?.players.every((p) => p.online), { timeout: 40_000 }).toBe(true);
  expect((await mustView(host)).players.map((p) => p.id)).toContain(lena);
  expect((await mustView(host)).rules.open).toBe(true);
  expect(await myId(guest)).toBe(lena);
  await expect(guest.locator('#scr-lobby')).toBeVisible();
  await expect(guest.locator('#start-err')).toBeHidden();
});

test('2.30: Nach einem Absturz meldet der Nachfolger mit dem Schlüssel, den der Gastgeber für ihn angemeldet hat', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const { host, stub, code } = await openHost(browser);
  const { page: guest, stub: heir } = await guestPage(browser);
  await joinTable(guest, code, 'Lena', '&hostlost=3000');
  const last = (s: Stub) => named(s, 'tisch_melden').at(-1)?.body;
  await expect.poll(() => last(stub)?.p_nachfolger, { timeout: 30_000 }).toHaveLength(1);
  const own = last(stub)!.p_schluessel;
  const [key] = last(stub)!.p_nachfolger as string[];
  expect(key).toMatch(/^[0-9a-f]{24}$/);
  expect(key).not.toBe(own);
  // Der Gast bekommt ihn erst, wenn das Verzeichnis ihn sicher hat
  await expect.poll(() => guest.evaluate(() => window.__schnautz?.G.dirkey), { timeout: 30_000 }).toBe(key);

  await host.close();
  await expect.poll(() => named(heir, 'tisch_melden').length, { timeout: 60_000 }).toBeGreaterThan(1);
  const [first, second] = named(heir, 'tisch_melden').map((c) => c.body);
  expect(first).toMatchObject({ p_code: code, p_schluessel: key, p_gastgeber: 'Lena', p_nachfolger: [] });
  // Den Schlüssel kannte der alte Gastgeber, ab der zweiten Meldung gilt nur noch der eigene
  expect(first.p_neu).toMatch(/^[0-9a-f]{24}$/);
  expect(second.p_schluessel).toBe(first.p_neu);
  expect(second).not.toHaveProperty('p_neu');
});

test('Tisch auflösen meldet den Eintrag ab', async ({ browser }) => {
  const { host, stub, code } = await openHost(browser);
  await expect.poll(() => named(stub, 'tisch_melden').length, { timeout: 10_000 }).toBeGreaterThan(0);
  await menuConfirm(host, '#menu-leave');
  await expect.poll(() => named(stub, 'tisch_schliessen').map((c) => c.body.p_code)).toEqual([code]);
  const key = named(stub, 'tisch_melden')[0].body.p_schluessel;
  expect(named(stub, 'tisch_schliessen')[0].body.p_schluessel).toBe(key);
});

test('Privater Tisch fragt nie beim Verzeichnis an', async ({ browser }) => {
  // Gastgeber mit freigeschaltetem Verzeichnis (privat heißt trotzdem nie melden), Gast ohne
  const hctx = await desktop(browser);
  const hstub = await stubDir(hctx);
  const host = await hctx.newPage();
  const g = await guestPage(browser, false);
  const code = await hostTable(host, 'Tahna');
  await joinTable(g.page, code, 'Lena');
  await startAll(host, [g.page]);
  await hostChat(host, 'Hallo nach Prag!');
  await expect.poll(() => chatsIn(g.page)).toContain('Hallo nach Prag!');
  // Herzschlag des Gastgebers (dirSync) läuft alle paar Sekunden, einmal abwarten
  await host.waitForTimeout(6000);
  // Gelesen hat höchstens die Vorschau der Startseite vor dem Aufmachen, gemeldet wurde nichts
  expect(hstub.net.filter((u) => !u.endsWith('/offene_tische'))).toEqual([]);
  expect(g.stub.net).toEqual([]);
  expect(hstub.calls.filter((c) => c.name !== 'offene_tische')).toEqual([]);
});
