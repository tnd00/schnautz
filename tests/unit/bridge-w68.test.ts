/*
 * W68 (2.25): Die App zeigt das Verbinden nativ. Die Brücke meldet `connected`, sobald Lobby oder Tisch steht (je
 * Ankunft einmal, wieder nach Gastgeberwechsel), und `nativeWait` hält den eigenen Wartebildschirm leer.
 * W72: duck dämpft die Musik aus der App. W70: fixedGame heißt offen geboren (rules.fixed), eine offen gestellte Party zählt nicht.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hostCommit = vi.hoisted(() => vi.fn());
const musicDuck = vi.hoisted(() => vi.fn());
const scr = vi.hoisted(() => ({ now: 'start' as string }));
const els = vi.hoisted(() => new Map<string, { value: string; style: Record<string, string> }>());

vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), musicDuck }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8) }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: (sel: string) => {
    if (!els.has(sel)) els.set(sel, { value: '', style: {} });
    return els.get(sel);
  },
}));

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

let br: typeof import('../../src/native/bridge');
let posted: { e: string; [k: string]: unknown }[];
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const arrivals = () => posted.filter((m) => m.e === 'connected');

beforeEach(async () => {
  els.clear();
  scr.now = 'start';
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  await flush();
  posted = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Tisch beim Gastgeber `h` wie in bridge-stufe2, Bildschirm nach Wahl */
async function table(screen: string, rules: Record<string, unknown> = {}) {
  const { App, watch } = await import('../../src/ui/app');
  const { H } = await import('../../src/net/host');
  const { newState } = await import('../../src/game/state');
  const { viewFor } = await import('../../src/game/view');
  App.role = 'host';
  App.me = 'h';
  App.code = 'K7Q2M';
  const st = newState('h', 'Tina');
  Object.assign(st.rules, rules);
  H.st = st;
  hostCommit.mockImplementation(() => {
    App.view = viewFor(st, 'h');
    watch.fn?.();
  });
  scr.now = screen;
  hostCommit();
  await flush();
  return { st, App };
}

describe('W68 connected', () => {
  it('kommt erst, wenn der Tisch zu sehen ist, und nur einmal', async () => {
    const { App } = await table('wait');
    expect(arrivals()).toEqual([]);
    scr.now = 'lobby';
    hostCommit();
    await flush();
    hostCommit();
    await flush();
    expect(arrivals()).toEqual([{ e: 'connected', code: 'K7Q2M', role: 'host' }]);
    App.role = null;
  });

  it('kommt wieder nach Wartebildschirm oder Gastgeberwechsel', async () => {
    const { st, App } = await table('lobby');
    expect(arrivals()).toHaveLength(1);
    scr.now = 'wait';
    hostCommit();
    await flush();
    scr.now = 'game';
    hostCommit();
    await flush();
    expect(arrivals()).toHaveLength(2);
    st.host = 'x';
    hostCommit();
    await flush();
    expect(arrivals()).toHaveLength(3);
    App.role = null;
  });
});

describe('W68 nativeWait', () => {
  it('blendet nur die Karte des Wartebildschirms aus und wieder ein', () => {
    br.frame.send({ t: 'nativeWait', on: true });
    expect(els.get('#scr-wait')?.style.visibility).toBe('hidden');
    br.frame.send({ t: 'nativeWait', on: false });
    expect(els.get('#scr-wait')?.style.visibility).toBe('');
    expect(br.asCommand({ t: 'nativeWait', on: 1 })).toBeNull();
  });
});

describe('W70 fixedGame', () => {
  it('nur offen geborene Tische, nicht die offen gestellte Party', async () => {
    const party = await table('lobby', { open: true });
    expect(br.bridgeState()).toMatchObject({ open: true, fixedGame: false });
    party.App.role = null;
    await table('lobby', { open: true, fixed: true });
    expect(br.bridgeState()).toMatchObject({ open: true, fixedGame: true });
  });
});

describe('W72 duck', () => {
  it('reicht sec und dim an musicDuck, 0 hebt auf, Krummes bleibt liegen', () => {
    musicDuck.mockClear();
    br.frame.send({ t: 'duck', sec: 3, dim: true });
    br.frame.send({ t: 'duck', sec: 0 });
    expect(musicDuck.mock.calls).toEqual([
      [3, true],
      [0, false],
    ]);
    for (const sec of [0.2, 11, -1, '3', null]) expect(br.asCommand({ t: 'duck', sec })).toBeNull();
    expect(br.asCommand({ t: 'duck', sec: 10, dim: 'ja' })).toEqual({ t: 'duck', sec: 10, dim: false });
  });
});
