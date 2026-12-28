/*
 * Gegen die KI am Handy: Von der Startseite in eine Lobby mit drei KIs, die gleich bei Spiel und Regeln aufgeht.
 * Spiel wählen, starten, der Tisch steht.
 * Normaler Tisch: Freie Plätze bleiben in der Lobby frei, der Start füllt sie mit KI.
 */
import { expect, test } from '@playwright/test';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  hostTable,
  menuConfirm,
  mustView,
  phone,
  START,
  startGame,
  view,
  waitForPhase,
} from './helpers';

test.afterEach(closeAll);

test('Gegen die KI: Lobby mit drei KIs, Spielwahl am Handy, Durak startet', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'host');
  await page.goto(START);
  // Am Handy liegen Name und Knöpfe im Bogen hinter „Tisch aufmachen“
  if (await page.locator('.playbtn').isVisible()) await page.click('.playbtn');
  await page.fill('#name', 'Tahna');
  await page.click('#btn-bots');
  await expect(page.locator('#scr-lobby')).toBeVisible();

  // Drei KIs sitzen schon, freie Plätze füllt die KI
  await expect.poll(async () => (await view(page))?.players.filter((p) => p.bot).length).toBe(3);
  expect((await mustView(page)).rules.fill).toBe(true);

  // Einmal gleich im Reiter Spiel und Regeln, der Startknopf steht dort
  await expect(page.locator('#ltab-game')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#lpane-game')).toBeVisible();
  await expect(page.locator('#lpane-table')).toBeHidden();
  await expect(page.locator('[data-act=lnext]')).toBeHidden();

  await page.click('[data-act=game][data-g=durak]');
  await expect.poll(async () => (await view(page))?.game).toBe('durak');
  await expect(page.locator('#scr-lobby .lgc.g-durak')).toHaveClass(/\bon\b/);
  await expect(page.locator('[data-act=start]')).toContainText('Durak starten');
  await page.click('[data-act=start]');

  await expect(page.locator('#scr-game')).toBeVisible();
  await waitForPhase(page, ['play'], 20_000);
  const v = await mustView(page);
  expect(v.game).toBe('durak');
  expect(v.players).toHaveLength(4);
  expect(errors.list).toEqual([]);
});

test('Neuer Tisch: freie Plätze bleiben bis zum Start frei, dann spielt die KI sie', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'host');
  await page.goto(START);
  if (await page.locator('.playbtn').isVisible()) await page.click('.playbtn');
  await page.fill('#name', 'Tahna');
  await page.click('#btn-host');
  await expect(page.locator('#scr-lobby')).toBeVisible();

  // Auffüllen ist an, in der Lobby sitzt trotzdem nur der Gastgeber. Jeder freie Platz sagt, dass beim Start die KI
  // kommt, der KI-Knopf bleibt
  const v0 = await mustView(page);
  expect(v0.rules.fill).toBe(true);
  expect(v0.players).toHaveLength(1);
  await expect(page.locator('#seats .lseat.empty')).toHaveCount(3);
  await expect(page.locator('#seats .lseat.empty .freek')).toHaveText(Array(3).fill('KI beim Start'));
  await expect(page.locator('#seats [data-act=addbot]')).toHaveCount(3);
  await expect(page.locator('.lfill .rt')).toHaveText('Freie Plätze beim Start mit KI füllen');
  await expect(page.locator('[data-rule=fill]')).toBeChecked();

  await chooseGame(page, 'shithead');
  // Allein sitzen sperrt den Start nicht, der Knopf sagt, wer spielt
  const start = page.locator('[data-act=start]');
  await expect(start).toContainText('Shithead starten');
  await expect(start).toContainText('zu viert, 3 KI');
  await expect(page.locator('#lline')).toHaveText('Die 3 freien Plätze spielt die KI.');
  await startGame(page);

  await expect(page.locator('#scr-game')).toBeVisible();
  await waitForPhase(page, ['swap']);
  const v = await mustView(page);
  expect(v.players).toHaveLength(4);
  expect(v.players[0].id).toBe(v.host);
  expect(v.players.filter((p) => p.bot)).toHaveLength(3);
  expect(errors.list).toEqual([]);
});

