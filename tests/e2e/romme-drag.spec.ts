/*
 * Rommé und Schocken per Ziehen auf einer Seite, damit sie auch in WebKit laufen (@drag, tests/e2e/drag.ts). Derselbe
 * Zug wie in romme.spec.ts, dort als Gast mit zwei Browsern.
 */
import { expect, test } from '@playwright/test';
import { drag, DRAG_TAG, dragIdle, dragReady, dragTable, GUARD_MS, tapAfterDrag } from './drag';
import { closeAll, Errors } from './helpers';

test.afterEach(closeAll);

test(
  'Rommé per Ziehen auf einer Seite: Ablage nehmen, an beide Enden anlegen, Joker tauschen, ablegen',
  { tag: DRAG_TAG },
  async ({ browser }) => {
    test.setTimeout(2 * 60_000);
    const errors = new Errors();
    const page = errors.watch(await (await browser.newContext()).newPage(), 'seite');
    await dragTable(page, 'romme', { bots: 3, hold: true });
    await dragReady(page);
    const me = await page.evaluate(() => {
      const s = window.__schnautz!;
      const st = s.H.st!;
      const S = st.ro!;
      const me = s.App.me;
      const alle = [...Object.values(S.P).flat(), ...S.pile, ...S.deck, ...S.figs.flatMap((f) => f.c)];
      const nimm = (cs: string[]): string[] => cs.map((c) => alle.splice(alle.indexOf(c), 1)[0]);
      const hand = nimm(['C6:2', 'CA', 'S6:2', 'H9:2', 'D3']);
      S.figs = [
        { id: 1, by: me, k: 'run', c: nimm(['C2', 'C3', 'C4', 'C5']), at: 2 },
        { id: 2, by: me, k: 'run', c: nimm(['S5', 'X1', 'S7']), at: 5 },
      ];
      S.pile = nimm(['D9']);
      S.P = Object.fromEntries(st.players.map((p) => [p.id, p.id === me ? hand : alle.splice(0, 6)]));
      Object.assign(S, { deck: alle, fid: 2, ops: [], owe: 0, pts: 0, open: st.players.map((p) => p.id) });
      delete S.drew;
      delete S.base;
      S.t++;
      st.turn = st.players.findIndex((p) => p.id === me);
      s.hostCommit();
      return me;
    });
    const S = () => page.evaluate(() => window.__schnautz!.H.st!.ro!);
    const hand = (c: string) => page.locator(`#me .card[data-fk="hand:${c}"]`);
    const reihe = page.locator('#center .rofig[data-f="1"]');
    await expect(hand('C6:2')).toBeVisible();
    const zieh = async (a: Parameters<typeof drag>[1], b: Parameters<typeof drag>[2], x = 0.5): Promise<void> => {
      await dragIdle(page);
      // Karten gleiten 380 ms an ihre neue Stelle
      await page.waitForTimeout(500);
      await drag(page, a, b, { at: { x, y: 0.5 } });
    };
    await zieh(page.locator('#center .ropile .card'), page.locator('#me .rohand'));
    await expect.poll(async () => (await S()).P[me]).toContain('D9');
    await zieh(hand('C6:2'), reihe, 0.2);
    await expect.poll(async () => (await S()).figs[0].c.at(-1)).toBe('C6:2');
    await zieh(hand('CA'), reihe, 0.8);
    await expect.poll(async () => (await S()).figs[0].c[0]).toBe('CA');
    await zieh(hand('S6:2'), page.locator('#center .card[data-fk="fig:X1"]'), 0.3);
    await expect.poll(async () => (await S()).figs[1].c).toEqual(['S5', 'S6:2', 'S7']);
    await zieh(hand('X1'), page.locator('#center .rofig[data-f="2"]'), 0.15);
    await expect.poll(async () => (await S()).figs[1].c[0]).toBe('X1');
    await zieh(hand('H9:2'), page.locator('#center .ropile'));
    await expect.poll(async () => (await S()).pile.at(-1)).toBe('H9:2');
    expect(errors.list).toEqual([]);
  },
);

test('Schocken per Ziehen auf einer Seite: rauslegen und zurück', { tag: DRAG_TAG }, async ({ browser }) => {
  test.setTimeout(2 * 60_000);
  const errors = new Errors();
  const page = errors.watch(await (await browser.newContext()).newPage(), 'seite');
  await dragTable(page, 'schocken', { bots: 3, hold: true });
  await dragReady(page);
  await page.evaluate(() => {
    const s = window.__schnautz!;
    const st = s.H.st!;
    const S = st.sc!;
    const me = s.App.me;
    Object.assign(S, {
      ...{ order: [me, ...st.players.map((p) => p.id).filter((id) => id !== me)], cups: {}, max: 0 },
      ...{ roll: 1, dice: [1, 4, 6], held: [false, false, false], fix: [] },
    });
    delete S.lift;
    S.t++;
    st.turn = st.players.findIndex((p) => p.id === me);
    s.hostCommit();
  });
  const held = () => page.evaluate(() => window.__schnautz!.H.st!.sc!.held);
  await page.waitForTimeout(1500);
  await drag(page, page.locator('#center [data-drag=tray][data-i="0"]'), page.locator('#center [data-drop=hold]'));
  await expect.poll(held).toEqual([true, false, false]);
  await page.waitForTimeout(GUARD_MS + 50);
  await drag(page, page.locator('#center [data-drag=bank][data-i="0"]'), page.locator('#center [data-tray]'));
  await expect.poll(held).toEqual([false, false, false]);
  await tapAfterDrag(page, page.locator('#center [data-act=scdie][data-i="2"]'));
  await expect.poll(held).toEqual([false, false, true]);
  expect(errors.list).toEqual([]);
});
