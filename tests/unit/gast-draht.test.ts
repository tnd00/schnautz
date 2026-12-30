/*
 * Leitung des Gasts (src/net/guest.ts) mit nachgebautem PeerJS (draht-hilfe.ts): Er findet immer an den Tisch zurück,
 * fliegt nie wegen eines Aussetzers hinaus und übernimmt den Tisch nur, wenn wirklich der Gastgeber fehlt und nicht das
 * eigene Netz. Die Fristen der Suche selbst prüft guest.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, peers, speicher, uhren, wait, type Leitung, type Msg, type PeerNachbau } from './draht-hilfe';

const heir = vi.hoisted(() => ({ hostLost: vi.fn(async () => undefined), heirTake: vi.fn(), heirMoving: vi.fn() }));
vi.mock('../../src/net/handover', () => heir);
vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/apply', async () => {
  const { App } = await import('../../src/ui/app');
  return { applyView: vi.fn((v: never) => void (App.view = v)) };
});
vi.mock('../../src/ui/screens', async () => {
  const { App } = await import('../../src/ui/app');
  return { setNet: vi.fn((s: never) => void (App.net = s)), setWait: vi.fn(), showScreen: vi.fn() };
});
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/dom', async (o) => ({ ...(await o<object>()), $: () => ({ value: '', hidden: true }) }));
vi.mock('../../src/ui/feedback', () => ({ showReject: vi.fn(), toast: vi.fn(), annLeft: () => 0 }));

import { APP_VERSION } from '../../src/content/version';
import { act } from '../../src/game/actions';
import { lobbyFromView } from '../../src/game/flow';
import '../../src/game/show';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { G, guestLeave, guestStart, guestStop, guestWake, HOST_LOST_MS, RESUME_GIVEUP_MS } from '../../src/net/guest';
import { App, watch } from '../../src/ui/app';
import { showReject, toast } from '../../src/ui/feedback';
import { showScreen } from '../../src/ui/screens';
import { endInvite, showStartError } from '../../src/ui/start';

const BEN = 'p-00000000000b';
const CODE = 'ABCDE';
let kept: Map<string, string>;
let st: State;
const peer = (): PeerNachbau => peers.at(-1)!;
/** Alle Verbindungsversuche zum Tisch, über neue Peers hinweg */
const wege = (): Leitung[] => peers.flatMap((p) => p.wege);
const weg = (): Leitung => wege().at(-1)!;
const platz = () =>
  JSON.parse(kept.get('schnautz:guest') ?? 'null') as { code: string; pid: string; key: string } | null;
const ansicht = (): Msg => ({ t: 'state', s: JSON.parse(JSON.stringify(viewFor(st, BEN))) as Msg });

/** Die Leitung steht, der Gastgeber nennt den Einmalwert, das hello geht hinaus */
async function verbunden(l = weg()): Promise<Msg> {
  l.auf();
  l.hoert({ t: 'nonce', n: 'n-000000000001' });
  await flush();
  // Der Nachweis rechnet mit crypto.subtle, das braucht echte Zeit
  await vi.waitFor(() => expect(l.von('hello')).toHaveLength(1), 5000);
  return l.von('hello')[0];
}
async function amTisch(l = weg()): Promise<Leitung> {
  await verbunden(l);
  l.hoert({ t: 'welcome', pid: BEN, v: APP_VERSION });
  l.hoert(ansicht());
  await flush();
  expect([App.net, !!App.view]).toEqual(['online', true]);
  return l;
}
async function beitritt(resume = false): Promise<void> {
  guestStart(CODE, 'Ben', BEN, 'k-ben', resume);
  await flush();
  peer().auf();
  await flush();
  expect(wege()).toHaveLength(1);
}
/** Der Gastgeber antwortet `ms` lang auf jeden Ping */
async function pongs(l: Leitung, ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 4000) {
    await wait(4000);
    l.hoert({ t: 'pong' });
  }
}

