/*
 * Nur Prüfzweig (WebKit): Mau-Mau und Gier als ganze Partie über die Oberfläche, eine Person am Handy gegen KIs. Tippen
 * und Ziehen wechseln sich ab. Jede Eingabe muss den Stand ändern, sonst zählt sie als verloren und macht den Test rot.
 */
import { expect, test, type Page } from '@playwright/test';
import { giAll } from '../../src/game/gier-karten';
import { stelleLage, type Lage as GiLage } from './gier-lage';
import { bericht, wache } from './zz-textwache';
import { drag, dragIdle, dragReady, GUARD_MS, tap } from './drag';
import {
  chooseGame,
  closeAll,
  Errors,
  fillWithBots,
  fitFindings,
  hostTable,
  phone,
  quickBots,
  startGame,
} from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const SHOTS = process.env.MAUMAU_SHOTS;
/** In einer vollen Hand liegt auf der Mitte schon die nächste Karte, zu sehen ist der linke Rand */
const RAND = { x: 9, y: 22 };

interface Lage {
  phase: string;
  n: number;
  dran: boolean;
  /** Mau-Mau: Farbe wählen, gezogen, aussetzen */
  pick: boolean;
  drew: boolean;
  skip: boolean;
  /** Gier: Karten in meiner Reihe */
  reihe: number;
  r: number;
}

const lage = (page: Page): Promise<Lage> =>
  page.evaluate(() => {
    const s = window.__schnautz!;
    const v = s.App.view!;
    const st = s.H.st!;
    return {
      phase: v.phase,
      n: v.n,
      dran: v.phase === 'play' && st.players[st.turn]?.id === s.App.me && !s.App.busy,
      pick: !!v.mm?.pick,
      drew: !!v.mm?.drew,
      skip: !!v.mm?.skip,
      reihe: v.gi?.P[s.App.me]?.c.length ?? 0,
      r: v.mm?.r ?? v.gi?.r ?? 0,
    };
  });

