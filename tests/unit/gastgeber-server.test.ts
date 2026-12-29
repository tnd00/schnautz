/*
 * Aufmachen am echten PeerJS (nur WebSocket und WebRTC nachgebaut): Was der Vermittlungsserver auch sagt, der Gastgeber
 * versucht es weiter, wie es die Warteseite verspricht (H3). PeerJS meldet einen Fehler, bevor es den Peer zerstört,
 * draht-hilfe.ts bildet diese Reihenfolge nicht ab. Und wer aufgibt, hinterlässt keinen Netzstand in der Halle.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flush, speicher, uhren, wait } from './draht-hilfe';

/** Verbindungen zum Vermittlungsserver, in der Reihenfolge ihres Aufbaus */
const leitungen = vi.hoisted(() => {
  const alle: Socke[] = [];
  class Socke {
    readyState = 0;
    onopen: (() => void) | null = null;
    onclose: ((e: unknown) => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    constructor(public url: string) {
      alle.push(this);
    }
    send(): void {}
    close(): void {
      this.readyState = 3;
    }
    /** Der Server ist da und sagt etwas */
    sagt(type: string, payload: unknown = {}): void {
      this.readyState = 1;
      this.onopen?.();
      this.onmessage?.({ data: JSON.stringify({ type, payload }) });
    }
    /** Kein Netz: Der Browser schließt die Verbindung */
    reisst(): void {
      this.readyState = 3;
      this.onclose?.({});
    }
  }
  class Rtc {
    createDataChannel() {
      return { binaryType: '', close: () => undefined };
    }
    addTransceiver() {}
    close() {}
  }
  Object.assign(globalThis, { WebSocket: Socke, RTCPeerConnection: Rtc });
  return alle;
});

/** Ein anderer Tab nimmt sich die Sperre */
const sperre = vi.hoisted(() => ({ weg: () => undefined as void, api: null as object | null, da: true }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/net/tablock', async (orig) => ({
  ...(await orig<object>()),
  browserLocks: () => sperre.api,
  holdsHostLock: () => sperre.da,
  tryHostLock: async () => true,
  releaseHostLock: vi.fn(),
  onHostLockLost: (f: () => void) => void (sperre.weg = f),
}));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', async () => {
  const { App } = await import('../../src/ui/app');
  return { setNet: vi.fn((s: never) => void (App.net = s)), setWait: vi.fn(), showScreen: vi.fn() };
});
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/events', () => ({ leaveTable: vi.fn(), leaveDone: vi.fn() }));
vi.mock('../../src/ui/feedback', () => ({
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
  ANN: { busy: false },
}));

import { NET_TEXT } from '../../src/content/texts/ui-core';
import { H, hostNew, initHostTabs } from '../../src/net/host';
import { loadPeer } from '../../src/net/peerlib';
import { App } from '../../src/ui/app';
import { setWait } from '../../src/ui/screens';

const satz = () => vi.mocked(setWait).mock.calls.at(-1)?.[0];

beforeEach(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  await loadPeer();
  uhren();
  speicher();
  leitungen.length = 0;
  hostNew('Lena');
  await flush();
  expect(leitungen).toHaveLength(1);
});
afterEach(() => {
  if (H.hb) clearInterval(H.hb);
  Object.assign(H, { hb: null, live: false, st: null, peer: null });
  App.role = null;
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Gegenprobe: Ohne Netz versucht es PeerJS weiter und der Tisch geht von selbst auf', async () => {
  leitungen[0].reisst();
  await wait(9000);
  expect([satz(), App.net]).toEqual([NET_TEXT.noServer, 'reconnecting']);
  expect(leitungen.length).toBeGreaterThan(1);
  leitungen.at(-1)!.sagt('OPEN');
  await flush();
  expect([H.live, App.net]).toEqual([true, 'online']);
});

it('Lehnt der Server ab (etwa zu viele Verbindungen), versucht es der Gastgeber auch weiter', async () => {
  leitungen[0].sagt('ERROR', { msg: 'Server has reached its concurrent user limit' });
  await wait(9000);
  expect([satz(), App.net]).toEqual([NET_TEXT.noServer, 'reconnecting']);
  await wait(60_000);
  expect(leitungen.length).toBeGreaterThan(1);
  leitungen.at(-1)!.sagt('OPEN');
  await flush();
  expect([H.live, App.net]).toEqual([true, 'online']);
});

it('Übernimmt ein anderer Tab, während der Server fehlt, steht die Halle nicht weiter auf „verbindet neu“', async () => {
  initHostTabs();
  leitungen[0].reisst();
  await wait(9000);
  expect(App.net).toBe('reconnecting');
  sperre.weg();
  expect([App.role, App.net]).toEqual([null, 'off']);
  await wait(20_000);
  expect(App.net).toBe('off');
});

/** Was initHostTabs an das Fenster hängt */
const fenster = (art: string) =>
  vi
    .mocked(addEventListener)
    .mock.calls.forEach(([a, f]) => a === art && (f as (e: object) => void)({ persisted: true }));

it('Safari nimmt beim Neuladen die Sperre selbst weg: Der Tisch bleibt stehen, damit die neue Seite zurückfindet', async () => {
  initHostTabs();
  leitungen[0].sagt('OPEN');
  await flush();
  fenster('pagehide');
  sperre.weg();
  expect([App.role, H.live, !!H.st]).toEqual(['host', true, true]);
});

it('Zurück aus dem Seitencache zählt eine inzwischen verlorene Sperre doch, eine gehaltene nicht', async () => {
  initHostTabs();
  leitungen[0].sagt('OPEN');
  await flush();
  sperre.api = {};
  try {
    fenster('pagehide');
    fenster('pageshow');
    expect(App.role).toBe('host');
    fenster('pagehide');
    sperre.da = false;
    sperre.weg();
    expect(App.role).toBe('host');
    fenster('pageshow');
    expect(App.role).toBe(null);
  } finally {
    Object.assign(sperre, { api: null, da: true });
  }
});
