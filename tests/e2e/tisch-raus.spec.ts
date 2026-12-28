/*
 * Rausschmiss als Szene für die App, zwischen zwei Seiten: Anwürfeln, Wurf per Wischen, Ziehen per Tipp und mit dem
 * Finger, Rauswurf und Partieende. Die Unit-Wächter ersetzen Netz und Uhr, hier laufen sie: Gemeldet wird nur, was
 * besonders ist, und erst, wenn die Figur dort steht, und die Krone kommt erst mit der Enthüllung. Mit
 * TISCH_OUT=<ordner> schreibt die Spec die Szenen für pruefe.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { RA_SAY } from '../../src/content/texts/raus-say';
import { RA_SHOW } from '../../src/game/constants';
import type { RaState } from '../../src/game/raus-typen';
import { appPage, last, msgs, scenes, send, type Szene, watchZer, zerSeen } from './app-tisch';
import { chooseGame, closeAll, desktop, Errors, hostTable, joinTable, myId, startGame } from './helpers';

test.afterEach(closeAll);

type Figur = { id: string; ort: string; tap?: { ok: boolean }; zug?: { nach: string; raus?: string } };
type Zone = { id: string; teile?: Figur[]; gesten?: string[] };
type Meldung = { e: 'meldung'; stufe: string; text: string; nurJetzt?: true };
const zone = (s: Szene | undefined, id: string): Zone | undefined =>
  (s?.mitte.zonen as Zone[] | undefined)?.find((z) => z.id === id);
const figur = async (app: Page, id: string): Promise<Figur | undefined> =>
  zone((await last(app))?.s, 'brett')?.teile?.find((f) => f.id === id);
const signs = (s: Szene): string[] => s.plaetze.flatMap((p) => (p.zeichen as string[] | undefined) ?? []);
const schritte = (xs: { s: Szene }[]) =>
  xs.flatMap((x) => x.s.kino?.schritte ?? []) as unknown as Record<string, unknown>[];
const meldungen = async (app: Page, ab = 0): Promise<(Meldung & { t: number })[]> =>
  (await msgs(app))
    .filter((x) => x.t >= ab && (x.m as Meldung).e === 'meldung')
    .map((x) => ({ ...(x.m as Meldung), t: x.t }));

const hostAct = (host: Page, a: unknown): Promise<void> =>
  host.evaluate((x) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, x as never);
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  }, a);
const S = (host: Page): Promise<RaState> => host.evaluate(() => window.__schnautz!.H.st!.ra!);

/** Die App kennt den neuesten Stand. Eine Eingabe zum alten fiele still weg oder käme als Fehler zurück */
const angekommen = (host: Page, app: Page): Promise<void> =>
  expect
    .poll(async () => (await app.evaluate(() => window.__schnautz!.App.view?.ra?.t)) === (await S(host)).t)
    .toBe(true);

/** Neuer Zug von `wer` mit diesen Schritten. Mit `d` liegt der Wurf schon da */
async function stelle(host: Page, app: Page, P: Record<string, number[]>, wer: string, d = 0): Promise<void> {
  await host.evaluate(
    ([P, wer, d]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ra!;
      delete S.pick;
      delete S.mid;
      Object.assign(S.P, P);
      Object.assign(S, { t: S.t + 1, z: S.z + 1, left: 1, hit: 0 }, d ? { d, pick: true, mid: true } : {});
      st.turn = st.players.findIndex((p) => p.id === wer);
      s.hostCommit();
    },
    [P, wer, d] as const,
  );
  await angekommen(host, app);
}