beforeEach(() => {
  uhren();
  peers.length = 0;
  kept = speicher();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  for (const f of [heir.hostLost, heir.heirTake, showStartError, endInvite, showReject, toast])
    vi.mocked(f).mockClear();
  st = newState('h-00000000000a', 'Lena');
  addPlayer(st, BEN, 'Ben');
  st.players.forEach((p) => (p.online = true));
  Object.assign(App, { view: null, seenN: 0, busy: false, coins: false });
});
afterEach(() => {
  guestStop();
  if (G.hb) clearInterval(G.hb);
  G.hb = null;
  App.role = null;
  App.view = null;
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Mit einer neuen Verbindung gilt die Uhr des vorigen Gastgebers nicht mehr', async () => {
  await beitritt();
  const l = await amTisch();
  await wait(4000);
  l.hoert({ t: 'pong', at: Date.now() + 7000 });
  expect(G.pings).toHaveLength(1);
  l.close();
  await wait(5000);
  expect(wege()).toHaveLength(2);
  expect(G.pings).toEqual([]);
});

it('Frage 87: Geht der Tisch unter einem Gast zu, meldet er der App kein `left`, er ging ja nicht selbst', async () => {
  // Sonst bekäme, wer den Tisch danach übernimmt, sofort alle Coins
  const left = vi.fn();
  watch.left = left;
  expect(act(st, st.host, { type: 'start' })).toBeNull();
  Object.assign(st.rules, { open: true, stake: 100 });
  await beitritt();
  const l = await amTisch();
  expect([App.view?.phase !== 'lobby', App.view?.rules.stake]).toEqual([true, 100]);
  l.hoert({ t: 'closed' });
  await flush();
  expect(App.role).toBeNull();
  expect(left).not.toHaveBeenCalled();
  delete watch.left;
});

describe('Der Gastgeber schweigt', () => {
  it('der Abend samt Show überlebt einen Neustart mitten in der Partie, am fremden Tisch gilt er nicht', async () => {
    st.phase = 'lobby';
    st.evening!.show = { of: 3, at: 'halt', done: [], next: st.game, dreh: 1 };
    await beitritt();
    await amTisch();
    // Mitten in der Partie steht der Abend in keiner Ansicht, die neue Seite kennt ihn nur noch vom Gerät
    expect(act(st, st.host, { type: 'start' })).toBeNull();
    guestStop();
    G.evening = null;
    peers.length = 0;
    await beitritt(true);
    await amTisch();
    expect(G.last).toMatchObject({ phase: st.phase });
    expect(G.last!.evening).toBeUndefined();
    const v = { ...G.last!, evening: G.evening! };
    expect(lobbyFromView(v, BEN).evening).toMatchObject({ show: { at: 'halt', next: st.game } });
    guestStop();
    guestStart('FREMD', 'Ben', BEN, 'k-ben');
    expect(G.evening).toBeNull();
  });

  it('solange er antwortet, bleibt die Leitung, danach sucht der Gast mit Platz und Ansicht weiter', async () => {
    await beitritt();
    const l = await amTisch();
    await pongs(l, 60_000);
    expect([l.open, App.net, wege().length]).toEqual([true, 'online', 1]);
    await wait(12_000);
    expect(l.open).toBe(true);
    await wait(9000);
    expect([l.open, App.net]).toEqual([false, 'reconnecting']);
    // Abgerissen ist nicht gegangen: Ein „bye“ gäbe den Platz an die KI
    expect(l.von('bye')).toEqual([]);
    await wait(4000);
    expect(wege()).toHaveLength(2);
    expect([App.role, App.me, !!App.view]).toEqual(['guest', BEN, true]);
    const hello = await verbunden();
    // Der bekannte Schlüssel geht nie im Klartext hinaus
    expect(hello).toMatchObject({ pid: BEN, key: '', kh: expect.stringMatching(/^[0-9a-f]{64}$/) as string });
  });

  it('einmal am Tisch, gibt er nie auf, und es läuft immer nur ein Versuch', async () => {
    await beitritt();
    (await amTisch()).close();
    let mit = 0;
    for (let i = 0; i < 400; i++) {
      const vorher = wege().length;
      await wait(5000, 2500);
      const neu = wege().length - vorher;
      expect(neu).toBeLessThanOrEqual(2);
      mit += neu;
      if (weg().open === false) peer().fehler('peer-unavailable');
    }
    expect(mit).toBeGreaterThan(300);
    expect(App.role).toBe('guest');
    expect(showStartError).not.toHaveBeenCalled();
    // Und wenn der Tisch nach einer halben Stunde wieder da ist, geht es dort weiter
    await wait(3000);
    await amTisch();
    expect(platz()).toMatchObject({ code: CODE, pid: BEN, key: 'k-ben' });
  });

  it('ein Versuch, der hängt, hält den nächsten nur kurz auf, und kommt er doch noch zustande, zählt er nicht', async () => {
    await beitritt();
    (await amTisch()).close();
    await wait(3000);
    const alt = weg();
    await wait(6000);
    await wait(3000);
    const neu = weg();
    expect(neu).not.toBe(alt);
    // Sonst baute der Browser sie im Hintergrund weiter auf
    expect(alt.zu).toBe(true);
    alt.auf();
    alt.hoert({ t: 'nonce', n: 'n-000000000009' });
    alt.hoert({ t: 'closed' });
    await flush();
    expect(alt.von('hello')).toEqual([]);
    expect(App.role).toBe('guest');
    expect(G.conn).toBe(neu);
    // Die Frist des neuen Versuchs läuft weiter: Hängt auch er, kommt der nächste
    await wait(15_000);
    expect(weg()).not.toBe(neu);
    await amTisch();
  });

  it('ging der nächste Versuch verloren, stößt ihn das Lebenszeichen wieder an', async () => {
    await beitritt();
    (await amTisch()).close();
    clearTimeout(G.reTimer!);
    G.reTimer = null;
    await wait(10_000);
    expect(wege().length).toBeGreaterThan(1);
  });

  it('der Vermittlungsserver ist weg: Ist er wieder da, geht die Suche von selbst weiter', async () => {
    await beitritt();
    const l = await amTisch();
    peer().weg();
    await pongs(l, 20_000);
    // Die Leitung zum Gastgeber braucht ihn nicht
    expect([l.open, App.net]).toEqual([true, 'online']);
    expect(peer().reconnects).toBeGreaterThan(2);
    l.close();
    await wait(20_000);
    expect(wege()).toHaveLength(1);
    peer().auf();
    await flush();
    expect(wege()).toHaveLength(2);
  });

  it('kommt der Tab wieder nach vorn, wartet er nicht länger, zwei Versuche werden es nie', async () => {
    await beitritt();
    (await amTisch()).close();
    await wait(1000);
    for (let i = 0; i < 5; i++) guestWake();
    await wait(2500, 500);
    expect(wege()).toHaveLength(2);
    // Steht die Leitung, ist Aufwachen kein Grund für eine neue
    await amTisch();
    guestWake();
    await pongs(weg(), 8000);
    expect(wege()).toHaveLength(2);
  });
});

