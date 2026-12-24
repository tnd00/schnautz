/*
 * W27 Gastgeber-Wechsel im Netz (src/net/handover.ts): Stücke unter der PeerJS-Grenze, strenge Prüfung beim
 * Nachfolger, der volle Stand nur an ihn, Rückfall ohne Bestätigung und die Übernahme nach einem Absturz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { outSeat, setHost } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const hostCommit = vi.hoisted(() => vi.fn());
const hostClose = vi.hoisted(() => vi.fn());
const hostResume = vi.hoisted(() => vi.fn());
const guestStart = vi.hoisted(() => vi.fn());
const guestStop = vi.hoisted(() => vi.fn());
const sendToHost = vi.hoisted(() => vi.fn(() => true));
const tryHostLock = vi.hoisted(() => vi.fn(async () => true));
const releaseHostLock = vi.hoisted(() => vi.fn());
const hostNote = vi.hoisted(() => vi.fn());
const applyView = vi.hoisted(() => vi.fn());
/** Antwortet unter dem Code ein Gastgeber? (falscher PeerJS für probeHost) */
const rival = vi.hoisted(() => ({ live: false, probes: 0 }));

vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit, hostClose, hostResume }));
vi.mock('../../src/net/guest', async (orig) => ({ ...(await orig<object>()), guestStart, guestStop, sendToHost }));
vi.mock('../../src/net/tablock', async (orig) => ({ ...(await orig<object>()), tryHostLock, releaseHostLock }));
vi.mock('../../src/ui/effects', async (orig) => ({ ...(await orig<object>()), hostNote }));
vi.mock('../../src/ui/apply', () => ({ applyView }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
vi.mock('../../src/net/peerlib', () => ({
  loadPeer: () => new Promise(() => undefined),
  peerLib: () => ({
    Peer: class {
      on(ev: string, fn: () => void) {
        if (ev === 'open') {
          rival.probes++;
          setTimeout(fn, 10);
        }
      }
      connect() {
        return {
          on: (_: string, fn: (m: unknown) => void) => rival.live && setTimeout(() => fn({ t: 'nonce', n: 'x' }), 10),
        };
      }
      destroy() {}
    },
  }),
}));

import { App } from '../../src/ui/app';
import { setNet } from '../../src/ui/screens';
import { adoptStep, G, guestMsg, hostGone, hostLostMs, HOST_LOST_MS } from '../../src/net/guest';
import { adoptOk, H } from '../../src/net/host';
import { sanitizeView } from '../../src/net/sanitize-view';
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
  vi.stubGlobal('location', { search: '' });
  vi.useFakeTimers();
  [hostCommit, hostClose, hostResume, guestStart, guestStop, sendToHost, releaseHostLock, hostNote].forEach((f) =>
    f.mockClear(),
  );
  tryHostLock.mockResolvedValue(true);
  Object.assign(rival, { live: false, probes: 0 });
  Object.assign(G, { last: null, heir: null, parts: [], dirkey: '', stopped: false, conn: null, note: false });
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

  it('W100: Ein Wechsel, weil der Gastgeber nicht bereit war, kommt beim Nachfolger und bei jedem Gast durch', () => {
    const st = table();
    outSeat(st, 'h', 2, true);
    setHost(st, 'p-mia', 'slow');
    const h = HO.asHandover(sent({ st }), 'ABCDE', 'p-mia');
    expect(h?.st.log.slice(-2)).toMatchObject([
      { k: 'kick', to: 'p-tom', slow: true },
      { k: 'host', p: 'p-mia', from: 'h', why: 'slow' },
    ]);
    const v = JSON.parse(JSON.stringify(viewFor(h!.st, 'p-mia'))) as View;
    expect(sanitizeView(v)).toBe(true);
    expect(v.log.at(-1)).toMatchObject({ why: 'slow' });
  });

  it('übernimmt den Verzeichnis-Schlüssel nur in der richtigen Form', () => {
    const k = ['a1', 'b2', 'c3', 'd4'].map((x) => x.repeat(12));
    const got = (dir: unknown) => HO.asHandover(sent({ dir: dir as string[] }), 'ABCDE', 'p-mia')?.dir;
    expect(got([k[0], 'nope', 7, k[1]])).toEqual([k[0], k[1]]);
    expect(got(k)).toHaveLength(3);
    for (const dir of ['nope', ['nope'], {}, null]) expect(got(dir)).toBeUndefined();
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
    const h = received(tom);
    expect(h.st.host).toBe('p-tom');
    // Ein Eintrag: Lena ist gegangen, Tom übernimmt (Mia steht nicht als Gegangene drin)
    expect(h.st.log.filter((e) => e.k === 'host')).toMatchObject([{ p: 'p-tom', from: 'h', why: 'leave' }]);
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(mia.sent.at(-1)).toEqual({ t: 'closed' });
    expect(tom.sent.at(-1)).toEqual({ t: 'closed' });
  });

  it('W100: Nahm die Uhr dem Gastgeber den Platz, geht der Tisch an den ersten Bereiten, mit Grund', () => {
    const st = table();
    Object.assign(st.rules, { open: true, stake: 400 });
    st.players.find((p) => p.id === 'p-tom')!.ready = true;
    asHost(st);
    HO.hostLeave('slow');
    expect(mia.sent).toEqual([]);
    const h = received(tom);
    expect(h.st).toMatchObject({ host: 'p-tom', phase: 'lobby' });
    expect(h.st.players.map((p) => [p.id, p.ready])).toEqual([
      ['p-mia', false],
      ['p-tom', true],
    ]);
    expect(h.st.log.find((e) => e.k === 'host')).toMatchObject({ p: 'p-tom', from: 'h', why: 'slow' });
    expect(HO.asHandover(JSON.stringify(h), 'ABCDE', 'p-tom')?.st.host).toBe('p-tom');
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

  it('2.30: Kam sein Einsatz nicht an, spielt die KI dort, ohne dass er als gegangen gilt, und niemand prüft noch einmal', () => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    const acc = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    Object.assign(st.players[0], { acc, sl: 'f'.repeat(32) });
    st.paid = 1;
    asHost(st);
    const gone = vi.fn();
    HO.hostUnpaid(gone);
    const x = HO.asHandover(JSON.stringify(received(mia)), 'ABCDE', 'p-mia')!.st;
    const p = x.players.find((q) => q.id === 'h')!;
    expect(p).toMatchObject({ bot: true, acc });
    expect([p.left, p.gone, p.sl]).toEqual([undefined, undefined, undefined]);
    expect(x.paid).toBe(1);
    expect(x.log.filter((e) => e.k === 'host' || e.k === 'tobot')).toMatchObject([
      { k: 'host', p: 'p-mia', why: 'unpaid' },
      { k: 'tobot', p: 'h', pay: true },
    ]);
    // Er sitzt noch am Tisch, bis Mia bestätigt
    expect(gone).not.toHaveBeenCalled();
    mia.emit('data', { t: 'handover-ok' });
    expect(gone).toHaveBeenCalledOnce();
    expect(tom.sent).toEqual([{ t: 'moving', to: 'p-mia' }]);
    expect(guestStart).not.toHaveBeenCalled();
  });

  it('2.30: Nimmt niemand den Tisch ohne seinen Einsatz an, bleibt er Gastgeber und für alle geht es weiter', () => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    st.paid = 1;
    asHost(st);
    const was = structuredClone(st);
    const gone = vi.fn();
    for (const c of [mia, tom]) H.info.set(c as never, { seen: 0, chat: 0, replaced: false });
    HO.hostUnpaid(gone);
    expect(H.st).toBeNull();
    vi.advanceTimersByTime(HO.ACK_MS * 2 - 1);
    // Beide wurden gefragt, noch wartet er auf Tom
    expect([mia, tom].map((c) => c.parts().length > 0)).toEqual([true, true]);
    expect(H.st).toBeNull();
    vi.advanceTimersByTime(1);
    expect(H.st).toBe(st);
    expect(st).toEqual(was);
    expect(H).toMatchObject({ live: true, leaving: false, peer });
    expect([mia, tom].map((c) => H.info.get(c as never)!.seen)).toEqual([Date.now(), Date.now()]);
    expect(hostCommit).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect([...mia.sent, ...tom.sent].filter((m) => m.t !== 'handover')).toEqual([]);
    expect(peer.destroy).not.toHaveBeenCalled();
    expect(gone).not.toHaveBeenCalled();
  });

  it.each([
    ['von Hand', () => (act(H.st!, 'h', { type: 'host', id: 'p-mia' }), HO.handOff())],
    ['ohne Einsatz', () => HO.hostUnpaid(() => undefined)],
  ])('2.30: Fiel derweil der Vermittlungsserver aus, meldet sich der Gastgeber danach neu an (%s)', (_, give) => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    asHost(st);
    const reconnect = vi.fn(() => void Object.assign(peer, { disconnected: false, open: true }));
    give();
    Object.assign(peer, { open: false, disconnected: true, reconnect });
    vi.advanceTimersByTime(HO.ACK_MS * 2);
    expect(H.peer).toBe(peer);
    vi.advanceTimersByTime(10_000);
    expect(reconnect).toHaveBeenCalledOnce();
    expect(vi.mocked(setNet).mock.calls.slice(-2)).toEqual([['reconnecting'], ['online']]);
  });

  it('2.30: Geht er währenddessen selbst, ist der Tisch zu wie beim Verlassen', () => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    asHost(st);
    const gone = vi.fn();
    HO.hostUnpaid(gone);
    App.role = null;
    vi.advanceTimersByTime(HO.ACK_MS * 2);
    expect([mia, tom].map((c) => c.sent.at(-1))).toEqual([{ t: 'closed' }, { t: 'closed' }]);
    expect(H.st).toBeNull();
    expect(gone).not.toHaveBeenCalled();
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
    // Kein Eintrag „Tom übernimmt“ oder „Lena übernimmt“, nur der Hinweis beim alten Gastgeber
    expect(st.log.some((e) => e.k === 'host')).toBe(false);
    expect(hostNote).toHaveBeenCalledWith('Die Übergabe an Tom hat nicht geklappt, du bleibst Gastgeber.');
  });
});

