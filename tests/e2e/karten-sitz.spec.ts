/*
 * karten-sitz (Entscheidung web-main 15.12.2026): Jeder Platz zeigt sein Deck. Wer keine Karten-Kosmetik hat (Leute
 * auf der Webseite, KIs), zeigt das Standarddeck und nie das Deck des Betrachters. Ein App-Gast mit karten.punkte
 * (nachgebaute App wie stake.spec, Ausrüstung über die Brücke), ein Gast auf der Webseite und eine KI, einmal in Sticker
 * und einmal in Legacy, dazu ein App-Gast mit dem Deck karten.classic statt eines Rückens (setzt das Gerätedeck, die
 * anderen bleiben trotzdem Vinyl) und ein App-Gast im dunklen Design gold (die anderen in Vinyl dunkel). Die Mitte
 * bleibt im Gerätedeck.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  hostTable,
  joinTable,
  mustView,
  myId,
  phone,
  START,
  startReady,
} from './helpers';

test.afterEach(closeAll);

const LOCAL = ['127.0.0.1', 'localhost'];
type Msg = { e: string };

/** Nachgebaute App am Handy (390x844): Capacitor-Attrappe, Handler schnautz und bridge, fremde Hosts abgefangen */
async function appPhone(browser: Browser, errors: Errors): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(() => {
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
    (r) =>
      r.request().url().includes('/version.json')
        ? r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
        : r.abort(),
  );
  return errors.watch(await ctx.newPage(), 'app');
}
const msgs = (p: Page): Promise<Msg[]> => p.evaluate(() => (window as unknown as { __msgs: Msg[] }).__msgs);
const frameSend = (p: Page, cmd: unknown) =>
  p.evaluate((c) => (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send(c), cmd);

const CASES = [
  { look: 'sticker', karten: 'punkte', design: null },
  { look: 'legacy', karten: 'punkte', design: 'design.legacy' },
  { look: 'sticker', karten: 'classic', design: null },
  { look: 'sticker', karten: 'punkte', design: 'design.gold' },
] as const;

for (const { look, karten: mine, design } of CASES) {
  const dark = design === 'design.gold';
  const tag = `${dark ? 'gold' : look}-${mine}`;
  test(`karten-sitz: Webseite und KI zeigen beim App-Gast das Standarddeck (${tag})`, async ({ browser }, info) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
    const web = errors.watch(await (await phone(browser)).newPage(), 'web');
    const app = await appPhone(browser, errors);
    const code = await hostTable(host, 'Tina');
    await chooseGame(host, 'shithead');
    await joinTable(web, code, 'Wolfgang-Webseite');
    await app.goto(START);
    await startReady(app);
    await expect.poll(async () => (await msgs(app)).some((m) => m.e === 'ready')).toBe(true);
    await frameSend(app, {
      t: 'cosmetics',
      equip: { karten: `karten.${mine}`, ...(design ? { design } : {}) },
      visible: false,
    });
    await joinTable(app, code, 'Kalle-App');
    await fillWithBots(host, 4);
    const [webId, appId] = [await myId(web), await myId(app)];
    // Die Ausrüstung des App-Gasts liegt beim Gastgeber, die Webseite hat keine
    const karten = (id: string) =>
      host.evaluate((i) => window.__schnautz?.H.st?.players.find((p) => p.id === i)?.cosm?.karten ?? null, id);
    await expect.poll(() => karten(appId)).toBe(mine);
    expect(await karten(webId)).toBeNull();
    await host.click('[data-act=start]');
    await expect.poll(async () => (await mustView(app)).phase).not.toBe('lobby');
    await expect(app.locator('#opps > .opp')).toHaveCount(3);
    // gold bringt das dunkle Thema erst mit seinem Stück
    if (dark) await expect(app.locator('html')).toHaveAttribute('data-kd', 'gold');
    if (dark) await expect(app.locator('html')).toHaveAttribute('data-theme', 'dark');
    await app.waitForTimeout(1200);

    const seen = await app.evaluate(() => {
      const s = window.__schnautz!;
      const v = s.App.view!;
      // Rücken als Fingerabdruck: Farbvariable, Fläche und Muster
      const bg = (el: Element | null) => {
        if (!el) return null;
        const c = getComputedStyle(el);
        return [c.getPropertyValue('--card-back-bg').trim(), c.backgroundColor, c.backgroundImage].join(' | ');
      };
      return {
        html: {
          look: document.documentElement.dataset.look,
          deck: document.documentElement.dataset.deck,
          kr: document.documentElement.dataset.kr ?? null,
        },
        center: bg(document.querySelector('#center .card.back')),
        tiles: [...document.querySelectorAll<HTMLElement>('#opps > .opp')].map((o) => ({
          pid: o.dataset.pid!,
          bot: !!v.players.find((p) => p.id === o.dataset.pid)?.bot,
          deck: o.dataset.deck ?? null,
          kr: o.dataset.kr ?? null,
          back: bg(o.querySelector('.card.back')),
        })),
      };
    });
    // Das Gemessene ist da: das Gerät trägt die Ausrüstung und den gewünschten Look, die Mitte zeigt sie
    expect(seen.html).toEqual(
      mine === 'classic' ? { look, deck: 'classic', kr: null } : { look, deck: 'vinyl', kr: mine },
    );
    const own = seen.center;
    expect(own).toBeTruthy();
    // Gastgeber und Gast auf der Webseite, dazu eine KI: keiner hat Karten-Kosmetik
    const others = seen.tiles;
    expect(others.map((t) => t.pid)).toContain(webId);
    expect(others.filter((t) => t.bot).length).toBe(1);
    for (const t of others) {
      expect(t, t.pid).toMatchObject({ deck: dark ? 'vinyl-dark' : 'vinyl', kr: '' });
      expect(t.back, t.pid).toBeTruthy();
      expect(t.back, t.pid).not.toBe(own);
    }
    await app.screenshot({ path: info.outputPath(`karten-sitz-app-${tag}-390x844.png`) });
  });
}
