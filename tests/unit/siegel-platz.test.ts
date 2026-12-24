/*
 * 2.30: Um Coins öffnet der Platzschlüssel nur zusammen mit dem bewiesenen Siegel, denn jeder frühere Gastgeber kennt
 * die Schlüssel. Wer ehrlich zurückkommt, darf dadurch nie den Platz verlieren: Echte Gastseiten (guest.ts mit eigenem
 * Speicher je Gerät) melden sich beim echten Gastgeber. Der Server schweigt in allen Fällen.
 */
import type { DataConnection } from 'peerjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn(), screenNow: 'game' }));
vi.mock('../../src/ui/start', () => ({ renderResume: vi.fn(), showStartError: vi.fn(), endInvite: vi.fn() }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/dom', async (o) => ({ ...(await o<object>()), $: () => ({ value: '', hidden: true }) }));
vi.mock('../../src/net/peerlib', () => ({ loadPeer: () => new Promise(() => undefined), peerLib: () => null }));

import { act, goStake } from '../../src/game/actions';
import { lobbyFromView, toBot } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { H, hostMsg, REJOIN_MS } from '../../src/net/host';
import { App } from '../../src/ui/app';

type Msg = Record<string, unknown>;
type Guest = typeof import('../../src/net/guest');
const [LENA, MIA, TOM] = ['h-00000000000c', 'p-00000000000a', 'p-00000000000b'];
const ACC = (i: number) => `${String(i).repeat(8)}-4e5f-4a6b-8c7d-9e0f1a2b3c4d`;

/** Speicher eines Geräts: `local` bleibt beim Neustart der App und beim Neubau des WebViews, `session` nicht */
interface Dev {
  local: Map<string, string>;
  session: Map<string, string>;
}
const device = (): Dev => ({ local: new Map(), session: new Map() });
const store = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, v),
  removeItem: (k: string) => void m.delete(k),
});
function use(d: Dev): void {
  vi.stubGlobal('localStorage', store(d.local));
  vi.stubGlobal('sessionStorage', store(d.session));
}
const hostDev = device();

let nonces = 0;
let pages: Guest[] = [];
/** Eine Gastseite mit eigenen Modulen, wie nach dem Laden */
async function page(d: Dev, coins = false) {
  use(d);
  vi.resetModules();
  const g = await import('../../src/net/guest');
  const { App: A } = await import('../../src/ui/app');
  A.coins = coins;
  pages.push(g);
  use(hostDev);
  return {
    g,
    A,
    d,
    /** Neue Verbindung: der Einmalwert kommt an, die Seite meldet sich, der Gastgeber antwortet */
    async dial(): Promise<{ got: Msg[]; said: Msg; conn: DataConnection }> {
      const n = `n-${String(++nonces).padStart(12, '0')}`;
      const got: Msg[] = [];
      const said: Msg[] = [];
      const conn = {
        open: true,
        send: (m: Msg) => void got.push(m),
        close: () => void (conn.open = false),
        on: () => undefined,
      };
      const wire = conn as unknown as DataConnection;
      H.info.set(wire, { seen: Date.now(), chat: 0, replaced: false, nonce: n });
      use(d);
      // Nachgeladene Stücke gehören zur zuletzt geladenen Seite, jede soll ihr eigenes Siegel aus ihrem Speicher lesen
      vi.resetModules();
      Object.assign(g.G, {
        conn: { open: true, send: (m: Msg) => void said.push(m) },
        nonce: '',
        helloTo: null,
        proofSent: false,
      });
      g.guestMsg({ t: 'nonce', n });
      g.sayHello();
      await vi.waitFor(() => expect(said.length).toBeGreaterThan(0), 5000);
      use(hostDev);
      hostMsg(wire, said[0]);
      await vi.waitFor(() => expect(got.length).toBeGreaterThan(0), 5000);
      return { got, said: said[0], conn: wire };
    },
    /** Antwort des Gastgebers kommt auf der Seite an */
    hear(m: Msg): void {
      use(d);
      g.guestMsg(m);
      use(hostDev);
    },
    /** Zurück mit dem, was auf dem Gerät gespeichert ist (Fortsetzen in events.ts) */
    resume(): void {
      const gs = JSON.parse(d.local.get('schnautz:guest')!) as { code: string; name: string; pid: string; key: string };
      use(d);
      g.guestStart(gs.code, gs.name, gs.pid, gs.key, true);
      use(hostDev);
    },
    start(...a: Parameters<Guest['guestStart']>): void {
      use(d);
      g.guestStart(...a);
      use(hostDev);
    },
  };
}
type Page = Awaited<ReturnType<typeof page>>;
const seat = (id = TOM) => H.st!.players.find((p) => p.id === id)!;
const errs = (got: Msg[]) => got.filter((m) => m.t === 'reject').map((m) => m.e);

