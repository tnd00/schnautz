/* Verzeichnis offener Tische (2.16): Melden, Drosseln, Schließen, Sperren aus der Antwort, Liste und Tor. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NET_TEXT } from '../../src/content/texts/ui-core';
import { newEvening } from '../../src/game/evening';
import { seatGuest } from '../../src/game/seats';
import { addBot, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { cosmIds } from '../../src/game/cosmetics';

vi.mock('../../src/net/host', () => ({
  H: { dirOn: false, conns: new Map(), info: new WeakMap(), peer: { open: true, on: vi.fn(), disconnect: vi.fn() } },
  hostCommit: vi.fn(),
  hostSend: vi.fn(),
}));
vi.mock('../../src/ui/native', () => ({ isApp: vi.fn(() => true) }));
vi.mock('../../src/net/device', () => ({ deviceHash: vi.fn(async () => 'ab'.repeat(8)), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/feedback', () => ({ toast: vi.fn() }));

const GAST = 'cd'.repeat(8);
const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };

type Dir = typeof import('../../src/net/directory');
let dir: Dir;
let H: typeof import('../../src/net/host').H;
let hostCommit: ReturnType<typeof vi.fn>;
let isApp: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let answer: () => Response;

/** Frische Module (Drossel-Stand weg), Wächter an, App.me ist der Gastgeber */
async function load(): Promise<void> {
  vi.resetModules();
  dir = await import('../../src/net/directory');
  (await import('../../src/game/open-guard')).setOpenGuard(guard);
  (await import('../../src/ui/app')).App.me = 'h';
  const host = await import('../../src/net/host');
  H = host.H;
  // Der Ersatz für host.ts überlebt resetModules, sein Stand gehört dem vorigen Fall
  const peer = { open: true, on: vi.fn(), disconnect: vi.fn() } as unknown as typeof H.peer;
  Object.assign(H, { dirOn: false, conns: new Map(), info: new WeakMap(), keys: {}, peer });
  hostCommit = host.hostCommit as unknown as ReturnType<typeof vi.fn>;
  isApp = (await import('../../src/ui/native')).isApp as unknown as ReturnType<typeof vi.fn>;
}

function table(): State {
  const st = newState('h', 'Host');
  st.rules.open = true;
  seatGuest(st, 'g1', 'Gast');
  st.players[1].dh = GAST;
  addBot(st);
  return st;
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};
const calls = () => fetchMock.mock.calls.map(([url, init]) => ({ url: String(url), body: JSON.parse(init.body) }));
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** Der Takt läuft alle 5 s weiter, ein Sprung über 20 s gälte als Stillstand */
const beat = async (st: State, ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 5000) {
    advance(5000);
    dir.dirTick(st, 'ABCD');
    await flush();
  }
};

