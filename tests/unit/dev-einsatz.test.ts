/*
 * Dev-Menü und Coins: In der App schalten die fünf Tipps nichts frei, und an einem Tisch mit Einsatz greift das Menü nie
 * in die Partie ein, sonst spulte man sich dort zum eigenen Sieg vor (Fund von geld, 24.12.2026).
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Die Musik hört schon beim Laden auf das Dokument
vi.mock('../../src/ui/music', () => ({ duck: vi.fn(), musicForce: vi.fn(), musicStatus: vi.fn() }));
vi.mock('../../src/dev/menu', async (orig) => ({ ...(await orig<object>()), openDev: vi.fn() }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/ui/soundboard', async (orig) => ({ ...(await orig<object>()), boardSfx: () => true }));
vi.mock('../../src/ui/devfx', () => ({ playDevFx: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/net/dispatch', () => ({ doAct: vi.fn() }));
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit: vi.fn() }));

import { devAct, openDev } from '../../src/dev/menu';
import { act } from '../../src/game/actions';
import { addBot, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { doAct } from '../../src/net/dispatch';
import { H, hostCommit } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { devTap } from '../../src/ui/events';
import { toast } from '../../src/ui/feedback';
import { rngF } from './helpers';

const mem = new Map<string, string>();
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const button = { dataset: {} } as HTMLElement;
const close = vi.fn();

/** Durak zu dritt mit zwei KIs, ich bin Gastgeber */
function table(stake?: number): State {
  const st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'game', game: 'durak' })).toBeNull();
  for (let i = 0; i < 2; i++) expect(addBot(st)).toBeNull();
  expect(act(st, 'h', { type: 'start' }, rngF(4))).toBeNull();
  if (stake) st.rules.stake = stake;
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', view: viewFor(st, 'h') });
  Object.assign(H, { st, live: true, conns: new Map([['g', { close } as unknown as DataConnection]]) });
  return st;
}

beforeEach(() => {
  vi.useFakeTimers();
  mem.clear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
  vi.stubGlobal('document', { querySelector: () => null });
  vi.clearAllMocks();
});
afterEach(async () => {
  await wait(30_000);
  Object.assign(H, { st: null, live: false, conns: new Map() });
  Object.assign(App, { role: null, view: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fünf Tipps auf die Version', () => {
  const tap = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) devTap();
    await vi.dynamicImportSettled();
  };

  it('schalten im Browser das Dev-Menü frei', async () => {
    await tap();
    expect(mem.get('schnautz:dev')).toBe('true');
    expect(openDev).toHaveBeenCalledTimes(1);
  });

  it('tun in der App nichts', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    await tap();
    expect(mem.has('schnautz:dev')).toBe(false);
    expect(openDev).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('an einem Tisch mit Einsatz', () => {
  it.each([
    'dk-win',
    'dk-any',
    'dk-done',
    'botme',
    'force',
    'restart',
    'timeup',
    'rematch-bot',
    'away',
    'toss',
    'cosmon',
    'cosmoff',
    'botemote',
    'botsound',
    'botchat',
    'drop',
    'dropall',
  ])('%s ist gesperrt', async (id) => {
    const st = table(400);
    const was = JSON.stringify(st);
    devAct(id, button);
    await wait(25_000);
    expect(H.st).toBe(st);
    expect(JSON.stringify(st)).toBe(was);
    for (const f of [hostCommit, doAct, close]) expect(f).not.toHaveBeenCalled();
    expect(vi.mocked(toast).mock.calls).toEqual([[expect.stringContaining('Coins')]]);
  });

  it.each([
    ['fx', { f: 'confetti' }],
    ['sfx', { s: 'card' }],
    ['sb', { s: 'horn' }],
  ])('%s läuft nur auf diesem Gerät, ohne Einsatz bei allen', (id, dataset) => {
    for (const [stake, n] of [
      [400, 0],
      [undefined, 1],
    ] as const) {
      const st = table(stake);
      const was = st.log.length;
      devAct(id, { dataset } as unknown as HTMLElement);
      expect([st.log.length - was, vi.mocked(hostCommit).mock.calls.length]).toEqual([n, n]);
    }
  });

  it.each([
    ['mit Einsatz nicht', 400, 0],
    ['ohne Einsatz schon', undefined, 1],
  ])('als Gast am Zug zieht die KI für mich, %s', (_, stake, n) => {
    const st = table(stake);
    const me = st.dk!.att;
    Object.assign(App, { role: 'guest', me, view: viewFor(st, me) });
    H.st = null;
    devAct('botme', button);
    expect(doAct).toHaveBeenCalledTimes(n);
  });

  it('geht er auf, während der Zeitraffer noch sucht, landet dort nichts', async () => {
    table();
    devAct('dk-any', button);
    const st = table(400);
    await wait(25_000);
    expect(H.st).toBe(st);
    expect(hostCommit).not.toHaveBeenCalled();
  });
});

describe('ohne Einsatz geht es wie bisher', () => {
  it('vorspulen bis zum Ende', async () => {
    const st = table();
    devAct('dk-any', button);
    await wait(25_000);
    expect(H.st).not.toBe(st);
    expect(H.st!.phase).toBe('over');
  });

  it('neu starten und als weg gelten', () => {
    const st = table();
    const { games } = st;
    devAct('away', button);
    expect(st.players[0].away).toBe(true);
    devAct('restart', button);
    expect(st.games).toBeGreaterThan(games);
  });
});
