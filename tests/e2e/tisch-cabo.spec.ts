/*
 * W78: Spicker als Szene für die App, mit echter Zählshow zwischen zwei Seiten. Die Unit-Wächter stellen die Uhr
 * selbst, hier läuft sie: Fremde Karten, Punkte, Blatt und Krone kommen erst mit ihrem Zeitpunkt in die Szene, ein Tipp
 * daneben überspringt. Mit TISCH_OUT=<ordner> schreibt die Spec die Szenen für pruefe.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { cbShowPlan } from '../../src/game/cabo-show';
import type { CaboResult } from '../../src/game/types';
import { appPage, last, msgs, scenes, send, type Szene, watchZer, zerSeen } from './app-tisch';
import { closeAll, desktop, Errors, hostTable, joinTable, myId } from './helpers';

test.afterEach(closeAll);

type Feld = { id: string; tap?: { ok: boolean }; teile: { bild: string | null; marke?: string }[] };
const reihe = (s: Szene, id: string): Feld[] =>
  (s.plaetze.find((p) => p.id === id)!.zonen as { id: string; felder?: Feld[] }[]).find((z) => z.id === `${id}:auslage`)
    ?.felder ?? [];
const offen = (s: Szene, id: string): (string | null)[] =>
  reihe(s, id)
    .map((f) => f.teile[0].bild)
    .filter(Boolean);
const punkte = (s: Szene): number[] => s.plaetze.map((p) => (p.wert as { zahl: number }).zahl);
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

/** Gastgeber setzt den Stand: wer am Zug ist, Reihen, oberste Karten des Stapels und Punkte. Jede Karte bleibt einmalig */
const setCb = (host: Page, turn: string, rows: Record<string, string[]>, top: string[], points: number) =>
  host.evaluate(
    ([turn, rows, top, points]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const C = st.cb!;
      const used = [...Object.values(rows).flat(), ...top, 'CA'];
      const rest = [...C.deck, ...C.pile, ...Object.values(C.P).flatMap((r) => r.map((x) => x.c))];
      for (const [id, cards] of Object.entries(rows))
        C.P[id] = cards.map((c, i) => ({ id: C.P[id][i].id, c }) as never);
      C.deck = [...rest.filter((c) => !used.includes(c)), ...top].filter((c, i, a) => a.indexOf(c) === i) as never;
      Object.assign(C, { pile: ['CA'], hold: null, power: null, cabo: null, left: [], reveal: {} });
      Object.assign(st, { phase: 'play', turn: st.players.findIndex((p) => p.id === turn) });
      st.players.forEach((p) => Object.assign(p, { cbp: points, ready: false }));
      s.hostCommit();
    },
    [turn, rows, top, points] as const,
  );