let mem: Map<string, string>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  mem = new Map();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  });
  vi.stubGlobal('location', { hostname: 'localhost' });
  answer = () => new Response(JSON.stringify({ gesperrt: [] }), { status: 200 });
  fetchMock = vi.fn(async () => answer());
  vi.stubGlobal('fetch', fetchMock);
  await load();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('dirTick', () => {
  it('abgelehnter Eintrag: einmal ein Hinweis, nicht bei jedem Versuch', async () => {
    const toast = (await import('../../src/ui/feedback')).toast as unknown as ReturnType<typeof vi.fn>;
    toast.mockClear();
    answer = () => new Response('{"message":"Zu viele Tische"}', { status: 401 });
    const st = table();
    dir.dirTick(st, 'ABCD');
    await flush();
    await beat(st, 30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('erste Meldung schickt genau die zwölf Argumente an rpc/tisch_melden', async () => {
    const st = table();
    dir.dirTick(st, 'ABCD');
    await flush();
    const [c] = calls();
    expect(c.url).toBe('https://qmaepdlgaqsdhfbeowih.supabase.co/rest/v1/rpc/tisch_melden');
    expect(Object.keys(c.body).sort()).toEqual(
      [
        'p_code',
        'p_schluessel',
        'p_spiel',
        'p_frei',
        'p_plaetze',
        'p_laeuft',
        'p_gastgeber',
        'p_version',
        'p_kennung',
        'p_leute',
        'p_geraet',
        'p_nachfolger',
      ].sort(),
    );
    expect(c.body).toMatchObject({
      p_code: 'ABCD',
      p_gastgeber: 'Host',
      p_laeuft: false,
      p_kennung: 'ab'.repeat(8),
      p_geraet: 'd-geraet',
    });
    expect(c.body.p_schluessel).toMatch(/^[0-9a-f]{24}$/);
    expect(c.body.p_leute).toEqual(['ab'.repeat(8), GAST]);
    expect(H.dirOn).toBe(true);
    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' });
    expect(init.headers.apikey).toBeTruthy();
  });

  it('drosselt: ohne Änderung erst nach 30 s, mit Änderung nach 10 s', async () => {
    const st = table();
    dir.dirTick(st, 'ABCD');
    advance(5_000);
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await beat(st, 25_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Änderung von frei nach 5 s: noch gesperrt, nach 11 s sofort
    advance(5_000);
    st.rules.seats = 6;
    dir.dirTick(st, 'ABCD');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    advance(6_000);
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(calls()[2].body.p_plaetze).toBe(6);
  });

  it('zugemacht: tisch_schliessen mit keepalive, dirOn aus', async () => {
    const st = table();
    dir.dirTick(st, 'ABCD');
    await flush();
    st.rules.open = false;
    dir.dirTick(st, 'ABCD');
    const c = calls()[1];
    expect(c.url).toMatch(/rpc\/tisch_schliessen$/);
    expect(c.body).toEqual({ p_code: 'ABCD', p_schluessel: calls()[0].body.p_schluessel });
    expect(fetchMock.mock.calls[1][1].keepalive).toBe(true);
    expect(H.dirOn).toBe(false);
    dir.dirTick(st, 'ABCD');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gesperrtes Gerät in der Lobby fliegt raus', async () => {
    answer = () => new Response(JSON.stringify({ gesperrt: [GAST] }), { status: 200 });
    const st = table();
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(st.ban).toContain(GAST);
    expect(st.players.some((p) => p.id === 'g1')).toBe(false);
    expect(hostCommit).toHaveBeenCalledTimes(1);
  });

  it('in laufender Partie nur sperren, kein Rauswurf', async () => {
    answer = () => new Response(JSON.stringify({ gesperrt: [GAST] }), { status: 200 });
    const st = table();
    st.phase = 'play';
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(st.ban).toEqual([GAST]);
    expect(st.players.some((p) => p.id === 'g1')).toBe(true);
    expect(hostCommit).not.toHaveBeenCalled();
  });

  it('Schlüssel bleibt nach dem Neuladen gleich', async () => {
    dir.dirTick(table(), 'ABCD');
    await flush();
    await load();
    dir.dirTick(table(), 'ABCD');
    await flush();
    expect(calls()).toHaveLength(2);
    expect(calls()[1].body.p_schluessel).toBe(calls()[0].body.p_schluessel);
  });

  it('ohne Wächter nichts', async () => {
    (await import('../../src/game/open-guard')).setOpenGuard(null);
    dir.dirTick(table(), 'ABCD');
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

/** Antwort wie von PostgREST */
const no = (status: number, code: string) => () => new Response(JSON.stringify({ code, message: 'x' }), { status });

describe('2.30 Schlüssel des Tisches', () => {
  const [K1, K2, K3] = ['a1', 'b2', 'c3'].map((x) => x.repeat(12));
  const chain = (): unknown => JSON.parse(mem.get('schnautz:dirkey:ABCD') ?? 'null');
  const keep = (...k: string[]): void => void mem.set('schnautz:dirkey:ABCD', JSON.stringify(k));
  /** Verbindung eines Gasts, der am Tisch sitzt */
  function seat(pid: string) {
    const conn = { open: true } as never;
    H.conns.set(pid, conn);
    H.info.set(conn, { seen: 0, chat: 0, replaced: false });
    H.keys[pid] = 'k-' + pid;
  }
  const tick = async (st: State, ms = 0): Promise<void> => {
    advance(ms);
    dir.dirTick(st, 'ABCD');
    await flush();
  };

  it('gemeldet wird je Gast mit Platzschlüssel einer, der Gast bekommt ihn einmal je Verbindung', async () => {
    const { hostSend } = (await import('../../src/net/host')) as unknown as { hostSend: ReturnType<typeof vi.fn> };
    hostSend.mockClear();
    const st = table();
    seat('g1');
    await tick(st);
    const [k] = calls()[0].body.p_nachfolger as string[];
    // Weder der Gastgeber noch die KI, und auch der Gast bekommt seinen erst, wenn der Server ihn sicher hat
    expect(calls()[0].body.p_nachfolger).toHaveLength(1);
    expect(k).not.toBe(calls()[0].body.p_schluessel);
    expect(hostSend).not.toHaveBeenCalled();
    await tick(st, 11_000);
    expect(hostSend.mock.calls.map((c) => c[1])).toEqual([{ t: 'dirkey', k }]);
    // Offline bleibt er in der Liste, die neue Verbindung bekommt denselben noch einmal
    H.conns.clear();
    await beat(st, 30_000);
    expect(calls()).toHaveLength(3);
    expect(calls().at(-1)!.body.p_nachfolger).toEqual([k]);
    seat('g1');
    await tick(st, 5000);
    await tick(st, 5000);
    expect(hostSend.mock.calls.map((c) => c[1])).toEqual([
      { t: 'dirkey', k },
      { t: 'dirkey', k },
    ]);
  });

  it('abgelehnt: Unbekannte Schlüssel lassen nicht alle zehn Sekunden melden', async () => {
    const st = table();
    seat('g1');
    answer = no(410, 'PT410');
    await tick(st);
    await tick(st, 11_000);
    expect(calls()).toHaveLength(1);
  });

  it('der Wechsel gilt erst mit der Antwort, danach meldet nur noch der neue', async () => {
    keep(K1, K2);
    const st = table();
    fetchMock.mockImplementationOnce(async () => Promise.reject(new Error('Netz weg')));
    await tick(st);
    expect(calls()[0].body).toMatchObject({ p_schluessel: K1, p_neu: K2 });
    expect(chain()).toEqual([K1, K2]);
    // Derselbe Aufruf noch einmal, ohne die halbe Minute abzuwarten
    await tick(st, 11_000);
    expect(calls()[1].body).toMatchObject({ p_schluessel: K1, p_neu: K2 });
    expect(chain()).toEqual([K2]);
    await beat(st, 15_000);
    expect(calls()[2].body.p_schluessel).toBe(K2);
    expect(calls()[2].body).not.toHaveProperty('p_neu');
  });

  it('zu früh (PT409): still bald noch einmal, eine Absage (PT410) nicht öfter als sonst und mit Hinweis', async () => {
    const toast = (await import('../../src/ui/feedback')).toast as unknown as ReturnType<typeof vi.fn>;
    toast.mockClear();
    keep(K1, K2);
    const st = table();
    answer = no(409, 'PT409');
    await tick(st);
    await tick(st, 11_000);
    expect(calls()).toHaveLength(2);
    expect(toast).not.toHaveBeenCalled();
    answer = no(410, 'PT410');
    await tick(st, 11_000);
    expect(toast.mock.calls).toEqual([[NET_TEXT.dirGone]]);
    await tick(st, 11_000);
    expect(calls()).toHaveLength(3);
    expect(chain()).toEqual([K1, K2]);
  });

  it('zu früh heißt um Coins warten statt Absage', async () => {
    keep(K1, K2);
    const st = table();
    st.rules.stake = 400;
    const from = Date.now();
    answer = no(409, 'PT409');
    await tick(st, 10);
    expect(dir.dirSure(st, 'ABCD', from)).toBe('wait');
    // Auch lange nach dem Beginn als Gastgeber ist „zu früh“ keine Bestätigung der Konten
    await tick(st, 11_000);
    expect(dir.dirSure(st, 'ABCD', from)).toBe('wait');
    answer = no(410, 'PT410');
    await tick(st, 11_000);
    expect(dir.dirSure(st, 'ABCD', from)).toBe('no');
  });

  it('hat der Server über diesen Gastgeber schon etwas gesagt? Je Stand neu', async () => {
    const st = table();
    const early = () => dir.dirEarly(st);
    expect(early()).toBe(true);
    // Zu früh, kein Netz oder eine Störung sagen über ihn nichts, bald noch einmal
    const gone = () => {
      throw new Error('weg');
    };
    for (const a of [no(409, 'PT409'), gone, no(503, ''), no(500, 'XX000'), no(429, '')]) {
      const n = calls().length;
      answer = a;
      await tick(st, 11_000);
      expect([calls().length, early()]).toEqual([n + 1, true]);
    }
    answer = no(410, 'PT410');
    await tick(st, 11_000);
    // Auch nein ist eine Antwort, und eine spätere Lücke ändert daran nichts
    expect(early()).toBe(false);
    answer = no(409, 'PT409');
    const n = calls().length;
    await beat(st, 40_000);
    expect(calls().length).toBeGreaterThan(n);
    expect(early()).toBe(false);
    expect(dir.dirEarly(table())).toBe(true);
    // Ohne Verzeichnis gibt es nichts abzuwarten
    for (const k of ['VITE_NO_LIVE', 'VITE_UPDATE_BASE']) {
      vi.stubEnv(k, '1');
      expect(dir.dirEarly(table()), k).toBe(false);
      vi.unstubAllEnvs();
    }
  });

  it('gilt der Schlüssel nicht mehr (PT410), ist der Tisch verloren, sonst nie, auch nicht bei der Frage nach Konten', async () => {
    const st = table();
    const lost = () => dir.dirLost(st);
    for (const a of [no(400, '22023'), no(409, 'PT409'), no(503, ''), no(403, '42501')]) {
      answer = a;
      await beat(st, 35_000);
      // Und es bleibt „noch nichts gesagt“: Solange kann um Coins kein Gast sein Konto beweisen, also auch keine Frist
      expect([lost(), dir.dirEarly(st)]).toEqual([false, true]);
    }
    answer = no(410, 'PT410');
    expect(await dir.belege('ABCD', ['x'], { belege: ['n'] })).toBeNull();
    expect(lost()).toBe(false);
    await beat(st, 35_000);
    expect(lost()).toBe(true);
    // Eine Störung danach sagt nichts Neues, ein Ja schon
    answer = no(503, '');
    await beat(st, 35_000);
    expect([lost(), dir.dirLost(table())]).toEqual([true, false]);
    answer = () => new Response('{"gesperrt":[]}');
    await beat(st, 35_000);
    expect(lost()).toBe(false);
  });

  it('W134: Steht der Tisch nicht in der Liste, weiß es die Brücke, bei einer Störung nicht', async () => {
    const st = table();
    const liste = () => dir.dirListing(st);
    expect(liste()).toBeUndefined();
    const nach = async (a: typeof answer): Promise<unknown> => {
      answer = a;
      await beat(st, 35_000);
      return liste();
    };
    const ja = () => new Response('{"gesperrt":[]}');
    expect(await nach(no(403, '42501'))).toBe('missing');
    expect(dir.dirListing(table()), 'anderer Tisch').toBeUndefined();
    expect(await nach(no(503, ''))).toBeUndefined();
    expect(await nach(no(403, '42501'))).toBe('missing');
    expect(await nach(ja)).toBeUndefined();
    expect(await nach(no(410, 'PT410'))).toBe('gone');
    // Eine Störung ändert daran nichts, ein privater Tisch gehört nicht in die Liste
    expect(await nach(no(503, ''))).toBe('gone');
    st.rules.open = false;
    expect(liste()).toBeUndefined();
    st.rules.open = true;
    expect(await nach(ja)).toBeUndefined();
  });

  it('eine Übergabe während der Meldung bleibt stehen', async () => {
    keep(K1, K2);
    // Die Kette ändert sich, während die Antwort noch unterwegs ist
    fetchMock.mockImplementationOnce(async () => (keep(K3), answer()));
    await tick(table());
    expect(calls()[0].body).toMatchObject({ p_schluessel: K1, p_neu: K2 });
    expect(chain()).toEqual([K3]);
  });

  it('Zumachen mitten im Wechsel schließt mit beiden', async () => {
    keep(K1, K2);
    const st = table();
    seat('g1');
    answer = no(409, 'PT409');
    await tick(st);
    expect(mem.has('schnautz:dirheirs')).toBe(true);
    st.rules.open = false;
    await tick(st);
    expect(mem.has('schnautz:dirheirs')).toBe(false);
    expect(calls().slice(1)).toEqual(
      [K1, K2].map((k) => ({
        url: expect.stringMatching(/tisch_schliessen$/) as string,
        body: { p_code: 'ABCD', p_schluessel: k },
      })),
    );
  });

  it('ohne Vermittlungsserver keine Meldung, Zumachen geht', async () => {
    const st = table();
    (H.peer as { open: boolean }).open = false;
    await tick(st);
    expect(calls()).toEqual([]);
    st.rules.open = false;
    await tick(st);
    expect(calls()).toHaveLength(1);
  });

  it('privat und später wieder offen ist kein Stillstand', async () => {
    const peer = H.peer as unknown as { on: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> };
    const st = table();
    seat('g1');
    await tick(st);
    st.rules.open = false;
    await tick(st);
    // Auch nicht, wenn sich der Gastgeber dazwischen neu beim Vermittlungsserver gemeldet hat
    (peer.on.mock.calls.find((c) => c[0] === 'open')![1] as () => void)();
    st.rules.open = true;
    const n = calls().length;
    await tick(st, 40_000);
    expect(peer.disconnect).not.toHaveBeenCalled();
    expect(calls()).toHaveLength(n + 1);
  });

  it('nach einem Stillstand erst neu anmelden, dann melden', async () => {
    const peer = H.peer as unknown as { on: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> };
    const st = table();
    st.rules.stake = 400;
    for (let i = 0; i < 6; i++) await tick(st, 5000);
    expect(peer.disconnect).not.toHaveBeenCalled();
    const n = calls().length;
    await tick(st, 40_000);
    expect(peer.disconnect).toHaveBeenCalledTimes(1);
    expect(calls()).toHaveLength(n);
    // Lange nicht erreichbar, dann die Antwort: kein zweites Mal
    (H.peer as { open: boolean }).open = false;
    await tick(st, 40_000);
    (H.peer as { open: boolean }).open = true;
    (peer.on.mock.calls.find((c) => c[0] === 'open')![1] as () => void)();
    await tick(st, 4000);
    expect(peer.disconnect).toHaveBeenCalledTimes(1);
    expect(calls()).toHaveLength(n + 1);
  });
});

describe('2.30 belege', () => {
  const [A, B] = [1, 2].map((i) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`);
  const say = (o: unknown) => () => new Response(JSON.stringify(o), { status: 200 });

  it('fragt nach dem Einmalwert oder der Partie, nur die letzte Frage ist endgültig', async () => {
    answer = say({ belegt: [true, false], gesetzt: [true, null] });
    expect(await dir.belege('ABCD', [A, B], { belege: ['n1', 'n2'] })).toEqual([true, false]);
    expect(await dir.belege('ABCD', [A, B], { since: 5, n: 2 })).toEqual([true, null]);
    await dir.belege('ABCD', [A, B], { since: 5, n: 2, end: true });
    const [one, two, three] = calls().map((c) => c.body);
    expect(one).toEqual({ p_code: 'ABCD', p_schluessel: one.p_schluessel, p_konten: [A, B], p_belege: ['n1', 'n2'] });
    expect(two).toEqual({ p_code: 'ABCD', p_schluessel: one.p_schluessel, p_konten: [A, B], p_since: 5, p_n: 2 });
    expect(three).toEqual({ ...two, p_endgueltig: true });
    expect(fetchMock.mock.calls.every(([, i]) => i.method === 'POST')).toBe(true);
  });

  it('nur ein klares false heißt nein', async () => {
    const ask = () => dir.belege('ABCD', [A, B], { since: 5, n: 2 });
    for (const o of [
      { belegt: null, gesetzt: null },
      { belegt: [false, false] },
      { gesetzt: [false] },
      { gesetzt: [false, false, false] },
      { gesetzt: 'false' },
      null,
    ]) {
      answer = say(o);
      expect(await ask(), JSON.stringify(o)).toBeNull();
    }
    answer = say({ gesetzt: ['false', 0] });
    expect(await ask()).toEqual([null, null]);
    answer = () => new Response('<html>', { status: 200 });
    expect(await ask()).toBeNull();
    answer = no(410, 'PT410');
    expect(await ask()).toBeNull();
    answer = no(500, 'XX000');
    expect(await ask()).toBeNull();
    answer = no(409, 'PT409');
    expect(await ask()).toBe('soon');
    fetchMock.mockImplementationOnce(async () => Promise.reject(new Error('Netz weg')));
    expect(await ask()).toBeNull();
  });
});

describe('W37 Konten der Plätze (Nachtrag der App)', () => {
  const A = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const B = 'FFFFFFFF-1111-4222-8333-444444444444';

  it('nur mit Einsatz: gültige Kennungen klein, ohne Doppelte, auch die einer KI, die jemand verlassen hat', async () => {
    const st = table();
    st.rules.stake = 400;
    st.players[0].acc = A;
    st.players[1].acc = B;
    st.players[2].acc = 'kaputt';
    addBot(st);
    st.players[3].acc = A.toUpperCase();
    dir.dirTick(st, 'ABCD');
    await flush();
    const [c] = calls();
    expect(c.body.p_stake).toBe(400);
    expect(c.body.p_konten).toEqual([A, B.toLowerCase()]);
  });

  it('höchstens so viele wie gemeldete Plätze, ohne Einsatz gar nicht (alte Aufrufe bleiben gültig)', () => {
    const st = table();
    st.rules.stake = 400;
    st.players[0].acc = A;
    st.players[1].acc = B;
    expect(dir.kontenOf(st, 1)).toEqual([A]);
    expect(dir.kontenOf(st, 0)).toEqual([]);
    delete st.rules.stake;
    expect(dir.kontenOf(st, 8)).toEqual([]);
  });

  it('R1: für eine Partie ohne Einsatz keine, erst mit der Nummer der nächsten', async () => {
    const st = table();
    st.rules.stake = 400;
    st.players[0].acc = A;
    st.evening = { ...newEvening(5), starts: 3 };
    st.solo = 3;
    st.phase = 'play';
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(calls()[0].body).toMatchObject({ p_konten: [], p_n: 3, p_stake: 400, p_frei: 1 });
    // Nach der Partie sind beide bereit
    st.phase = 'over';
    st.players[1].acc = B;
    dir.dirNext(true);
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(calls().at(-1)!.body).toMatchObject({ p_konten: [A, B.toLowerCase()], p_n: 4 });
    expect(dir.dirSure(st, 'ABCD', 0)).toBe('ok');
    dir.dirNext(false);
  });

  it('ein neues Konto am Tisch meldet nach der kurzen Sperre neu', async () => {
    const st = table();
    st.rules.stake = 400;
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(calls()[0].body.p_konten).toEqual([]);
    advance(11_000);
    st.players[1].acc = B;
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(calls()).toHaveLength(2);
    expect(calls()[1].body.p_konten).toEqual([B.toLowerCase()]);
  });
});

describe('W74 Figur des Gastgebers (p_avatar)', () => {
  const FIG = cosmIds('avatar')[0].slice('avatar.'.length);
  const withFig = (): State => {
    const st = table();
    st.players[0].cosm = { avatar: FIG };
    return st;
  };
  const pgrst202 = () =>
    new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }), { status: 404 });

  it('mit Figur schickt der Gastgeber ihre volle Kennung, ohne Figur fehlt das Feld', async () => {
    dir.dirTick(withFig(), 'ABCD');
    await flush();
    expect(calls()[0].body.p_avatar).toBe(`avatar.${FIG}`);
    await load();
    dir.dirTick(table(), 'EFGH');
    await flush();
    expect(calls()[1].body).not.toHaveProperty('p_avatar');
  });

  it('kennt der Server p_avatar noch nicht (PGRST202), gleich ohne und in dieser Sitzung nie mehr mit', async () => {
    const toast = (await import('../../src/ui/feedback')).toast as unknown as ReturnType<typeof vi.fn>;
    toast.mockClear();
    let n = 0;
    answer = () => (n++ === 0 ? pgrst202() : new Response(JSON.stringify({ gesperrt: [] }), { status: 200 }));
    const st = withFig();
    dir.dirTick(st, 'ABCD');
    await flush();
    const [first, again] = calls();
    expect(first.body.p_avatar).toBe(`avatar.${FIG}`);
    expect(again.body).not.toHaveProperty('p_avatar');
    // Sonst alles gleich wie im ersten Versuch
    expect({ ...first.body, p_avatar: undefined }).toEqual({ ...again.body, p_avatar: undefined });
    expect(toast).not.toHaveBeenCalled();
    await beat(st, 30_000);
    expect(calls()).toHaveLength(3);
    expect(calls()[2].body).not.toHaveProperty('p_avatar');
  });

  it('andere Ablehnungen wiederholen nicht', async () => {
    answer = () => new Response(JSON.stringify({ code: 'PGRST116' }), { status: 404 });
    dir.dirTick(withFig(), 'ABCD');
    await flush();
    expect(calls()).toHaveLength(1);
    answer = () => pgrst202();
    await load();
    dir.dirTick(table(), 'EFGH');
    await flush();
    // Ohne Figur gibt es nichts wegzulassen
    expect(calls()).toHaveLength(2);
  });
});

describe('W114 Nummer der Partie (p_since, p_n)', () => {
  const SINCE = 1_797_000_000_123;
  const FIG = cosmIds('avatar')[0].slice('avatar.'.length);
  function abend(since = SINCE, starts = 3): State {
    const st = table();
    st.rules.stake = 400;
    st.evening = { since, games: 0, starts, rows: [] };
    return st;
  }
  const tick = async (st: State) => {
    dir.dirTick(st, 'ABCD');
    await flush();
  };
  /** Server ohne diese Angaben */
  const kenntNicht = (...weg: string[]) =>
    fetchMock.mockImplementation(async (_: string, init: { body: string }) =>
      weg.some((k) => k in (JSON.parse(init.body) as object))
        ? new Response('{"code":"PGRST202"}', { status: 404 })
        : new Response('{"gesperrt":[]}'),
    );
  const felder = () => calls().map(({ body }) => ['p_since', 'p_n', 'p_avatar'].filter((k) => k in body));

  it('nur um Coins und nur mit bekanntem Beginn, krumme Zahlen kosten nicht den Eintrag', async () => {
    await tick(abend());
    expect(calls()[0].body).toMatchObject({ p_since: SINCE, p_n: 3 });
    const frei = abend();
    delete frei.rules.stake;
    const ohne = abend();
    delete ohne.evening;
    for (const st of [frei, ohne, abend(0), abend(1.5), abend(-1), abend(SINCE, 1.5), abend(SINCE, 100_001)]) {
      await load();
      fetchMock.mockClear();
      await tick(st);
      expect(felder(), JSON.stringify(st.evening)).toEqual([[]]);
    }
  });

  it('Nummer und Figur fallen unabhängig voneinander weg', async () => {
    const mitFigur = () => {
      const st = abend();
      st.players[0].cosm = { avatar: FIG };
      return st;
    };
    kenntNicht('p_n', 'p_since');
    const st = mitFigur();
    await tick(st);
    await beat(st, 10_000);
    expect(felder()).toEqual([['p_since', 'p_n', 'p_avatar'], ['p_avatar'], ['p_avatar']]);
    // Ohne Nummer gilt die Bestätigung wie bisher
    expect(dir.dirSure(st, 'ABCD', 0)).toBe('ok');

    await load();
    fetchMock.mockClear();
    kenntNicht('p_n', 'p_since', 'p_avatar');
    await tick(mitFigur());
    expect(felder()).toEqual([['p_since', 'p_n', 'p_avatar'], ['p_avatar'], []]);

    // Fiel ohne Einsatz nur die Figur weg, geht die Nummer später trotzdem mit
    await load();
    fetchMock.mockClear();
    kenntNicht('p_avatar');
    const lobby = mitFigur();
    delete lobby.rules.stake;
    await tick(lobby);
    lobby.rules.stake = 400;
    await beat(lobby, 10_000);
    expect(felder()).toEqual([['p_avatar'], [], ['p_since', 'p_n']]);
  });

  it('kommt die Antwort auf eine ältere Meldung zuletzt, ist offen, welche Nummer gilt', async () => {
    const st = abend();
    await tick(st);
    await beat(st, 10_000);
    const sure = () => dir.dirSure(st, 'ABCD', Date.now());
    expect(sure()).toBe('ok');
    const done: ((r: Response) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise<Response>((r) => done.push(r)));
    for (const on of [true, false, true]) {
      // Die kleinere wartet den Abstand ab, die höhere nicht
      if (!on) advance(6100);
      dir.dirNext(on);
      await tick(st);
    }
    expect(calls().map((c) => c.body.p_n as number)).toEqual([3, 3, 4, 3, 4]);
    // Die erste 4 ist bestätigt, danach ging aber noch zweimal etwas hinaus
    done[0](answer());
    await flush();
    expect(sure()).toBe('wait');
    done[2](answer());
    await flush();
    expect(sure()).toBe('ok');
    done[1](answer());
    await flush();
    expect(sure()).toBe('wait');
    // Bald noch einmal, dann ist es klar
    fetchMock.mockImplementation(async () => answer());
    await beat(st, 10_000);
    expect(sure()).toBe('ok');
  });
});

describe('Tor, Liste und Meldung', () => {
  it('ohne dirAllowed kein fetch', async () => {
    isApp.mockReturnValue(false);
    expect(dir.dirAllowed()).toBe(false);
    dir.dirTick(table(), 'ABCD');
    expect(await dir.listTables()).toEqual([]);
    expect(await dir.report('ABCD', 'Host', 'name')).toBe(false);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    isApp.mockReturnValue(true);
  });

  it('dirtest und Live-Adresse öffnen das Tor', async () => {
    isApp.mockReturnValue(false);
    mem.set('schnautz:dirtest', '"1"');
    expect(dir.dirAllowed()).toBe(true);
    mem.clear();
    vi.stubGlobal('location', { hostname: 'tnd00.github.io' });
    expect(dir.dirAllowed()).toBe(true);
    isApp.mockReturnValue(true);
  });

  it('listTables: HTTP 500 heißt leer, krumme Zeilen fallen weg', async () => {
    answer = () => new Response('x', { status: 500 });
    expect(await dir.listTables()).toEqual([]);
    const good = { code: 'ABCD', spiel: 'durak', frei: 2, plaetze: 4, laeuft: false, gastgeber: 'Host', kennung: 'k' };
    answer = () => new Response(JSON.stringify([good, { ...good, spiel: 'poker' }, { ...good, frei: '2' }, null]));
    expect(await dir.listTables()).toEqual([good]);
    expect(calls().at(-1)?.body).toEqual({ p_version: expect.any(String) });
    // W100: Im Browser fehlen Tische mit Einsatz, dort käme niemand hinein
    const stake = { ...good, stake: 100 };
    answer = () => new Response(JSON.stringify([stake, { ...good, stake: null }]));
    expect(await dir.listTables()).toHaveLength(2);
    isApp.mockReturnValue(false);
    mem.set('schnautz:dirtest', '"1"');
    expect(await dir.listTables()).toEqual([{ ...good, stake: null }]);
    isApp.mockReturnValue(true);
  });

  it('report schickt die Meldung mit eigenem Gerät', async () => {
    expect(await dir.report('ABCD', 'Host', 'spam', 'Gast')).toBe(true);
    expect(calls()[0]).toEqual({
      url: expect.stringMatching(/rpc\/meldung$/),
      body: { p_code: 'ABCD', p_name: 'Host', p_grund: 'spam', p_melder: 'ab'.repeat(8), p_gemeldet: 'Gast' },
    });
  });

  it('report unterscheidet „schon viel gemeldet“ von allem anderen, was schiefgeht', async () => {
    const mit = async (res: () => Response): Promise<boolean | null> => {
      answer = res;
      return dir.report('ABCD', 'Host', 'spam');
    };
    const err = (code: string, status: number) => () => new Response(JSON.stringify({ code }), { status });
    expect(await mit(() => new Response(null, { status: 204 }))).toBe(true);
    expect(await mit(err('42501', 403))).toBeNull();
    expect(await mit(err('22023', 400))).toBe(false);
    expect(await mit(() => new Response('kein JSON', { status: 502 }))).toBe(false);
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await mit(err('42501', 403))).toBe(false);
  });

  // W98: Postgres lehnt ein halbes Emoji ab, dann käme die ganze Meldung nicht an
  it('report und das Verzeichnis schicken nie ein halbes Emoji', async () => {
    const text = `${'x'.repeat(dir.REPORT_TEXT_MAX - 1)}😀`;
    expect(await dir.report('ABCD', 'Mia\ud83d', 'spam', 'Gast', text)).toBe(true);
    expect(calls()[0].body).toMatchObject({ p_name: 'Mia', p_text: 'x'.repeat(dir.REPORT_TEXT_MAX - 1) });
    // Die Datenbank nimmt höchstens 24 Zeichen, ein längerer Name darf die Meldung nicht verhindern
    expect(await dir.report('ABCD', `${'x'.repeat(23)}😀`, 'name')).toBe(true);
    expect(calls()[1].body).toMatchObject({ p_name: 'x'.repeat(23) });
    // Ein Tisch, den 2.27 mit so einem Namen gespeichert hat
    const st = table();
    st.players[0].name = 'Host\ud83d';
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(calls()[2].body).toMatchObject({ p_gastgeber: 'Host' });
  });
});

describe('W100 dirSure: kennt der Server die Konten am Tisch?', () => {
  const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
  function stake(): State {
    const st = table();
    st.rules.stake = 100;
    st.players.forEach((p, i) => !p.bot && (p.acc = ACC(i)));
    return st;
  }
  const tick = async (st: State) => {
    dir.dirTick(st, 'ABCD');
    await flush();
  };
  const sure = (st: State, from = Date.now()) => dir.dirSure(st, 'ABCD', from);

  it('erst eine Meldung, die 6 s nach dem Beginn als Gastgeber hinausging, zählt, davor verwirft der Server still', async () => {
    const st = stake();
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sure(st)).toBe('wait');
    advance(5900);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    advance(200);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sure(st)).toBe('ok');
    // Bestätigt heißt Ruhe bis zur nächsten Regelmeldung
    advance(20_000);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sagt der Server, dass er eine Meldung verworfen hat, zählt sie nicht, ihre Sperren schon', async () => {
    const st = stake();
    await tick(st);
    advance(6100);
    answer = () => new Response(JSON.stringify({ gesperrt: ['g'.repeat(16)], verworfen: true }));
    await tick(st);
    expect(sure(st)).toBe('wait');
    expect(st.ban).toContain('g'.repeat(16));
    // Bald noch einmal, nicht erst mit der nächsten Regelmeldung
    answer = () => new Response('{"gesperrt":[]}');
    advance(6100);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sure(st)).toBe('ok');
  });

  it('andere Konten, anderes Spiel, anderer Einsatz: wieder unklar, bis der Server es weiß', async () => {
    const st = stake();
    advance(1);
    await tick(st);
    advance(6100);
    await tick(st);
    for (const change of [
      () => (st.players[1].acc = ACC(7)),
      () => (st.game = 'durak'),
      () => (st.rules.stake = 200),
      () => st.players.splice(1, 1),
    ]) {
      expect(sure(st)).toBe('ok');
      change();
      expect(sure(st)).toBe('wait');
      await tick(st);
      expect(sure(st)).toBe('wait');
      advance(6100);
      await tick(st);
    }
    expect(sure(st)).toBe('ok');
  });

  it('gemessen wird ab der Antwort, nicht ab dem Absenden', async () => {
    const st = stake();
    await tick(st);
    advance(6100);
    let done = (_: Response): void => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (done = r)));
    st.players[1].acc = ACC(7);
    await tick(st);
    advance(4000);
    done(answer());
    await flush();
    expect(sure(st)).toBe('ok');
    st.players[1].acc = ACC(8);
    advance(3000);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    advance(3100);
    await tick(st);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('abgelehnt heißt nein, aber nur seit der Frage, eine Störung oder keine Antwort heißt warten', async () => {
    const st = stake();
    await tick(st);
    advance(6100);
    const from = Date.now() - 1;
    answer = () => new Response('{}', { status: 400 });
    await tick(st);
    expect(sure(st, from)).toBe('no');
    advance(10);
    expect(sure(st)).toBe('wait');
    answer = () => new Response('{}', { status: 500 });
    advance(30_000);
    const broken = Date.now() - 1;
    await tick(st);
    expect(sure(st, broken)).toBe('wait');
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    advance(6100);
    const later = Date.now();
    await tick(st);
    expect(sure(st, later)).toBe('wait');
    answer = () => new Response('{"gesperrt":[]}', { status: 200 });
    advance(6100);
    await tick(st);
    expect(sure(st, later)).toBe('ok');
  });

  it('ein neuer Stand (Übernahme) fängt von vorn an, ohne Verzeichnis gilt alles als bestätigt', async () => {
    const st = stake();
    await tick(st);
    advance(6100);
    await tick(st);
    expect(sure(st)).toBe('ok');
    const next = structuredClone(st);
    expect(sure(next)).toBe('wait');
    isApp.mockReturnValue(false);
    expect(sure(next)).toBe('ok');
    isApp.mockReturnValue(true);
  });

  it('testMs kürzt nur mit ?peerhost=', () => {
    for (const [search, ms] of [
      ['?peerhost=x&callms=0.1', 600],
      ['?callms=0.1', 6000],
      ['?peerhost=x', 6000],
      ['?peerhost=x&callms=-1', 6000],
    ] as const) {
      vi.stubGlobal('location', { hostname: 'localhost', search });
      expect(dir.testMs(6000), search).toBe(ms);
    }
  });
});

describe('Testmodus ohne Schreiben (W19, VITE_NO_LIVE=1)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('meldet und schließt keinen Tisch und schickt keine Meldung, die Liste liest weiter', async () => {
    vi.stubEnv('VITE_NO_LIVE', '1');
    const st = table();
    dir.dirTick(st, 'ABCD');
    dir.dirTick(st, 'ABCD', true);
    expect(await dir.report('ABCD', 'Host', 'spam')).toBe(false);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    answer = () => new Response('[]');
    expect(await dir.listTables()).toEqual([]);
    expect(calls().map((c) => c.url)).toEqual([expect.stringMatching(/rpc\/offene_tische$/)]);
  });

  it('ohne die Variable bleibt alles wie bisher', async () => {
    vi.stubEnv('VITE_NO_LIVE', '');
    dir.dirTick(table(), 'ABCD');
    await flush();
    expect(calls().map((c) => c.url)).toEqual([expect.stringMatching(/rpc\/tisch_melden$/)]);
  });
});
