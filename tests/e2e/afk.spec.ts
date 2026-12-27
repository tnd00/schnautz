/*
 * AFK (2.9): Läuft die Uhr eines Menschen dreimal hintereinander ab, spielt die KI für ihn, bis er „Ich bin wieder da“
 * tippt. Der erste Test spielt das mit der kleinsten Zeit pro Zug echt durch (hostTable schaltet die Uhr aus, hier
 * kommt sie per Regel-Aktion zurück). Die übrigen messen den eigenen Platz mit Satz und Knopf und das 💤 an der Kachel
 * in allen vier Spielen, als Gastgeber und als Gast, ohne Uhr, damit der Stand beim Messen stehen bleibt.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { TURN_SECS } from '../../src/game/constants';
import type { GameKind } from '../../src/game/types';
import {
  chooseGame,
  closeAll,
  desktop,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  joinTable,
  devJump,
  myId,
  phone,
  unlockDev,
  view,
} from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const SIZES = ['390x844', '375x548', '360x640', '1280x860'];
const GAMES: GameKind[] = ['shithead', 'durak', 'schnautz', 'cabo'];
const SECS = TURN_SECS.find((s) => s > 0) ?? 10;

const size = (s: string) => {
  const [width, height] = s.split('x').map(Number);
  return { width, height };
};

async function table(browser: Browser, errors: Errors, game: GameKind, seats: number, name = 'Lena') {
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const guest = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, game);
  // Voll mit KIs, der Gast übernimmt einen KI-Platz
  if (seats > 2) await fillWithBots(host, seats);
  await joinTable(guest, code, name);
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  return { host, guest, gid: await myId(guest), hid: await myId(host) };
}

/** Gastgeber zieht selbst, sobald er dran ist (behalten oder passen), damit nur die Uhr des Gasts abläuft */
const hostPlays = (host: Page) =>
  host.evaluate(() => {
    const w = window.__schnautz!;
    const st = w.H.st!;
    const i = st.players.findIndex((p) => p.id === w.App.me);
    const a =
      st.phase === 'choose' && st.dealer === i
        ? ({ type: 'keep' } as const)
        : st.phase === 'play' && st.turn === i
          ? ({ type: 'pass' } as const)
          : null;
    if (a && !w.act(st, w.App.me, a)) w.hostCommit();
  });

test(`AFK: dreimal Zeit um (${SECS} s), die KI spielt für den Gast, bis er wieder da ist`, async ({ browser }) => {
  test.setTimeout(4 * 60_000);
  const errors = new Errors();
  const { host, guest, gid } = await table(browser, errors, 'schnautz', 2);
  // Fünf Leben, damit die Partie nicht mitten im letzten Schritt endet
  await host.evaluate((secs) => {
    const w = window.__schnautz!;
    w.act(w.H.st!, w.App.me, { type: 'rules', rules: { turnSecs: secs, dealerChoice: false, lives: 5 } });
    w.hostCommit();
  }, SECS);
  await expect.poll(async () => (await view(guest))?.rules.turnSecs).toBe(SECS);
  await host.click('[data-act=start]');
  await expect(guest.locator('#scr-game')).toBeVisible();

  await test.step('dreimal nicht gezogen: weg, mit Meldung im Verlauf, Satz und Knopf am Platz, 💤 beim Gastgeber', async () => {
    await expect
      .poll(
        async () => {
          await hostPlays(host);
          return (await view(host))?.players.find((p) => p.id === gid)?.away ?? false;
        },
        { timeout: 3 * (SECS + 12) * 1000, intervals: [400] },
      )
      .toBe(true);
    const v = await view(host);
    expect(v?.log.filter((e) => e.k === 'timeout' && e.p === gid)).toHaveLength(2);
    expect(v?.log.filter((e) => e.k === 'away' && e.p === gid)).toHaveLength(1);
    await expect(guest.locator('#me .outmsg.away')).toHaveText('Die KI spielt für dich.');
    await expect(guest.locator('#me [data-act=here]')).toBeVisible();
    await expect(host.locator(`.opp[data-pid="${gid}"] .zz`)).toBeVisible();
    // Keine Uhr mehr am eigenen Platz, die KI zieht in ihrer Taktung
    await expect(guest.locator('#me .clk')).toHaveCount(0);
  });

  await test.step('die KI zieht für den Gast in ihrer Taktung, ohne weitere Meldung „Zeit um“', async () => {
    const n0 = (await view(host))!.n;
    // Ab dem Moment, in dem der Gast dran ist, bis zu seinem Zug
    let t0 = 0;
    let nTurn = 0;
    let ms = 0;
    await expect
      .poll(
        async () => {
          await hostPlays(host);
          const v = await view(host);
          if (!v) return false;
          const gi = v.players.findIndex((p) => p.id === gid);
          if (!t0 && v.phase === 'play' && v.turn === gi) [t0, nTurn] = [Date.now(), v.n];
          const moved = v.log.some(
            (e) => e.n > nTurn && e.p === gid && ['pass', 'swap', 'swapAll', 'knock'].includes(e.k),
          );
          if (t0 && moved) ms = Date.now() - t0;
          return t0 > 0 && moved;
        },
        { timeout: 40_000, intervals: [300] },
      )
      .toBe(true);
    // Mit voller Zeit hätte es mindestens SECS Sekunden gedauert
    expect(ms).toBeLessThan(SECS * 1000);
    const log = (await view(host))?.log ?? [];
    expect(log.filter((e) => e.n > n0 && e.k === 'timeout' && e.p === gid)).toEqual([]);
  });

  await test.step('„Ich bin wieder da“ holt den Platz zurück, alle sehen es', async () => {
    // Die KI zieht im Sekundentakt für den Gast und #me wird bei jeder Ansicht neu geschrieben. Fällt der Tipp genau
    // in so einen Wechsel, geht er verloren, ein Mensch tippt dann nochmal (noteHere loggt trotzdem nur einmal)
    // Am Rundenende liegt das Ergebnisblatt bis zu 10 s über dem Knopf, bei einem Schnautz beim Austeilen gleich zweimal
    await expect
      .poll(
        async () => {
          const away = (await view(host))?.players.find((p) => p.id === gid)?.away ?? false;
          if (away) await guest.click('#me [data-act=here]', { timeout: 2000 }).catch(() => {});
          return away;
        },
        { timeout: 60_000, intervals: [1500] },
      )
      .toBe(false);
    expect((await view(host))?.log.filter((e) => e.k === 'here' && e.p === gid)).toHaveLength(1);
    await expect(guest.locator('#me .outmsg.away')).toHaveCount(0);
    await expect(host.locator(`.opp[data-pid="${gid}"] .zz`)).toHaveCount(0);
  });
  expect(errors.list).toEqual([]);
});

