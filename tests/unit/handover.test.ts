/*
 * W27 Gastgeber-Wechsel im Netz (src/net/handover.ts): Stücke unter der PeerJS-Grenze, strenge Prüfung beim
 * Nachfolger, der volle Stand nur an ihn, Rückfall ohne Bestätigung und die Übernahme nach einem Absturz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const hostCommit = vi.hoisted(() => vi.fn());
const hostClose = vi.hoisted(() => vi.fn());
const hostResume = vi.hoisted(() => vi.fn());
const guestStart = vi.hoisted(() => vi.fn());
const guestStop = vi.hoisted(() => vi.fn());
const sendToHost = vi.hoisted(() => vi.fn(() => true));

vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit, hostClose, hostResume }));
vi.mock('../../src/net/guest', async (orig) => ({ ...(await orig<object>()), guestStart, guestStop, sendToHost }));

import { App } from '../../src/ui/app';
import { G, hostGone, hostLostMs, HOST_LOST_MS } from '../../src/net/guest';
import { H } from '../../src/net/host';
import * as HO from '../../src/net/handover';
import type { Handover } from '../../src/net/handover';

/** Grenze von PeerJS für eine Nachricht im JSON-Kanal */
const PEER_LIMIT = 16_300;
const bytes = (x: unknown): number => new TextEncoder().encode(JSON.stringify(x)).byteLength;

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

/** Verbindung zum Gast, merkt alles Gesendete */
function fakeConn() {
  const on = new Map<string, Set<(m: unknown) => void>>();
  return {
    open: true,
    sent: [] as Record<string, unknown>[],
    send(m: Record<string, unknown>) {
      this.sent.push(m);
    },
    on(ev: string, fn: (m: unknown) => void) {
      if (!on.has(ev)) on.set(ev, new Set());
      on.get(ev)!.add(fn);
    },
    off(ev: string, fn: (m: unknown) => void) {
      on.get(ev)?.delete(fn);
    },
    emit(ev: string, m: unknown) {
      on.get(ev)?.forEach((fn) => fn(m));
    },
    parts() {
      return this.sent.filter((m) => m.t === 'handover');
    },
  };
}
type Conn = ReturnType<typeof fakeConn>;

/** Gastgeber h, dann Mia und Tom, alle online */
function table(): State {
  const st = newState('h', 'Lena');
  addPlayer(st, 'p-mia', 'Mia');
  addPlayer(st, 'p-tom', 'Tom');
  st.players.forEach((p) => (p.online = true));
  return st;
}

let mia: Conn;
let tom: Conn;
let peer: { open: boolean; destroy: ReturnType<typeof vi.fn> };

/** Dieser Tab ist Gastgeber von `st` mit Mia und Tom verbunden */
function asHost(st: State): void {
  mia = fakeConn();
  tom = fakeConn();
  peer = { open: true, destroy: vi.fn() };
  Object.assign(H, {
    st,
    peer,
    live: true,
    conns: new Map([
      ['p-mia', mia],
      ['p-tom', tom],
    ]),
    keys: { 'p-mia': 'k-mia', 'p-tom': 'k-tom' },
  });
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', name: 'Lena' });
}

/** Die Stücke wie beim Nachfolger zusammensetzen */
const received = (c: Conn): Handover =>
  JSON.parse(
    c
      .parts()
      .map((m) => m.part as string)
      .join(''),
  ) as Handover;

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('sessionStorage', memStore());
  vi.useFakeTimers();
  [hostCommit, hostClose, hostResume, guestStart, guestStop, sendToHost].forEach((f) => f.mockClear());
  Object.assign(G, { last: null, heir: false, dirkey: '', stopped: false, conn: null });
});

