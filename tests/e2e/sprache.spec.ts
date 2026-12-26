/*
 * Englisch am Tisch, gemischter Tisch: Gastgeber im deutschen Bau, Gast im englischen (VITE_LANG=en, eigener Port,
 * derselbe lokale PeerServer). Kurzsprüche reisen als Name (`ph`), KI-Sprüche als Kennung (`line`), jedes Gerät zeigt
 * sie in seiner Sprache. Freier Text bleibt überall gleich. Am offenen Tisch schreibt der Gastgeber den Text eines
 * Kurzspruchs selbst (Befund B1), freier Text unter einem Phrasennamen kommt nie an.
 * Den englischen Bau baut diese Datei selbst (beforeAll) nach PW_EN_DIST und serviert ihn auf PW_EN_PORT (Standard PW_PORT+1).
 */
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import DE_BOT from '../../src/content/botlines.json' with { type: 'json' };
import EN_BOT from '../../src/content/botlines.en.json' with { type: 'json' };
import DE_PA from '../../src/content/taunts/pasch.json' with { type: 'json' };
import EN_PA from '../../src/content/taunts/pasch.en.json' with { type: 'json' };
import { PHRASES as DE } from '../../src/content/texts/quick';
import { PHRASES as EN } from '../../src/content/texts/quick.en';
import { REPORT_TEXT as DE_REPORT } from '../../src/content/texts/report';
import { REPORT_TEXT as EN_REPORT } from '../../src/content/texts/report.en';
import { INVITE as DE_INVITE } from '../../src/content/texts/ui-docs';
import { INVITE as EN_INVITE } from '../../src/content/texts/ui-docs.en';
import { UPDATES_TEXT as DE_UPDATES } from '../../src/content/texts/updates';
import { UPDATES_TEXT as EN_UPDATES } from '../../src/content/texts/updates.en';
import { chooseGame, closeAll, fillWithBots, hostTable, joinTable, presetAt, startGame, view } from './helpers';
import type { GameKind } from '../../src/game/types';

const PORT = Number(process.env.PW_PORT ?? 4173);
const EN_PORT = Number(process.env.PW_EN_PORT ?? PORT + 1);
const EN_DIST = process.env.PW_EN_DIST ?? join(tmpdir(), 'schnautz-pw', `dist-en-${EN_PORT}`);
const VITE = join(import.meta.dirname, '../../node_modules/vite/bin/vite.js');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

let server: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  execFileSync(process.execPath, [VITE, 'build', '--outDir', EN_DIST, '--emptyOutDir', '--logLevel', 'warn'], {
    env: { ...process.env, VITE_LANG: 'en' },
    stdio: 'inherit',
  });
  server = spawn(
    process.execPath,
    // --bypass-lock: Seit Vite 8.4 startet sonst kein zweiter Server im selben Ordner, der deutsche läuft schon
    [
      VITE,
      'preview',
      '--outDir',
      EN_DIST,
      '--host',
      '127.0.0.1',
      '--port',
      String(EN_PORT),
      '--strictPort',
      '--bypass-lock',
    ],
    // Fehler zeigen, etwa ein belegter Port. Sonst sieht man nur, dass 30 Sekunden lang nichts antwortet
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  await expect
    .poll(
      () =>
        fetch(`http://127.0.0.1:${EN_PORT}/`).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
});

test.afterAll(() => {
  server?.kill();
});

test.afterEach(closeAll);

/** Supabase (Verzeichnis offener Tische, Spiel-Log) abfangen wie in open.spec.ts, lokal nur mit schnautz:dirtest */
async function stubDir(ctx: BrowserContext): Promise<void> {
  await ctx.addInitScript(() => localStorage.setItem('schnautz:dirtest', '"1"'));
  await ctx.route(
    (u) => u.hostname.endsWith('supabase.co'),
    (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: CORS })
        : route.request().url().includes('offene_tische')
          ? route.fulfill({ headers: CORS, json: [] })
          : route.request().url().includes('tisch_melden')
            ? route.fulfill({ headers: CORS, json: { gesperrt: [] } })
            : route.fulfill({ status: 204, headers: CORS }),
  );
}

async function pages(browser: Browser, open = false): Promise<{ host: Page; guest: Page }> {
  const hctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const gctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    baseURL: `http://127.0.0.1:${EN_PORT}/`,
    ...presetAt(`http://127.0.0.1:${EN_PORT}`),
  });
  if (open) for (const c of [hctx, gctx]) await stubDir(c);
  return { host: await hctx.newPage(), guest: await gctx.newPage() };
}

/** Verlauf aufmachen, falls er nicht ohnehin daneben steht */
async function openLog(page: Page): Promise<void> {
  if (!(await page.locator('#chatform').isVisible())) await page.click('#logfab');
  await expect(page.locator('#chatform')).toBeVisible();
}

