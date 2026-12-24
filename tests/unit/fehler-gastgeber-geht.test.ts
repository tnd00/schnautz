/*
 * Frühere Fehler am Gerät des Gastgebers, alle rund ums Neuladen: Wer den Tisch gerade übergibt oder auflöst, kam mit
 * einem schnellen Neuladen als Gastgeber zurück, dann gab es zwei (c8c0ea4, 3bf78ad). Und bei nachgeladenen Spielen
 * blitzte beim Fortsetzen die Startseite auf (7daa350). Die Übergabe selbst prüft handover.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const ho = vi.hoisted(() => ({ handOff: vi.fn(), hostLeave: vi.fn(), offline: true }));
vi.mock('../../src/net/handover', () => {
  if (ho.offline) throw new Error('offline');
  return { handOff: ho.handOff, hostLeave: ho.hostLeave };
});
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
const showScreen = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), updateTitle: vi.fn(), showScreen }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ initStart: vi.fn(), renderResume: vi.fn(), showStartError: vi.fn() }));
// Das Stück des Spiels ist noch unterwegs und kommt in diesem Test nie an
const loadGame = vi.hoisted(() => vi.fn(() => new Promise<void>(() => undefined)));
vi.mock('../../src/ui/game-ui', async (orig) => ({
  ...(await orig<object>()),
  gameMissing: (g: string) => g === 'pasch',
  loadGame,
}));

import { setHost } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { resetBots } from '../../src/net/bots';
import { H, hostCommit, hostResume } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { leaveTable } from '../../src/ui/events';

let mem: Map<string, string>;
let st: State;
/** Was ein Neuladen als eigenen Tisch fände */
const merker = (): boolean => mem.has('schnautz:host');

beforeEach(() => {
  mem = new Map();
  const speicher = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', speicher);
  vi.stubGlobal('sessionStorage', speicher);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  vi.stubGlobal('document', { querySelector: () => ({ innerHTML: '' }) });
  vi.clearAllMocks();
  st = newState('h', 'Lena');
  addPlayer(st, 'p-mia', 'Mia');
  st.players.forEach((p) => (p.online = true));
  Object.assign(H, {
    st,
    peer: null,
    live: true,
    leaving: false,
    keys: {},
    alias: {},
    conns: new Map(),
    commitN: st.n,
  });
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', name: 'Lena', view: viewFor(st, 'h') });
  hostCommit();
  expect(merker()).toBe(true);
});
afterEach(() => {
  resetBots();
  Object.assign(H, { st: null, live: false, leaving: false });
  Object.assign(App, { role: null, view: null });
  vi.unstubAllGlobals();
});

// Als Erstes, danach ist das Stück der Übergabe geladen und bleibt es
it('Scheitert das Laden der Übergabe, bleibt er Gastgeber und der Tisch wird wieder gespeichert', async () => {
  setHost(st, 'p-mia', 'hand');
  hostCommit();
  expect(merker()).toBe(false);
  await vi.waitFor(() => expect(merker()).toBe(true));
  expect(st.host).toBe('h');
  expect(ho.handOff).not.toHaveBeenCalled();
  ho.offline = false;
});

it('Nach „Gastgeber weitergeben“ führt ein Neuladen sofort nicht mehr als Gastgeber zurück', async () => {
  setHost(st, 'p-mia', 'hand');
  hostCommit();
  expect(merker()).toBe(false);
  await vi.waitFor(() => expect(ho.handOff).toHaveBeenCalledOnce());
  expect(merker()).toBe(false);
});

it('Verlässt der Gastgeber den Tisch mit Nachfolger, ist der Merker weg, bevor die Übergabe geladen ist', async () => {
  leaveTable();
  expect(merker()).toBe(false);
  // Währenddessen kommt noch ein Zug eines Gastes, auch der speichert den Tisch nicht wieder
  hostCommit();
  expect(merker()).toBe(false);
  expect(ho.hostLeave).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(App.role).toBeNull());
  expect(ho.hostLeave).toHaveBeenCalledOnce();
});

it('Ohne Nachfolger ist der Tisch beim Verlassen sofort zu', () => {
  st.players[1].online = false;
  App.view = viewFor(st, 'h');
  leaveTable();
  expect([merker(), H.st, App.role]).toEqual([false, null, null]);
});

it('Beim Fortsetzen steht der Wartebildschirm schon da, während das Stück des Spiels noch lädt', () => {
  st.game = 'pasch';
  hostResume({ code: 'ABCDE', me: 'h', name: 'Lena', st, keys: {}, ts: Date.now() });
  expect(loadGame).toHaveBeenCalledWith('pasch');
  expect(showScreen).toHaveBeenCalledWith('wait');
});
