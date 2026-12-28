/*
 * Lobby: Wer offline sitzt, bekommt beim Gastgeber dasselbe × wie eine KI und wird ohne Sperre entfernt. Rauswerfen
 * (2.11.1) gilt für alle, die online sind, und sperrt Name und Schlüssel an diesem Tisch. Und mit „Bewegung reduzieren“ rückt die
 * Handy-Lobby nach Reiterwechsel und Größenwechsel richtig zusammen. Mit einem Würfelspiel im Angebot (Hub 2.17) hat die
 * Spielwahl Reiter „Karten | Würfel“, beim Umschalten springt nichts.
 */
import { expect, test, type Page } from '@playwright/test';
import { APP_VERSION, cmpVersion } from '../../src/content/version';
import { GAME_SINCE, GAMES } from '../../src/game/games';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  hostTable,
  joinTable,
  lobbyTab,
  menuConfirm,
  mustView,
  START,
  startReady,
  view,
} from './helpers';

test.afterEach(closeAll);

test('× entfernt in der Lobby einen Menschen, der offline sitzt, ohne Sperre', async ({ browser }) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  const gctx = await desktop(browser);
  const guest = await gctx.newPage();
  await joinTable(guest, code, 'Lena');
  await expect
    .poll(async () => (await view(host))?.players.map((p) => `${p.name}:${p.online}`))
    .toEqual(['Tahna:true', 'Lena:true']);

  // Beim Gastgeber selbst gibt es nie ein ×
  const lena = host.locator('#seats .lseat', { hasText: 'Lena' });
  await expect(lena).toBeVisible();
  await expect(host.locator('#seats .lseat.is-me .lx')).toHaveCount(0);

  // Lena schließt den Browser, ihr Platz steht offline da. Der Gastgeber schließt die Verbindung
  // gleich mit, sonst merkt er es erst über den Herzschlag nach gut 16 Sekunden
  await gctx.close();
  await host.evaluate(() => {
    const w = window.__schnautz!;
    const id = w.H.st!.players.find((p) => p.name === 'Lena')!.id;
    w.H.conns.get(id)?.close();
  });
  await expect.poll(async () => (await view(host))?.players.find((p) => p.name === 'Lena')?.online).toBe(false);
  await expect(lena).toHaveClass(/\boff\b/);
  const x = lena.locator('[data-act=rmbot]');
  await expect(x).toHaveAttribute('aria-label', 'Lena entfernen');
  const box = await x.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(28);

  await x.click();
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna']);
  await expect(host.locator('#seats .lseat', { hasText: 'Lena' })).toHaveCount(0);
  expect((await mustView(host)).phase).toBe('lobby');
  expect(errors.list).toEqual([]);
});

/** Läuft ein Lobby-Bereich über (Inhalt unter der Startleiste) oder musste er in den Notbehelf fscroll? */
const paneTrouble = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#scr-lobby .lpane')]
      .filter((p) => p.getClientRects().length)
      .flatMap((p) => {
        const out: string[] = [];
        if (p.classList.contains('fscroll')) out.push(`${p.dataset.pane} fscroll`);
        if (p.scrollHeight > p.clientHeight + 1)
          out.push(`${p.dataset.pane} ${p.scrollHeight - p.clientHeight}px über`);
        return out;
      }),
  );

test('Bewegung reduzieren: Handy-Lobby passt nach Reiterwechsel und Größenwechsel', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const errors = new Errors();
  const host = errors.watch(await ctx.newPage(), 'host');
  await hostTable(host, 'Tahna');
  await chooseGame(host, 'shithead');
  // Acht Plätze, sieben davon KI: die vollste Lobby
  await host.evaluate(() => {
    const w = window.__schnautz!;
    const st = w.H.st!;
    w.act(st, w.App.me, { type: 'rules', rules: { seats: 8 } });
    while (st.players.length < 8 && !w.act(st, w.App.me, { type: 'addbot' }));
    w.hostCommit();
  });
  await expect.poll(async () => (await view(host))?.players.length).toBe(8);

  // Zweimal hin und her, der zweite Besuch eines Reiters zeigte früher die Stufe vom Besuch davor
  for (const tab of ['game', 'table', 'game'] as const) {
    await lobbyTab(host, tab);
    expect(await paneTrouble(host), `${tab} bei 390x844`).toEqual([]);
  }
  for (const size of [
    { width: 390, height: 721 },
    { width: 375, height: 548 },
    { width: 390, height: 780 },
  ]) {
    await host.setViewportSize(size);
    await expect
      .poll(() => paneTrouble(host), { message: `game nach Wechsel auf ${size.width}x${size.height}` })
      .toEqual([]);
    // Nicht nur irgendwann richtig: auch nach einem weiteren Reiterwechsel sofort
    await lobbyTab(host, 'table');
    await lobbyTab(host, 'game');
    expect(await paneTrouble(host), `game bei ${size.width}x${size.height}`).toEqual([]);
  }
  expect(errors.list).toEqual([]);
});

