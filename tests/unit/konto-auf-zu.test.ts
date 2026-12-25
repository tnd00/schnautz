/*
 * Tisch um Coins zumachen und in derselben Lobby wieder um Coins aufmachen: Die Brücke schickt das Konto jedes Mal neu,
 * auch beim vierten Mal, sonst scheitert „Bereit“ mit stake.noAcc. Gerüst wie bridge-paket3.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const scr = vi.hoisted(() => ({ now: 'lobby' }));
vi.mock('../../src/ui/screens', async (o) => ({
  ...(await o<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/host', async (o) => ({ ...(await o<object>()), hostCommit: vi.fn() }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/dom', async (o) => ({ ...(await o<object>()), $: () => ({ value: '', hidden: true }) }));

const ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
const store = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', store());
  vi.stubGlobal('localStorage', store());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: () => undefined } } });
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('das Konto des Gastgebers steht nach jedem Aufmachen um Coins wieder am Platz', async () => {
  const br = await import('../../src/native/bridge');
  const { App } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState, addPlayer } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  const { act } = await import('../../src/game/actions');
  const { setOpenGuard } = await import('../../src/game/open-guard');
  setOpenGuard({ names: () => true, chat: () => true, phrase: () => null } as never);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const st = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  const zeigen = () => void (App.view = viewFor(st, 'h'));
  H.st = st;
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', net: 'online' });
  zeigen();
  br.initBridge();
  br.frame.send({ t: 'account', id: ACC });
  const gesehen: (string | undefined)[] = [];
  for (let i = 0; i < 5; i++) {
    expect(act(st, 'h', { type: 'rules', rules: { open: true, stake: 400 } })).toBeNull();
    zeigen();
    for (let t = 0; t < 40; t++) {
      await vi.advanceTimersByTimeAsync(250);
      zeigen();
    }
    gesehen.push(st.players[0].acc);
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    zeigen();
    await vi.advanceTimersByTimeAsync(4000);
  }
  H.st = null;
  Object.assign(App, { role: null, view: null });
  expect(gesehen).toEqual(Array(5).fill(ACC));
});