afterEach(() => {
  // Offene Übergaben zu Ende laufen lassen, sonst wartet die nächste auf sie
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Stücke', () => {
  it('voller Tisch mit Emoji- und Anführungszeichen-Chat: jede Nachricht unter der PeerJS-Grenze', () => {
    const rng = rngF(3);
    const st = newState('h', 'Hostmensch Langer');
    act(st, 'h', { type: 'game', game: 'shithead' }, rng);
    act(st, 'h', { type: 'rules', rules: { seats: 8 } }, rng);
    for (let i = 1; i < 8; i++) addPlayer(st, `p-${String(i).padStart(12, '0')}`, `Spielerin ${i} äöü"\\`);
    for (let i = 0; i < 80; i++) act(st, st.players[i % 8].id, { type: 'chat', text: `😂"\\`.repeat(40) }, rng);
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    const text = JSON.stringify({ code: 'ABCDE', me: 'h', name: 'x', st, keys: {}, ts: 1 });
    const parts = HO.partsOf(text);
    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((part, i) => {
      const m = { t: 'handover', i, n: parts.length, part };
      expect(bytes(m)).toBeLessThan(PEER_LIMIT);
      expect(HO.asPart(m)).toEqual({ i, n: parts.length, part });
    });
    expect(HO.joinParts(parts, parts.length)).toBe(text);
  });

  it('fehlende Stücke ergeben nichts', () => {
    const buf: string[] = [];
    buf[0] = 'a';
    buf[2] = 'c';
    expect(HO.joinParts(buf, 3)).toBeNull();
    expect(HO.joinParts(['a', 'b'], 3)).toBeNull();
    expect(HO.joinParts(['a', 'b', 'c'], 3)).toBe('abc');
  });

  it('prüft jedes Stück streng', () => {
    const ok = { t: 'handover', i: 0, n: 2, part: 'x' };
    expect(HO.asPart(ok)).not.toBeNull();
    for (const bad of [
      { ...ok, t: 'state' },
      { ...ok, n: 0 },
      { ...ok, n: HO.MAX_PARTS + 1 },
      { ...ok, i: 2 },
      { ...ok, i: -1 },
      { ...ok, i: 0.5 },
      { ...ok, part: 7 },
      { ...ok, part: 'x'.repeat(HO.PART + 1) },
      null,
      'handover',
    ])
      expect(HO.asPart(bad)).toBeNull();
  });
});

describe('Stand beim Nachfolger', () => {
  const sent = (over: Partial<Handover> = {}, host = 'p-mia'): string => {
    const st = table();
    st.host = host;
    return JSON.stringify({ code: 'ABCDE', me: 'p-mia', name: 'Fremd', st, keys: { h: 'k-h' }, ts: 1, ...over });
  };

  it('nimmt nur einen Stand für diesen Tisch, der diesen Platz als Gastgeber nennt', () => {
    const h = HO.asHandover(sent(), 'ABCDE', 'p-mia');
    expect(h?.st.host).toBe('p-mia');
    // Der Name kommt vom eigenen Platz, nicht vom Draht
    expect(h?.name).toBe('Mia');
    expect(h?.keys).toEqual({ h: 'k-h' });
    expect(HO.asHandover(sent(), 'XXXXX', 'p-mia')).toBeNull();
    expect(HO.asHandover(sent(), 'ABCDE', 'p-tom')).toBeNull();
    expect(HO.asHandover(sent({}, 'h'), 'ABCDE', 'p-mia')).toBeNull();
    expect(HO.asHandover('{kaputt', 'ABCDE', 'p-mia')).toBeNull();
  });

  it('übernimmt den Verzeichnis-Schlüssel nur in der richtigen Form', () => {
    expect(HO.asHandover(sent({ dir: 'ab'.repeat(12) }), 'ABCDE', 'p-mia')?.dir).toBe('ab'.repeat(12));
    expect(HO.asHandover(sent({ dir: 'nope' }), 'ABCDE', 'p-mia')?.dir).toBeUndefined();
  });
});

describe('Absturz erkennen', () => {
  it('Frist 60 s, verkürzt nur mit dem Testparameter', () => {
    expect(HOST_LOST_MS).toBe(60_000);
    expect(hostLostMs('?hostlost=3000')).toBe(HOST_LOST_MS);
    expect(hostLostMs('?peerhost=127.0.0.1&hostlost=3000')).toBe(3000);
    expect(hostLostMs('?peerhost=127.0.0.1&hostlost=x')).toBe(HOST_LOST_MS);
  });

  it('weg erst nach der Frist und wenn der Server den Tisch nicht mehr kennt, sonst nach der doppelten', () => {
    expect(hostGone(59_000, true, 60_000)).toBe(false);
    expect(hostGone(60_000, true, 60_000)).toBe(true);
    expect(hostGone(90_000, false, 60_000)).toBe(false);
    expect(hostGone(120_000, false, 60_000)).toBe(true);
  });
});

