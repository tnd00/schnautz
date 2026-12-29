/*
 * Nachgeladene Stücke (src/ui/game-ui.ts): Scheitert stilles Vorladen, lädt main.ts die Seite nicht neu. Das galt nur, bis
 * das erste andere Stück fertig war, dann stand die Seite beim Aufmachen plötzlich wieder am Anfang.
 */
import { expect, it, vi } from 'vitest';

const tor = vi.hoisted(() => {
  const auf: Record<string, () => void> = {};
  const zu = (k: string): Promise<void> => new Promise((r) => (auf[k] = r));
  return { auf, lobby: zu('lobby'), glocke: zu('glocke'), gier: zu('gier') };
});
vi.mock('../../src/ui/render/lobby', async () => (await tor.lobby, { renderLobby: () => undefined }));
vi.mock('../../src/ui/glocke/index', async () => (await tor.glocke, {}));
vi.mock('../../src/ui/gier/index', async () => (await tor.gier, {}));

import { gameLoading, loadGame, lobbyUI } from '../../src/ui/game-ui';

const still = (g: 'lobby' | 'glocke' | 'gier') => loadGame(g, true).catch(() => undefined);

it('Lädt eines still zu Ende, bleiben die anderen still, bis jemand auf eines davon wartet', async () => {
  expect(gameLoading()).toBe(false);
  const lobby = still('lobby');
  const gier = still('gier');
  const glocke = still('glocke');
  expect(gameLoading()).toBe(true);
  tor.auf.glocke();
  await glocke;
  expect(gameLoading()).toBe(true);

  // Jemand macht einen Tisch auf und braucht die Lobby, noch einmal stilles Vorladen ändert daran nichts
  const wunsch = loadGame('lobby');
  expect(gameLoading()).toBe(false);
  void still('lobby');
  void still('gier');
  expect(gameLoading()).toBe(false);
  tor.auf.lobby();
  await Promise.all([lobby, wunsch]);
  expect(lobbyUI()).toBeTruthy();

  // Übrig ist nur noch stilles Vorladen, danach nichts mehr
  expect(gameLoading()).toBe(true);
  tor.auf.gier();
  await gier;
  expect(gameLoading()).toBe(false);
});
