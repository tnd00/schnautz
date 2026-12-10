/*
 * 2.23 im Build mit CSP: Wurfdinge mit Landung, Emotes und Avatare als Bilder, Menü der App gegen Webseite. Ein Tisch
 * zu acht mit langen Namen, Gastgeber am PC, vier Gäste mit je eigenem Gerät: Sticker, Legacy in 360x640, Sticker
 * dunkel mit weniger Bewegung und eine vorgetäuschte App (Capacitor-Attrappe wie stake.spec). Jeder Fall prüft erst,
 * dass das Gemessene wirklich da ist. Bilder nur für Ziele, die vorher nie gemessen wurden (Lobby, Du, Ergebnisblatt).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { closeAll, desktop, devJump, Errors, fillWithBots, hostTable, joinTable, myId, unlockDev } from './helpers';

test.afterEach(closeAll);

const LOCAL = ['127.0.0.1', 'localhost'];

async function guest(
  browser: Browser,
  errors: Errors,
  label: string,
  o: { w?: number; h?: number; look?: string; theme?: string; reduce?: boolean; app?: boolean } = {},
): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: o.w ?? 390, height: o.h ?? 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: o.reduce ? 'reduce' : 'no-preference',
  });
  await ctx.addInitScript(
    ([look, theme, app]) => {
      if (look) localStorage.setItem('schnautz:design', JSON.stringify(look));
      if (theme) localStorage.setItem('schnautz:theme', JSON.stringify(theme));
      if (!app) return;
      (window as unknown as { Capacitor: unknown }).Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
      };
      (window as unknown as { webkit: unknown }).webkit = {
        messageHandlers: { schnautz: { postMessage: () => undefined }, bridge: { postMessage: () => undefined } },
      };
    },
    [o.look ?? '', o.theme ?? '', o.app ?? false] as const,
  );
  // Die App würde Spiel-Log und Verzeichnis schreiben: alles Fremde abfangen
  if (o.app)
    await ctx.route(
      (u) => !LOCAL.includes(u.hostname),
      (r) => r.abort(),
    );
  return errors.watch(await ctx.newPage(), label);
}

/** Gastgeber schreibt einen Wurf wie über act (gleicher Weg wie ein Knopf, ohne Sperre gegen Dauerfeuer) */
const toss = (host: Page, item: string, to: string) =>
  host.evaluate(
    ([it, t]) => {
      const s = window.__schnautz!;
      const e = s.act(s.H.st!, s.App.me, { type: 'toss', item: it as never, to: t });
      if (e) throw new Error(JSON.stringify(e));
      s.hostCommit();
    },
    [item, to] as const,
  );
const landing = (p: Page) => p.locator('.tossmark, .landfx').count();
/** Das Bild ist geladen, hat Fläche und ist nicht durchsichtig (im DOM allein reicht nicht) */
const seen = (p: Page, sel: string) =>
  p.evaluate((q) => {
    const i = document.querySelector<HTMLImageElement>(q);
    if (!i) return 'fehlt';
    const r = i.getBoundingClientRect();
    const o = Number(getComputedStyle(i).opacity);
    return i.complete && i.naturalWidth > 0 && r.width > 4 && r.height > 4 && o > 0.3
      ? 'ok'
      : `geladen ${i.complete && i.naturalWidth > 0}, ${Math.round(r.width)}x${Math.round(r.height)}, Deckkraft ${o.toFixed(2)}`;
  }, sel);
/** Kennung eines Gegners, der auf dieser Seite ganz im Bild ist */
const visibleOpp = (p: Page, not: string[] = []) =>
  p.evaluate((skip) => {
    const t = [...document.querySelectorAll<HTMLElement>('#opps > .opp')].find((o) => {
      const r = o.getBoundingClientRect();
      return (
        getComputedStyle(o).visibility !== 'hidden' &&
        r.left >= 0 &&
        r.right <= innerWidth &&
        !skip.includes(o.dataset.pid!)
      );
    });
    return t?.dataset.pid ?? '';
  }, not);

