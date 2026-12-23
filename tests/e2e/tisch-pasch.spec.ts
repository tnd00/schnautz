/*
 * W78: Pasch als Szene für die App, zwischen zwei Seiten: Anwürfeln, Wurf per Wischen, Halten, Eintragen, Stechen und
 * Partieende. Die Unit-Wächter ersetzen Netz und Uhr, hier laufen sie: Erst nach der Landung stehen die Punkte da, und
 * die Krone kommt erst mit der Enthüllung. Mit TISCH_OUT=<ordner> schreibt die Spec die Szenen für pruefe.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PA_STICH_MS } from '../../src/ui/ceremony-plan';
import { appPage, last, msgs, scenes, send, type Szene, watchZer, zerSeen } from './app-tisch';
import { closeAll, desktop, Errors, hostTable, joinTable, myId } from './helpers';

test.afterEach(closeAll);

type Wuerfel = { id: string; augen: number; gehalten?: boolean };
type Zone = { id: string; teile?: Wuerfel[]; gesten?: string[]; felder?: { marke?: string; teile?: Wuerfel[] }[] };
type Block = { gruppen?: { felder: { id: string; moeglich?: number; zahl?: number }[] }[] };
const zone = (s: Szene, id: string): Zone | undefined => (s.mitte.zonen as Zone[]).find((z) => z.id === id);
const felder = (s: Szene, id: string) =>
  (s.plaetze.find((p) => p.id === id)!.zonen as Block[]).flatMap((z) => (z.gruppen ?? []).flatMap((g) => g.felder));
const signs = (s: Szene): string[] => s.plaetze.flatMap((p) => (p.zeichen as string[] | undefined) ?? []);
const schritte = (xs: { s: Szene }[], art: string) =>
  xs.flatMap((x) => (x.s.kino?.schritte ?? []).filter((k) => k.art === art)) as unknown as Record<string, unknown>[];

const hostAct = (host: Page, a: unknown): Promise<void> =>
  host.evaluate((x) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, x as never);
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  }, a);

test('W78: Pasch als Szene, Wischen, Halten, Eintragen, Stechen, Krone erst mit der Enthüllung', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await hostAct(host, { type: 'game', game: 'pasch' });
  await joinTable(app, code, 'Kalle-App');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await host.click('[data-act=start]');
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.game)).toBe('pasch');
  const [hid, aid] = [await myId(host), await myId(app)];

  /** Alle werfen, bis das Anwürfeln oder Stechen entschieden ist. Die App wischt aus der Schale, der Gastgeber zieht mit */
  const wirf = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      const st = await host.evaluate(() => {
        const s = window.__schnautz!.H.st!;
        return { s: s.phase === 'play' && !!s.pa!.s, turn: s.players[s.turn]?.id, n: s.log.at(-1)!.n };
      });
      if (!st.s) return;
      if (st.turn === hid) await hostAct(host, { type: 'paroll' });
      else {
        await expect.poll(async () => zone((await last(app))!.s, 'schale')?.gesten ?? []).toContain('wurf');
        await send(app, { t: 'geste', art: 'wurf', id: 'schale', a: 12, v: 70 });
      }
      await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.log.at(-1)!.n)).toBeGreaterThan(st.n);
    }
    throw new Error('nach zwanzig Würfen nicht entschieden');
  };
  await expect
    .poll(async () => zone((await last(app))?.s ?? ({ mitte: { zonen: [] } } as never), 'middle'))
    .toBeTruthy();
  await wirf();
  await expect.poll(async () => schritte(await scenes(app), 'wuerfeln').length).toBeGreaterThan(1);

  // Der Gastgeber schüttelt und wirft: Die App bekommt beides als Kino
  const setTurn = (id: string): Promise<void> =>
    host.evaluate((x) => {
      const s = window.__schnautz!;
      s.H.st!.turn = s.H.st!.players.findIndex((p) => p.id === x);
      s.hostCommit();
    }, id);
  await setTurn(hid);
  await expect.poll(async () => (await last(app))!.s.plaetze.find((p) => p.id === hid)!.zustaende).toContain('dran');
  const n0 = (await scenes(app)).length;
  await hostAct(host, { type: 'pashake' });
  await expect.poll(async () => schritte((await scenes(app)).slice(n0), 'schuetteln').length).toBe(1);
  await hostAct(host, { type: 'paroll', fl: { a: 5, v: 40 } });
  await expect
    .poll(async () => schritte((await scenes(app)).slice(n0), 'wuerfeln'))
    .toMatchObject([{ platz: hid, zone: 'schale', a: 5, v: 40 }]);
  await hostAct(host, { type: 'pascore', f: 'chance' });

  // Mein Zug: wischen. Erst fliegen die Würfel, die Punkte kommen von selbst als eigene Szene nach dem Kino
  await expect.poll(async () => zone((await last(app))!.s, 'schale')?.gesten ?? []).toContain('wurf');
  const n1 = (await scenes(app)).length;
  await send(app, { t: 'geste', art: 'wurf', id: 'schale', a: -40, v: 90 });
  const punkte = (x: { s: Szene }): boolean => felder(x.s, aid).some((f) => f.moeglich !== undefined);
  await expect.poll(async () => punkte((await last(app))!)).toBe(true);
  const wurf = (await scenes(app)).slice(n1);
  const flug = wurf.findIndex((x) => x.s.kino);
  const da = wurf.findIndex(punkte);
  expect(wurf[flug].s.kino!.schritte).toMatchObject([
    { art: 'wuerfeln', platz: aid, a: -40, v: 90, teile: [0, 1, 2, 3, 4].map((i) => `mid:pa${i}`) },
  ]);
  expect(da).toBeGreaterThan(flug);
  expect(wurf[da].s.kino).toBeUndefined();
  expect(wurf[da].t - wurf[flug].t).toBeGreaterThan(wurf[flug].s.kino!.dauerMs - 300);
  expect(zone((await last(app))!.s, 'schale')!.teile!.every((w) => w.augen > 0)).toBe(true);
  // Halten und eintragen
  await send(app, { t: 'antippen', id: 'mid:pa0' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.pa!.held[0])).toBe(true);
  await send(app, { t: 'ablegen', von: 'mid:pa1', nach: 'hold' });
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.pa!.held[1])).toBe(true);
  await expect.poll(async () => zone((await last(app))!.s, 'schale')!.teile!.filter((w) => w.gehalten).length).toBe(2);
  const f6 = felder((await last(app))!.s, aid).find((f) => f.id === 'zone:pa-n6')!;
  await send(app, { t: 'antippen', id: 'zone:pa-n6' });
  await expect.poll(() => host.evaluate((x) => window.__schnautz!.H.st!.pa!.P[x].n6, aid)).toBe(f6.moeglich);
  await expect
    .poll(async () => felder((await last(app))!.s, aid).find((f) => f.id === 'zone:pa-n6')!.zahl)
    .toBe(f6.moeglich);

  // Letztes Feld der Partie bringt Gleichstand, danach wird gestochen. Krone und Blatt fallen erst mit der Enthüllung
  await host.evaluate(
    ([hid, aid]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const voll = {
        n1: 1,
        n2: 4,
        n3: 9,
        n4: 8,
        n5: 15,
        n6: 12,
        k3: 20,
        k4: 0,
        full: 25,
        small: 30,
        large: 0,
        pasch: 0,
      };
      Object.assign(st.pa!, {
        dice: [4, 4, 4, 4, 4],
        held: [false, false, false, false, false],
        roll: 3,
        t: 25,
        r: 13,
      });
      Object.assign(st.pa!, { P: { [hid]: { ...voll, chance: 20 }, [aid]: { ...voll } }, x: {} });
      st.turn = st.players.findIndex((p) => p.id === aid);
      s.hostCommit();
    },
    [hid, aid] as const,
  );
  await expect
    .poll(async () => felder((await last(app))!.s, aid).find((f) => f.id === 'zone:pa-chance')!.moeglich)
    .toBe(20);
  await watchZer(app);
  await send(app, { t: 'antippen', id: 'zone:pa-chance' });
  await expect.poll(() => host.evaluate(() => !!window.__schnautz!.H.st!.pa!.s)).toBe(true);
  const m = (await scenes(app)).length;
  await wirf();
  const win = await host.evaluate(() => window.__schnautz!.H.st!.winner);
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel, { timeout: 25_000 }).toBe(win);
  const end = (await scenes(app)).slice(m);
  const at = end.findIndex((x) => x.s.ergebnis);
  // Die letzte Runde kommt Zeile für Zeile, der Wurf, der entscheidet, fliegt als letzter in seine Zeile
  const stich = await host.evaluate(() => {
    const e = window.__schnautz!.H.st!.log.filter((x) => x.k === 'pastich').at(-1)!;
    return e.k === 'pastich' ? Object.keys(e.d).length : 0;
  });
  expect(stich).toBe(2);
  const ruhe = await host.evaluate(() => window.__schnautz!.H.st!.log.filter((x) => x.k === 'pastich').length * 2);
  const zeilen = (s: Szene): number =>
    (zone(s, 'middle')?.felder ?? []).slice(-2).filter((f) => f.teile?.length).length;
  const offen = end
    .map((x, i) => ({ i, s: x.s }))
    .filter((x) => zone(x.s, 'middle')?.felder?.length === ruhe && !zone(x.s, 'schale'));
  expect([...new Set(offen.map((x) => zeilen(x.s)))]).toEqual([0, 1, 2]);
  const letzter = offen.find((x) => zeilen(x.s) === 2)!;
  expect(letzter.s.kino?.schritte).toMatchObject([{ art: 'wuerfeln', zone: 'middle' }]);
  expect(letzter.i).toBeLessThan(at);
  expect(end[at].t - end[offen[0].i].t).toBeGreaterThan(PA_STICH_MS);
  for (const x of end.slice(0, at)) {
    expect(signs(x.s)).toEqual([]);
    expect((zone(x.s, 'middle')?.felder ?? []).map((f) => f.marke)).not.toContain('krone');
    expect(x.text).not.toMatch(/"(?:getroffen|vorn|verlierer|koenig)"/);
  }
  expect(schritte(end.slice(0, at), 'wuerfeln').length).toBeGreaterThan(1);
  expect(signs(end[at].s)).toEqual(['krone']);
  expect(zone(end[at].s, 'middle')!.felder!.filter((f) => f.marke === 'krone')).toHaveLength(1);
  expect(end[at].text).toContain('"vorlage":"krone"');
  await expect.poll(async () => (await last(app))!.s.sperre ?? false).toBe(false);
  expect(await zerSeen(app)).toBe(false);

  expect((await msgs(app)).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);
  const all = (await scenes(app)).filter((x) => x.s.spiel === 'pasch');
  if (process.env.TISCH_OUT) {
    mkdirSync(process.env.TISCH_OUT, { recursive: true });
    all.forEach((x, i) =>
      writeFileSync(join(process.env.TISCH_OUT!, `pasch-e2e-${String(i + 1).padStart(3, '0')}.json`), x.text),
    );
  }
  expect(errors.list).toEqual([]);
});
