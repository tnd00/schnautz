/*
 * W78: Shithead als Szene für die App, mit echtem Ablauf zwischen zwei Seiten. Die Unit-Wächter stellen den Ablauf nach,
 * hier läuft er: Eine blinde Karte und ihre Folgen kommen erst mit ihrem Schritt in die Szene, eine Bombe geht mitten im
 * Ablauf durch und das Blatt kommt nach dem letzten Flug ohne Zeremonie. Mit TISCH_OUT=<ordner> schreibt die Spec die
 * Szenen für pruefe.py.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { appPage, last, msgs, scenes, send, sendOnButton, type Szene, zerSeen, watchZer } from './app-tisch';
import { closeAll, desktop, Errors, hostTable, joinTable, myId, seqBusy } from './helpers';

test.afterEach(closeAll);

type Hand = { hand?: string[]; up?: string[]; down?: string[] };
type Teil = { id: string; wahl?: boolean };
type Zone = {
  id: string;
  teile?: Teil[];
  felder?: { teile: Teil[] }[];
  anzahl?: number;
};

const zones = (s: Szene): Zone[] => [...s.plaetze.flatMap((p) => p.zonen as Zone[]), ...(s.mitte.zonen as Zone[])];
const parts = (s: Szene): string[] =>
  zones(s).flatMap((z) => [...(z.teile ?? []), ...(z.felder ?? []).flatMap((f) => f.teile)].map((t) => t.id));
const anzahl = (s: Szene, id: string): number => zones(s).find((z) => z.id === id)?.anzahl ?? 0;

/** Gastgeber setzt den Stand: wer am Zug ist, Karten je Platz und Ablage */
async function setSh(host: Page, turn: string, P: Record<string, Hand>, pile: string[], deck: string[] = []) {
  await host.evaluate(
    ([turn, P, pile, deck]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const full = Object.entries(P).map(([id, x]) => [id, { hand: [], up: [], down: [], ...x }]);
      Object.assign(st.sh!, {
        P: Object.fromEntries(full),
        pile,
        deck,
        win: null,
        finished: [],
      });
      st.turn = st.players.findIndex((p) => p.id === turn);
      s.hostCommit();
    },
    [turn, P, pile, deck] as const,
  );
}

/** Zug des Gastgebers wie von Hand */
const hostAct = (host: Page, a: unknown): Promise<void> =>
  host.evaluate((x) => {
    const s = window.__schnautz!;
    const r = s.act(s.H.st!, s.App.me, x as never);
    if (r) throw new Error(JSON.stringify(r));
    s.hostCommit();
  }, a);