test('AFK: Wer weg ist, meldet sich am Partieende bereit, „Nochmal“ wartet nicht auf ihn', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const hctx = await desktop(browser);
  await unlockDev(hctx);
  const host = errors.watch(await hctx.newPage(), 'host');
  const guest = errors.watch(await (await phone(browser)).newPage(), 'gast');
  const code = await hostTable(host, 'Tahna');
  await chooseGame(host, 'shithead');
  await joinTable(guest, code, 'Lena');
  await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
  const gid = await myId(guest);
  await host.click('[data-act=start]');
  await expect(guest.locator('#scr-game')).toBeVisible();
  await devJump(host, 'sh-any', ['over']);
  const games = (await view(host))!.games;
  await host.evaluate((id) => {
    const w = window.__schnautz!;
    const p = w.H.st!.players.find((x) => x.id === id);
    if (p) p.away = true;
    w.act(w.H.st!, w.App.me, { type: 'ready' });
    w.hostCommit();
  }, gid);
  // Der Gast tippt nichts, trotzdem beginnt die nächste Partie, und er bleibt weg
  await expect.poll(async () => (await view(host))?.games, { timeout: 20_000 }).toBe(games + 1);
  expect((await view(host))?.players.find((p) => p.id === gid)?.away).toBe(true);
  expect(errors.list).toEqual([]);
});

/**
 * Nach dem Bereitmelden rückt die Knopfreihe des Gastgebers nach rechts. Ein Doppeltipp träfe je nach Stelle einen Knopf,
 * der gleich für alle gilt. Stellen gemessen: Anteil der Breite des getippten Knopfs und was danach dort liegt.
 */
