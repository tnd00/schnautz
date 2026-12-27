/* Allein mit KI-Mitspielern: die KI spielt selbstständig, der Host nur über die Oberfläche. */
import { expect, test } from '@playwright/test';
import {
  closeAll,
  desktop,
  Errors,
  hostTable,
  mustView,
  myId,
  playerCount,
  waitForChange,
  waitForPhase,
} from './helpers';

test.afterEach(closeAll);

test('Schnautz gegen zwei KI-Gegner', async ({ browser }) => {
  const errors = new Errors();
  const host = errors.watch(await (await desktop(browser)).newPage(), 'host');
  await hostTable(host, 'Tahna');
  await host.click('[data-act=addbot]');
  await host.click('[data-act=addbot]');
  await expect.poll(() => playerCount(host)).toBe(3);
  await host.click('[data-act=start]');
  const me = await myId(host);

  for (let i = 0; i < 200; i++) {
    const v = await mustView(host);
    if (v.phase === 'end' || v.phase === 'over') break;
    const actor = v.phase === 'choose' ? v.players[v.dealer].id : v.players[v.turn].id;
    if (actor !== me) {
      await waitForChange(host, v.n, 30_000);
      continue;
    }
    if (v.phase === 'choose') await host.click('[data-act=keep]');
    else if (v.turns >= 3 && !v.knocker) await host.click('[data-act=knock]');
    else await host.click('[data-act=swapAll]');
    await waitForChange(host, v.n);
  }
  await waitForPhase(host, ['end', 'over']);
  await host.click('#overlay [data-act=ready]');
  // Die KI bestätigt selbst, danach geht die nächste Runde los
  await waitForPhase(host, ['choose', 'play', 'over'], 30_000);
  expect(errors.list).toEqual([]);
});

test('Bleibt die KI stehen, schlägt die Wache an und macht den Test rot', async ({ browser }) => {
  const host = new Errors().watch(await (await desktop(browser)).newPage(), 'host');
  await hostTable(host, 'Tahna');
  await host.click('[data-act=addbot]');
  await host.click('[data-act=addbot]');
  await expect.poll(() => playerCount(host)).toBe(3);
  await host.evaluate(() => {
    const s = window.__schnautz!;
    // Ein geplanter Zug, der nie kommt: botTick hält ihn für geplant und wartet
    setInterval(() => {
      if (s.BOTS.timer) clearTimeout(s.BOTS.timer);
    }, 50);
    s.act(s.H.st!, s.App.me, { type: 'game', game: 'durak' });
    s.act(s.H.st!, s.App.me, { type: 'start' });
    // Eröffnen soll sicher eine KI
    const st = s.H.st!;
    const ki = st.players.filter((p) => p.bot).map((p) => p.id);
    [st.dk!.att, st.dk!.def] = [ki[0], ki[1]];
    st.turn = st.players.findIndex((p) => p.id === ki[0]);
    s.hostCommit();
  });
  await host.waitForEvent('console', { predicate: (m) => m.text().startsWith('Klemmt: ki'), timeout: 60_000 });
  await expect(closeAll({ browser })).rejects.toThrow('Klemmt: ki');
});
