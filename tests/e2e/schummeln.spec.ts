/*
 * Schummeln bei Durak zwischen zwei Browsern: Schalter im Bogen, zweimal tippen legt Unpassendes, ein Tipp auf die Karte
 * am Tisch ertappt. Dazu passt der volle Tisch in jeder Größe. Regeln und Zufallspartien prüft tests/unit/schummeln*.
 * Mit SCHUMMEL_SHOTS=<ordner> legt er Aufnahmen ab.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Card } from '../../src/game/types';
import { axeCheck } from './axe';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  mustView,
  myId,
  phone,
  playerCount,
  reasonShown,
  startGame,
  waitForPhase,
  withSettings,
} from './helpers';

test.afterEach(closeAll);

const SHOTS = process.env.SCHUMMEL_SHOTS;
const bild = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const WARNUNG = 'Passt nicht. Noch ein Tipp und du schummelst.';

const schalter = (host: Page): Promise<void> =>
  withSettings(host, 'durak', async (sheet) => {
    const s = sheet.locator('input[data-dkrule=cheat]');
    await expect(s).not.toBeChecked();
    await s.locator('xpath=ancestor::label').click();
    await expect(s).toBeChecked();
    await bild(host, 'bogen');
  });

/** Feste Lage: Trumpf Herz, der Gastgeber hat mit Kreuz 7 angegriffen */
const lege = (host: Page, ich: Card[], andere: Card[]): Promise<void> =>
  host.evaluate(
    ([ich, andere]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const D = st.dk!;
      const [h, ...rest] = st.players.map((p) => p.id);
      D.trump = 'H6';
      D.deck = ['C6', 'S6', 'D6', 'H6'];
      D.P = { [h]: [...ich], ...Object.fromEntries(rest.map((id) => [id, [...andere]])) };
      Object.assign(D, { att: h, def: rest[0], table: [{ a: 'C7', by: h }], take: false, done: [], limit: 3 });
      delete D.fake;
      s.hostCommit();
    },
    [ich, andere] as const,
  );

test('der Gast schummelt per Doppelschritt, der Gastgeber ertappt ihn mit einem Tipp', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const gast = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'durak');
  await schalter(host);
  await joinTable(gast, code, 'Lena');
  await expect.poll(() => playerCount(host)).toBe(2);
  await startGame(host);
  await waitForPhase(gast, ['play']);
  await lege(host, ['SK', 'DD'], ['S9', 'DA', 'C10']);
  const wen = await myId(gast);
  const karte = gast.locator('#me .card[data-fk="hand:S9"]');
  await expect(karte).toHaveClass(/dim/);
  // Beim Nachziehen fliegt sie erst ein und ist so lange unsichtbar
  await expect(karte).toBeVisible();

  await reasonShown(gast, WARNUNG, () => karte.click({ force: true }));
  await bild(gast, 'warnung');
  expect((await mustView(gast)).dk?.table).toEqual([{ a: 'C7', by: await myId(host) }]);
  await gast.waitForTimeout(500);
  await karte.click({ force: true });
  await expect(host.locator('#center .dkpair .dkd')).toBeVisible();
  // Der Gast erfährt nie, was der Gastgeber weiß
  expect(await host.evaluate(() => window.__schnautz!.H.st!.dk!.fake)).toEqual(['S9']);
  expect(JSON.stringify(await mustView(gast))).not.toContain('"fake"');
  expect(JSON.stringify(await mustView(host))).not.toContain('"fake"');

  const falsch = host.locator('#center .dkd[data-act=dkcatch]');
  await expect(falsch).toHaveAttribute('aria-label', /ein Tipp beschuldigt Lena$/);
  await axeCheck(host, { include: '#center', disable: ['color-contrast'] });
  await host.waitForTimeout(600);
  await bild(host, 'verdacht');
  await falsch.click();
  await expect(gast.locator('#announce')).toContainText('Ertappt!');
  await bild(gast, 'ertappt');
  await expect.poll(async () => (await mustView(gast)).dk).toMatchObject({ take: true, table: [{ a: 'C7' }] });
  expect((await mustView(gast)).dk?.P[wen]).toContain('S9');

  // Der Angriff bleibt noch kurz liegen, dann räumt der Gastgeber ihn von selbst ab
  await host.locator('#me [data-act=dkpass]').click();
  await expect(gast.locator('#center .dktable .cnt')).toHaveText('Letzter Blick. War da was faul?');
  await bild(gast, 'hinsehen');
  await expect.poll(async () => (await mustView(gast)).dk?.table.length, { timeout: 8000 }).toBe(0);
  expect(errors.list).toEqual([]);
});