const EN = process.env.PW_LANG === 'en';
for (const game of ['maumau', 'gier'] as const)
  for (const [leute, breite] of EN
    ? [
        [2, 390],
        [8, 390],
        [2, 320],
        [8, 320],
      ]
    : [
        [2, 390],
        [8, 390],
      ]) {
    const dunkel = leute === 8;
    test(`Partie ${game} zu ${leute} bei ${breite} über die Oberfläche [${dunkel ? 'dunkel' : 'hell'}]`, async ({
      browser,
    }) => {
      test.setTimeout(20 * 60_000);
      const errors = new Errors();
      const ctx = await phone(browser);
      await ctx.addInitScript((d) => {
        localStorage.setItem('schnautz:allgames', 'true');
        if (d) localStorage.setItem('schnautz:theme', '"dark"');
      }, dunkel);
      if (EN) await wache(ctx);
      const page = errors.watch(await ctx.newPage(), 'handy');
      if (EN) {
        // Ein Bild je neuer Meldung, gleich wenn sie steht
        const da = new Set<string>();
        await page.exposeFunction('__meldung', async (t: string) => {
          const k = t.replace(/\d+/g, '#').replace(/^\S+ /, '');
          if (!SHOTS || da.has(k) || da.size >= 24) return;
          da.add(k);
          await page
            .screenshot({ path: `${SHOTS}/meld-${game}-${leute}-${breite}-${String(da.size).padStart(2, '0')}.png` })
            .catch(() => undefined);
        });
        await page.addInitScript(() =>
          addEventListener('DOMContentLoaded', () =>
            new MutationObserver((ms) => {
              for (const m of ms)
                for (const n of m.addedNodes)
                  if (
                    n instanceof HTMLElement &&
                    n.closest('#fly, #announce') &&
                    !n.matches('.card, .gic') &&
                    !n.querySelector('.card, .gic') &&
                    n.textContent
                  )
                    setTimeout(
                      () => void (window as unknown as { __meldung: (t: string) => void }).__meldung(n.textContent!),
                      350,
                    );
            }).observe(document.body, { childList: true, subtree: true }),
          ),
        );
      }
      await hostTable(page, 'Tahna');
      await chooseGame(page, game);
      await fillWithBots(page, leute);
      if (breite === 320) await page.setViewportSize({ width: 320, height: 568 });
      await quickBots(page);
      await startGame(page);
      await dragReady(page);

      const zahl: Record<string, number> = {};
      const verloren: string[] = [];
      const funde: Record<string, number> = {};
      const plus = (o: Record<string, number>, k: string): void => void (o[k] = (o[k] ?? 0) + 1);
      const gesehen = new Set<string>();
      const bild = async (name: string): Promise<void> => {
        if (!SHOTS || gesehen.has(name)) return;
        gesehen.add(name);
        await page.screenshot({ path: `${SHOTS}/partie-${game}-${leute}-${breite}-${name}.png` });
      };
      /** Führt eine Eingabe aus und wartet, bis der Stand weitergeht */
      const mach = async (name: string, f: () => Promise<unknown>): Promise<void> => {
        const vor = (await lage(page)).n;
        let fehler = '';
        await f().catch((e: Error) => (fehler = e.message.split('\n')[0]));
        const ok = await expect
          .poll(async () => (await lage(page)).n, { timeout: 6000 })
          .not.toBe(vor)
          .then(() => true)
          .catch(() => false);
        plus(zahl, name);
        if (ok && !fehler) return;
        verloren.push(`${name} (Zug ${vor}${ok ? ', Stand ging trotzdem weiter' : ''}) ${fehler}`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/verloren-${game}-${leute}-${verloren.length}.png` });
        if (verloren.length > 8) throw new Error(`Zu viele verlorene Eingaben:\n${verloren.join('\n')}`);
      };
      const knopf = (act: string) => page.locator(`#me [data-act=${act}]:not([aria-disabled=true])`);
      const druck = (act: string): Promise<void> =>
        mach(`tipp ${act}`, async () => {
          // Nach einem Wechsel der Leiste schluckt sie Tipps gewollt 400 ms lang
          await expect(knopf(act).first()).toBeVisible();
          await page.waitForTimeout(GUARD_MS + 50);
          await tap(page, knopf(act).first());
        });

      const maumau = async (l: Lage, i: number): Promise<void> => {
        if (l.pick) {
          await bild('wunsch');
          return druck(['mmwishc', 'mmwishs', 'mmwishh', 'mmwishd'][i % 4]);
        }
        if (await knopf('mmsit').count()) return druck('mmsit');
        // Der Bube zuerst, damit der Farbwunsch vorkommt
        const karten = await page
          .locator('#me .mmhand .card[data-drag]')
          .evaluateAll((es) => es.map((e) => (e as HTMLElement).dataset.fk!));
        const k = karten.find((c) => /B(:2)?$/.test(c)) ?? karten[0];
        if (k) {
          const karte = page.locator(`#me .mmhand .card[data-fk="${k}"]`);
          if (i % 2)
            return mach('zieh Karte', async () => {
              const b = (await karte.boundingBox())!;
              await drag(page, { x: b.x + RAND.x, y: b.y + RAND.y }, page.locator('#center .mmpile'));
            });
          return mach('tipp Karte, legen', async () => {
            // Eine eben gezogene Karte ist schon gewählt, ein Tipp legt sie dann
            if (!(await karte.evaluate((e) => e.classList.contains('sel')))) {
              await tap(page, karte, RAND);
              await expect(karte).toHaveClass(/\bsel\b/, { timeout: 3000 });
              await page.waitForTimeout(GUARD_MS + 50);
            }
            await tap(page, knopf('mmplay'));
          });
        }
        if (l.drew) return druck('mmkeep');
        if (i % 2 && (await page.locator('#center .mmtop[data-drag]').count()))
          return mach('zieh Stapel', () => drag(page, page.locator('#center .mmtop'), page.locator('#me .mmhand')));
        return druck('mmdraw');
      };
      const gier = async (l: Lage, i: number): Promise<void> => {
        const ziele = page.locator('#opps .gipick:not([aria-disabled=true])');
        // Eine doppelte Karte liegt erst eine Weile da, der eigene Zug beginnt danach. Erst dann steht fest, was dran ist
        await expect(ziele.or(knopf('gidraw')).or(knopf('giself')).first()).toBeVisible();
        await page.waitForTimeout(GUARD_MS + 50);
        if (await ziele.count()) {
          await bild('wahl');
          if (i % 2)
            return mach('zieh Sonderkarte', () =>
              drag(
                page,
                page.locator('#center .giopen .gic'),
                page.locator('#opps .opp:has(.gipick:not([aria-disabled=true]))').first(),
              ),
            );
          return mach('tipp Person', () => tap(page, ziele.first()));
        }
        if (await knopf('giself').count()) return druck('giself');
        if (l.reihe >= 4 && (await knopf('gistop').count())) return druck('gistop');
        if (i % 2 && (await page.locator('#center .gideck [data-drag=deck]').count()))
          return mach('zieh Stapel', () =>
            drag(page, page.locator('#center .gideck .gic'), page.locator('#me .gimine')),
          );
        return druck('gidraw');
      };

      const blatt = page.locator('#overlay .paper.result');
      const ende = Date.now() + 18 * 60_000;
      let runden = 0;
      for (let i = 0; ;) {
        if (Date.now() > ende)
          throw new Error(`Partie nach 18 Minuten nicht zu Ende: ${JSON.stringify(await lage(page))}`);
        const l = await lage(page);
        if (l.phase === 'over') break;
        if (l.phase === 'end') {
          if (!(await blatt.isVisible())) {
            await page.waitForTimeout(100);
            continue;
          }
          await page.waitForTimeout(500);
          if (!(await blatt.isVisible())) continue;
          for (const f of await fitFindings(page, ['#overlay .paper.result'])) plus(funde, `Blatt: ${f}`);
          await bild('runde');
          runden = l.r;
          // Die Uhr startet die nächste Runde nach zehn Sekunden auch ohne uns, dann fehlt der Knopf
          await tap(page, blatt.locator('[data-act=ready]')).then(
            () => plus(zahl, 'tipp Bereit'),
            () => plus(zahl, 'Uhr war schneller'),
          );
          await expect.poll(async () => (await lage(page)).phase, { timeout: 20_000 }).not.toBe('end');
          continue;
        }
        // „Mau!“ geht auch außer der Reihe
        if (game === 'maumau' && (await knopf('mmmau').count())) {
          await bild('mau');
          await druck('mmmau');
          continue;
        }
        if (!l.dran) {
          await page.waitForTimeout(60);
          continue;
        }
        await dragIdle(page);
        await page.waitForTimeout(GUARD_MS + 100);
        const j = await lage(page);
        if (!j.dran || j.n !== l.n) continue;
        if (i % 3 === 0) {
          // Nur was nach einer halben Sekunde noch da ist, zählt, sonst war es ein Übergang
          const eins = await fitFindings(page, ['#me', '#center']);
          if (eins.length) {
            await page.waitForTimeout(500);
            const zwei = await fitFindings(page, ['#me', '#center']);
            for (const f of zwei.filter((x) => eins.includes(x))) plus(funde, f);
            if (zwei.some((x) => eins.includes(x))) await bild(`fund-${i}`);
          }
          if (i === 3) await bild('zug');
        }
        await (game === 'maumau' ? maumau(j, i) : gier(j, i));
        i++;
      }
      await expect(async () => {
        if (!(await blatt.isVisible())) await page.touchscreen.tap(5, 5);
        await expect(blatt).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: 60_000 });
      await page.waitForTimeout(700);
      await bild('ende');
      for (const f of await fitFindings(page, ['#overlay .paper.result'])) plus(funde, `Endblatt: ${f}`);
      console.log(
        `PARTIE ${game} zu ${leute}: ${runden + 1} Runden ${JSON.stringify(zahl)} verloren ${JSON.stringify(verloren)} Funde ${JSON.stringify(funde)}`,
      );
      if (EN) expect.soft(await bericht(page, `${game}-${leute}-${breite}`), 'Texte').toEqual([]);
      expect.soft(verloren, 'Eingaben ohne Wirkung').toEqual([]);
      expect.soft(funde, 'Layout').toEqual({});
      expect.soft(errors.list).toEqual([]);
    });
  }

test('Gier: Person wählen zu acht, tippen und ziehen', async ({ browser }) => {
  test.setTimeout(3 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'handy');
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'gier');
  await fillWithBots(page, 8);
  await page.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
  await startGame(page);
  await dragReady(page);
  const ids = await page.evaluate(() => window.__schnautz!.H.st!.players.map((p) => p.id));
  const stand = (id: string) => page.evaluate((id) => window.__schnautz!.H.st!.gi!.P[id].s, id);
  for (const s of ['390x844', '320x568']) {
    const [width, height] = s.split('x').map(Number);
    await page.setViewportSize({ width, height });
    for (const k of [1, 4, 7])
      for (const wie of ['tippen', 'ziehen']) {
        await page.evaluate(stelleLage, [{ reihe: ['z5'], ask: 'heim', andere: 2 } as GiLage, giAll(false)] as const);
        await dragIdle(page);
        await page.waitForTimeout(GUARD_MS + 150);
        expect(await stand(ids[k])).toBe('in');
        if (wie === 'tippen') await tap(page, page.locator(`#opps .gipick[data-to="${ids[k]}"]`));
        else await drag(page, page.locator('#center .giopen .gic'), page.locator(`#opps .opp[data-pid="${ids[k]}"]`));
        await expect.poll(() => stand(ids[k]), { message: `${s} ${wie} Platz ${k}` }).toBe('done');
      }
  }
  expect(errors.list).toEqual([]);
});