test('Rausschmiss als Szene: Wischen, Ziehen, Rauswurf, Krone erst mit der Enthüllung', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  // Vor 2.41.0 braucht Rausschmiss den Dev-Schalter, auch bei der App, sonst bleibt sie am Web-Tisch (hasScene)
  for (const p of [host, app]) await p.addInitScript(() => localStorage.setItem('schnautz:allgames', 'true'));
  const code = await hostTable(host, 'Tina');
  await chooseGame(host, 'raus');
  await joinTable(app, code, 'Kalle-App');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await startGame(host);
  await expect.poll(async () => zone((await last(app))?.s, 'brett')?.teile?.length, { timeout: 15_000 }).toBe(6);
  const [hid, aid] = [await myId(host), await myId(app)];
  const darfWerfen = (): Promise<void> =>
    expect.poll(async () => zone((await last(app))?.s, 'schale')?.gesten ?? []).toContain('wurf');
  const wische = (a: number, v: number): Promise<number> => send(app, { t: 'geste', art: 'wurf', id: 'schale', a, v });

  // Anwürfeln, bei Gleichstand noch einmal
  for (let i = 0; i < 20; i++) {
    const st = await host.evaluate(() => {
      const s = window.__schnautz!.H.st!;
      return { s: !!s.ra!.s, turn: s.players[s.turn]?.id, t: s.ra!.t };
    });
    if (!st.s) break;
    if (st.turn === hid) await hostAct(host, { type: 'raroll' });
    else {
      await angekommen(host, app);
      await darfWerfen();
      await wische(12, 70);
    }
    await expect.poll(async () => (await S(host)).t).toBeGreaterThan(st.t);
  }
  expect((await S(host)).s).toBeUndefined();

  // Mein erster Zug beginnt mit einem Satz, was zu tun ist
  await stelle(host, app, { [hid]: [9, -1, -1], [aid]: [5, 11, -1] }, aid);
  await expect.poll(async () => (await meldungen(app)).find((m) => m.text === RA_SAY.tips[0])?.nurJetzt).toBe(true);

  // Wischen: Der Würfel fliegt mit meiner Richtung, danach zieht ein Tipp. Beides sieht man, gemeldet wird nichts
  await darfWerfen();
  const n1 = (await scenes(app)).length;
  const t1 = await wische(-40, 90);
  await expect
    .poll(async () => schritte((await scenes(app)).slice(n1)))
    .toMatchObject([{ art: 'wuerfeln', platz: aid, zone: 'schale', a: -40, v: 90 }]);
  const kann = zone((await last(app))!.s, 'brett')!.teile!.find((f) => f.tap?.ok)!;
  await send(app, { t: 'antippen', id: kann.id });
  await expect.poll(async () => schritte((await scenes(app)).slice(n1)).map((x) => x.art)).toContain('laufen');
  await expect.poll(async () => (await figur(app, kann.id))?.ort).toBe(kann.zug!.nach);
  await app.waitForTimeout(RA_SHOW.roll + 6 * RA_SHOW.step + 500);
  const texte = (await meldungen(app, t1)).map((m) => m.text);
  expect(texte.filter((t) => !RA_SAY.tips.includes(t))).toEqual([]);

  // Rauswurf: Erst läuft meine Figur, dann fliegt die andere, und erst dann steht es da
  const { L, W } = await S(host);
  await stelle(host, app, { [hid]: [L + 4, -1, -1], [aid]: [1, 6, -1] }, aid, 3);
  await expect.poll(async () => (await figur(app, `${aid}:f0`))?.zug?.raus).toBe(`${hid}:f0`);
  const n2 = (await scenes(app)).length;
  const t2 = await send(app, { t: 'antippen', id: `${aid}:f0` });
  await expect
    .poll(async () => schritte((await scenes(app)).slice(n2)))
    .toMatchObject([
      { art: 'laufen', teil: `${aid}:f0` },
      { art: 'rauswurf', teil: `${hid}:f0`, durch: aid },
    ]);
  const raus = RA_SAY.kicks(null, 'Tina');
  await expect.poll(async () => (await meldungen(app, t2)).map((m) => m.text)).toContain(raus);
  const los = (await scenes(app)).slice(n2).find((x) => x.s.kino)!.t;
  expect((await meldungen(app, t2)).find((m) => m.text === raus)!.t - los).toBeGreaterThan(3 * RA_SHOW.step - 100);
  expect((await S(host)).P[hid]).toEqual([-1, -1, -1]);

  // Die letzte Figur mit dem Finger ins Ziel: Krone und Blatt kommen erst mit der Enthüllung
  await stelle(host, app, { [hid]: [5, -1, -1], [aid]: [W, W + 1, W - 1] }, aid, 3);
  await expect.poll(async () => (await figur(app, `${aid}:f2`))?.zug?.nach).toBe(`${aid}:ziel:2`);
  await watchZer(app);
  const n3 = (await scenes(app)).length;
  await send(app, { t: 'ablegen', von: `${aid}:f2`, nach: `${aid}:ziel:2` });
  await expect
    .poll(async () => (await last(app))!.s.ergebnis?.zeilen?.find((z) => z.platz === aid)?.ton, { timeout: 25_000 })
    .toBe('gut');
  expect(await host.evaluate(() => window.__schnautz!.H.st!.winner)).toBe(aid);
  const end = (await scenes(app)).slice(n3);
  const at = end.findIndex((x) => x.s.ergebnis);
  for (const x of end.slice(0, at)) {
    expect(signs(x.s)).not.toContain('krone');
    expect(x.text).not.toMatch(/"(?:getroffen|vorn|verlierer|koenig)"/);
  }
  expect(signs(end[at].s)).toContain('krone');
  expect(end[at].text).toContain('"vorlage":"krone"');
  await expect.poll(async () => (await last(app))!.s.sperre ?? false).toBe(false);
  expect(await zerSeen(app)).toBe(false);

  expect((await msgs(app)).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);
  if (process.env.TISCH_OUT) {
    mkdirSync(process.env.TISCH_OUT, { recursive: true });
    (await scenes(app))
      .filter((x) => x.s.spiel === 'raus')
      .forEach((x, i) =>
        writeFileSync(join(process.env.TISCH_OUT!, `raus-e2e-${String(i + 1).padStart(3, '0')}.json`), x.text),
      );
  }
  expect(errors.list).toEqual([]);
});