test('der Gast ertappt den Gastgeber, und nach dem Neuladen mitten im letzten Blick geht es weiter', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const gast = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'durak');
  await schalter(host);
  await joinTable(gast, code, 'Lena');
  await expect.poll(() => playerCount(host)).toBe(2);
  await startGame(host);
  await waitForPhase(gast, ['play']);
  await lege(host, ['SK'], ['S9', 'DA', 'C10']);
  const wer = await myId(host);
  await host.evaluate((id) => {
    const s = window.__schnautz!;
    const D = s.H.st!.dk!;
    D.table.push({ a: 'DD', by: id });
    D.fake = ['DD'];
    s.hostCommit();
  }, wer);
  const falsch = gast.locator('#center [data-act=dkcatch]').nth(1);
  await expect(falsch).toHaveAttribute('aria-label', /ein Tipp beschuldigt Tahna$/);
  await gast.waitForTimeout(600);
  await falsch.click();
  await expect(host.locator('#announce')).toContainText('Ertappt!');
  await expect.poll(async () => (await mustView(host)).dk?.P[wer]).toContain('DD');

  // Wer ertappt ist, legt nicht nach: Nimmt der Gast auf, bleibt nur noch der letzte Blick
  await gast.locator('#me [data-act=dktake]').click();
  await expect.poll(() => host.evaluate(() => !!window.__schnautz!.H.st!.dk!.end)).toBe(true);
  const runde = (await mustView(gast)).dk!.bout;
  await host.reload();
  await expect.poll(async () => (await mustView(gast)).dk?.bout, { timeout: 30_000 }).toBe(runde + 1);
  await expect
    .poll(() => host.evaluate(() => window.__schnautz?.H.st?.dk?.end ?? null), { timeout: 10_000 })
    .toBeNull();
  expect(errors.list).toEqual([]);
});

test('wer falsch liegt, darf in diesem Angriff niemanden mehr beschuldigen', async ({ browser }) => {
  const errors = new Errors();
  const host = errors.watch(await (await phone(browser)).newPage(), 'host');
  await hostTable(host, 'Tahna');
  await chooseGame(host, 'durak');
  await schalter(host);
  await fillWithBots(host, 3);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await waitForPhase(host, ['play']);
  await lege(host, ['SK', 'DD'], ['C8', 'DA', 'C10']);
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.H.st!.dk!.table[0].d = 'C8';
    s.hostCommit();
  });
  const karte = host.locator('#center .dkd[data-act=dkcatch]');
  await expect(karte).toBeVisible();
  await host.waitForTimeout(600);
  await karte.click();
  await expect(host.locator('#fly')).toContainText('Alles sauber');
  await bild(host, 'daneben');
  await expect(host.locator('#center [data-act=dkcatch]')).toHaveCount(0);
  expect(errors.list).toEqual([]);
});

test('voller Tisch mit Warnung und letztem Blick passt in jeder Größe', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await phone(browser)).newPage(), 'host');
  await hostTable(host, 'Tahna');
  await chooseGame(host, 'durak');
  await schalter(host);
  await fillWithBots(host, 6);
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(host);
  await waitForPhase(host, ['play']);
  await lege(host, ['SK', 'DD', 'C9', 'D9', 'S10'], ['DA', 'C10']);
  for (const ende of [false, true]) {
    await host.evaluate((ende) => {
      const s = window.__schnautz!;
      const D = s.H.st!.dk!;
      const by = s.H.st!.players[2].id;
      D.limit = 6;
      D.table = (['7', '8', 'B'] as const).flatMap((r) => [
        { a: `C${r}` as const, by, d: `H${r}` as const },
        { a: `S${r}` as const, by, d: `H${r === '7' ? '10' : r === '8' ? 'D' : 'K'}` as const },
      ]);
      // Lange genug für alle Größen, sonst räumt der Gastgeber ab
      if (ende) D.end = { id: -1, until: Date.now() + 60_000 };
      s.hostCommit();
    }, ende);
    for (const [width, height] of [
      [390, 844],
      [375, 548],
      [360, 640],
      [393, 660],
      [1280, 860],
    ]) {
      await host.setViewportSize({ width, height });
      await host.waitForTimeout(450);
      const name = `${ende ? 'blick' : 'voll'}-${width}x${height}`;
      await expect.poll(() => fitFindings(host, ['#me .actions', '#center']), { message: name }).toEqual([]);
      const zeile = await host.locator('#center .dktable .cnt').evaluate((e) => {
        const r = e.getBoundingClientRect();
        const t = e.closest('#center')!.getBoundingClientRect();
        return [r.left >= t.left - 1, r.right <= t.right + 1, e.getClientRects().length];
      });
      expect(zeile, name).toEqual([true, true, 1]);
      await bild(host, name);
    }
  }
  expect(errors.list).toEqual([]);
});
