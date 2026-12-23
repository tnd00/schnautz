/* Verzeichnis offener Tische (2.16): Melden, Drosseln, Schließen, Sperren aus der Antwort, Liste und Tor. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seatGuest } from '../../src/game/seats';
import { addBot, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { cosmIds } from '../../src/game/cosmetics';

vi.mock('../../src/net/host', () => ({ H: { dirOn: false }, hostCommit: vi.fn() }));
vi.mock('../../src/ui/native', () => ({ isApp: vi.fn(() => true) }));
vi.mock('../../src/net/device', () => ({ deviceHash: vi.fn(async () => 'ab'.repeat(8)), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/feedback', () => ({ toast: vi.fn() }));

const GAST = 'cd'.repeat(8);
const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };

type Dir = typeof import('../../src/net/directory');
let dir: Dir;
let H: { dirOn: boolean };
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
    advance(31_000);
    dir.dirTick(st, 'ABCD');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('erste Meldung schickt genau die elf Argumente an rpc/tisch_melden', async () => {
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
    advance(26_000);
    dir.dirTick(st, 'ABCD');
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
    advance(31_000);
    dir.dirTick(st, 'ABCD');
    await flush();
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

  it('abgelehnt oder ohne Antwort heißt nein, aber nur seit der Frage, danach geht es von selbst weiter', async () => {
    const st = stake();
    await tick(st);
    advance(6100);
    const from = Date.now() - 1;
    answer = () => new Response('{}', { status: 500 });
    await tick(st);
    expect(sure(st, from)).toBe('no');
    advance(10);
    expect(sure(st)).toBe('wait');
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    advance(6100);
    const later = Date.now();
    await tick(st);
    expect(sure(st, later)).toBe('wait');
    advance(5100);
    expect(sure(st, later)).toBe('no');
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
