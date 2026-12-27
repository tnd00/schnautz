/*
 * W94 (2.28): Zurück an den Tisch, wenn iOS die App oder den Web-Teil beendet hat. `saved` im Stand der Brücke, der
 * Befehl resume, Abbrechen beim Verbinden und die Frist, nach der eine Partie mit Einsatz nicht weitergeht.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../src/game/types';
import { begin, rngF, seal } from './helpers';

const scr = vi.hoisted(() => ({ now: 'start' as string }));
const guestStart = vi.hoisted(() => vi.fn());
const els = vi.hoisted(() => new Map<string, object>());
/** Falscher PeerJS: `open` kommt erst, wenn der Test es will */
const net = vi.hoisted(() => ({ open: null as (() => void) | null }));

vi.mock('../../src/net/guest', async (orig) => ({ ...(await orig<object>()), guestStart }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/net/tablock', async (orig) => ({
  ...(await orig<object>()),
  browserLocks: () => ({}),
  tryHostLock: async () => true,
  releaseHostLock: () => undefined,
}));
vi.mock('../../src/net/peerlib', () => ({
  loadPeer: () => new Promise(() => undefined),
  peerLib: () => ({
    Peer: class {
      open = true;
      on(ev: string, fn: () => void) {
        if (ev === 'open') net.open = fn;
      }
      destroy() {}
    },
  }),
}));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  // Bildschirm und Ansicht wecken die Brücke wie im echten Leben (watch.fn)
  showScreen: async (s: string) => {
    scr.now = s;
    (await import('../../src/ui/app')).watch.fn?.();
  },
  setNet: () => undefined,
  setWait: () => undefined,
  get screenNow() {
    return scr.now;
  },
}));
// Attrappen überleben resetModules, deshalb holen sie App und watch erst beim Aufruf
vi.mock('../../src/ui/apply', () => ({
  applyView: async (v: never) => {
    const { App, watch } = await import('../../src/ui/app');
    App.view = v;
    scr.now = 'game';
    watch.fn?.();
  },
}));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: () => undefined }));
vi.mock('../../src/ui/start', async (orig) => ({
  ...(await orig<object>()),
  renderResume: () => undefined,
  initStart: () => undefined,
  showStartError: async (m: string, code?: string) => m && (await import('../../src/ui/app')).watch.err?.(m, code),
}));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: (sel: string) => {
    if (!els.has(sel)) els.set(sel, { value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } });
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