describe('Den Tisch übernehmen', () => {
  const fehlt = async (ms: number) => {
    for (let t = 0; t < ms; t += 4000) {
      await wait(4000);
      peer().fehler('peer-unavailable');
      await flush();
    }
  };

  it('erst eine Minute, nachdem der Gastgeber zuletzt da war', async () => {
    await beitritt();
    (await amTisch()).close();
    await fehlt(HOST_LOST_MS - 8000);
    expect(heir.hostLost).not.toHaveBeenCalled();
    await fehlt(12_000);
    expect(heir.hostLost).toHaveBeenCalled();
  });

  it('nie, wenn das eigene Netz weg ist, sonst machte jeder Gast mit Funkloch einen zweiten Tisch auf', async () => {
    await beitritt();
    (await amTisch()).close();
    peer().weg();
    await wait(600_000, 4000);
    expect(heir.hostLost).not.toHaveBeenCalled();
    expect(App.role).toBe('guest');
  });

  it('nie, solange die Leitung steht, und nie, wer noch gar nicht am Tisch war', async () => {
    await beitritt(true);
    await fehlt(HOST_LOST_MS * 2);
    expect(heir.hostLost).not.toHaveBeenCalled();
    peer().auf();
    await wait(4000);
    await pongs(await amTisch(), 200_000);
    expect(heir.hostLost).not.toHaveBeenCalled();
  });
});

