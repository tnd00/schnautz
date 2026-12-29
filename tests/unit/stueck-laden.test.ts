/*
 * Nachgeladene Stücke (src/ui/game-ui.ts): Scheitert stilles Vorladen oder die Lobby, lädt main.ts die Seite nicht neu.
 * Sonst stand sie beim Aufmachen bei wackligem Netz plötzlich wieder am Anfang.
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

  // Jemand wählt Gierschlund und wartet darauf, stilles Vorladen daneben ändert daran nichts
  const wunsch = loadGame('gier').catch(() => undefined);
  expect(gameLoading()).toBe(false);
  void still('gier');
  void still('lobby');
  expect(gameLoading()).toBe(false);
  tor.auf.gier();
  await Promise.all([gier, wunsch]);

  // Auf die Lobby wartet auch jemand sichtbar, sie versucht es aber selbst wieder (lobbyLater)
  const tisch = loadGame('lobby');
  expect(gameLoading()).toBe(true);
  tor.auf.lobby();
  await Promise.all([lobby, tisch]);
  expect(lobbyUI()).toBeTruthy();
  expect(gameLoading()).toBe(false);
});