test('Regeln und Updates laden nach: Sticker auf der Startseite, Menü in der Lobby, fünf Tipps aufs Dev-Menü', async ({
  browser,
}) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'host');
  await page.goto(START);
  // Der Spiel-Sticker öffnet die Regeln gleich beim richtigen Spiel (src/ui/lazy.ts lädt sie nach)
  await page.click('[data-act=rulestab][data-g=durak]');
  await expect(page.locator('#modal .rules.g-durak')).toBeVisible();
  await expect(page.locator('#modal .rtab[aria-pressed=true]')).toContainText('Durak');
  // Reiterwechsel im offenen Fenster
  await page.click('#modal .rtab[data-g=cabo]');
  await expect(page.locator('#modal .rules.g-cabo')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal .paper')).toHaveCount(0);

  if (await page.locator('.playbtn').isVisible()) await page.click('.playbtn');
  await page.fill('#name', 'Tahna');
  await page.click('#btn-bots');
  await expect(page.locator('#scr-lobby')).toBeVisible();
  // Updates aus dem Menü: Das Menü geht zu, das Fenster zeigt die Versionen
  await page.click('#btn-menu');
  await page.click('#menu-updates');
  await expect(page.locator('#modal .updates .relh').first()).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();
  const foot = page.locator('#modal [data-act=devtap]');
  for (let i = 0; i < 5; i++) await foot.click();
  await expect(page.locator('#modal .devm')).toBeVisible();
  expect(errors.list).toEqual([]);
});

test('Menü ⋯: feste Reihenfolge, der Bogen Ton schaltet Ton und Soundboard, Bedienung hat nichts zum Hören', async ({
  browser,
}) => {
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'host');
  await page.goto(START);
  if (await page.locator('.playbtn').isVisible()) await page.click('.playbtn');
  await page.fill('#name', 'Tahna');
  await page.click('#btn-bots');
  await expect(page.locator('#scr-lobby')).toBeVisible();
  await page.click('#btn-menu');
  const items = await page.locator('#menu .mi:visible').allTextContents();
  expect(items.map((t) => t.trim())).toEqual([
    'Einladen',
    'Regeln',
    'Bestenliste',
    'Melden oder blockieren',
    'Ton',
    'Bedienung',
    'Design',
    'Updates',
    'Tisch auflösen',
  ]);
  // Keine Schalter mehr direkt im Menü
  await expect(page.locator('#menu [role=switch]')).toHaveCount(0);
  await page.click('#menu-tone');
  await expect(page.locator('#menu')).toBeHidden();
  const sheet = page.locator('#modal .paper.sound');
  await expect(sheet.locator('.dlg-title')).toHaveText('Ton');
  const muted = () => page.evaluate(() => window.__schnautz?.App.muted);
  const sbOff = () => page.evaluate(() => window.__schnautz?.App.sbOff);
  const sound = sheet.locator('input[data-act=sound]');
  await expect(sound).toBeChecked();
  await sound.uncheck();
  expect(await muted()).toBe(true);
  await sound.check();
  expect(await muted()).toBe(false);
  const sb = sheet.locator('input[data-act=sbtoggle]');
  await expect(sb).toBeChecked();
  await sb.uncheck();
  expect(await sbOff()).toBe(true);
  await expect(sheet.locator('[data-pref=volume]')).toBeVisible();
  await expect(sheet).toContainText('Ton bei deinem Zug');
  await sheet.locator('.seg[data-pref=turnTone][data-v=off]').click();
  await expect(sheet.locator('.seg[data-pref=turnTone][data-v=off]')).toHaveAttribute('aria-pressed', 'true');
  // Nach dem Neuöffnen steht alles noch so
  await page.click('#modal [data-act=closemodal]');
  await page.click('#btn-menu');
  await page.click('#menu-tone');
  await expect(sheet.locator('input[data-act=sbtoggle]')).not.toBeChecked();
  await expect(sheet.locator('.seg[data-pref=turnTone][data-v=off]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#modal [data-act=closemodal]');
  await page.click('#btn-menu');
  await page.click('#menu-prefs');
  const prefs = page.locator('#modal .paper.prefs');
  await expect(prefs.locator('.dlg-title')).toHaveText('Bedienung');
  await expect(prefs.locator('[data-pref=volume], [data-pref=turnTone], [data-act=sound]')).toHaveCount(0);
  await expect(prefs.locator('[data-pref=calm]').first()).toBeVisible();
  expect(errors.list).toEqual([]);
});