/** Zug des Gasts wie von seiner Oberfläche, direkt über die Verbindung */
const guestAct = (guest: Page, a: Record<string, unknown>): Promise<void> =>
  guest.evaluate((a) => void window.__schnautz!.G.conn!.send({ t: 'act', a }), a);

const meOf = (page: Page): Promise<string> => page.evaluate(() => window.__schnautz!.App.me);

const bubble = (page: Page, pid: string) => page.locator(`#fly .bubble[data-pid="${pid}"]`);

/** Gastgeber deutsch, Gast englisch, eine KI, Partie läuft, beide Verläufe offen */
async function mixedTable(browser: Browser, open = false, game?: GameKind) {
  const { host, guest } = await pages(browser, open);
  const code = await hostTable(host, 'Tahna');
  if (game) await chooseGame(host, game);
  if (open) {
    await host.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 30 } });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    await host.click('#btn-open');
    await expect.poll(() => host.evaluate(() => window.__schnautz?.App.view?.rules.open)).toBe(true);
  }
  await joinTable(guest, code, 'Lena');
  expect(await guest.evaluate(() => document.documentElement.lang)).toBe('en');
  expect(await host.evaluate(() => document.documentElement.lang)).toBe('de');
  // PW_LOOK kommt auch beim Gast auf dem englischen Port an (presetAt)
  const look = process.env.PW_LOOK === 'legacy' ? 'legacy' : 'sticker';
  for (const p of [host, guest]) await expect(p.locator('html')).toHaveAttribute('data-look', look);
  await fillWithBots(host, 3);
  await startGame(host);
  for (const p of [host, guest]) await expect(p.locator('#scr-game')).toBeVisible();
  // KI anhalten, damit kein eigener Spruch oder Zug dazwischenkommt
  await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  for (const p of [host, guest]) await openLog(p);
  const hid = await meOf(host);
  const gid = await meOf(guest);
  const bot = (await view(host))!.players.find((p) => p.bot)!.id;
  return { host, guest, hid, gid, bot };
}

test('gemischter Tisch: Kurzspruch und KI-Spruch in der eigenen Sprache, freier Text gleich', async ({ browser }) => {
  const { host, guest, hid, gid, bot } = await mixedTable(browser);

  await test.step('Kurzspruch des Gasts: beim Gastgeber deutsch, beim Gast englisch', async () => {
    await guestAct(guest, { type: 'chat', text: EN.revanche, phrase: 'revanche' });
    await expect.soft(bubble(host, gid)).toHaveText(DE.revanche);
    await expect.soft(host.locator('#log')).toContainText(DE.revanche);
    await expect.soft(guest.locator('#log')).toContainText(EN.revanche);
    await expect.soft(host.locator('#log')).not.toContainText(EN.revanche);
    await expect.soft(guest.locator('#log')).not.toContainText(DE.revanche);
  });

  await test.step('KI-Spruch mit Kennung: jeder in seiner Sprache, im Verlauf und in der Blase', async () => {
    await host.evaluate(
      ({ bot, text }) => {
        const s = window.__schnautz!;
        const e = s.act(s.H.st!, bot, { type: 'chat', text, line: 'greet.0', bot: true });
        if (e) throw new Error(JSON.stringify(e));
        s.hostCommit();
      },
      { bot, text: DE_BOT.lines.greet[0] },
    );
    await expect.soft(bubble(host, bot)).toHaveText(DE_BOT.lines.greet[0]);
    await expect.soft(bubble(guest, bot)).toHaveText(EN_BOT.lines.greet[0]);
    await expect.soft(host.locator('#log')).toContainText(DE_BOT.lines.greet[0]);
    await expect.soft(guest.locator('#log')).toContainText(EN_BOT.lines.greet[0]);
  });

  await test.step('Gegenprobe: freier Text bleibt bei beiden gleich', async () => {
    await host.evaluate(() => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'chat', text: 'Grüße nach Prag 42' });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    });
    await expect.soft(bubble(guest, hid)).toHaveText('Grüße nach Prag 42');
    await expect.soft(guest.locator('#log')).toContainText('Grüße nach Prag 42');
    // Zwischen zwei Chats eines Gasts verlangt der Gastgeber 600 ms (src/net/host.ts)
    await guest.waitForTimeout(700);
    await guestAct(guest, { type: 'chat', text: 'Greetings from Prague 7' });
    await expect.soft(bubble(host, gid)).toHaveText('Greetings from Prague 7');
    await expect.soft(host.locator('#log')).toContainText('Greetings from Prague 7');
  });
});