/** Dieses Gerät ist Gastgeber `me` mit diesem Stand */
function hosts(st: State, me: string, keys: Record<string, string>): void {
  Object.assign(App, { role: 'host', me, code: 'ABCDE' });
  Object.assign(H, { st, keys, alias: {}, conns: new Map(), coins: new Set() });
}

let tom: Dev;
let page1: Page;
let first: Awaited<ReturnType<Page['dial']>>;
/** Lena ist Gastgeberin, Tom hat sich von seinem Gerät aus dazugesetzt */
async function table(stake: number | undefined = 400): Promise<void> {
  const st = newState(LENA, 'Lena');
  Object.assign(st.rules, { open: true, fill: false, ...(stake ? { stake } : {}) });
  st.game = 'schnautz';
  Object.assign(st.players[0], { acc: ACC(1), sl: 'a'.repeat(32), ready: true });
  hosts(st, LENA, {});
  tom = device();
  page1 = await page(tom, true);
  page1.start('ABCDE', 'Tom', TOM, 'k-tom', false);
  first = await page1.dial();
  expect(first.got[0]).toMatchObject({ t: 'welcome', pid: TOM });
  page1.hear(first.got[0]);
  Object.assign(seat(), { acc: ACC(2), ready: true });
}
/** Die Partie läuft, Tom hat Karten */
function play(): void {
  expect(goStake(H.st!)).toBeNull();
  expect(H.st!.hands[TOM].length).toBeGreaterThan(0);
}
/** Toms Platz ist genau wie vorher */
function untouched(before: string): void {
  expect(JSON.stringify([H.st!.hands[TOM], seat().acc, seat().sl, H.keys[TOM]])).toBe(before);
}
const snap = () => JSON.stringify([H.st!.hands[TOM], seat().acc, seat().sl, H.keys[TOM]]);

beforeEach(() => {
  hostDev.local.clear();
  hostDev.session.clear();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  vi.stubGlobal('fetch', async () => {
    throw new Error('Der Server schweigt');
  });
  use(hostDev);
  setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null });
  // Nicht live: hostCommit speichert und verschickt nichts
  H.live = false;
});
afterEach(() => {
  for (const g of pages) {
    g.guestStop();
    if (g.G.hb) clearInterval(g.G.hb);
  }
  pages = [];
  setOpenGuard(null);
  H.st = null;
  vi.unstubAllGlobals();
});

