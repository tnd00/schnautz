/*
 * Gastgeber gibt von Hand weiter und bekommt den Tisch später zurück: Die KI spricht in der Lobby nicht über die Partie
 * dazwischen, die dieses Gerät nur als Gast gesehen hat. Gastgeber, Gast und Übergabe sind echt, nur der Draht ist nachgebaut.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, wait, type Msg } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/net/tablock', async (orig) => ({
  ...(await orig<object>()),
  browserLocks: () => null,
  tryHostLock: async () => true,
  releaseHostLock: vi.fn(),
}));
vi.mock('../../src/ui/apply', async () => {
  const { App } = await import('../../src/ui/app');
  return { applyView: vi.fn((v: never) => void (App.view = v)) };
});
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn(), leaveDone: vi.fn() }));
vi.mock('../../src/ui/effects', () => ({ hostNote: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));

import { loadTaunts } from '../../src/content/taunt-pots';
import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { addLog } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { BOTS, resetBots } from '../../src/net/bots';
import { G, guestStop } from '../../src/net/guest';
import { partsOf } from '../../src/net/handover';
import { H, hostClose, hostCommit, hostNew } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { resetTableUI } from '../../src/ui/reset';
import { rngF } from './helpers';

const BEN = 'p-00000000000b';
const chats = (s: State): string[] => s.log.flatMap((e) => (e.k === 'chat' && e.bot ? [e.text] : []));

beforeAll(() => loadTaunts());
beforeEach(() => {
  uhren();
  peers.length = 0;
  speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  Object.assign(App, { view: null, seenN: 0, busy: false, coins: false });
  resetBots();
});
afterEach(() => {
  guestStop();
  if (H.st) hostClose();
  if (G.hb) clearInterval(G.hb);
  G.hb = null;
  resetBots();
  Object.assign(App, { role: null, view: null });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Mit Auffüllen setzt der Start der Partie dazwischen KIs an den Tisch, ihr Gruß käme jetzt viel zu spät
it.each([false, true])('Zurück als Gastgeber (KI füllt auf: %s): kein Spruch zur Partie dazwischen', async (fill) => {
  hostNew('Lena');
  peers.at(-1)!.auf();
  await flush();
  const LENA = App.me;
  const ben = new Leitung();
  peers.at(-1)!.emit('connection', ben);
  ben.hoert({ t: 'hello', pid: BEN, key: 'k-ben', name: 'Ben', v: APP_VERSION });
  await flush();
  const st = H.st!;
  Object.assign(st.rules, { turnSecs: 0, fill });
  expect(act(st, LENA, { type: 'game', game: 'schnautz' })).toBeNull();
  expect(act(st, LENA, { type: 'addbot' })).toBeNull();
  hostCommit();
  await wait(5000);

  // Lena gibt von Hand weiter und spielt als Gast weiter
  expect(act(st, LENA, { type: 'host', id: BEN })).toBeNull();
  hostCommit();
  await flush();
  const parts = ben.von('handover').map((m) => m.part as string);
  expect(parts.length).toBeGreaterThan(0);
  const resets = vi.mocked(resetTableUI).mock.calls.length;
  ben.hoert({ t: 'handover-ok' });
  await flush();
  expect([App.role, H.st]).toEqual(['guest', null]);
  peers.at(-1)!.auf();
  await flush();
  const l = peers.at(-1)!.wege.at(-1)!;
  l.auf();
  l.hoert({ t: 'nonce', n: 'n-000000000001' });
  await flush();

  // Bei Ben läuft eine Partie, er klopft, danach geht es zurück in die Lobby. Seine KI-Sprüche laufen auf seinem Gerät
  const bens = (JSON.parse(parts.join('')) as { st: State }).st;
  const vorher = chats(bens).length;
  expect(act(bens, BEN, { type: 'start' }, rngF(3))).toBeNull();
  addLog(bens, { k: 'knock', p: BEN });
  l.hoert({ t: 'welcome', pid: LENA, v: APP_VERSION });
  l.hoert({ t: 'state', s: viewFor(bens, LENA) as unknown as Msg });
  await flush();
  expect(act(bens, BEN, { type: 'tolobby' })).toBeNull();
  expect(act(bens, BEN, { type: 'host', id: LENA })).toBeNull();

  // Und Ben gibt den Tisch zurück
  vi.spyOn(Math, 'random').mockReturnValue(0);
  BOTS.chatAt = 0;
  const text = JSON.stringify({ code: App.code, me: LENA, name: 'Lena', st: bens, keys: {}, ts: Date.now() });
  partsOf(text).forEach((part, i, all) => l.hoert({ t: 'handover', i, n: all.length, part }));
  await flush();
  expect(l.von('handover-ok')).toHaveLength(1);
  l.hoert({ t: 'moving', to: LENA });
  l.close();
  await wait(500, 100);
  expect(App.role).toBe('host');
  peers.at(-1)!.auf();
  await wait(5000, 500);
  expect([H.st!.phase, H.live, vi.mocked(resetTableUI).mock.calls.length]).toEqual(['lobby', true, resets]);
  // Ben klopfte in seiner Partie, darauf antwortet hier keine KI mehr
  expect(chats(H.st!).slice(vorher)).toEqual([]);
});