test('Langsames Netz: der Ladebildschirm steht sofort und geht erst mit dem Haupt-CSS', async ({ browser }) => {
  const page = await (await phone(browser)).newPage();
  const tbCut = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tb-cut'));
  // CSS kommt nach 2 s, Skripte nach 3 s
  await page.route(/\.(css|js)$/, async (r) => {
    await new Promise((ok) => setTimeout(ok, r.request().url().endsWith('.css') ? 2000 : 3000));
    await r.continue();
  });
  await page.goto(START, { waitUntil: 'commit' });
  // Das Haupt-CSS blockiert das erste Bild nicht (vite.config.ts): Der Ladebildschirm ist gezeichnet, bevor es da ist
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType('paint').length), { timeout: 1500 })
    .toBeGreaterThan(0);
  expect(await tbCut()).toBe('');
  await expect(page.locator('#boot')).toHaveClass(/^(?!.*\boff\b)/);
  // Weg geht er erst mit dem Haupt-CSS, die Startseite blitzt also nie ungestylt auf
  await expect(page.locator('#boot')).toHaveClass(/\boff\b/, { timeout: 15_000 });
  expect(await tbCut()).not.toBe('');
});

test('Einladungslink: ganzer Link im Codefeld, neuer Link im offenen Tab, getippter Name bleibt', async ({
  browser,
}) => {
  const errors = new Errors();
  const page = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  await page.goto(START);
  await page.fill('#joincode', 'Komm an den Tisch: https://tnd00.github.io/schnautz/#k7q2m');
  await expect(page.locator('#joincode')).toHaveValue('K7Q2M');
  // Ein ganzer Code oben: Der Knopf zum Beitreten steht im Formular und nennt den Tisch
  await expect(page.locator('#btn-join')).toHaveText('An Tisch K7Q2M');

  await page.fill('#name', 'Lena');
  await page.evaluate(() => (location.hash = '#ABCDE'));
  await expect(page.locator('#joincode')).toHaveValue('ABCDE');
  await expect(page.locator('#btn-join')).toHaveText('An den Tisch');
  await expect(page.locator('#name')).toHaveValue('Lena');
  expect(errors.list).toEqual([]);
});

test('Namensfeld: Emojis und Zeichen kommen nicht hinein, der Cursor bleibt, wo er war', async ({ browser }) => {
  const errors = new Errors();
  const page = errors.watch(await (await desktop(browser)).newPage(), 'gast');
  await page.goto(START);
  const name = page.locator('#name');
  await name.click();
  await page.keyboard.type('Anna-Lena ★ & Jörg_2');
  await expect(name).toHaveValue('Anna-Lena  Jörg2');
  await name.fill('Tina');
  await name.evaluate((el: HTMLInputElement) => el.setSelectionRange(2, 2));
  await page.keyboard.insertText('🎉');
  await page.keyboard.type('x');
  await expect(name).toHaveValue('Tixna');
  // Einfügen aus der Zwischenablage kommt genauso an
  await name.fill('👑 Kalle');
  await expect(name).toHaveValue(' Kalle');
  expect(errors.list).toEqual([]);
});