test('W78: Shithead als Szene, blinde Karte erst mit ihrem Schritt, Bombe im Ablauf, Blatt ohne Zeremonie', async ({
  browser,
}) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  const app = await appPage(browser, errors);
  const code = await hostTable(host, 'Tina');
  await hostAct(host, { type: 'game', game: 'shithead' });
  await joinTable(app, code, 'Kalle-App');
  await send(app, { t: 'tisch', an: true, v: 1 });
  await host.click('[data-act=start]');
  await expect.poll(async () => (await last(app))?.s.leiste?.knoepfe.map((k) => k.id)).toEqual(['shready']);
  const [hid, aid] = [await myId(host), await myId(app)];
  const cardsOf = (id: string) => host.evaluate((x) => structuredClone(window.__schnautz!.H.st!.sh!.P[x]), id);

  // Tauschrunde: Handkarte und offene Karte antippen tauscht beide beim Gastgeber
  const before = await cardsOf(aid);
  await send(app, { t: 'antippen', id: `hand:${before.hand[0]}` });
  await expect.poll(async () => parts((await last(app))!.s).length).toBeGreaterThan(0);
  await send(app, { t: 'antippen', id: `up:${before.up[0]}` });
  await expect.poll(async () => (await cardsOf(aid)).up).toContain(before.hand[0]);
  await send(app, { t: 'knopf', id: 'shready' });
  await hostAct(host, { type: 'shready' });
  await expect.poll(() => app.evaluate(() => window.__schnautz?.App.view?.phase)).toBe('play');

  // Der Gastgeber legt blind daneben: erst die Karte auf der Ablage, zwei Sekunden später liegt sie in seiner Hand
  await setSh(
    host,
    hid,
    {
      [hid]: { down: ['C5', 'H8', 'D8'] },
      [aid]: { hand: ['H9', 'S9', 'C6'] },
    },
    ['S7', 'DK'],
  );
  await expect.poll(async () => anzahl((await last(app))!.s, 'pile')).toBe(2);
  const n = (await scenes(app)).length;
  await hostAct(host, { type: 'shblind', i: 0 });
  await expect
    .poll(async () => anzahl((await last(app))!.s, `${hid}:hand`), {
      timeout: 10_000,
    })
    .toBe(3);
  const run = (await scenes(app)).slice(n);
  const shown = run.findIndex((x) => parts(x.s).includes('pile:C5'));
  const taken = run.findIndex((x) => anzahl(x.s, `${hid}:hand`) > 0);
  expect(shown).toBeGreaterThanOrEqual(0);
  expect(taken).toBeGreaterThan(shown);
  // Vor dem Schritt nennt keine Szene die Karte, danach liegt der Stapel, bis er in die Hand geht
  for (const x of run.slice(0, shown)) expect(x.text).not.toContain('C5');
  expect(run[taken].t - run[shown].t).toBeGreaterThan(1500);
  for (const x of run.slice(0, taken)) expect(x.s.sperre).toBe(true);

  // Bombe: Der Gastgeber legt die zweite Neun, die App wirft ihre zwei ein, während die Karte noch fliegt
  await expect.poll(() => seqBusy(app)).toBe(false);
  await setSh(host, hid, { [hid]: { hand: ['C9', 'H8'] }, [aid]: { hand: ['H9', 'S9', 'C6'] } }, ['D9'], ['D4', 'S4']);
  await expect.poll(async () => anzahl((await last(app))!.s, 'pile')).toBe(1);
  const m = (await msgs(app)).length;
  const armed = sendOnButton(app, (await scenes(app)).length, 'shbomb', {
    t: 'knopf',
    id: 'shbomb',
  });
  await hostAct(host, { type: 'shplay', from: 'hand', idx: [0] });
  const fast = await armed;
  expect(fast.tSend - fast.tScene).toBeLessThan(300);
  await expect.poll(() => host.evaluate(() => window.__schnautz!.H.st!.sh!.burned.length)).toBeGreaterThanOrEqual(4);
  expect((await msgs(app)).slice(m).filter((x) => (x.m as { e?: string }).e === 'error')).toEqual([]);

  // Partieende: Der Gastgeber legt seine letzte Karte, die App ist Shithead. Bis zum Blatt verrät keine Szene etwas
  await expect.poll(() => seqBusy(app), { timeout: 10_000 }).toBe(false);
  await setSh(host, hid, { [hid]: { hand: ['HA'] }, [aid]: { hand: ['C6', 'H6'] } }, ['DK']);
  await expect.poll(async () => (await last(app))!.s.plaetze.map((p) => p.kurz ?? '')).toContain('1 Handkarte');
  await watchZer(app);
  const e = (await scenes(app)).length;
  await hostAct(host, { type: 'shplay', from: 'hand', idx: [0] });
  await expect
    .poll(async () => (await last(app))!.s.ergebnis?.schluessel, {
      timeout: 15_000,
    })
    .toBe(aid);
  const end = (await scenes(app)).slice(e);
  for (const x of end.slice(
    0,
    end.findIndex((y) => y.s.ergebnis),
  )) {
    expect(x.text).not.toContain('"verlierer"');
    expect(x.text).not.toContain('"getroffen"');
  }
  expect(await zerSeen(app)).toBe(false);
  // Genau eine Enthüllung als Kino, die Bombe davor hatte ihres (W80)
  const kinos = (xs: { s: Szene }[]) => xs.flatMap((x) => x.s.kino?.schritte.flatMap((k) => k.vorlage ?? []) ?? []);
  expect(kinos(end)).toEqual(['schande', 'konfetti']);

  const all = await scenes(app);
  expect(kinos(all)).toContain('bombe');
  const seqs = all.map((x) => x.s.seq);
  expect(seqs).toEqual([...new Set(seqs)].sort((a, b) => a - b));
  if (process.env.TISCH_OUT) {
    mkdirSync(process.env.TISCH_OUT, { recursive: true });
    all.forEach((x, i) =>
      writeFileSync(join(process.env.TISCH_OUT!, `shithead-e2e-${String(i + 1).padStart(3, '0')}.json`), x.text),
    );
  }
  expect(errors.list).toEqual([]);
});
