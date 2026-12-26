/*
 * Schocken am Tisch der Webseite mit einem echten Browser: werfen, rauslegen und stehen lassen per Tipp, die Becher
 * sitzen über ihren Würfeln, und beim Lüften verrät nichts, wer verliert. Der Stand ist dann schon in der nächsten Runde,
 * die mit genau dieser Person beginnt: Uhr, Karussell und der Hinweis im Chat dürfen erst danach dorthin.
 * Layout und Ergebnisblatt misst fit.spec.ts, ganze Partien spielt tests/unit/tisch-schocken-wache.test.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { drag, dragReady, GUARD_MS } from './drag';
import { chooseGame, closeAll, Errors, fillWithBots, hostTable, phone, startGame } from './helpers';

test.afterEach(closeAll);

const HOCH = [6, 6, 5];
const TIEF = [2, 2, 1];

/** Neue Runde, ich beginne */
const runde = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.sc!;
    const no = [false, false, false];
    Object.assign(S, {
      order: st.players.map((p) => p.id),
      cups: {},
      max: 0,
      roll: 0,
      dice: [0, 0, 0],
      held: no,
      fix: [],
    });
    delete S.lift;
    st.turn = 0;
    s.hostCommit();
  });

/** Der nächste Platz wirft einmal, mit `d` als Augen der Reihe nach, der erste lässt danach stehen */
const wirft = (page: Page, d: number[] = []): Promise<void> =>
  page.evaluate((d) => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const id = st.players[st.turn].id;
    const erste = !st.sc!.max;
    const e = s.act(st, id, { type: 'scthrow' }, () => (d.shift()! - 0.5) / 6);
    const f = erste ? s.act(st, id, { type: 'scstand' }) : null;
    if (e || f) throw new Error(JSON.stringify(e ?? f));
    s.hostCommit();
  }, d);

const laeuft = (page: Page, busy: boolean): Promise<unknown> =>
  page.waitForFunction((b) => window.__schnautz!.SEQ.busy === b, busy, { timeout: 20_000 });

/** Was gerade zu sehen ist und jemanden verraten könnte */
const zuSehen = (page: Page) =>
  page.evaluate(() => ({
    uhren: document.querySelectorAll('.clk').length,
    hinweis: !document.querySelector<HTMLElement>('#turnnote')!.hidden,
    blatt: document.querySelectorAll('#overlay .paper.result').length,
    plaetze: Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>('#opps > .opp')].map((o) => [o.dataset.pid, o.dataset.slot]),
    ),
  }));

test('Schocken am Handy: werfen und rauslegen, Becher über den Würfeln, beim Lüften verrät nichts den Verlierer', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await phone(browser)).newPage(), 'host');
  await hostTable(page, 'Tahna');
  await chooseGame(page, 'schocken');
  await fillWithBots(page, 6);
  await page.evaluate(() => {
    const s = window.__schnautz!;
    s.BOTS.hold = true;
    s.act(s.H.st!, s.App.me, { type: 'rules', rules: { turnSecs: 60 } });
    s.hostCommit();
  });
  await startGame(page);
  await expect(page.locator('#table[data-game=schocken] .sctray')).toBeVisible({ timeout: 15_000 });

  // Per Tipp: werfen, einen Würfel rauslegen, stehen lassen
  await runde(page);
  const sc = () => page.evaluate(() => window.__schnautz!.H.st!.sc!);
  await page.locator('#me [data-act=scthrow]:not([aria-disabled=true])').click();
  await expect.poll(async () => (await sc()).roll).toBe(1);
  await expect(page.locator('#center .pdie.roll')).toHaveCount(0);
  await page.locator('#center [data-act=scdie][data-i="0"]').click();
  await expect.poll(async () => (await sc()).held[0]).toBe(true);
  // Per Finger: einen zweiten Würfel in die Bank ziehen. Klicks bis GUARD_MS danach gehören noch zur Geste
  await dragReady(page);
  await drag(page, page.locator('#center [data-drag=tray][data-i="1"]'), page.locator('#center [data-drop=hold]'));
  await expect.poll(async () => (await sc()).held).toEqual([true, true, false]);
  await page.waitForTimeout(GUARD_MS + 50);
  await page.locator('#me [data-act=scstand]:not([aria-disabled=true])').click();
  await expect.poll(async () => (await sc()).max).toBe(1);

  // Ich verliere: offener Chat, eigene Uhr
  await runde(page);
  await wirft(page, [...TIEF]);
  for (let i = 0; i < 4; i++) await wirft(page);
  await laeuft(page, false);
  const becher = await page.evaluate(() =>
    [...document.querySelectorAll('#opps .sclid')].map((l) => {
      const a = l.getBoundingClientRect();
      const b = l.querySelector('.pcupi')!.getBoundingClientRect();
      const weg = Math.hypot(a.left + a.width / 2 - b.left - b.width / 2, a.top + a.height / 2 - b.top - b.height / 2);
      return weg < 3 && b.height > 10 && b.height <= a.height + 2;
    }),
  );
  expect(becher, 'Becher sitzen auf ihren Würfeln').toEqual([true, true, true, true]);
  await page.click('#logfab');
  await wirft(page, Array(5).fill(HOCH).flat());
  await laeuft(page, true);
  expect(await zuSehen(page), 'Lüften, ich verliere').toMatchObject({ uhren: 0, hinweis: false, blatt: 0 });
  await laeuft(page, false);
  expect(await zuSehen(page), 'danach bin ich dran').toMatchObject({ uhren: 1, hinweis: true });
  await page.click('[data-act=closelog]');

  // Der erste Gegner verliert, in der Mitte steht noch der letzte, der geworfen hat
  await runde(page);
  await wirft(page, [...HOCH]);
  for (let i = 0; i < 4; i++) await wirft(page);
  await laeuft(page, false);
  const vorher = (await zuSehen(page)).plaetze;
  await wirft(page, [...TIEF, ...Array(4).fill(HOCH).flat()]);
  await laeuft(page, true);
  expect((await zuSehen(page)).plaetze, 'Karussell steht beim Lüften').toEqual(vorher);
  await laeuft(page, false);
  await expect.poll(async () => (await zuSehen(page)).plaetze, { message: 'danach dreht es' }).not.toEqual(vorher);
  expect(errors.list).toEqual([]);
});