test('W78: Spicker als Szene, Ansehen, Tauschen, Zählshow, letzte Runde ohne Verrat', async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await hostAct(host, { type: 'game', game: 'cabo' });
  await joinTable(app, code, 'Kalle-App');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await host.click('[data-act=start]');
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.game)).toBe('cabo');
  const [hid, aid] = [await myId(host), await myId(app)];
  const HOST = ['HA', 'D2', 'C3', 'S4'];
  const APP = ['H5', 'D6', 'C5', 'S6'];
  const knoepfe = async (): Promise<string[]> => ((await last(app))?.s.leiste?.knoepfe ?? []).map((k) => k.id);

  // Ansehen: zwei eigene Karten antippen, beide stehen kurz offen da, die des Gastgebers nie
  await expect.poll(async () => reihe((await last(app))!.s, aid).filter((f) => f.tap?.ok).length).toBe(4);
  const mein = reihe((await last(app))!.s, aid).map((f) => f.id);
  await send(app, { t: 'antippen', id: mein[0] });
  await send(app, { t: 'antippen', id: mein[1] });
  await expect.poll(async () => offen((await last(app))!.s, aid).length).toBe(2);
  expect(offen((await last(app))!.s, hid)).toEqual([]);
  await expect.poll(async () => offen((await last(app))!.s, aid).length, { timeout: 15_000 }).toBe(0);
  const looks = await host.evaluate((id) => window.__schnautz!.H.st!.cb!.P[id].slice(0, 2).map((x) => x.id), hid);
  await hostAct(host, { type: 'cblook', ids: looks });
  await expect.poll(async () => schritte(await scenes(app), 'markieren').length).toBe(2);

  // Eigener Zug: ziehen, eine Karte wählen, eintauschen
  await setCb(host, aid, { [hid]: HOST, [aid]: APP }, ['C2'], 20);
  await expect.poll(knoepfe).toContain('cbdeck');
  await send(app, { t: 'antippen', id: 'deck' });
  await expect.poll(knoepfe).toContain('cbswap');
  await send(app, { t: 'antippen', id: mein[1] });
  await expect.poll(async () => (await last(app))!.text).toContain('"wahl":true');
  await send(app, { t: 'knopf', id: 'cbswap' });
  await expect
    .poll(() => host.evaluate((x) => window.__schnautz!.H.st!.cb!.P[x].map((s) => s.c), aid))
    .toEqual(['H5', 'C2', 'C5', 'S6']);
  await expect.poll(async () => schritte(await scenes(app), 'bewegen').length).toBeGreaterThan(2);

  /** Der Gastgeber ruft, die App zieht und legt ab: Damit endet die Runde. Liefert die Zahl der Szenen davor */
  const rufen = async (points: number): Promise<number> => {
    await setCb(host, hid, { [hid]: HOST, [aid]: APP }, ['D3'], points);
    await hostAct(host, { type: 'cbcabo' });
    await expect.poll(knoepfe).toContain('cbdeck');
    await send(app, { t: 'knopf', id: 'cbdeck' });
    await expect.poll(knoepfe).toContain('cbdiscard');
    const n = (await scenes(app)).length;
    await send(app, { t: 'knopf', id: 'cbdiscard' });
    return n;
  };
  const plan = async (): Promise<{ ms: number }> =>
    cbShowPlan((await host.evaluate(() => window.__schnautz!.H.st!.result)) as unknown as CaboResult, false);

  // Rundenende: Karten drehen reihum, der Rufer zuletzt, dann sein Stempel. Das Blatt wartet auf das Ende der Show
  const n = await rufen(20);
  await expect.poll(async () => !!(await last(app))!.s.ergebnis, { timeout: 20_000 }).toBe(true);
  const run = (await scenes(app)).slice(n);
  const erste = run.findIndex((x) => offen(x.s, hid).length > 0);
  const blatt = run.findIndex((x) => x.s.ergebnis);
  const zu = run.findIndex((x) => x.text.includes('"ton":"ende"'));
  expect(erste).toBeGreaterThan(zu);
  expect(offen(run[erste].s, aid)).toEqual(APP);
  expect(offen(run[blatt].s, hid)).toEqual(HOST);
  for (const x of run.slice(0, erste)) for (const c of HOST) expect(x.text).not.toContain(`"${c}"`);
  const teile = schritte(run, 'umdrehen').flatMap((k) => k.teile as string[]);
  expect(teile).toHaveLength(8);
  expect(new Set(teile).size).toBe(8);
  expect(schritte(run, 'markieren')).toMatchObject([{ ziel: hid, ton: 'gut' }]);
  expect(run[blatt].t - run[zu].t).toBeGreaterThan((await plan()).ms - 400);

  // Nächste Runde: Ein Tipp daneben überspringt die Zählshow
  const neu = async (): Promise<void> => {
    await send(app, { t: 'knopf', id: 'ready' });
    await hostAct(host, { type: 'ready' });
    await expect.poll(async () => (await last(app))!.s.ergebnis).toBeUndefined();
  };
  await neu();
  await rufen(20);
  await expect.poll(async () => offen((await last(app))!.s, aid).length, { timeout: 5_000 }).toBeGreaterThan(0);
  expect((await last(app))!.s.ergebnis).toBeUndefined();
  await send(app, { t: 'daneben' });
  await expect.poll(async () => !!(await last(app))!.s.ergebnis, { timeout: 1_500 }).toBe(true);

  // Letzte Runde: Nach der Zählshow steigen die Stände einmal (Q6), König ist bis zur Enthüllung niemand
  await neu();
  await watchZer(app);
  const m = await rufen(95);
  await expect.poll(async () => (await last(app))!.s.ergebnis?.schluessel, { timeout: 25_000 }).toBe(hid);
  const end = (await scenes(app)).slice(m);
  const at = end.findIndex((x) => x.s.ergebnis);
  expect(at).toBeGreaterThan(0);
  const neuer = punkte(end[at].s);
  const stieg = end.findIndex((x) => schritte([x], 'zaehlen').length > 0);
  expect(stieg).toBeGreaterThan(0);
  expect(stieg).toBeLessThan(at);
  for (const [i, x] of end.slice(0, at).entries()) {
    expect(signs(x.s)).toEqual([]);
    expect(punkte(x.s)).toEqual(i < stieg ? [95, 95] : neuer);
    expect(x.text).not.toMatch(/"(?:getroffen|vorn|verlierer|koenig)"/);
  }
  expect(schritte(end.slice(0, at), 'zaehlen')).toMatchObject([{ platz: aid, von: 95, nach: neuer[0] }]);
  // Am Ende trägt das Etikett die Krone, dann steht kein zweites Zeichen am Namen (wie am Web-Tisch)
  expect(signs(end[at].s)).toEqual([]);
  expect(end[at].s.plaetze.map((p) => (p.etikett as { symbol?: string } | undefined)?.symbol)).toContain('krone');
  expect(end[at].text).toContain('"vorlage":"krone"');
  await expect.poll(async () => (await last(app))!.s.sperre ?? false).toBe(false);
  expect(await zerSeen(app)).toBe(false);

  expect((await msgs(app)).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);
  const all = (await scenes(app)).filter((x) => x.s.spiel === 'cabo');
  if (process.env.TISCH_OUT) {
    mkdirSync(process.env.TISCH_OUT, { recursive: true });
    all.forEach((x, i) =>
      writeFileSync(join(process.env.TISCH_OUT!, `cabo-e2e-${String(i + 1).padStart(3, '0')}.json`), x.text),
    );
  }
  expect(errors.list).toEqual([]);
});