describe('Wer ehrlich zurückkommt, behält den Platz', () => {
  it.each(['lobby', 'play'])('App neu gestartet, die alte Verbindung ist weg (%s)', async (ph) => {
    await table();
    if (ph === 'play') play();
    const was = snap();
    H.conns.delete(TOM);
    seat().online = false;
    tom.session.clear();
    // Ihr Konto nennt die App erst nach dem Laden
    const p = await page(tom);
    p.resume();
    const { got, said } = await p.dial();
    expect(said).toMatchObject({ key: '', kh: expect.any(String) as string, sg: expect.any(String) as string });
    expect(got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    expect(seat().online).toBe(true);
    untouched(was);
  });

  it('WebView neu gebaut, der Gastgeber hält die alte Verbindung noch für offen', async () => {
    await table();
    play();
    const was = snap();
    tom.session.clear();
    const p = await page(tom);
    p.resume();
    const { got, conn } = await p.dial();
    expect(got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    expect(first.got.at(-1)).toEqual({ t: 'replaced' });
    expect(H.conns.get(TOM)).toBe(conn);
    untouched(was);
  });

  it('Das Siegel lädt erst beim zweiten Anlauf, die Gerätekennung gar nicht', async () => {
    await table();
    play();
    const was = snap();
    const p = await page(tom, true);
    vi.doMock('../../src/net/device', () => {
      throw new Error('Stück fehlt');
    });
    const digest = vi.spyOn(crypto.subtle, 'digest').mockRejectedValueOnce(new Error('Gerät gesperrt'));
    p.resume();
    use(tom);
    await p.g.G.dhP;
    expect([p.g.G.sl, p.g.G.dh]).toEqual(['', '']);
    // Ohne Siegel bleibt der Platz zu, und er ist auf dem Gerät noch gemerkt
    const no = await p.dial();
    expect(errs(no.got)).toEqual(['open.device']);
    p.hear(no.got[0]);
    untouched(was);
    // Noch einmal „Fortsetzen“ auf derselben Seite
    p.resume();
    expect((await p.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    untouched(was);
    digest.mockRestore();
    vi.doUnmock('../../src/net/device');
  });

  it('Dieselbe Seite nach einem Abriss', async () => {
    await table();
    play();
    const was = snap();
    // Inzwischen in der App abgemeldet, der Platz gehört trotzdem noch zu diesem Gerät
    page1.A.coins = false;
    expect((await page1.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    untouched(was);
  });

  it('Nach einer Übergabe beim neuen Gastgeber, auch die alte Gastgeberin selbst', async () => {
    await table();
    play();
    const was = snap();
    // Mia hat übernommen und kennt alle Schlüssel, Lena hat für ihren Platz einen neuen mitgegeben
    const lena = device();
    const lp = await page(lena);
    use(lena);
    H.st!.players[0].sl = await (await import('../../src/net/siegel')).ownSeal();
    use(hostDev);
    hosts(H.st!, MIA, { ...H.keys, [LENA]: 'k-lena' });
    expect((await page1.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    untouched(was);
    // handover.ts done(): derselbe Tab wird Gast an seinem Platz, gespeichert ist dazu noch nichts
    lp.start('ABCDE', 'Lena', LENA, 'k-lena', true, true);
    const l = await lp.dial();
    expect(l.said).toMatchObject({ key: 'k-lena', sg: expect.any(String) as string });
    expect(l.got[0]).toMatchObject({ t: 'welcome', pid: LENA });
  });

  it('Nach einem Absturz beim Nachfolger, der keine Schlüssel kennt', async () => {
    await table();
    const v = JSON.parse(JSON.stringify(viewFor(H.st!, TOM))) as ReturnType<typeof viewFor>;
    const sl = seat().sl;
    // Lena stürzt ab, jemand anderes übernimmt aus der Ansicht
    const st = lobbyFromView(v, LENA, Date.now(), Date.now() + REJOIN_MS);
    hosts(st, MIA, {});
    const a = await page1.dial();
    // Erst mit dem alten Schlüssel, den hier niemand kennt, dann mit einem neuen und dem Siegel (adoptStep)
    expect(errs(a.got)).toEqual(['seat.taken']);
    page1.hear(a.got[0]);
    expect(page1.g.G.adopt).toBe(true);
    const b = await page1.dial();
    expect(b.got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    // Nur ein Nachweis mit Schlüssel zählt als abgelehnt, sonst versuchte adoptStep endlos dasselbe
    expect([a.said.kh, b.said.kh, page1.g.G.proofSent]).toEqual([expect.any(String), undefined, false]);
    expect([seat().sl, seat().ready, H.keys[TOM]]).toEqual([sl, true, page1.A.key]);
    // Und danach mit dem neuen Schlüssel wieder wie immer, auch nach einem Neustart
    page1.hear(b.got[0]);
    const p = await page(tom);
    p.resume();
    expect((await p.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
  });

  it('Mitten in der Partie gegangen und wieder da: Die KI gibt den Platz zurück', async () => {
    await table();
    play();
    const was = snap();
    toBot(H.st!, TOM);
    // Wer geht, hat nichts mehr gespeichert, den Schlüssel kennt nur noch der Tab
    tom.local.delete('schnautz:guest');
    page1.start('ABCDE', 'Tom', TOM, 'k-tom');
    expect((await page1.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    expect(seat().bot).toBeFalsy();
    untouched(was);
  });
});

describe('Ohne das Siegel des Platzes', () => {
  it('bleibt der Platz mitten in der Partie reserviert, und mit dem Siegel geht es weiter', async () => {
    await table();
    play();
    seat().online = false;
    H.conns.delete(TOM);
    const was = snap();
    const kept = tom.local.get('schnautz:siegel')!;
    tom.local.delete('schnautz:siegel');
    const p = await page(tom);
    p.resume();
    const { got } = await p.dial();
    expect(errs(got)).toEqual(['seat.seal']);
    expect(H.conns.has(TOM)).toBe(false);
    expect([seat().online, !!seat().bot]).toEqual([false, false]);
    untouched(was);
    // Der Platz bleibt auch auf dem Gerät gemerkt, nichts beginnt von vorn
    p.hear(got[0]);
    expect(p.g.G.adopt).toBe(false);
    expect(JSON.parse(tom.local.get('schnautz:guest')!)).toMatchObject({ pid: TOM, key: 'k-tom' });
    expect(p.g.keepsInvite(undefined, 'seat.seal')).toBe(true);
    tom.local.set('schnautz:siegel', kept);
    const q = await page(tom);
    q.resume();
    expect((await q.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
  });

  it('zählt die Partie ihn weiter mit Konto, auch wenn sie ohne ihn endet', async () => {
    await table();
    play();
    seat().online = false;
    H.conns.delete(TOM);
    tom.local.delete('schnautz:siegel');
    const p = await page(tom);
    p.resume();
    expect(errs((await p.dial()).got)).toEqual(['seat.seal']);
    expect(act(H.st!, LENA, { type: 'tolobby' })).toBeNull();
    const rk = H.st!.log.flatMap((e) => (e.k === 'abort' ? (e.rk ?? []) : []));
    expect(rk.map((x) => x[3]).sort()).toEqual([ACC(1), ACC(2)]);
  });

  it.each([
    ['mit eigenem Siegel, Lobby', 'lobby', false],
    ['mit eigenem Siegel, mitten in der Partie', 'play', false],
    ['mit abgeschriebenem Siegel, mitten in der Partie', 'play', true],
    ['auf dem Platz, den die KI für ihn hält', 'left', false],
  ])('kommt die frühere Gastgeberin mit Toms Schlüssel nicht auf seinen Platz: %s', async (_, ph, copy) => {
    await table();
    if (ph !== 'lobby') play();
    if (ph === 'left') toBot(H.st!, TOM);
    const was = snap();
    const conn = H.conns.get(TOM);
    const n = first.got.length;
    const thief = await page(device(), true);
    thief.start('ABCDE', 'Tom', TOM, 'k-tom', true);
    if (copy) {
      // Erst wenn das eigene geladen ist, sonst überschriebe es das abgeschriebene
      use(thief.d);
      await thief.g.G.dhP;
      thief.g.G.sl = seat().sl!;
    }
    const { got, said } = await thief.dial();
    if (copy) expect(said).toMatchObject({ sl: seat().sl, sg: expect.any(String) as string });
    expect(errs(got)).toEqual(['seat.seal']);
    // Mit einem neuen Schlüssel erst recht nicht
    thief.start('ABCDE', 'Tom', TOM, 'k-neu', true);
    expect(errs((await thief.dial()).got).length + (ph === 'left' ? 1 : 0)).toBeGreaterThan(0);
    untouched(was);
    // Tom merkt davon nichts
    expect(H.conns.get(TOM)).toBe(conn);
    expect(first.got.slice(n).filter((m) => m.t === 'replaced')).toEqual([]);
  });
});

describe('Der Einsatz kam erst nach dem Hinsetzen', () => {
  it('Fehlt das Siegel am Platz, bleibt der Platz, aber sein Konto muss neu bewiesen werden', async () => {
    await table();
    delete seat().sl;
    const p = await page(tom, true);
    p.resume();
    expect((await p.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
    expect([seat().acc, seat().sl]).toEqual([undefined, expect.any(String)]);
  });
});

describe('Ohne Einsatz bleibt alles, wie es war', () => {
  it('Der Schlüssel reicht, auch ohne Siegel', async () => {
    await table(0);
    tom.local.delete('schnautz:siegel');
    const p = await page(tom);
    p.resume();
    expect((await p.dial()).got[0]).toMatchObject({ t: 'welcome', pid: TOM });
  });

  it('Der Gastgeber prüft kein Siegel, ein krummer Beweis hält niemanden auf', async () => {
    await table(0);
    const got: Msg[] = [];
    const conn = { open: true, send: (m: Msg) => void got.push(m), close: () => undefined, on: () => undefined };
    const hi = { ...first.said, pid: 'p-00000000000e', name: 'Uwe', key: 'k-uwe', pk: 'krumm', sg: 'krumm' };
    hostMsg(conn as unknown as DataConnection, hi);
    expect(got[0]).toMatchObject({ t: 'welcome', pid: 'p-00000000000e' });
  });

  it('Im Browser gibt es kein Siegel, dort wartet das hello auf nichts', async () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => false });
    const p = await page(device());
    p.start('ABCDE', 'Uli', 'p-00000000000d', 'k-uli', true);
    await p.g.G.dhP;
    const said: Msg[] = [];
    Object.assign(p.g.G, { conn: { open: true, send: (m: Msg) => void said.push(m) }, nonce: '', dh: 'ab'.repeat(8) });
    p.g.sayHello();
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(said).toEqual([expect.objectContaining({ t: 'hello', key: 'k-uli' })]);
  });

  it('Reißt die Verbindung ab, während der Beweis entsteht, geht er nicht über die nächste hinaus', async () => {
    await table();
    const said: Msg[] = [];
    const conn = () => ({ open: true, send: (m: Msg) => void said.push(m) });
    use(tom);
    Object.assign(page1.g.G, { conn: conn(), nonce: 'n-1', helloTo: null });
    page1.g.sayHello();
    Object.assign(page1.g.G, { conn: conn(), nonce: '' });
    await new Promise((go) => setTimeout(go, 100));
    expect(said).toEqual([]);
  });

  it('Hängt das Laden der Gerätekennung, meldet sich das Gerät nach 8 Sekunden ohne sie', async () => {
    await table(0);
    const p = await page(device());
    vi.doMock('../../src/net/device', () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    p.start('ABCDE', 'Uli', 'p-00000000000d', 'k-uli', false);
    const said: Msg[] = [];
    Object.assign(p.g.G, { conn: { open: true, send: (m: Msg) => void said.push(m) }, nonce: '' });
    use(p.d);
    p.g.sayHello();
    await vi.advanceTimersByTimeAsync(7900);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
    vi.doUnmock('../../src/net/device');
    expect(said).toEqual([expect.objectContaining({ t: 'hello', key: 'k-uli' })]);
    expect(said[0]).not.toHaveProperty('dh');
  });

  it('Hängt das Siegel nach einem Absturz des Gastgebers, meldet sich das Gerät trotzdem', async () => {
    await table(0);
    const p = await page(device());
    vi.doMock('../../src/net/siegel', () => new Promise(() => undefined));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    p.start('ABCDE', 'Uli', 'p-00000000000d', 'k-uli', false);
    const said: Msg[] = [];
    Object.assign(p.g.G, { conn: { open: true, send: (m: Msg) => void said.push(m) }, nonce: '' });
    use(p.d);
    p.g.G.adopt = true;
    p.g.sayHello();
    p.g.guestMsg({ t: 'nonce', n: 'n-1' });
    await vi.advanceTimersByTimeAsync(7900);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    vi.useRealTimers();
    vi.doUnmock('../../src/net/siegel');
    expect(said).toEqual([expect.objectContaining({ t: 'hello', key: 'k-uli' })]);
  });

  it('Wer ohne Konto neu beitritt, meldet sich sofort und ohne Beweis', async () => {
    await table(0);
    const p = await page(device());
    p.start('ABCDE', 'Uli', 'p-00000000000d', 'k-uli', false);
    const { said, got } = await p.dial();
    expect(said).not.toHaveProperty('sg');
    expect(got[0]).toMatchObject({ t: 'welcome' });
  });
});