test('Kosmetik 2.23: Landungen, Bilder und Menüs bei allen am Tisch', async ({ browser }, info) => {
  test.setTimeout(6 * 60_000);
  const errors = new Errors();
  const hctx = await desktop(browser);
  await unlockDev(hctx);
  const host = errors.watch(await hctx.newPage(), 'host');
  const sticker = await guest(browser, errors, 'sticker');
  const legacy = await guest(browser, errors, 'legacy', { w: 360, h: 640, look: 'legacy' });
  const calm = await guest(browser, errors, 'ruhig', { theme: 'dark', reduce: true });
  const app = await guest(browser, errors, 'app', { app: true });
  const guests = [sticker, legacy, calm, app];
  const code = await hostTable(host, 'Tahna-Dötsch-Lan');
  const names = ['Bartholomäus-Kim', 'Wilhelmine-Luise', 'Maximiliane-Ann', 'Konstantinos-Pa'];
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'shithead' });
    s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 0, seats: 8, fill: false } });
    // Wurfdinge und Emotes aus der Kosmetik, Avatar, für alle sichtbar
    s.act(s.H.st!, s.App.me, {
      type: 'cosm',
      c: { wurf: ['wurf.gummihuhn', 'wurf.konfetti'], emote: ['emote.🦄'], avatar: 'avatar.🦊' },
      vis: true,
    });
    s.hostCommit();
  });
  for (const [i, g] of guests.entries()) await joinTable(g, code, names[i]);
  await fillWithBots(host, 8);
  const [hid, sid, cid] = [await myId(host), await myId(sticker), await myId(calm)];

  await test.step('Lobby: Wurf auf einen Platz landet bei den anderen und verschwindet wieder', async () => {
    await toss(host, 'tomato', sid);
    await expect(legacy.locator('#scr-lobby .lseat .tossmark, .landfx').first()).toBeAttached({ timeout: 3000 });
    await legacy.screenshot({ path: info.outputPath('lobby-wurf.png') });
    for (const g of guests) await expect.poll(() => landing(g), { timeout: 6000 }).toBe(0);
    // Avatar des Gastgebers im Kreis bei allen, sobald die Bilder nachgeladen sind
    for (const g of guests) await expect(g.locator(`#scr-lobby .lseat .av.pic img`)).toHaveCount(1);
  });

  await host.click('[data-act=start]');
  for (const g of guests) await expect(g.locator('#scr-game')).toBeVisible();
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.BOTS.hold = true;
    if (!s.act(s.H.st!, s.App.me, { type: 'force' })) s.hostCommit();
  });
  await host.waitForTimeout(1500);

  await test.step('Bilder geladen, Menü der App nur Tomate und Ei, Webseite die sechs', async () => {
    const items = async (g: Page) => {
      await g.click('#emofab');
      await g.click('#emotes [data-act=etab][data-t=toss]');
      const it = await g
        .locator('#emotes [data-act=tossitem]')
        .evaluateAll((b) => b.map((x) => x.getAttribute('data-item')));
      const pics = await g.locator('#emotes [data-act=tossitem] img').count();
      await g.click('#emotes .emox');
      return { it, pics };
    };
    const web = await items(sticker);
    expect(web.it).toEqual(['tomato', 'egg', 'poo', 'crown', 'heart', 'bunny']);
    expect(web.pics).toBe(6);
    expect((await items(app)).it).toEqual(['tomato', 'egg']);
  });

  await test.step('Jede Landungsart landet bei allen und ist danach weg, der Klecks sitzt mittig', async () => {
    const target = await visibleOpp(host, [hid]);
    expect(target).not.toBe('');
    for (const item of ['tomato', 'crown', 'heart', 'bunny', 'gummihuhn', 'konfetti']) {
      await toss(host, item, target);
      for (const g of [host, ...guests]) await expect.poll(() => landing(g), { timeout: 2500 }).toBeGreaterThan(0);
      if (item === 'tomato') {
        await host.waitForTimeout(900);
        await expect.poll(() => seen(host, '.tossmark'), { timeout: 1500 }).toBe('ok');
        const d = await host.evaluate((id) => {
          const t = document
            .querySelector<HTMLElement>(`#opps > .opp[data-pid="${CSS.escape(id)}"]`)!
            .getBoundingClientRect();
          const m = document.querySelector('.tossmark')!.getBoundingClientRect();
          return {
            dx: m.left + m.width / 2 - (t.left + t.width / 2),
            dy: m.top + m.height / 2 - (t.top + Math.min(t.height / 2, 60)),
          };
        }, target);
        expect(Math.abs(d.dx)).toBeLessThan(6);
        expect(Math.abs(d.dy)).toBeLessThan(8);
      }
      for (const g of [host, ...guests]) await expect.poll(() => landing(g), { timeout: 6000 }).toBe(0);
    }
  });

  await test.step('Wurf auf „Du“ bei weniger Bewegung: nur Einblenden, mittig auf dem Namen', async () => {
    await toss(host, 'tomato', cid);
    await expect(calm.locator('.mehead .tossmark')).toBeAttached({ timeout: 2500 });
    await calm.waitForTimeout(500);
    await expect.poll(() => seen(calm, '.mehead .tossmark'), { timeout: 1500 }).toBe('ok');
    const d = await calm.evaluate(() => {
      const n = document.querySelector('.mehead .nm')!.getBoundingClientRect();
      const m = document.querySelector('.mehead .tossmark')!.getBoundingClientRect();
      return { dx: m.left + m.width / 2 - (n.left + n.width / 2), dy: m.top + m.height / 2 - (n.top + n.height / 2) };
    });
    expect(Math.abs(d.dx)).toBeLessThan(4);
    expect(Math.abs(d.dy)).toBeLessThan(4);
    await calm.screenshot({ path: info.outputPath('du-ruhig.png') });
    await expect.poll(() => landing(calm), { timeout: 6000 }).toBe(0);
  });

  await test.step('Krone in 360x640 (Legacy) wird oben nicht abgeschnitten', async () => {
    const t = await visibleOpp(legacy, [hid]);
    expect(t).not.toBe('');
    await toss(host, 'crown', t);
    await expect(legacy.locator('.tossmark.crown')).toBeAttached({ timeout: 2500 });
    await legacy.waitForTimeout(900);
    await expect.poll(() => seen(legacy, '.tossmark.crown'), { timeout: 1500 }).toBe('ok');
    const cut = await legacy.evaluate(() => {
      const tb = document.querySelector('#table')!.getBoundingClientRect();
      const c = document.querySelector('.tossmark.crown')!.getBoundingClientRect();
      return Math.round(tb.top - c.top);
    });
    expect(cut).toBeLessThanOrEqual(1);
    await expect.poll(() => landing(legacy), { timeout: 6000 }).toBe(0);
  });

  await test.step('🦄 zweimal: beim zweiten Mal spielt die Animation (Blob-Adresse)', async () => {
    const emote = () =>
      host.evaluate(() => {
        const s = window.__schnautz!;
        s.act(s.H.st!, s.App.me, { type: 'emote', e: '🦄' });
        s.hostCommit();
      });
    await emote();
    await expect(sticker.locator('.emo img')).toHaveCount(1, { timeout: 2500 });
    await sticker.waitForTimeout(2600);
    await emote();
    await expect(sticker.locator('.emo img')).toHaveCount(1, { timeout: 2500 });
    expect(await sticker.locator('.emo img').getAttribute('src')).toMatch(/^blob:/);
    // Bei weniger Bewegung immer das Standbild
    expect(await calm.locator('.emo img').getAttribute('src')).not.toMatch(/^blob:/);
  });

  await test.step('Ergebnisblatt: Wurf auf eine Zeile landet dort', async () => {
    await devJump(host, 'sh-any', ['over']);
    await expect(sticker.locator('#overlay .paper .row').first()).toBeVisible({ timeout: 30_000 });
    await toss(host, 'tomato', sid);
    await expect(legacy.locator('#overlay .paper .row .tossmark, .landfx').first()).toBeAttached({ timeout: 3000 });
    await legacy.screenshot({ path: info.outputPath('blatt-wurf.png') });
  });

  expect(errors.list).toEqual([]);
});
