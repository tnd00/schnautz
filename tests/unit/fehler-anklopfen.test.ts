/*
 * Frühere Fehler beim Anklopfen (ab7a63d): Drei Nein an einem Tisch sperrten auch den nächsten Tisch desselben
 * Gastgebers, und wer nach einem Abriss neu anklopfte, flog nach der alten Frist raus. Den Ablauf am Gastgeber prüft
 * anklopfen.test.ts.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const start = vi.hoisted(() => ({ showStartError: vi.fn(), renderResume: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/start', () => start);
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn() }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

import { KNOCK_MS } from '../../src/game/constants';
import { newState } from '../../src/game/state';
import { G, guestMsg, guestStop } from '../../src/net/guest';
import { H } from '../../src/net/host';
import { knockAnswer, knockDrop, knockIn, knockOpen, knockPaused } from '../../src/net/knock';
import { App } from '../../src/ui/app';

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  const el = { setAttribute: vi.fn(), appendChild: vi.fn(), remove: vi.fn() };
  vi.stubGlobal('document', { createElement: () => ({ ...el }), querySelector: () => ({ ...el }), body: el });
});
afterEach(() => {
  knockDrop();
  guestStop();
  H.st = null;
  Object.assign(App, { role: null, code: '', view: null });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Nach drei Nein ist nur dieser Tisch zu, am nächsten Tisch darf man wieder anklopfen', () => {
  Object.assign(App, { role: 'host', me: 'h', code: 'ALTER' });
  H.st = newState('h', 'Lena');
  const klopf = (): boolean => {
    const conn = { open: true, send: vi.fn(), close: vi.fn() } as unknown as DataConnection;
    knockIn(conn, { t: 'hello', pid: 'p-00000000000e', key: 'k', name: 'Eva' }, 'Eva');
    return !!knockOpen();
  };
  for (let i = 0; i < 3; i++) {
    expect(klopf()).toBe(true);
    knockAnswer(knockOpen()!.id, false);
  }
  expect([knockPaused(), klopf()]).toEqual([true, false]);
  App.code = 'NEUER';
  expect([knockPaused(), klopf()]).toEqual([false, true]);
});

it('Klopft der Gast nach einem Abriss neu an, beginnt seine Frist von vorn', () => {
  Object.assign(App, { role: 'guest', me: 'g', code: 'ABCDE' });
  G.knockTo = null;
  guestMsg({ t: 'knock' });
  vi.advanceTimersByTime(KNOCK_MS);
  guestMsg({ t: 'knock' });
  // Die erste Frist wäre längst um
  vi.advanceTimersByTime(KNOCK_MS);
  expect(start.showStartError).not.toHaveBeenCalled();
  expect(App.role).toBe('guest');
  vi.advanceTimersByTime(5000);
  expect(start.showStartError).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'seat.knockLate');
  expect(App.role).toBeNull();
});