const load = (f: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../fixtures/bridge/${f}`, import.meta.url), 'utf8'));
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const NOW = 1_800_000_000_000;
const MIN = 60_000;

let br: typeof import('../../src/native/bridge');
let posted: Record<string, unknown>[];
const of = (e: string) => posted.filter((m) => m.e === e);

beforeEach(async () => {
  els.clear();
  scr.now = 'start';
  net.open = null;
  posted = [];
  guestStart.mockClear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: NOW });
  br = await import('../../src/native/bridge');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Durak mit Mia und Tom, `play` startet die Partie, mit Einsatz am offenen Tisch */
async function table(play = true, stake = 100): Promise<State> {
  const { addPlayer, newState } = await import('../../src/game/state');
  const { newEvening } = await import('../../src/game/evening');
  // Der Durak-Tisch lädt nach, hier ist er wie am offenen Tisch schon da
  await (await import('../../src/ui/game-ui')).loadGame('durak');
  const st = newState('h', 'Lena');
  addPlayer(st, 'p-mia', 'Mia');
  addPlayer(st, 'p-tom', 'Tom');
  st.players.forEach((p) => (p.online = true));
  st.game = 'durak';
  st.evening = { ...newEvening(5000), games: 2, starts: 2 };
  if (stake) Object.assign(seal(st).rules, { open: true, stake });
  if (play) expect(begin(st, rngF(3))).toBeNull();
  return st;
}

async function saveHost(st: State, ts: number, code = 'K7QPX') {
  const { LS } = await import('../../src/ui/storage');
  LS.set('host', { code, me: 'h', name: 'Lena', st, keys: {}, ts });
}
async function saveGuest(ts: number, code = 'M3XWR') {
  const { LS } = await import('../../src/ui/storage');
  LS.set('guest', { code, pid: 'p-mia', key: 'k-mia', name: 'Mia', ts });
}

describe('W94 saved im Stand', () => {
  it('Gastgeber mit Spiel, Partie und Einsatz, wie das Beispiel', async () => {
    await saveHost(await table(), NOW - 5 * MIN);
    const want = { ...(load('nachricht-state-saved.json').state as { saved: object }).saved, at: NOW - 5 * MIN };
    expect(br.bridgeState().saved).toEqual(want);
  });

  it('in der Lobby läuft nichts, ohne Einsatz fehlt stake', async () => {
    await saveHost(await table(false, 0), NOW - MIN);
    expect(br.bridgeState().saved).toEqual({
      role: 'host',
      code: 'K7QPX',
      game: 'durak',
      at: NOW - MIN,
      running: false,
    });
  });

  it('Gast nur mit Code und Zeit, der jüngere Tisch gewinnt', async () => {
    await saveHost(await table(), NOW - 9 * MIN);
    await saveGuest(NOW - 3 * MIN);
    expect(br.bridgeState().saved).toEqual({ role: 'guest', code: 'M3XWR', at: NOW - 3 * MIN });
  });

  it('das Lebenszeichen zählt, nicht der Beitritt, aber nur für denselben Tisch', async () => {
    const { LS } = await import('../../src/ui/storage');
    await saveGuest(NOW - 90 * MIN);
    LS.set('beat', { code: 'ANDER', at: NOW - MIN });
    expect(br.bridgeState().saved?.at).toBe(NOW - 90 * MIN);
    scr.now = 'wait';
    br.bridgeState();
    scr.now = 'start';
    LS.set('beat', { code: 'M3XWR', at: NOW - 2 * MIN });
    expect(br.bridgeState().saved?.at).toBe(NOW - 2 * MIN);
  });

  it('fehlt abgelaufen, kaputt, ohne Tisch und überall außer auf dem Startbildschirm', async () => {
    const { LS } = await import('../../src/ui/storage');
    expect(br.bridgeState()).not.toHaveProperty('saved');
    const fresh = () => ((scr.now = 'wait'), br.bridgeState(), (scr.now = 'start'), br.bridgeState());
    await saveHost(await table(), NOW - 25 * 60 * MIN);
    await saveGuest(NOW - 13 * 60 * MIN);
    expect(fresh()).not.toHaveProperty('saved');
    LS.set('host', { code: 'K7QPX', me: 'h', ts: NOW, st: 'kaputt' });
    LS.set('guest', { code: 5, ts: NOW });
    expect(fresh()).not.toHaveProperty('saved');
    await saveGuest(NOW);
    expect(fresh()).toHaveProperty('saved');
    for (const s of ['wait', 'lobby', 'game']) {
      scr.now = s;
      expect(br.bridgeState(), s).not.toHaveProperty('saved');
    }
  });
});

describe('W94 resume', () => {
  it('Gast: zurück mit Platz und Schlüssel, erst busy', async () => {
    await saveGuest(NOW - MIN);
    br.initBridge();
    posted = [];
    br.frame.send({ t: 'resume', code: 'M3XWR' });
    expect(posted).toEqual([{ e: 'busy', op: 'resume' }]);
    expect(guestStart).toHaveBeenCalledWith('M3XWR', 'Mia', 'p-mia', 'k-mia', true);
  });

  it('auch der ältere von zwei Tischen lässt sich fortsetzen', async () => {
    await saveHost(await table(), NOW - MIN);
    await saveGuest(NOW - 5 * MIN);
    br.initBridge();
    br.frame.send({ t: 'resume', code: 'M3XWR' });
    expect(guestStart).toHaveBeenCalledOnce();
  });

  it('Gastgeber: Tisch geht wieder auf, am Ende connected', async () => {
    await saveHost(await table(), NOW - 20_000);
    br.initBridge();
    posted = [];
    br.frame.send(load('befehl-resume.json'));
    await flush();
    expect(of('busy')).toEqual([{ e: 'busy', op: 'resume' }]);
    expect(of('connected')).toEqual([]);
    net.open!();
    await flush();
    expect(of('connected')).toEqual([{ e: 'connected', code: 'K7QPX', role: 'host' }]);
    expect(of('error')).toEqual([]);
    const s = br.bridgeState();
    expect(s.match).toEqual({ table: 'K7QPX-5000', n: 3, own: false });
    expect(s.phase).toBe('play');
  });

  it('falscher Code, nichts gespeichert oder an einem anderen Tisch: resume.gone', async () => {
    const { App } = await import('../../src/ui/app');
    br.initBridge();
    posted = [];
    br.frame.send(load('befehl-resume.json'));
    expect(posted).toEqual([load('nachricht-error-resume.json')]);
    await saveGuest(NOW);
    posted = [];
    br.frame.send({ t: 'resume', code: 'ZZZZZ' });
    expect(of('error')).toHaveLength(1);
    Object.assign(App, { role: 'guest', code: 'QQQQQ' });
    posted = [];
    br.frame.send({ t: 'resume', code: 'M3XWR' });
    expect(of('error')).toHaveLength(1);
    expect(guestStart).not.toHaveBeenCalled();
    Object.assign(App, { role: null, code: '' });
  });

  it('sitzt man schon am Tisch, kommt nur connected noch einmal', async () => {
    await saveHost(await table(), NOW - 20_000);
    br.initBridge();
    br.frame.send(load('befehl-resume.json'));
    await flush();
    net.open!();
    await flush();
    posted = [];
    br.frame.send(load('befehl-resume.json'));
    await flush();
    expect(posted).toEqual([{ e: 'connected', code: 'K7QPX', role: 'host' }]);
  });

  it('ohne Code kein Befehl', () => {
    expect(br.asCommand({ t: 'resume' })).toBeNull();
    expect(br.asCommand({ t: 'resume', code: 7 })).toBeNull();
  });
});

describe('W94 Abbrechen beim Verbinden', () => {
  it('ohne Rückfrage zurück auf den Startbildschirm, der Tisch bleibt gespeichert', async () => {
    const st = await table();
    await saveHost(st, NOW - 20_000);
    br.initBridge();
    br.frame.send(load('befehl-resume.json'));
    await flush();
    expect(scr.now).toBe('wait');
    posted = [];
    br.frame.send({ t: 'leave' });
    await flush();
    expect(of('ask')).toEqual([]);
    expect(of('state').at(-1)).toMatchObject({ state: { screen: 'start', role: null, saved: { code: 'K7QPX' } } });
  });

  it('am Tisch fragt leave weiter nach', async () => {
    await saveHost(await table(), NOW - 20_000);
    br.initBridge();
    br.frame.send(load('befehl-resume.json'));
    await flush();
    net.open!();
    await flush();
    posted = [];
    br.frame.send({ t: 'leave' });
    expect(of('ask')).toHaveLength(1);
  });
});

describe('W94 zu lange weg', () => {
  /** Fortsetzen nach `ms`, `wait` vergeht noch bis der Tisch offen ist */
  async function back(st: State, ms: number, wait = 0) {
    const { H } = await import('../../src/net/host');
    await saveHost(st, NOW - ms);
    br.initBridge();
    br.frame.send(load('befehl-resume.json'));
    await flush();
    vi.setSystemTime(NOW + wait);
    posted = [];
    net.open!();
    await flush();
    return H.st!;
  }

  it('59 Sekunden: Partie mit Einsatz geht weiter, der Schlüssel bleibt', async () => {
    const st = await back(await table(), 59_000);
    expect(st.phase).toBe('play');
    expect(st.evening?.starts).toBe(3);
  });

  it('61 Sekunden: zurück in der Lobby, kein Ergebnis, die Zählung springt', async () => {
    const st = await back(await table(), 61_000);
    expect(st.phase).toBe('lobby');
    expect(st.evening?.starts).toBe(1003);
    expect(st.players.map((p) => p.id)).toEqual(['h', 'p-mia', 'p-tom']);
    const e = st.log.find((x) => x.k === 'abort');
    expect(e).toMatchObject({ p: 'h', game: 'durak' });
    expect(e).not.toHaveProperty('rk');
    expect(of('result')).toEqual([]);
  });

  it('auch wenn erst das Öffnen so lange dauert', async () => {
    expect((await back(await table(), 5000, 70_000)).phase).toBe('lobby');
  });

  it('ein Lebenszeichen kurz vorher zählt, auch wenn lange niemand gezogen hat', async () => {
    const { LS } = await import('../../src/ui/storage');
    LS.set('beat', { code: 'K7QPX', at: NOW - 4000 });
    expect((await back(await table(), 5 * MIN)).phase).toBe('play');
  });

  it('ohne Einsatz geht die Partie weiter, nur die Zählung springt', async () => {
    const st = await back(await table(true, 0), 10 * MIN);
    expect(st.phase).toBe('play');
    expect(st.evening?.starts).toBe(1003);
  });

  it('nur gegen die KI bleibt alles, wie es war', async () => {
    const st = await table();
    st.players.forEach((p) => p.id !== 'h' && (p.bot = true));
    const now = await back(st, 10 * MIN);
    expect(now.phase).toBe('play');
    expect(now.evening?.starts).toBe(3);
  });

  it('beim Rollenwechsel am Tisch gilt die Frist nie', async () => {
    const { H, hostResume } = await import('../../src/net/host');
    hostResume({ code: 'K7QPX', me: 'h', name: 'Lena', st: await table(), keys: {}, ts: NOW - 10 * MIN }, true);
    net.open!();
    await flush();
    expect(H.st?.phase).toBe('play');
    expect(H.st?.evening?.starts).toBe(3);
  });
});

it('das Lebenszeichen kommt aus dem Takt des Gastgebers', async () => {
  const { LS, seenAt } = await import('../../src/ui/storage');
  await saveHost(await table(), NOW - 20_000);
  br.initBridge();
  br.frame.send(load('befehl-resume.json'));
  await flush();
  // Solange der Tisch noch nicht offen ist, gilt man als weg
  vi.advanceTimersByTime(9000);
  expect(LS.get('beat', null)).toBeNull();
  net.open!();
  await flush();
  vi.advanceTimersByTime(1000);
  expect(seenAt('K7QPX', 0)).toBe(Date.now());
});