test('Pasch-Tisch: KI-Spruch beim Gast in Verlauf und Blase englisch', async ({ browser }) => {
  // Die Pasch-Sprüche laden nach (nicht im Einstieg). Der Verlauf des Gasts darf nicht bei der Sprache des Gastgebers
  // hängen bleiben, wenn onChatTexts vor ihnen meldet
  const { host, guest, bot } = await mixedTable(browser, false, 'pasch');
  await host.evaluate(
    ({ bot, text }) => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, bot, { type: 'chat', text, line: 'paPasch.0', bot: true });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    },
    { bot, text: DE_PA.bot.paPasch[0] },
  );
  await expect.soft(host.locator('#log')).toContainText(DE_PA.bot.paPasch[0]);
  await expect.soft(bubble(guest, bot)).toHaveText(EN_PA.bot.paPasch[0]);
  await expect.soft(guest.locator('#log')).toContainText(EN_PA.bot.paPasch[0]);
  await expect.soft(guest.locator('#log')).not.toContainText(DE_PA.bot.paPasch[0]);
});

test('offener Tisch: Kurzspruch mit freiem Text im Payload, beim Gast kommt der Text des Gastgebers an (B1)', async ({
  browser,
}) => {
  const { host, guest, gid } = await mixedTable(browser, true);
  await guestAct(guest, { type: 'chat', text: 'ruf mich an 0176 1234', phrase: 'hallo' });
  await expect.soft(bubble(host, gid)).toHaveText(DE.hallo);
  await expect.soft(guest.locator('#log')).toContainText(EN.hallo);
  // Im Stand und in der Ansicht des Gasts steht nur der Text des Gastgebers, der freie Text nirgends
  const chats = async (p: Page) => ((await view(p))?.log ?? []).filter((e) => e.k === 'chat' && e.p === gid);
  await expect
    .poll(async () => (await chats(guest)).map((e) => (e.k === 'chat' ? [e.text, e.ph] : [])))
    .toEqual([[DE.hallo, 'hallo']]);
  for (const p of [host, guest]) await expect.soft(p.locator('#log')).not.toContainText('0176');
});

test('„Melden oder blockieren“, „Updates“ und „Einladen“ sind im englischen Bau ganz englisch (W108)', async ({
  browser,
}) => {
  const { host, guest } = await mixedTable(browser);
  const sheet = (p: Page) => p.locator('#modal .oreport');
  /** Alles, was im Bogen steht oder vorgelesen wird */
  const words = async (p: Page): Promise<string> => {
    await p.click('#btn-menu');
    await p.click('#menu-report');
    await expect(sheet(p).locator('.orow')).toHaveCount(1);
    return sheet(p).evaluate((el) =>
      [el, ...el.querySelectorAll('*')].map((x) => `${x.getAttribute('aria-label') ?? ''} ${x.textContent}`).join('\n'),
    );
  };
  const texts = (t: typeof DE_REPORT | typeof EN_REPORT, who: string): string[] =>
    [t.title, t.reportWho(who), t.whyLabel, t.why.verhalten, t.block, t.github].map(String);
  const en = await words(guest);
  for (const t of texts(EN_REPORT, 'Tahna')) expect.soft(en).toContain(t);
  for (const t of texts(DE_REPORT, 'Tahna')) expect.soft(en).not.toContain(t);
  // Gegenprobe: derselbe Bogen beim Gastgeber im deutschen Bau
  const de = await words(host);
  for (const t of [...texts(DE_REPORT, 'Lena'), DE_REPORT.kickLater]) expect.soft(de).toContain(t);

  await sheet(guest).locator('[data-o="block"]').click();
  await expect.soft(sheet(guest).locator('[data-o="block"]')).toHaveText(EN_REPORT.blocked);
  await expect.soft(guest.locator('#toasts')).toContainText(EN_REPORT.muted('Tahna'));

  await guest.click('#modal .oreport [data-act="closemodal"]');
  await guest.click('#btn-menu');
  await guest.click('#menu-updates');
  const updates = guest.locator('#modal .updates');
  for (const t of ['latest', 'current', 'lead', 'sounds', 'privacy'] as const) {
    await expect.soft(updates).toContainText(EN_UPDATES[t]);
    await expect.soft(updates).not.toContainText(DE_UPDATES[t]);
  }

  await guest.click('#modal .updates [data-act="closemodal"]');
  await guest.click('#btn-menu');
  await guest.click('#menu [data-act="invite"]');
  const invite = guest.locator('#modal .invite');
  for (const t of ['title', 'lead', 'copy'] as const) {
    await expect.soft(invite).toContainText(EN_INVITE[t]);
    await expect.soft(invite).not.toContainText(DE_INVITE[t]);
  }
});