test('Spielwahl mit Reitern Karten und Würfel: springt nicht, folgt dem gewählten Spiel, auch beim Gast', async ({
  browser,
}) => {
  const errors = new Errors();
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const hctx = await browser.newContext(phone);
  await hctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  const host = errors.watch(await hctx.newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  await lobbyTab(host, 'game');
  const tab = (p: Page, c: string) => p.locator(`#rules-form .lcats [data-cat=${c}]`);
  await expect(tab(host, 'karten')).toHaveAttribute('aria-selected', 'true');
  // Höhe, Lage und Stufe der Spielwahl bleiben beim Umschalten gleich
  const shape = () =>
    host.evaluate(() => {
      const g = document.querySelector<HTMLElement>('#rules-form .lgames:not([data-off])')!;
      const r = g.getBoundingClientRect();
      return `${g.dataset.cat} ${Math.round(r.top)} ${Math.round(r.height)} ${document.querySelector('#lpane-game')!.className}`;
    });
  const before = await shape();
  await tab(host, 'wuerfel').click();
  expect(await shape()).toBe(before.replace('karten', 'wuerfel'));
  expect(await paneTrouble(host)).toEqual([]);
  await host.click('[data-act=game][data-g=pasch]');
  await expect.poll(async () => (await view(host))?.game).toBe('pasch');

  // Nach dem Blättern und erneuten Öffnen steht der Reiter wieder beim gewählten Spiel
  await tab(host, 'karten').click();
  await lobbyTab(host, 'table');
  await lobbyTab(host, 'game');
  await expect(tab(host, 'wuerfel')).toHaveAttribute('aria-selected', 'true');

  // Ein Gast ohne Dev-Schalter sieht Pasch als Wahl des Gastgebers, der Reiter steht auf Würfel
  const guest = errors.watch(await (await browser.newContext(phone)).newPage(), 'guest');
  await joinTable(guest, code, 'Lena');
  await expect.poll(async () => (await view(guest))?.game).toBe('pasch');
  await lobbyTab(guest, 'game');
  await expect(tab(guest, 'wuerfel')).toHaveAttribute('aria-selected', 'true');
  await expect(guest.locator('#rules-form .lgc.g-pasch')).toBeVisible();

  // Wählt der Gastgeber ein Kartenspiel, springt der Reiter beim Gast auf Karten (Pasch ist seit 2.17.0 für alle da)
  await tab(host, 'karten').click();
  await host.click('[data-act=game][data-g=durak]');
  await expect.poll(async () => (await view(guest))?.game).toBe('durak');
  await expect(tab(guest, 'karten')).toHaveAttribute('aria-selected', 'true');
  // Ohne Dev-Schalter nur, was es in dieser Version schon gibt
  const da = GAMES.filter((g) => cmpVersion(GAME_SINCE[g], APP_VERSION) <= 0);
  await expect(guest.locator('#rules-form .lgc')).toHaveCount(da.length);
  expect(errors.list).toEqual([]);
});

/** Beitreten mit Code und Name, das an diesem Tisch scheitern soll: zurück auf der Startseite mit Grund. */
async function joinFails(page: Page, code: string, name: string, why: string): Promise<void> {
  // Nur der Hash anders lädt die Seite nicht neu, der Code im Feld bliebe der alte
  await page.goto('about:blank');
  await page.goto(`${START}#${code}`);
  await startReady(page);
  await page.fill('#name', name);
  await page.click('#btn-join');
  await expect(page.locator('#start-err')).toHaveText(why);
  await expect(page.locator('#scr-lobby')).toBeHidden();
}

test('Rauswerfen: Gast fliegt mit Grund raus, Name und Schlüssel bleiben an diesem Tisch gesperrt', async ({
  browser,
}) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  const kalle = await (await desktop(browser)).newPage();
  await joinTable(kalle, code, 'Kalle');
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Kalle']);

  // Rückfrage, Abbrechen lässt Kalle sitzen
  const x = host.locator('#seats .lseat', { hasText: 'Kalle' }).locator('[data-act=kick]');
  await expect(x).toHaveAttribute('aria-label', 'Kalle rauswerfen');
  await x.click();
  await expect(host.locator('#modal')).toContainText('Kalle rauswerfen?');
  await host.click('#modal [data-act=closemodal]');
  expect((await mustView(host)).players.length).toBe(2);
  await x.click();
  await host.click('#cfm-ok');

  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna']);
  expect((await mustView(host)).log.at(-1)).toMatchObject({ k: 'kick', out: 'Kalle' });
  // Der Fokus landet auf dem frei gewordenen Platz
  await expect(host.locator('#seats .addseat').first()).toBeFocused();
  // Die Sperrliste bleibt beim Gastgeber
  expect(JSON.stringify(await mustView(host))).not.toContain('"ban"');

  const why = 'Der Gastgeber hat dich rausgeworfen. An diesen Tisch kommst du nicht mehr zurück.';
  await expect(kalle.locator('#scr-start')).toBeVisible();
  await expect(kalle.locator('#start-err')).toHaveText(why);
  expect(await kalle.evaluate(() => localStorage.getItem('schnautz:guest'))).toBeNull();

  // Gleicher Schlüssel (selber Tab) mit neuem Name, gleicher Name in einem frischen Browser: beides abgewiesen
  await joinFails(kalle, code, 'Neuer Name', why);
  const other = await (await desktop(browser)).newPage();
  await joinFails(other, code, 'KALLE', why);
  // Auch nach dem Neuladen des Gastgebers
  await host.reload();
  await expect(host.locator('#scr-lobby')).toBeVisible();
  await joinFails(other, code, 'kalle', why);
  expect((await mustView(host)).players.map((p) => p.name)).toEqual(['Tahna']);

  // Ein neuer Tisch des Gastgebers ist frei
  await menuConfirm(host, '#menu-leave');
  const code2 = await hostTable(host, 'Tahna');
  expect(code2).not.toBe(code);
  // Erst beitreten, wenn der neue Tisch erreichbar ist, sonst endet der Beitritt beim ersten peer-unavailable
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.live)).toBe(true);
  await kalle.goto('about:blank');
  await joinTable(kalle, code2, 'Kalle');
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Kalle']);
  expect(errors.list).toEqual([]);
});