describe('Verlassen', () => {
  it('der Stand geht nur an den Nachfolger, nach der Bestätigung ziehen alle um', () => {
    const st = table();
    asHost(st);
    localStorage.setItem('schnautz:host', JSON.stringify({ code: 'ABCDE' }));
    HO.hostLeave();
    // Mia ist am längsten da, nur sie bekommt den Stand samt Schlüsseln, Tom nichts
    expect(mia.parts().length).toBeGreaterThan(0);
    expect(tom.sent).toEqual([]);
    const h = received(mia);
    expect(h.st.host).toBe('p-mia');
    expect(h.st.players.map((p) => p.id)).toEqual(['p-mia', 'p-tom']);
    expect(h.st.log.at(-2)).toMatchObject({ k: 'host', p: 'p-mia', from: 'h', why: 'leave' });
    // Abgekoppelt: kein Fortsetzen, nichts mehr beim alten Gastgeber
    expect(localStorage.getItem('schnautz:host')).toBeNull();
    expect(H.st).toBeNull();
    expect(H.peer).toBeNull();

    sessionStorage.setItem('schnautz:autoresume', '{"role":"host"}');
    mia.emit('data', { t: 'handover-ok' });
    expect(tom.sent).toEqual([{ t: 'moving', to: 'p-mia' }]);
    expect(mia.sent.at(-1)).toEqual({ t: 'moving', to: 'p-mia' });
    expect(sessionStorage.getItem('schnautz:autoresume')).toBeNull();
    vi.advanceTimersByTime(500);
    expect(peer.destroy).toHaveBeenCalled();
    expect(guestStart).not.toHaveBeenCalled();
    expect(hostClose).not.toHaveBeenCalled();
  });

  it('ohne Antwort übernimmt der Nächste, ohne Nächsten ist der Tisch zu', () => {
    const st = table();
    asHost(st);
    HO.hostLeave();
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(received(tom).st.host).toBe('p-tom');
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(mia.sent.at(-1)).toEqual({ t: 'closed' });
    expect(tom.sent.at(-1)).toEqual({ t: 'closed' });
  });

  it('ohne anderen Menschen online wie bisher auflösen', () => {
    const st = table();
    st.players.slice(1).forEach((p) => (p.online = false));
    asHost(st);
    HO.hostLeave();
    expect(hostClose).toHaveBeenCalled();
    expect(mia.sent).toEqual([]);
  });

  it('mitten in der Partie spielt die KI auf dem Platz des alten Gastgebers', () => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    asHost(st);
    HO.hostLeave();
    const h = received(mia);
    expect(h.st.phase).not.toBe('lobby');
    expect(h.st.players.find((p) => p.id === 'h')).toMatchObject({ bot: true, left: true });
    // Die Handkarten aller reisen mit, die Partie geht beim Nachfolger weiter
    expect(h.st.hands).toEqual(JSON.parse(JSON.stringify(st.hands)));
  });
});

describe('Von Hand weitergeben', () => {
  it('der alte Gastgeber kommt mit eigenem Schlüssel als Gast an seinen Platz', () => {
    const st = table();
    asHost(st);
    expect(act(st, 'h', { type: 'host', id: 'p-tom' })).toBeNull();
    HO.handOff();
    expect(mia.sent).toEqual([]);
    const h = received(tom);
    const key = h.keys.h;
    expect(key).toMatch(/^k-/);
    tom.emit('data', { t: 'handover-ok' });
    expect(guestStart).toHaveBeenCalledWith('ABCDE', 'Lena', 'h', key, true, true);
  });

  it('ohne Bestätigung bleibt der alte Gastgeber', () => {
    const st = table();
    asHost(st);
    act(st, 'h', { type: 'host', id: 'p-tom' });
    HO.handOff();
    expect(H.st).toBeNull();
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(H.st).toBe(st);
    expect(H.live).toBe(true);
    expect(st.host).toBe('h');
    expect(H.keys.h).toBeUndefined();
    expect(hostCommit).toHaveBeenCalled();
    expect(guestStart).not.toHaveBeenCalled();
  });
});

