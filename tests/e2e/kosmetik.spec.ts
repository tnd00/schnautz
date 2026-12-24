/*
 * 2.23 im Build mit CSP: Wurfdinge mit Landung, Emotes und Avatare als Bilder, Menü der App gegen Webseite. Ein Tisch
 * zu acht mit langen Namen, Gastgeber am PC, vier Gäste mit je eigenem Gerät: Sticker, Legacy in 360x640, Sticker
 * dunkel mit weniger Bewegung und eine vorgetäuschte App (Capacitor-Attrappe wie stake.spec). Jeder Fall prüft erst,
 * dass das Gemessene wirklich da ist. Bilder nur für Ziele, die vorher nie gemessen wurden (Lobby, Du, Ergebnisblatt).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  closeAll,
  desktop,
  devJump,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  myId,
  START,
  startReady,
  unlockDev,
} from './helpers';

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
      // Der Updater der App fragt die Live-version.json: leer beantworten, ein Abbruch stünde als Fehler in der Konsole
      (r) =>
        r.request().url().includes('/version.json')
          ? r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
          : r.abort(),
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
/** Kennung eines Gegners, der auf dieser Seite ganz im Bild ist, lieber ein Mensch (KIs könnten unter hold noch reagieren) */
const visibleOpp = (p: Page, not: string[] = []) =>
  p.evaluate((skip) => {
    const v = window.__schnautz!.App.view!;
    const human = new Set(v.players.filter((x) => !x.bot).map((x) => x.id));
    const vis = [...document.querySelectorAll<HTMLElement>('#opps > .opp')].filter((o) => {
      const r = o.getBoundingClientRect();
      return (
        getComputedStyle(o).visibility !== 'hidden' &&
        r.left >= 0 &&
        r.right <= innerWidth &&
        !skip.includes(o.dataset.pid!)
      );
    });
    // Lieber ein Mensch, sonst eine KI, die gerade im Bild ist
    return (vis.find((o) => human.has(o.dataset.pid!)) ?? vis[0])?.dataset.pid ?? '';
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
    // Avatar des Gastgebers im Kreis bei allen, sobald die Bilder nachgeladen sind, die drei KI-Plätze zeigen den
    // Roboter (A4), Gäste ohne Avatar ihre Initiale
    for (const g of guests) {
      await expect(g.locator(`#scr-lobby .lseat .av.pic[data-pid="${hid}"] img`)).toHaveCount(1);
      await expect(g.locator(`#scr-lobby .lseat .av.pic img`)).toHaveCount(4);
    }
  });

  await host.click('[data-act=start]');
  for (const g of guests) await expect(g.locator('#scr-game')).toBeVisible();
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.BOTS.hold = true;
    if (!s.act(s.H.st!, s.App.me, { type: 'force' })) s.hostCommit();
  });
  await host.waitForTimeout(1500);

  await test.step('Bilder geladen, Menü der App nur die Tomate (KW3), Webseite die sechs', async () => {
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
    expect((await items(app)).it).toEqual(['tomato']);
  });

  await test.step('Jede Landungsart landet bei allen und ist danach weg, der Klecks sitzt mittig', async () => {
    const target = await visibleOpp(host, [hid]);
    expect(target).not.toBe('');
    // Unter Last kommt der Wurf später an, und mit wachsenden Pausen verpasst der Blick eine Landung von 1,5 s
    const soon = { timeout: 8000, intervals: [100] };
    for (const item of ['tomato', 'crown', 'heart', 'bunny', 'gummihuhn', 'konfetti']) {
      await toss(host, item, target);
      // Alle Seiten gleichzeitig, nacheinander wäre die Landung (ab 1,5 s) unter Last schon vorbei. Der Gastgeber
      // wird gleich geprüft, die Gäste laufen nebenher
      const others = Promise.all(guests.map((g) => expect.poll(() => landing(g), soon).toBeGreaterThan(0)));
      await expect.poll(() => landing(host), soon).toBeGreaterThan(0);
      if (item === 'tomato') {
        await host.waitForTimeout(300);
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
        expect.soft(Math.abs(d.dx), 'Klecks waagrecht mittig').toBeLessThan(6);
        expect.soft(Math.abs(d.dy), 'Klecks senkrecht mittig').toBeLessThan(8);
      }
      await others;
      await Promise.all([host, ...guests].map((g) => expect.poll(() => landing(g), { timeout: 6000 }).toBe(0)));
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
    expect.soft(Math.abs(d.dx), 'Du waagrecht mittig').toBeLessThan(4);
    expect.soft(Math.abs(d.dy), 'Du senkrecht mittig').toBeLessThan(4);
    await calm.screenshot({ path: info.outputPath('du-ruhig.png') });
    await expect.poll(() => landing(calm), { timeout: 6000 }).toBe(0);
  });

  await test.step('Krone in 360x640 (Legacy) wird oben nicht abgeschnitten', async () => {
    const t = await visibleOpp(legacy, [hid]);
    expect(t).not.toBe('');
    await toss(host, 'crown', t);
    await legacy.waitForSelector('.tossmark.crown', { state: 'attached', timeout: 2500 });
    // Die Landung selbst auf „sitzt“ stellen und im selben Zug messen: Nach gut zwei Sekunden blendet die Krone aus,
    // unter Last kam eine Messung nach fester Wartezeit erst dann an
    let sits = { shown: 0, cut: NaN };
    const measure = async (): Promise<number> => {
      sits = await legacy.evaluate(() => {
        const c = document.querySelector<HTMLImageElement>('.tossmark.crown');
        const fx = c?.getAnimations()[0];
        if (!c?.complete || !c.naturalWidth || !fx) return { shown: 0, cut: NaN };
        fx.currentTime = 900;
        const top = document.querySelector('#table')!.getBoundingClientRect().top;
        return {
          shown: Number(getComputedStyle(c).opacity),
          cut: Math.round(top - c.getBoundingClientRect().top),
        };
      });
      return sits.shown;
    };
    await expect.poll(measure, { timeout: 1500 }).toBeGreaterThan(0.3);
    expect.soft(sits.cut, 'Krone ganz im Tisch').toBeLessThanOrEqual(1);
    await expect.poll(() => landing(legacy), { timeout: 6000 }).toBe(0);
  });

  await test.step('🦄 ist selten und steigt bei allen als Standbild auf (KW1: Animation nur ab episch)', async () => {
    await host.evaluate(() => {
      const s = window.__schnautz!;
      s.act(s.H.st!, s.App.me, { type: 'emote', e: '🦄' });
      s.hostCommit();
    });
    const srcs = (p: Page) =>
      p.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.emo img')].map((i) => i.src));
    for (const p of [sticker, calm]) {
      await expect.poll(async () => (await srcs(p)).some((x) => x.includes('einhorn'))).toBe(true);
      expect((await srcs(p)).some((x) => x.startsWith('blob:') || x.includes('-anim'))).toBe(false);
    }
    await sticker.waitForTimeout(2500);
  });

  await test.step('Avatar am Tisch macht die Kachel nicht höher', async () => {
    const h = await sticker.evaluate((id) => {
      const meta = (q: string) => document.querySelector<HTMLElement>(q)?.getBoundingClientRect().height ?? 0;
      const own = meta(`#opps > .opp[data-pid="${CSS.escape(id)}"] .ometa`);
      const other = [...document.querySelectorAll<HTMLElement>('#opps > .opp .ometa')]
        .filter((m) => !m.querySelector('.avi'))
        .map((m) => m.getBoundingClientRect().height)[0];
      return { own, other: other ?? 0 };
    }, hid);
    if (h.own && h.other)
      expect.soft(Math.round(h.own - h.other), 'Namenszeile mit Avatar gleich hoch').toBeLessThanOrEqual(0);
  });

  await test.step('Ergebnisblatt: Wurf auf eine Zeile landet dort', async () => {
    await devJump(host, 'sh-any', ['over']);
    await expect(legacy.locator('#overlay .paper .row').first()).toBeVisible({ timeout: 30_000 });
    await toss(host, 'tomato', sid);
    await expect(legacy.locator('#overlay .paper .row .tossmark').first()).toBeAttached({ timeout: 3000 });
    await legacy.screenshot({ path: info.outputPath('blatt-wurf.png') });
  });

  expect(errors.list).toEqual([]);
});

