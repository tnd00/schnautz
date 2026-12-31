/*
 * Probe: Doppeltipp mit echten Fingertipps auf „Ziehen“ (Gier), „Würfeln“ (Pasch) und den Becher (Schocken), beim
 * Gastgeber und beim Gast. Den Abstand misst die Seite selbst, nur unter 400 ms ist es ein Doppeltipp. Danach muss der
 * nächste einzelne Tipp wieder wirken.
 */
import { expect, test, type Page } from '@playwright/test';
import { giAll } from '../../src/game/gier-karten';
import { stelleLage } from './gier-lage';
import {
  boxOf,
  chooseGame,
  closeAll,
  Errors,
  fillWithBots,
  hostTable,
  joinTable,
  phone,
  startGame,
  view,
} from './helpers';

test.afterEach(closeAll);
test.describe.configure({ mode: 'parallel' });

const SPIELE = {
  gier: { act: 'gidraw', log: 'gicard' },
  pasch: { act: 'paroll', log: 'paroll' },
  schocken: { act: 'scthrow', log: 'scthrow' },
} as const;
type Spiel = keyof typeof SPIELE;

/** `wer` beginnt seinen Zug von vorn */
async function lage(host: Page, spiel: Spiel, wer: string): Promise<void> {
  if (spiel === 'gier') {
    await host.evaluate(() => {
      const st = window.__schnautz!.H.st!;
      st.rules.gi = { ...st.rules.gi!, reihum: false };
    });
    const l = { ich: wer, reihe: ['z5'], stapel: ['z9', 'z8', 'z7', 'z6', 'z4', 'z3'] };
    return host.evaluate(stelleLage, [l, giAll(false)] as const);
  }
  return host.evaluate(
    ([spiel, wer]) => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      st.turn = st.players.findIndex((p) => p.id === wer);
      if (spiel === 'pasch') {
        Object.assign(st.pa!, { roll: 0, dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false] });
        st.pa!.t++;
      } else {
        const no = [false, false, false];
        Object.assign(st.sc!, {
          order: st.players.map((p) => p.id),
          cups: {},
          max: 0,
          roll: 0,
          dice: [0, 0, 0],
          held: no,
          fix: [],
        });
        st.sc!.t++;
        delete st.sc!.lift;
      }
      s.hostCommit();
    },
    [spiel, wer] as const,
  );
}

const zahl = (host: Page, k: string, wer: string, ab: number): Promise<number> =>
  host.evaluate(
    ([k, wer, ab]) =>
      window.__schnautz!.H.st!.log.filter((e) => {
        const x = e as { k: string; n: number; p?: string; deal?: true };
        return x.k === k && x.n > ab && x.p === wer && !x.deal;
      }).length,
    [k, wer, ab] as const,
  );
const stand = (host: Page): Promise<number> => host.evaluate(() => window.__schnautz!.H.st!.n);
const ruhig = (p: Page): Promise<unknown> =>
  p.waitForFunction(
    () =>
      !window.__schnautz!.App.busy &&
      !window.__schnautz!.App.flying &&
      !document.querySelector('#pafly')?.childElementCount &&
      !document.querySelector('#me .pawait, #center .pdie.air, #center .pdie.roll'),
  );

for (const spiel of ['gier', 'pasch', 'schocken'] as const)
  for (const rolle of ['Gastgeber', 'Gast'] as const)
    test(`Doppeltipp ${spiel} als ${rolle}`, async ({ browser }) => {
      test.setTimeout(4 * 60_000);
      const errors = new Errors();
      const host = errors.watch(await (await phone(browser)).newPage(), 'host');
      const code = await hostTable(host, 'Tahna');
      await chooseGame(host, spiel);
      const gast = errors.watch(await (await phone(browser)).newPage(), 'gast');
      await joinTable(gast, code, 'Wilhelmine');
      await expect.poll(async () => (await view(host))?.players.length).toBe(2);
      await fillWithBots(host, 3);
      await host.evaluate(() => void (window.__schnautz!.BOTS.hold = true));
      await startGame(host);
      const p = rolle === 'Gast' ? gast : host;
      const wer = await p.evaluate(() => window.__schnautz!.App.me);
      const { act, log } = SPIELE[spiel];
      const knopf = p.locator(`#me [data-act=${act}]:not([aria-disabled=true])`);
      await p.evaluate(() => {
        const w = window as unknown as { __tipps: [number, string][] };
        w.__tipps = [];
        const f = (e: Event): void =>
          void w.__tipps.push([
            e.timeStamp,
            (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act ?? '-',
          ]);
        addEventListener('pointerdown', f, { capture: true });
      });
      const funde: string[] = [];
      let echte = 0;
      for (let i = 0; i < 6; i++) {
        await lage(host, spiel, wer);
        await expect(knopf).toBeVisible();
        await ruhig(p);
        await p.waitForTimeout(700);
        const ab = await stand(host);
        const b = await boxOf(knopf);
        const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
        await p.evaluate(() => void ((window as unknown as { __tipps: unknown[] }).__tipps = []));
        // Wie ein Mensch: Der zweite kommt, wenn die Antwort meist schon da ist
        await p.touchscreen.tap(x, y);
        await p.waitForTimeout(60 + 30 * i);
        await p.touchscreen.tap(x, y);
        await expect.poll(() => zahl(host, log, wer, ab)).toBeGreaterThan(0);
        await p.waitForTimeout(600);
        const n = await zahl(host, log, wer, ab);
        const t = await p.evaluate(() => (window as unknown as { __tipps: [number, string][] }).__tipps);
        const abstand = t.length === 2 ? Math.round(t[1][0] - t[0][0]) : -1;
        const beide = t.length === 2 && t.every((e) => e[1] === act);
        // Danach wirkt der nächste einzelne Tipp wieder
        await ruhig(p);
        await p.waitForTimeout(500);
        await expect(knopf).toBeVisible();
        const c = await boxOf(knopf);
        await p.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
        const weiter = await expect
          .poll(() => zahl(host, log, wer, ab), { timeout: 8000 })
          .toBe(n + 1)
          .then(
            () => 'ja',
            () => 'NEIN',
          );
        console.log(
          'DOPPEL',
          spiel,
          rolle,
          'Abstand',
          abstand,
          'beide auf',
          beide ? act : JSON.stringify(t),
          'gezählt',
          n,
          'danach',
          weiter,
        );
        if (beide && abstand < 400) {
          echte++;
          if (n !== 1) funde.push(`${i}: ${n} statt 1 bei ${abstand} ms`);
        }
        if (weiter !== 'ja') funde.push(`${i}: der nächste Tipp wirkt nicht`);
      }
      expect(echte, 'echte Doppeltipps').toBeGreaterThan(2);
      expect(funde).toEqual([]);
      expect(errors.list).toEqual([]);
    });