describe('Zurück nach dem Neuladen', () => {
  it('sucht zweieinhalb Minuten, danach bleibt der Platz zum Fortsetzen gespeichert', async () => {
    kept.set('schnautz:guest', JSON.stringify({ code: CODE, pid: BEN, key: 'k-ben', name: 'Ben', ts: Date.now() }));
    await beitritt(true);
    for (let t = 0; t < RESUME_GIVEUP_MS - 10_000; t += 5000) {
      peer().fehler('peer-unavailable');
      await wait(5000);
      expect(App.role).toBe('guest');
    }
    peer().fehler('peer-unavailable');
    await wait(12_000);
    expect(App.role).toBeNull();
    expect(showStartError).toHaveBeenCalledTimes(1);
    expect(platz()).toMatchObject({ code: CODE, pid: BEN, key: 'k-ben' });
    const an = wege().length;
    await wait(20_000);
    expect(wege()).toHaveLength(an);
  });

  it('muss der Gastgeber erst neu laden, wartet der Gast und kommt danach von selbst an den Tisch', async () => {
    await beitritt(true);
    await verbunden();
    weg().hoert({ t: 'reject', e: 'net.hostOld', msg: '' });
    await wait(3000);
    for (let i = 0; i < 4; i++) {
      peer().fehler('peer-unavailable');
      await wait(5000);
    }
    expect([App.role, vi.mocked(showStartError).mock.calls]).toEqual(['guest', []]);
    await amTisch();
    expect(platz()?.pid).toBe(BEN);
  });
});

describe('Der Tisch ist weg, die App erfährt den Grund (W120)', () => {
  // Einen aufgelösten Tisch darf die App nicht als „Zurück an den Tisch“ anbieten, den verlegten Platz schon
  it.each([
    ['closed', 'net.closed', false],
    ['replaced', 'net.replaced', true],
  ])('%s meldet %s, gespeichert bleibt der Tisch: %s', async (t, code, bleibt) => {
    await beitritt();
    const l = await amTisch();
    expect(platz()?.code).toBe(CODE);
    l.hoert({ t });
    expect(App.role).toBeNull();
    expect(platz()?.code === CODE).toBe(bleibt);
    expect(vi.mocked(showStartError).mock.calls).toEqual([[expect.any(String), code]]);
  });
});

describe('Frischer Beitritt an einen Gastgeber mit älterer Version (W115)', () => {
  /** Tipp, erste Absage nach `ms`, danach findet der Gast den Tisch nicht, bis `bis` Sekunden nach dem Tipp */
  async function alt(bis: number): Promise<void> {
    const tipp = Date.now();
    await beitritt();
    await verbunden();
    await wait(2000);
    weg().hoert({ t: 'reject', e: 'net.hostOld', msg: '' });
    while (Date.now() < tipp + bis * 1000) {
      peer().fehler('peer-unavailable');
      await wait(1000);
    }
  }

  it('die App erfährt den Grund nach 70 s, denn nach 80 s gibt sie selbst auf', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    await alt(68);
    expect([App.role, vi.mocked(showStartError).mock.calls]).toEqual(['guest', []]);
    await wait(5000);
    expect(App.role).toBeNull();
    expect(vi.mocked(showStartError).mock.calls).toEqual([[expect.any(String), 'net.hostOld']]);
  });

  it('lädt der Gastgeber in der Zeit nach, kommt der Gast auch in der App von selbst hinein', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    // W116: Der Merker steht schon, wenn der neue Stand an die App geht (showScreen und setNet melden ihn)
    const merker: boolean[] = [];
    vi.mocked(showScreen).mockImplementation((s) => void (s === 'wait' && merker.push(!!G.oldAt)));
    await alt(60);
    expect(merker.at(-1)).toBe(true);
    // Der nächste Versuch trifft den neu geladenen Gastgeber
    await wait(5000);
    await amTisch();
    expect(G.oldAt).toBe(0);
    await pongs(weg(), 60_000);
    expect([App.net, vi.mocked(showStartError).mock.calls]).toEqual(['online', []]);
  });

  it('saß er schon am Tisch und kommt später wieder ein älterer Gastgeber, gilt die lange Frist', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    await alt(20);
    await wait(5000);
    (await amTisch()).close();
    await wait(5000);
    await verbunden();
    weg().hoert({ t: 'reject', e: 'net.hostOld', msg: '' });
    for (let i = 0; i < 100; i++) {
      await wait(1000);
      peer().fehler('peer-unavailable');
    }
    expect([App.role, vi.mocked(showStartError).mock.calls]).toEqual(['guest', []]);
  });

  it('im Browser sucht er wie bisher zweieinhalb Minuten', async () => {
    await alt(140);
    expect([App.role, vi.mocked(showStartError).mock.calls]).toEqual(['guest', []]);
  });
});