describe('Code belegt', () => {
  it('der alte Gastgeber geht mit neuem Schlüssel als Gast an seinen Platz, ohne Fortsetzen', () => {
    asHost(table());
    localStorage.setItem('schnautz:host', JSON.stringify({ code: 'ABCDE', me: 'h', ts: 1, st: table() }));
    HO.hostToGuest();
    expect(guestStart).toHaveBeenCalledWith('ABCDE', 'Lena', 'h', expect.stringMatching(/^k-/), true, false);
    expect(localStorage.getItem('schnautz:host')).toBeNull();
    expect(peer.destroy).toHaveBeenCalled();
    expect(H.st).toBeNull();
  });

  it('ein Nachfolger, der den Code nicht bekommt, nimmt seinen alten Gastplatz samt Schlüssel', () => {
    asHost(table());
    H.took = { pid: 'p-mia', key: 'k-mia', name: 'Mia' };
    HO.hostToGuest();
    expect(guestStart).toHaveBeenCalledWith('ABCDE', 'Mia', 'p-mia', 'k-mia', true, true);
    expect(H.took).toBeNull();
  });
});

describe('Nachfolger', () => {
  it('bestätigt den vollständigen Stand und übernimmt bei „moving“', async () => {
    const st = table();
    asHost(st);
    act(st, 'h', { type: 'host', id: 'p-mia' });
    HO.handOff();
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    mia.parts().forEach((m) => HO.heirPart(m));
    expect(sendToHost).toHaveBeenCalledWith({ t: 'handover-ok' });
    expect(G.heir).toBe(true);
    expect(hostResume).not.toHaveBeenCalled();
    HO.heirMoving();
    await vi.advanceTimersByTimeAsync(10);
    expect(guestStop).toHaveBeenCalled();
    const [h, keep] = hostResume.mock.calls[0] as [Handover, boolean];
    expect(keep).toBe(true);
    expect(h.st.host).toBe('p-mia');
    expect(h.keys['p-tom']).toBe('k-tom');
    expect(H.took).toEqual({ pid: 'p-mia', key: 'k-mia', name: 'Mia' });
  });

  it('nach einem Absturz baut nur der Nachfolger eine Lobby aus seiner letzten Ansicht', async () => {
    const st = table();
    act(st, 'h', { type: 'start' }, rngF(1));
    G.dirkey = 'cd'.repeat(12);
    Object.assign(App, { role: 'guest', me: 'p-tom', code: 'ABCDE', name: 'Tom', key: 'k-tom' });
    G.last = viewFor(st, 'p-tom');
    HO.hostLost();
    await vi.advanceTimersByTimeAsync(10);
    expect(hostResume).not.toHaveBeenCalled();

    Object.assign(App, { me: 'p-mia', name: 'Mia', key: 'k-mia' });
    G.last = viewFor(st, 'p-mia');
    HO.hostLost();
    await vi.advanceTimersByTimeAsync(10);
    const [h, keep] = hostResume.mock.calls[0] as [Handover, boolean];
    expect(keep).toBe(true);
    expect(h.st.phase).toBe('lobby');
    expect(h.st.host).toBe('p-mia');
    expect(h.keys).toEqual({});
    expect(h.dir).toBe('cd'.repeat(12));
    // Alle anderen Menschen sitzen offline, mit Frist zum Abräumen, auch der alte Gastgeber
    for (const id of ['h', 'p-tom']) expect(h.st.players.find((p) => p.id === id)).toMatchObject({ online: false });
    expect(h.st.players.every((p) => p.id === 'p-mia' || typeof p.offSince === 'number')).toBe(true);
  });
});
