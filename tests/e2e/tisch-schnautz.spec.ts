/*
 * W78: Schnautz als Szene für die App, mit echtem Aufdecken zwischen zwei Seiten. Die Unit-Wächter stellen die Uhr
 * selbst, hier läuft sie: Fremde Karten, Folge, Krone und Blatt kommen erst mit ihrem Zeitpunkt in die Szene, ein Tipp
 * daneben überspringt. Mit TISCH_OUT=<ordner> schreibt die Spec die Szenen für pruefe.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { SZ_SHOW } from '../../src/game/schnautz-show';
import { appPage, last, msgs, scenes, send, type Szene, zerSeen, watchZer } from './app-tisch';
import { closeAll, desktop, Errors, hostTable, joinTable, myId } from './helpers';

test.afterEach(closeAll);

type Zone = { id: string; teile?: { id: string; bild: string }[] };
const hand = (s: Szene, id: string): string[] =>
  (s.plaetze.find((p) => p.id === id)!.zonen as Zone[])
    .filter((z) => z.id === `${id}:hand`)
    .flatMap((z) => (z.teile ?? []).map((t) => t.bild));
const signs = (s: Szene): string[] => s.plaetze.flatMap((p) => (p.zeichen as string[] | undefined) ?? []);

const hostAct = (host: Page, a: unknown): Promise<void> =>
  host.evaluate((x) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, x as never);
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  }, a);

/** Gastgeber setzt den Stand: wer am Zug ist, Hände, Mitte und Leben */
const setSz = (host: Page, turn: string, hands: Record<string, string[]>, middle: string[], lives: number) =>
  host.evaluate(
    ([turn, hands, middle, lives]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      Object.assign(st, { phase: 'play', hands, middle, knocker: null, afterKnock: 0, turns: 4, passes: 0 });
      st.turn = st.players.findIndex((p) => p.id === turn);
      st.players.forEach((p) => (p.lives = lives));
      s.hostCommit();
    },
    [turn, hands, middle, lives] as const,
  );

test('W78: Schnautz als Szene, Tauschen, Aufdecken reihum, letzte Runde überspringen', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await hostAct(host, { type: 'game', game: 'schnautz' });
  await joinTable(app, code, 'Kalle-App');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await host.click('[data-act=start]');
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.game)).toBe('schnautz');
  const [hid, aid] = [await myId(host), await myId(app)];
  const HOST = ['S10', 'SB', 'S9'];

  // Eigener Zug: Hand- und Mittelkarte antippen, dann tauschen
  await setSz(host, aid, { [hid]: HOST, [aid]: ['HK', 'C7', 'D8'] }, ['H7', 'D9', 'S8'], 2);
  await expect.poll(async () => (await last(app))?.s.leiste?.knoepfe.length).toBe(4);
  await send(app, { t: 'antippen', id: 'hand:1' });
  await send(app, { t: 'antippen', id: 'mid:0' });
  await expect.poll(async () => (await last(app))!.text).toContain('"vorschau"');
  await send(app, { t: 'knopf', id: 'swap' });
  await expect.poll(() => host.evaluate((x) => window.__schnautz!.H.st!.hands[x], aid)).toEqual(['HK', 'H7', 'D8']);
  await expect
    .poll(async () => (await scenes(app)).filter((x) => x.text.includes('"art":"bewegen"')).length)
    .toBeGreaterThan(0);

  // Der Gastgeber klopft, die App schiebt: Seine Karten kommen erst, wenn er aufdeckt, das Blatt nach der Show
  await hostAct(host, { type: 'knock' });
  await expect.poll(async () => (await last(app))?.s.leiste?.knoepfe.length).toBe(4);
  const n = (await scenes(app)).length;
  await send(app, { t: 'knopf', id: 'pass' });
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel, { timeout: 15_000 }).toBe(aid);
  const run = (await scenes(app)).slice(n);
  const open = run.findIndex((x) => hand(x.s, hid).length > 0);
  const lost = run.findIndex((x) => x.text.includes('"getroffen"'));
  const sheet = run.findIndex((x) => x.s.ergebnis);
  expect(open).toBeGreaterThan(0);
  expect(lost).toBeGreaterThan(open);
  expect(sheet).toBeGreaterThan(lost);
  expect(hand(run[open].s, hid)).toEqual(HOST);
  // Mit der Szene kommt das Kino dazu: umdrehen, Herz, Leben weg
  expect(run[open].text).toContain('"art":"umdrehen"');
  expect(run[lost].text).toContain('"blinken":2');
  expect(run.filter((x) => x.text.includes('"vorlage":"lebenWeg"'))).toHaveLength(1);
  for (const x of run.slice(0, open)) for (const c of HOST) expect(x.text).not.toContain(`"${c}"`);
  expect(run[sheet].t - run[lost].t).toBeGreaterThan(SZ_SHOW.blink + SZ_SHOW.fly + SZ_SHOW.banner - 300);

  // Nächste Runde: Ein Tipp daneben überspringt das Aufdecken
  const again = async (lives: number): Promise<void> => {
    await send(app, { t: 'knopf', id: 'ready' });
    await hostAct(host, { type: 'ready' });
    await expect.poll(async () => (await last(app))!.s.ergebnis).toBeUndefined();
    await setSz(host, hid, { [hid]: HOST, [aid]: ['HK', 'C7', 'D8'] }, ['H7', 'D9', 'CA'], lives);
    await hostAct(host, { type: 'knock' });
    await expect.poll(async () => (await last(app))?.s.leiste?.knoepfe.length).toBe(4);
  };
  await again(2);
  await send(app, { t: 'knopf', id: 'pass' });
  await expect.poll(async () => hand((await last(app))!.s, hid).length, { timeout: 5_000 }).toBe(3);
  await send(app, { t: 'daneben' });
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel, { timeout: 1_500 }).toBe(aid);

  // Letzte Runde: Wer verliert, geht unter. Krone und Blatt fallen zusammen erst mit der Enthüllung
  await again(0);
  await watchZer(app);
  const m = (await scenes(app)).length;
  await send(app, { t: 'knopf', id: 'pass' });
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel, { timeout: 20_000 }).toBe(hid);
  const end = (await scenes(app)).slice(m);
  const at = end.findIndex((x) => x.s.ergebnis);
  for (const x of end.slice(0, at)) {
    expect(signs(x.s)).toEqual([]);
    expect(x.text).not.toMatch(/"(?:getroffen|vorn|verlierer|koenig)"/);
  }
  expect(end.slice(0, at).filter((x) => x.text.includes('"vorlage":"versinken"'))).toHaveLength(1);
  expect(signs(end[at].s)).toEqual(['krone']);
  expect(end[at].text).toContain('"vorlage":"krone"');
  await expect.poll(async () => (await last(app))!.s.sperre ?? false).toBe(false);
  expect(await zerSeen(app)).toBe(false);

  expect((await msgs(app)).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);
  const all = (await scenes(app)).filter((x) => x.s.spiel === 'schnautz');
  if (process.env.TISCH_OUT) {
    mkdirSync(process.env.TISCH_OUT, { recursive: true });
    all.forEach((x, i) =>
      writeFileSync(join(process.env.TISCH_OUT!, `schnautz-e2e-${String(i + 1).padStart(3, '0')}.json`), x.text),
    );
  }
  expect(errors.list).toEqual([]);
});