test('Rauswerfen: die anderen sehen es, ein Namensvetter auf eigenem Platz bleibt nach dem Neuladen', async ({
  browser,
}) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const code = await hostTable(host, 'Tahna');
  const kalle = await (await desktop(browser)).newPage();
  await joinTable(kalle, code, 'Kalle');
  const twin = errors.watch(await (await desktop(browser)).newPage(), 'twin');
  await joinTable(twin, code, 'Kalle');
  await expect.poll(async () => (await view(host))?.players.map((p) => p.name)).toEqual(['Tahna', 'Kalle', 'Kalle 2']);

  await host.locator('#seats [data-act=kick][aria-label="Kalle rauswerfen"]').click();
  await host.click('#cfm-ok');
  await expect(twin.locator('#toasts')).toContainText('Tahna wirft Kalle raus. Tschüss!');

  // Gleicher getippter Name, aber eigener Schlüssel auf eigenem Platz: nicht gesperrt
  await twin.reload();
  await expect(twin.locator('#scr-lobby')).toBeVisible();
  await expect
    .poll(async () => (await view(host))?.players.map((p) => [p.name, p.online]))
    .toEqual([
      ['Tahna', true],
      ['Kalle 2', true],
    ]);
  await expect(twin.locator('#start-err')).toBeHidden();
  expect(errors.list).toEqual([]);
});