/*
 * W59 (14.12.2026): Jeder spielt mit seinem Deck. Gegnerkacheln tragen Deck und Rücken ihres Platzes, eine fliegende
 * Karte eines Gegners ebenso, und das Kosmetik-Design des Gastgebers gilt am Tisch bei allen, wenn er es teilt (vis),
 * auch über Legacy. In der Lobby gilt wieder die eigene Wahl.
 */
test('W59: Deck je Platz und Tischdesign des Gastgebers', async ({ browser }, info) => {
  test.setTimeout(4 * 60_000);
  const errors = new Errors();
  const hctx = await desktop(browser);
  await unlockDev(hctx);
  const host = errors.watch(await hctx.newPage(), 'host');
  const sticker = await guest(browser, errors, 'sticker');
  const legacy = await guest(browser, errors, 'legacy', { w: 360, h: 640, look: 'legacy' });
  const code = await hostTable(host, 'Tahna-Dötsch-Lan');
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'shithead' });
    s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 0, seats: 8, fill: false } });
    s.act(s.H.st!, s.App.me, { type: 'cosm', c: { design: 'design.gold', karten: 'karten.holo' }, vis: true });
    s.hostCommit();
  });
  await joinTable(sticker, code, 'Bartholomäus-Kim');
  await joinTable(legacy, code, 'Wilhelmine-Luise');
  await fillWithBots(host, 8);
  // Gäste und KIs bekommen ihr Deck direkt im Stand (die Webseite hat keine Ausrüstung), ohne vis. vinyl-dark kommt
  // noch von älteren Apps und sitzt seit vinyl-ein-deck als Vinyl am Tisch
  const DECKS = ['classic', 'vinyl-dark', 'streifen', 'punkte', 'glitzer', 'folie', 'rosegold'];
  await host.evaluate((decks) => {
    const s = window.__schnautz!;
    s.H.st!.players.filter((p) => p.id !== s.App.me).forEach((p, i) => (p.cosm = { karten: decks[i] }));
    s.H.st!.n++;
    s.hostCommit();
  }, DECKS);
  await host.click('[data-act=start]');
  for (const g of [sticker, legacy]) await expect(g.locator('#scr-game')).toBeVisible();
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.BOTS.hold = true;
    if (!s.act(s.H.st!, s.App.me, { type: 'force' })) s.hostCommit();
  });
  await host.waitForTimeout(1500);

  /** Deck und Rücken jeder Gegnerkachel gegen cosm.karten, dazu die Farbe eines Rückens darin */
  const tiles = (p: Page) =>
    p.evaluate(() => {
      const v = window.__schnautz!.App.view!;
      return [...document.querySelectorAll<HTMLElement>('#opps > .opp')].map((o) => {
        const back = o.querySelector<HTMLElement>('.card.back');
        return {
          karten: v.players.find((x) => x.id === o.dataset.pid)?.cosm?.karten ?? '',
          deck: o.dataset.deck ?? '',
          kr: o.dataset.kr ?? '',
          bg: back ? getComputedStyle(back).getPropertyValue('--card-back-bg').trim() : '',
        };
      });
    });
  const KR = ['streifen', 'punkte', 'glitzer', 'folie', 'rosegold', 'holo'];

  await test.step('Kacheln tragen das Deck ihres Platzes, Rücken färben nur ihre Kachel', async () => {
    for (const p of [host, sticker, legacy]) {
      await expect(p.locator('html.kosm-wait')).toHaveCount(0);
      const t = await tiles(p);
      expect(t.length).toBeGreaterThan(5);
      for (const x of t) {
        const kr = KR.includes(x.karten) ? x.karten : '';
        expect(x, x.karten).toMatchObject({ kr, deck: kr || x.karten === 'vinyl-dark' ? 'vinyl' : x.karten });
      }
      // Jeder Kosmetik-Rücken hat seine eigene Farbe, keiner zeigt den Standard
      const std = t.find((x) => x.karten === 'vinyl-dark')?.bg;
      const kosm = t.filter((x) => x.kr && x.bg).map((x) => x.bg);
      expect(kosm.length).toBeGreaterThan(0);
      for (const bg of kosm) expect(bg).not.toBe(std);
    }
  });

  await test.step('Fliegende Karte eines Gegners zeigt sein Deck, auch auf einem Gerät mit Klassisch', async () => {
    // Wie flyG und deckBox: Kopie einer Karte aus der Kachel in einer Hülle ohne Box in #fly, das Gerät steht kurz auf Klassisch
    const fly = await sticker.evaluate(() => {
      const h = document.documentElement.dataset;
      const deck = h.deck;
      h.deck = 'classic';
      const style = (el: Element) => {
        const c = getComputedStyle(el);
        return { r: c.borderRadius, bg: c.getPropertyValue('--card-back-bg').trim(), face: c.backgroundColor };
      };
      const out: Record<string, { tile: ReturnType<typeof style>; ghost: ReturnType<typeof style> }> = {};
      for (const kr of ['punkte', '']) {
        const tile =
          document.querySelector(`#opps > .opp[data-kr="${kr}"][data-deck="vinyl"] .card.back`) ??
          document.querySelector(`#opps > .opp[data-kr="${kr}"]:not([data-deck="classic"]) .card.back`);
        if (!tile) continue;
        const g = tile.cloneNode(true) as HTMLElement;
        // Gleiche Kartenbreite wie in der Kachel (flyG setzt --cw selbst), sonst weicht die Rundung ab
        g.style.setProperty('--cw', getComputedStyle(tile).getPropertyValue('--cw'));
        const box = document.createElement('div');
        box.style.display = 'contents';
        Object.assign(box.dataset, { deck: tile.closest<HTMLElement>('.opp')!.dataset.deck, kr });
        box.appendChild(g);
        document.getElementById('fly')!.appendChild(box);
        out[kr || 'std'] = { tile: style(tile), ghost: style(g) };
        box.remove();
      }
      h.deck = deck;
      return out;
    });
    expect(Object.keys(fly)).toContain('punkte');
    expect(fly.punkte.ghost.bg).toBe('#7a2e6b');
    for (const [k, x] of Object.entries(fly)) expect(x.ghost, k).toEqual(x.tile);
  });

  await test.step('Design des Gastgebers gilt bei allen Gästen, auch über Legacy, der Gastgeber behält seine Wahl', async () => {
    for (const g of [sticker, legacy])
      await expect(g.locator('html')).toHaveAttribute('data-kd', 'gold', { timeout: 5000 });
    await expect(legacy.locator('html')).toHaveAttribute('data-look', 'sticker');
    await expect(sticker.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await host.locator('html').getAttribute('data-kd')).toBeNull();
    // Härtefall: 8 Plätze mit verschiedenen Decks unter Gold dunkel, nichts scrollt, überlappt oder wird abgeschnitten
    expect(await fitFindings(sticker, ['#me'])).toEqual([]);
    expect(await fitFindings(legacy, ['#me'])).toEqual([]);
    await sticker.screenshot({ path: info.outputPath('w59-sticker.png') });
    await legacy.screenshot({ path: info.outputPath('w59-legacy.png') });
    await host.screenshot({ path: info.outputPath('w59-host.png') });
  });

  await test.step('Zurück in der Lobby gilt wieder die eigene Wahl', async () => {
    await host.evaluate(() => {
      const s = window.__schnautz!;
      if (!s.act(s.H.st!, s.App.me, { type: 'tolobby' })) s.hostCommit();
    });
    await expect(legacy.locator('#scr-lobby')).toBeVisible();
    await expect(legacy.locator('html')).toHaveAttribute('data-look', 'legacy');
    expect(await legacy.locator('html').getAttribute('data-kd')).toBeNull();
  });

  expect(errors.list).toEqual([]);
});