describe('Was der Gastgeber sagt', () => {
  it.each([
    // Der Tisch ist noch da: Einladung und gemerkter Platz bleiben
    ['stake.unpaid', true, true],
    ['stake.soon', true, true],
    ['seat.slow', true, true],
    ['seat.seal', true, true],
    ['seat.fullPlaying', true, true],
    ['seat.knockLate', true, true],
    // Rausgeworfen: beides weg
    ['seat.kicked', false, false],
  ] as const)('%s: Einladung bleibt %s, Platz bleibt gemerkt %s', async (e, inv, merk) => {
    await beitritt();
    const l = await amTisch();
    l.hoert({ t: 'reject', e, msg: 'Nie zeigen' });
    await wait(1000);
    expect(App.role).toBeNull();
    expect(vi.mocked(endInvite).mock.calls.length).toBe(inv ? 0 : 1);
    expect(!!platz()).toBe(merk);
    expect(vi.mocked(showStartError).mock.calls).toEqual([[expect.not.stringContaining('Nie zeigen'), e]]);
    const an = wege().length;
    await wait(20_000);
    expect(wege()).toHaveLength(an);
  });

  it.each(['replaced', 'closed'])('%s: Schluss, dieser Tab sucht nicht weiter', async (t) => {
    await beitritt();
    (await amTisch()).hoert({ t });
    await wait(60_000);
    expect([App.role, App.view, wege().length]).toEqual([null, null, 1]);
    // Ersetzt hat ihn der eigene andere Tab, dem gehört der gemerkte Platz weiter
    expect(!!platz()).toBe(t === 'replaced');
    expect(heir.hostLost).not.toHaveBeenCalled();
  });

  it('eine kaputte Ansicht gilt nicht: Die letzte gute bleibt stehen, auch für eine Übernahme', async () => {
    await beitritt();
    const l = await amTisch();
    const gut = App.view;
    for (const s of [null, 7, {}, { ...(ansicht().s as Msg), players: 'viele' }]) l.hoert({ t: 'state', s });
    expect([App.view, G.last]).toEqual([gut, gut]);
    expect(l.open).toBe(true);
    expect(act(st, BEN, { type: 'chat', text: 'weiter' })).toBeNull();
    l.hoert(ansicht());
    expect(App.view).not.toBe(gut);
    expect(App.view!.log.some((e) => e.k === 'chat')).toBe(true);
  });

  it('ob das Konto reicht, sagt nur die eigene App, jede andere Ablehnung gibt den Tisch wieder frei', async () => {
    await beitritt();
    const l = await amTisch();
    for (const e of ['stake.low', 'stake.locked', 'stake.refund']) l.hoert({ t: 'err', e, act: 'ready' });
    expect([vi.mocked(showReject).mock.calls, vi.mocked(toast).mock.calls]).toEqual([[], []]);
    App.busy = true;
    l.hoert({ t: 'err', e: 'any.notYourTurn', a: { p: 'h-00000000000a' }, act: 'pass' });
    expect(showReject).toHaveBeenCalledTimes(1);
    expect(App.busy).toBe(false);
  });
});

it('Verlassen sagt Bescheid, merkt sich nichts und sucht nicht weiter', async () => {
  await beitritt();
  const l = await amTisch();
  guestLeave();
  expect(l.von('bye')).toHaveLength(1);
  await wait(60_000);
  expect([platz(), wege().length, l.open]).toEqual([null, 1, false]);
});

it('Wirft das Zeichnen einmal, erfährt es die Wache, und die nächste Ansicht zeichnet ganz neu', async () => {
  const { applyView } = await import('../../src/ui/apply');
  const gemeldet = vi.fn();
  vi.stubGlobal('reportError', gemeldet);
  await beitritt();
  const l = await amTisch();
  App.lastSig = 'wie eben';
  const fehler = new TypeError('Zeichenfehler');
  vi.mocked(applyView).mockImplementationOnce(() => {
    throw fehler;
  });
  expect(() => l.hoert(ansicht())).not.toThrow();
  await flush();
  expect(gemeldet.mock.calls).toEqual([[fehler]]);
  expect(App.lastSig).toBeNull();
  vi.stubGlobal('reportError', undefined);
});
