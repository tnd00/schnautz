/*
 * W91 und W93 (2.28): Was die App erfährt, wenn ein Gast anklopft und wenn ein Zug nicht hinausgeht, weil die Verbindung
 * zum Gastgeber fehlt.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewFor } from '../../src/game/view';
import { addPlayer, newState } from '../../src/game/state';

const toast = vi.hoisted(() => vi.fn());
const scene = vi.hoisted(() => ({ api: null as { mine(o: 'tisch', t: string): void } | null }));
// Das Stück der Szenen braucht einen gezeichneten Tisch. Hier zählt nur, dass es sich den Zug merkt (Tools.mine)
vi.mock('../../src/native/tisch/index', () => ({
  start: (api: never) => void (scene.api = api),
  command: async (x: { an?: boolean }) => {
    (await import('../../src/ui/app')).watch.scene = x.an ? () => true : undefined;
  },
}));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), unlockAudio: () => undefined }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  setNet: () => undefined,
  setWait: () => undefined,
  screenNow: 'game',
}));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: () => ({ value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }),
}));

const load = (f: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../fixtures/bridge/${f}`, import.meta.url), 'utf8'));
const store = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
let posted: Record<string, unknown>[];
let br: typeof import('../../src/native/bridge');

beforeEach(async () => {
  posted = [];
  toast.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('sessionStorage', store);
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.useFakeTimers();
  br = await import('../../src/native/bridge');
  br.initBridge();
  posted = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const errors = () => posted.filter((m) => m.e === 'error');

describe('W91 Anklopfen beim Gast', () => {
  it('meldet knocking mit der Frist, nach einem Abriss noch einmal', async () => {
    const { guestMsg } = await import('../../src/net/guest');
    guestMsg({ t: 'knock' });
    expect(posted).toEqual([load('nachricht-knocking.json')]);
    guestMsg({ t: 'knock' });
    expect(posted).toHaveLength(2);
  });
});

describe('W93 Zug ohne Verbindung', () => {
  async function guest() {
    const { App, watch } = await import('../../src/ui/app');
    const { doAct } = await import('../../src/net/dispatch');
    const st = newState('h', 'Tina');
    addPlayer(st, 'g', 'Ben');
    Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE', view: viewFor(st, 'g') });
    return { App, watch, doAct };
  }

  it('Zug aus der App: error mit net.noConn statt Toast, solange sie die Partie als Szene zeigt', async () => {
    const { App, watch, doAct } = await guest();
    br.frame.send({ t: 'tisch', an: true, v: 1 });
    await vi.waitFor(() => expect(watch.scene).toBeTypeOf('function'));
    // Wie eine Kennung der Szene: Typ merken, dann denselben Weg wie ein Finger
    scene.api!.mine('tisch', 'knock');
    App.busy = true;
    doAct({ type: 'knock' });
    expect(errors()).toEqual([load('nachricht-error-tisch.json')]);
    expect(toast).not.toHaveBeenCalled();
    // Der nächste Tipp prallt nicht an der Sperre ab
    expect(App.busy).toBe(false);
    br.frame.send({ t: 'tisch', an: false });
  });

  it('am Web-Tisch bleibt es beim Toast, ein Befehl aus der Lobby bekommt seinen error', async () => {
    const { doAct } = await guest();
    doAct({ type: 'knock' });
    expect(errors()).toEqual([]);
    expect(toast).toHaveBeenCalledTimes(1);
    br.frame.send({ t: 'act', a: { type: 'ready' } });
    expect(errors()).toMatchObject([{ op: 'act', code: 'net.noConn' }]);
  });
});