/*
 * AW3 Runde 3 (15.12.2026): Ein App-Gast rüstet über die Brücke die Melone aus (nur App-Katalog, auf der Webseite nie
 * im Menü) und wirft sie auf den Gastgeber an der Webseite. Der sieht die Landung auf seinem Platz und hört
 * wurf-melone. Der erste Wurf darf noch den Ersatzklang spielen (die Aufnahme lädt beim Abwurf), der zweite nicht.
 */
test('AW3: App-Gast wirft die Melone, die Webseite zeigt die Landung und spielt ihren Klang', async ({
  browser,
}, info) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const hctx = await desktop(browser);
  await hctx.addInitScript(() => {
    const w = window as unknown as { __played: string[] };
    w.__played = [];
    const tag = new WeakMap<object, string>();
    const ab = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function (this: Response) {
      const b = await ab.call(this);
      tag.set(b, this.url);
      return b;
    };
    const dec = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (this: BaseAudioContext, b: ArrayBuffer) {
      const u = tag.get(b);
      return dec.call(this, b).then((x) => {
        if (u) tag.set(x, u);
        return x;
      });
    } as typeof dec;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: number[]) {
      const u = this.buffer ? tag.get(this.buffer) : undefined;
      if (u) w.__played.push(u.split('/').pop() ?? '');
      return start.apply(this, a as [number?, number?, number?]);
    };
  });
  const host = errors.watch(await hctx.newPage(), 'host');
  const app = await guest(browser, errors, 'app', { app: true });
  const played = () => host.evaluate(() => (window as unknown as { __played: string[] }).__played);
  const code = await hostTable(host, 'Tina');
  await host.evaluate(() => {
    const s = window.__schnautz!;
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'shithead' });
    s.hostCommit();
  });
  await app.goto(START);
  await startReady(app);
  await app.evaluate(() =>
    (window as unknown as { schnautzFrame: { send(x: unknown): void } }).schnautzFrame.send({
      t: 'cosmetics',
      equip: { wurf: ['wurf.melone'] },
      visible: true,
    }),
  );
  await joinTable(app, code, 'Kalle-App');
  await fillWithBots(host, 4);
  const [hid, aid] = [await myId(host), await myId(app)];
  // Der Gastgeber hält die Würfe kompakt als Katalogzeichen, dass es die Melone ist, zeigt das Menü der App unten
  await expect
    .poll(() => host.evaluate((i) => window.__schnautz?.H.st?.players.find((p) => p.id === i)?.cosm?.wurf ?? '', aid))
    .not.toBe('');
  await host.click('[data-act=start]');
  await expect(app.locator('#scr-game')).toBeVisible();
  await host.evaluate(() => {
    window.__schnautz!.BOTS.hold = true;
  });
  // Klänge laden beim ersten Tipp (unlockAudio)
  await host.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup')));
  await host.waitForTimeout(1500);

  const throwMelone = async () => {
    await app.click('#emofab');
    await app.click('#emotes [data-act=etab][data-t=toss]');
    await app.click('#emotes [data-act=tossitem][data-item=melone]');
    await app.click(`#emotes [data-act=toss][data-to="${hid}"]`);
  };
  await throwMelone();
  await expect(host.locator('.tossmark.melone, .landfx').first()).toBeAttached({ timeout: 4000 });
  await host.screenshot({ path: info.outputPath('melone-host.png') });
  await expect.poll(() => host.locator('.tossmark, .landfx').count(), { timeout: 8000 }).toBe(0);
  const first = (await played()).length;
  await throwMelone();
  await expect(host.locator('.tossmark.melone, .landfx').first()).toBeAttached({ timeout: 4000 });
  await expect
    .poll(async () => (await played()).slice(first).some((n) => n.startsWith('wurf-melone')), { timeout: 5000 })
    .toBe(true);
  expect(errors.list).toEqual([]);
});