test('Bildschirm bleibt an: beim Gastgeber ab der Lobby, frei nach dem Verlassen', async ({ browser }) => {
  const errors = new Errors();
  const ctx = await desktop(browser);
  // Ohne echtes Gerät: wakeLock nachbauen und mitschreiben, was angefragt und freigegeben wird
  await ctx.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { __wl: string[] }).__wl = log;
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: () => {
          log.push('req');
          const t = new EventTarget() as EventTarget & { release: () => Promise<void> };
          t.release = () => {
            log.push('rel');
            t.dispatchEvent(new Event('release'));
            return Promise.resolve();
          };
          return Promise.resolve(t);
        },
      },
    });
  });
  const host = errors.watch(await ctx.newPage(), 'host');
  const wl = () => host.evaluate(() => (window as unknown as { __wl: string[] }).__wl.join(','));
  await hostTable(host, 'Tahna');
  await expect.poll(wl).toBe('req');
  await menuConfirm(host, '#menu-leave');
  await expect(host.locator('#scr-start')).toBeVisible();
  await expect.poll(wl).toBe('req,rel');
  expect(errors.list).toEqual([]);
});

test('Im Browser lädt nichts aus der App: kein Stück für Vibration oder Nachladen', async ({ browser }) => {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  const native: string[] = [];
  page.on('request', (r) => {
    if (/\/(haptics|updater|web)-[^/]*\.js/.test(r.url())) native.push(r.url());
  });
  await hostTable(page, 'Anton');
  await expect(page.locator('#scr-lobby')).toBeVisible();
  expect(native).toEqual([]);
});

test('Startseite C: Leiste der Spiele, Beitreten mit Code fragt im Bogen nur den Namen', async ({ browser }) => {
  const errors = new Errors();
  const ctx = await phone(browser);
  await ctx.addInitScript(() => localStorage.setItem('schnautz:name', '"Lena"'));
  const page = errors.watch(await ctx.newPage(), 'gast');
  await page.goto(START);
  // Seit 2.38.0 mit Klingelstreich: zehn Spiele in den Gruppen Karten und Würfel
  await expect(page.locator('#st-games [data-act=rulestab]')).toHaveCount(10);
  await expect(page.locator('#st-games .st-cat-l')).toHaveText(['Karten', 'Würfel']);
  await expect(page.locator('.playbtn')).toContainText('2 bis 8 Leute, ohne Anmeldung');
  // Halber Code: kein Bogen, das Feld wackelt
  await page.fill('#joincode', 'K7Q');
  await page.click('#btn-code');
  await expect(page.locator('.toast').first()).toContainText('fünf Zeichen');
  await expect(page.locator('body')).not.toHaveClass(/startform/);
  await page.fill('#joincode', 'k7q2m');
  await page.click('#btn-code');
  await expect(page.locator('body')).toHaveClass(/joining/);
  await expect(page.locator('#name')).toBeFocused();
  await expect(page.locator('#name')).toHaveValue('Lena');
  await expect(page.locator('#btn-host')).toBeHidden();
  await expect(page.locator('#btn-bots')).toBeHidden();
  await expect(page.locator('#btn-join')).toHaveText('An Tisch K7Q2M');
  // Schließen und „Tisch aufmachen“: wieder der normale Bogen
  await page.click('.startx');
  await page.click('.playbtn');
  await expect(page.locator('body')).not.toHaveClass(/joining/);
  await expect(page.locator('#btn-host')).toBeVisible();
  await expect(page.locator('#btn-bots')).toBeVisible();
  expect(errors.list).toEqual([]);
});

test('Startseite C: mit Spielen im Bau drei Kategorien, jede mit ihren Spielen', async ({ browser }) => {
  const ctx = await phone(browser);
  await ctx.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  const page = await ctx.newPage();
  await page.goto(START);
  await expect(page.locator('#st-games .st-cat-l')).toHaveText(['Karten', 'Würfel', 'Brett']);
  await expect(page.locator('#st-games .st-cat').nth(1).locator('[data-g=pasch]')).toBeVisible();
  await expect(page.locator('#st-games .st-cat').nth(2).locator('[data-g=raus]')).toBeVisible();
});