describe('2.30 Schlüssel fürs Verzeichnis', () => {
  const [K1, K2] = ['a1', 'b2'].map((x) => x.repeat(12));
  const FRESH = expect.stringMatching(/^[0-9a-f]{24}$/) as string;
  const chain = (): unknown => JSON.parse(localStorage.getItem('schnautz:dirkey:ABCDE') ?? 'null');
  const keep = (x: unknown): void => localStorage.setItem('schnautz:dirkey:ABCDE', JSON.stringify(x));
  /** Schlüssel der Gäste, sie gehören dem, der sie ausgegeben hat, und gehen nie mit */
  const HEIR = 'd4'.repeat(12);
  const heirs = (): string | null => localStorage.getItem('schnautz:dirheirs');
  const keepHeirs = (): void =>
    localStorage.setItem(
      'schnautz:dirheirs',
      JSON.stringify({ code: 'ABCDE', seats: { 'p-tom': { k: HEIR, of: 'k-tom', ok: true } } }),
    );
  it('Die späte Bestätigung einer Übergabe lässt die Gastschlüssel eines neuen Tisches in Ruhe', async () => {
    const { dropKeys } = await import('../../src/net/dirkeys');
    keepHeirs();
    dropKeys('ZZZZZ');
    expect(heirs()).toContain(HEIR);
    dropKeys('ABCDE');
    expect(heirs()).toBeNull();
  });

  /** Dieser Tab ist Mia und bekommt den Stand, den Lena ihr geschickt hat */
  async function miaTakes(): Promise<void> {
    localStorage.removeItem('schnautz:dirkey:ABCDE');
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    for (const m of mia.parts()) await HO.heirPart(m);
    HO.heirMoving();
    await vi.advanceTimersByTimeAsync(10);
  }

  it('geordnet: Die ganze Kette reist mit, der Neue hängt einen eigenen an, der Alte behält keinen', async () => {
    const st = table();
    asHost(st);
    // Die Antwort auf den letzten Wechsel steht noch aus
    keep([K1, K2]);
    keepHeirs();
    act(st, 'h', { type: 'host', id: 'p-mia' });
    HO.handOff();
    expect(received(mia).dir).toEqual([K1, K2]);
    expect(JSON.stringify(received(mia))).not.toContain(HEIR);
    expect(chain()).toEqual([K1, K2]);
    mia.emit('data', { t: 'handover-ok' });
    expect([chain(), heirs()]).toEqual([null, null]);
    // Mia hatte diesen Tisch schon einmal, die Schlüssel von damals gelten nicht mehr
    keepHeirs();
    await miaTakes();
    expect(hostResume).toHaveBeenCalled();
    expect(chain()).toEqual([K1, K2, FRESH]);
    expect(heirs()).toBeNull();
  });

  it('gescheitert: Der Schlüssel kann draußen sein, der alte Gastgeber nimmt einen neuen', () => {
    const st = table();
    asHost(st);
    // So stand er bis 2.29 im Speicher
    keep(K1);
    keepHeirs();
    act(st, 'h', { type: 'host', id: 'p-tom' });
    HO.handOff();
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(chain()).toEqual([K1, FRESH]);
    expect(heirs()).toContain(HEIR);
  });

  it('nach einem Absturz gilt der eigene Gastschlüssel, sofort abgelöst von einem frischen', async () => {
    keep([K1]);
    G.dirkey = K2;
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    G.last = viewFor(table(), 'p-mia');
    await HO.hostLost(3000, true, 3000);
    await vi.advanceTimersByTimeAsync(10);
    expect(chain()).toEqual([K2, FRESH]);
  });

  it('ohne Schlüssel und als Gast hinter einem Nachfolger bleibt kein alter liegen', async () => {
    keep([K1]);
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    G.last = viewFor(table(), 'p-mia');
    await HO.hostLost(3000, true, 3000);
    await vi.advanceTimersByTimeAsync(10);
    expect(hostResume).toHaveBeenCalled();
    expect(chain()).toBeNull();
    asHost(table());
    keep([K1]);
    keepHeirs();
    HO.hostToGuest();
    expect([chain(), heirs()]).toEqual([null, null]);
  });

  it('die Kette wird nie länger als drei und verliert den gültigen nicht', async () => {
    const { chainOf, renewKey } = await import('../../src/net/dirkeys');
    keep([K1, K2]);
    renewKey('ABCDE');
    const third = chainOf('ABCDE')[2];
    renewKey('ABCDE');
    expect(chain()).toEqual([K1, K2, FRESH]);
    expect(chainOf('ABCDE')[2]).not.toBe(third);
  });

  it('die Schlüssel der Gäste gelten nur am eigenen Tisch', async () => {
    const { heirsOf } = await import('../../src/net/dirkeys');
    keepHeirs();
    expect(Object.keys(heirsOf('ABCDE'))).toEqual(['p-tom']);
    expect(heirsOf('XXXXX')).toEqual({});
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
  it('setzt Stücke in beliebiger Reihenfolge zusammen (Chrome löst getrennte import() nicht in Reihenfolge auf)', async () => {
    const st = table();
    asHost(st);
    act(st, 'h', { type: 'host', id: 'p-mia' });
    HO.handOff();
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    const parts = mia.parts();
    for (const m of [...parts].reverse()) await HO.heirPart(m);
    expect(sendToHost).toHaveBeenCalledWith({ t: 'handover-ok' });
    expect(G.heir?.st.host).toBe('p-mia');
  });

  it('bestätigt den vollständigen Stand und übernimmt bei „moving“', async () => {
    const st = table();
    asHost(st);
    act(st, 'h', { type: 'host', id: 'p-mia' });
    HO.handOff();
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
    for (const m of mia.parts()) await HO.heirPart(m);
    expect(sendToHost).toHaveBeenCalledWith({ t: 'handover-ok' });
    expect(G.heir?.st.host).toBe('p-mia');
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
    await HO.hostLost(3000, true, 3000);
    await vi.advanceTimersByTimeAsync(10);
    expect(hostResume).not.toHaveBeenCalled();

    Object.assign(App, { me: 'p-mia', name: 'Mia', key: 'k-mia' });
    G.last = viewFor(st, 'p-mia');
    await HO.hostLost(3000, true, 3000);
    await vi.advanceTimersByTimeAsync(10);
    const [h, keep] = hostResume.mock.calls[0] as [Handover, boolean];
    expect(keep).toBe(true);
    expect(h.st.phase).toBe('lobby');
    expect(h.st.host).toBe('p-mia');
    expect(h.keys).toEqual({});
    expect(h.dir).toEqual(['cd'.repeat(12)]);
    // Alle anderen Menschen sitzen offline, mit Frist zum Abräumen, auch der alte Gastgeber
    for (const id of ['h', 'p-tom']) expect(h.st.players.find((p) => p.id === id)).toMatchObject({ online: false });
    expect(h.st.players.every((p) => p.id === 'p-mia' || typeof p.offSince === 'number')).toBe(true);
  });
});

/** Mia hat den Stand bekommen und bestätigt (wie oben), danach passiert `then` */
async function miaGotIt(): Promise<State> {
  const st = table();
  asHost(st);
  act(st, 'h', { type: 'host', id: 'p-mia' });
  HO.handOff();
  Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE', name: 'Mia', key: 'k-mia' });
  for (const m of mia.parts()) await HO.heirPart(m);
  return st;
}

describe('Nachfolger räumt auf', () => {
  it('hält ein anderer Tab einen Tisch, bestätigt er nicht und behält nichts', async () => {
    tryHostLock.mockResolvedValue(false);
    await miaGotIt();
    expect(sendToHost).not.toHaveBeenCalled();
    expect(G.heir).toBeNull();
    expect(G.parts).toEqual([]);
    // Der alte Gastgeber wartet ACK_MS und bleibt dann Gastgeber, der Stand ist nicht verloren
    Object.assign(App, { role: 'host', me: 'h', name: 'Lena' });
    vi.advanceTimersByTime(HO.ACK_MS);
    expect(H.st?.host).toBe('h');
  });

  it('nennt `moving` einen anderen, sind Stand und Sperre weg', async () => {
    await miaGotIt();
    expect(G.heir).not.toBeNull();
    guestMsg({ t: 'moving', to: 'p-tom' });
    expect(G.heir).toBeNull();
    expect(releaseHostLock).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(hostResume).not.toHaveBeenCalled();
  });

  it('bereinigt die Regeln einer Ansicht vom Gastgeber (W42, kein HTML aus turnSecs)', () => {
    const st = table();
    const v = viewFor(st, 'p-mia');
    (v.rules as unknown as Record<string, unknown>).turnSecs = '<img src=x onerror=alert(1)>';
    (v.rules as unknown as Record<string, unknown>).lives = '<b>9</b>';
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE' });
    guestMsg({ t: 'state', s: v });
    expect(typeof G.last?.rules.turnSecs).toBe('number');
    expect(typeof G.last?.rules.lives).toBe('number');
  });

  it('bereinigt die Ausrüstung einer Ansicht vom Gastgeber (W38, menuOf bekommt nur gültige Stellen)', () => {
    const st = table();
    const v = viewFor(st, 'p-mia');
    const mia = v.players.find((p) => p.id === 'p-mia')!;
    mia.cosm = { emote: 7, wurf: '0!z1', design: '<b>', vis: 'ja' } as never;
    v.players[0].cosm = 'kaputt' as never;
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE' });
    guestMsg({ t: 'state', s: v });
    expect(G.last?.players.find((p) => p.id === 'p-mia')?.cosm).toEqual({ wurf: '01' });
    expect(G.last?.players[0].cosm).toBeUndefined();
  });

  it('rechnet die Zuguhr beim Empfang in Uhrzeit um, ein späteres Zeichnen stellt sie nicht zurück', () => {
    const v = viewFor(table(), 'p-mia');
    // Eine Uhrzeit vom Gastgeber gilt nicht, seine Uhr geht vielleicht anders
    v.clock = { ids: ['p-mia'], left: 20_000, total: 20_000, at: 5 };
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE' });
    const t0 = Date.now();
    guestMsg({ t: 'state', s: v });
    vi.advanceTimersByTime(12_000);
    expect(G.last?.clock?.at).toBe(t0 + 20_000);
  });

  it('scheitert die Übergabe, verwirft die nächste Ansicht den Stand', async () => {
    const st = await miaGotIt();
    st.host = 'h';
    guestMsg({ t: 'state', s: viewFor(st, 'p-mia') });
    expect(G.heir).toBeNull();
    expect(releaseHostLock).toHaveBeenCalled();
    expect(applyView).toHaveBeenCalled();
  });

  it('halbe Stücke verschwinden mit der Suche', async () => {
    Object.assign(App, { role: 'guest', me: 'p-mia', code: 'ABCDE' });
    await HO.heirPart({ t: 'handover', i: 0, n: 3, part: 'geheim' });
    expect(G.parts).toEqual(['geheim']);
    guestMsg({ t: 'moving', to: 'p-tom' });
    expect(G.parts).toEqual([]);
  });
});

describe('Rückfall nach einem Absturz', () => {
  const ms = 3000;
  function crashed(me: string): State {
    const st = table();
    act(st, 'h', { type: 'start' }, rngF(1));
    const p = st.players.find((x) => x.id === me)!;
    Object.assign(App, { role: 'guest', me, code: 'ABCDE', name: p.name, key: 'k-' + me });
    G.last = viewFor(st, me);
    return st;
  }

  it('Rang nach Ankunft, ohne den alten Gastgeber, KIs und Offline', () => {
    const st = table();
    addPlayer(st, 'p-ki', 'KI');
    st.players.find((p) => p.id === 'p-ki')!.bot = true;
    const v = viewFor(st, 'p-tom');
    expect(HO.heirRank(v, 'p-mia')).toBe(0);
    expect(HO.heirRank(v, 'p-tom')).toBe(1);
    expect(HO.heirRank(v, 'h')).toBe(-1);
    expect(HO.heirRank(v, 'p-ki')).toBe(-1);
    // W100: Um Coins kommt zuerst, wer schon bereit ist, wie bei successorOf (dort liegt der Verzeichnis-Schlüssel)
    const s = structuredClone({ ...v, phase: 'over' as const, rules: { ...v.rules, stake: 100 } });
    s.players.find((p) => p.id === 'p-tom')!.ready = true;
    expect(HO.heirRank(s, 'p-tom')).toBe(0);
    expect(HO.heirRank(s, 'p-mia')).toBe(1);
  });

  it('der Zweite übernimmt erst 30 s später und nur, wenn niemand unter dem Code antwortet', async () => {
    crashed('p-tom');
    await HO.hostLost(ms, true, ms);
    await HO.hostLost(ms + HO.HEIR_STEP_MS - 1, true, ms);
    expect(rival.probes).toBe(0);
    rival.live = true;
    void HO.hostLost(ms + HO.HEIR_STEP_MS, true, ms);
    await vi.advanceTimersByTimeAsync(100);
    expect(rival.probes).toBe(1);
    expect(hostResume).not.toHaveBeenCalled();
    rival.live = false;
    void HO.hostLost(ms + HO.HEIR_STEP_MS + 4000, true, ms);
    await vi.advanceTimersByTimeAsync(7000);
    const [h] = hostResume.mock.calls[0] as [Handover];
    expect(h.st.host).toBe('p-tom');
    expect(h.st.phase).toBe('lobby');
    expect(h.st.log.at(-1)).toMatchObject({ k: 'host', p: 'p-tom', from: 'h', why: 'lost' });
  });

  it('der Dritte nach weiteren 30 s, ohne Antwort vom Server zählt die doppelte Frist', async () => {
    const st = table();
    addPlayer(st, 'p-ida', 'Ida');
    st.players.forEach((p) => (p.online = true));
    Object.assign(App, { role: 'guest', me: 'p-ida', code: 'ABCDE', name: 'Ida', key: 'k-ida' });
    G.last = viewFor(st, 'p-ida');
    void HO.hostLost(2 * ms + HO.HEIR_STEP_MS, false, ms);
    await vi.advanceTimersByTimeAsync(7000);
    expect(rival.probes).toBe(0);
    void HO.hostLost(2 * ms + 2 * HO.HEIR_STEP_MS, false, ms);
    await vi.advanceTimersByTimeAsync(7000);
    expect(rival.probes).toBe(1);
    expect((hostResume.mock.calls[0] as [Handover])[0].st.host).toBe('p-ida');
  });

  it('der Nachfolger selbst wartet nicht und fragt nicht', async () => {
    crashed('p-mia');
    await HO.hostLost(ms, true, ms);
    await vi.advanceTimersByTimeAsync(10);
    expect(rival.probes).toBe(0);
    expect(hostResume).toHaveBeenCalled();
  });
});

describe('Schlüssel nach einem Absturz', () => {
  it('der neue Gastgeber nimmt den ersten Schlüssel nur bei passendem Platz und Namen, nie für den eigenen', () => {
    const st = table();
    expect(adoptOk(st, 'p-tom', 'Tom', 'p-mia')).toBe(true);
    expect(adoptOk(st, 'p-tom', 'Mia', 'p-mia')).toBe(false);
    expect(adoptOk(st, 'p-weg', 'Tom', 'p-mia')).toBe(false);
    expect(adoptOk(st, 'p-mia', 'Mia', 'p-mia')).toBe(false);
  });

  it('abgelehnter Nachweis: erst derselbe Platz mit frischem Schlüssel, dann ein frischer Platz', () => {
    expect(adoptStep(true, false)).toBe('adopt');
    expect(adoptStep(false, true)).toBe('fresh');
    expect(adoptStep(false, false)).toBeNull();
  });

  it('der Gast bleibt am Platz, behält die Ansicht und schickt nie den alten Schlüssel', () => {
    const v = viewFor(table(), 'p-tom');
    Object.assign(App, { role: 'guest', me: 'p-tom', code: 'ABCDE', name: 'Tom', key: 'k-alt', view: v });
    const dirkey = 'ab'.repeat(12);
    Object.assign(G, { proofSent: true, adopt: false, dirkey });
    // Ruft intern das echte guestStart
    guestMsg({ t: 'reject', e: 'seat.taken' });
    // Fällt der neue Gastgeber aus, bevor der Server ihn kennt, gilt dort noch dieser Schlüssel
    expect(G.dirkey).toBe(dirkey);
    expect(App).toMatchObject({ me: 'p-tom', name: 'Tom', view: v });
    expect(App.key).toMatch(/^k-/);
    expect(App.key).not.toBe('k-alt');
    expect(G).toMatchObject({ adopt: true, note: true, resume: true });
    // Suche anhalten, sonst laufen Herzschlag und Fristen in die nächsten Tests
    G.stopped = true;
    clearInterval(G.hb!);
    G.hb = null;
    clearTimeout(G.giveTo!);
  });
});