for (const [end, act, at, next, width, height] of [
  ['sh-lose', 'rematch', 0.85, 'force', 390, 844],
  ['sh-win', 'ready', 0.05, 'lobbynow', 390, 844],
  ['sh-win', 'ready', 0.95, 'force', 1280, 860],
] as const)
  test(`Ergebnisblatt: Doppeltipp auf ${act} trifft nicht ${next}, ${width}x${height}`, async ({ browser }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const hctx = await desktop(browser);
    await unlockDev(hctx);
    const host = errors.watch(await hctx.newPage(), 'host');
    const guest = errors.watch(await (await phone(browser)).newPage(), 'gast');
    const code = await hostTable(host, 'Tahna');
    await chooseGame(host, 'shithead');
    await joinTable(guest, code, 'Lena');
    await expect.poll(async () => (await view(host))?.players.filter((p) => !p.bot).length).toBe(2);
    await host.click('[data-act=start]');
    await expect(guest.locator('#scr-game')).toBeVisible();
    await host.setViewportSize({ width, height });
    await devJump(host, end, ['over']);
    const games = (await view(host))!.games;
    const btn = host.locator(`.rbtns [data-act=${act}]`);
    await expect(btn).toBeVisible({ timeout: 30_000 });
    const b = (await btn.boundingBox())!;
    const [x, y] = [b.x + b.width * at, b.y + b.height / 2];
    // Beide Tipps in der Seite: Unter Last kam der zweite von außen erst nach der Sperre (BAR_GUARD_MS, 400 ms) an, dann
    // gilt er zu Recht. Nur dann ist es der Fehlerfall: Unter dem Finger liegt jetzt der andere Knopf
    const second = await host.evaluate(
      async ([px, py, want]) => {
        const under = () => document.elementFromPoint(px, py)?.closest<HTMLElement>('[data-act]') ?? null;
        const t0 = Date.now();
        under()!.click();
        while (under()?.dataset.act !== want && Date.now() - t0 < 2000) await new Promise((r) => setTimeout(r, 10));
        const el = under();
        el?.click();
        return { act: el?.dataset.act, ms: Date.now() - t0 };
      },
      [x, y, next] as const,
    );
    expect(second.act).toBe(next);
    expect(second.ms, 'zweiter Tipp noch in der Sperre').toBeLessThan(400);
    await host.waitForTimeout(600);
    // Die Partie wartet weiter auf den Gast
    const v = (await view(host))!;
    expect([v.phase, v.games]).toEqual(['over', games]);
    // Danach gelten die Knöpfe wieder
    await host.click('.rbtns [data-act=force]');
    await expect.poll(async () => (await view(host))?.games).toBe(games + 1);
    expect(errors.list).toEqual([]);
  });

/** Beide Menschen weg, ohne Uhr, damit niemand für sie zieht. Gast mit 16 Zeichen und Krone am Namen */
async function bothAway(host: Page, game: GameKind, gid: string): Promise<void> {
  await host.evaluate(
    ([g, id]) => {
      const w = window.__schnautz!;
      const st = w.H.st!;
      st.players.forEach((p) => {
        if (!p.bot) p.away = true;
      });
      st.reigns = { ...(st.reigns ?? {}), [g]: { win: id, lose: null, game: g } };
      w.hostCommit();
    },
    [game, gid] as const,
  );
  await expect.poll(async () => (await view(host))?.players.filter((p) => p.away).length).toBe(2);
}

async function measure(page: Page, where: string, shot?: string): Promise<void> {
  for (const s of SIZES) {
    await page.setViewportSize(size(s));
    await page.waitForTimeout(400);
    await expect(page.locator('#me [data-act=here]')).toBeVisible();
    const all = () => fitFindings(page, ['#me [data-act=here]', '#me .outmsg.away']);
    await expect
      .poll(all, { timeout: 3000 })
      .toEqual([])
      .catch(() => undefined);
    expect.soft(await all(), `${where} ${s}`).toEqual([]);
    if (shot && (s === '390x844' || s === '375x548'))
      await page.screenshot({ path: test.info().outputPath(`${shot}-${s}.png`) });
  }
}

for (const game of GAMES) {
  test(`AFK am eigenen Platz und an der Kachel: ${game} zu acht, alle Größen, Gastgeber und Gast`, async ({
    browser,
  }) => {
    test.setTimeout(3 * 60_000);
    const errors = new Errors();
    const { host, guest, gid, hid } = await table(browser, errors, game, 8, 'Maximiliane Lenz');
    await host.click('[data-act=start]');
    await expect(guest.locator('#scr-game')).toBeVisible();
    await bothAway(host, game, gid);
    // Im Karussell (mit der Kachel „Du“ seit 2.13 auch am PC zu acht) kann die Kachel gerade außer Sicht sein
    await expect(host.locator(`.opp[data-pid="${gid}"] .zz`)).toHaveCount(1);
    // Tauschrunde und Ansehen zuerst, dann der laufende Tisch
    const phase = (await view(host))?.phase;
    if (phase === 'swap' || phase === 'peek') {
      await measure(guest, `Gast ${phase}`, `${game}-${phase}-gast`);
      await host.evaluate(() => {
        const w = window.__schnautz!;
        if (!w.act(w.H.st!, w.App.me, { type: 'force' })) w.hostCommit();
      });
      await expect.poll(async () => (await view(guest))?.phase).toBe('play');
    }
    await guest.waitForTimeout(1500);
    await measure(guest, 'Gast', `${game}-gast`);
    await measure(host, 'Gastgeber', `${game}-host`);
    // Der Gast sieht den Gastgeber mit 💤, wenn die Kachel gerade im Bild ist
    expect(await guest.locator(`.opp[data-pid="${hid}"] .zz`).count()).toBe(1);
    expect(errors.list).toEqual([]);
  });
}
