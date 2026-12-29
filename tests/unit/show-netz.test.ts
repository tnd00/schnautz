/*
 * Spielshow am echten Gastgeber: Frist des Rads (src/net/show.ts), was bei Gästen ankommt, und was die Brücke der App schickt.
 * Die Beispiele evening-show-<zustand>.json (nur der Block `lobby.evening`) entstehen hier aus echten Nachrichten, neu schreiben mit
 * SHOW_FIX=1. Die Swift-App prüft an Kopien davon ihr Dekodieren.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flush, Leitung, peers, speicher, uhren, wait } from './draht-hilfe';

vi.mock('../../src/net/peerlib', async () => (await import('./draht-hilfe')).peerlib);
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8), deviceId: () => 'd-geraet' }));
vi.mock('../../src/ui/apply', async () => {
  const { App } = await import('../../src/ui/app');
  return { applyView: vi.fn((v: View) => (App.view = v)) };
});
vi.mock('../../src/ui/screens', () => ({
  setNet: vi.fn(),
  setWait: vi.fn(),
  showScreen: vi.fn(),
  screenNow: 'lobby',
}));
vi.mock('../../src/ui/dom', async (o) => ({ ...(await o<object>()), $: () => ({}) }));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));
vi.mock('../../src/ui/feedback', async (o) => ({
  ...(await o<object>()),
  toast: vi.fn(),
  annLeft: () => 0,
}));
/** `da`: das Stück des gezogenen Spiels ist geladen, `fehlt`: Es lässt sich nicht laden */
const stueck = vi.hoisted(() => ({ da: true, fehlt: false, geholt: [] as string[] }));
vi.mock('../../src/ui/game-ui', async (o) => ({
  ...(await o<object>()),
  gameMissing: () => !stueck.da,
  loadGame: async (g: string) => {
    stueck.geholt.push(g);
    if (stueck.fehlt) throw new Error('fehlt');
    stueck.da = true;
  },
}));

import '../../src/ui/pasch/index';
import '../../src/ui/schocken/index';
import '../../src/ui/romme/index';
import { LIVE } from './helpers';
import '../../src/ui/maumau/index';
import '../../src/ui/gier/index';
import '../../src/ui/bunt/index';
import '../../src/ui/cabo/index';
import { APP_VERSION } from '../../src/content/version';
import { quitPlayer } from '../../src/game/flow';
import * as lazyGames from '../../src/game/lazy-games';
import type { Action, Show, State, View } from '../../src/game/types';
import { asCommand, bridgeState, frame, initBridge, type BridgeShow } from '../../src/native/bridge';
import { BOTS } from '../../src/net/bots';
import { H, hostCommit, hostNew } from '../../src/net/host';
import { asSavedHost } from '../../src/net/protocol';
import { App } from '../../src/ui/app';
import { ende } from './show-hilfe';

const BEN = 'p-00000000000b';
const EVA = 'p-00000000000e';
const st = (): State => H.st!;
const show = (): Show => st().evening!.show!;
const brueck = (): BridgeShow => bridgeState().lobby!.evening.show!;
let ben: Leitung;
let posted: Record<string, unknown>[] = [];

async function kommt(name: string, pid: string): Promise<Leitung> {
  const l = new Leitung();
  peers.at(-1)!.emit('connection', l);
  await wait(0);
  l.hoert({ t: 'hello', pid, key: `k-${pid}`, name, v: APP_VERSION });
  await flush();
  return l;
}
const zug = async (l: Leitung, a: Action): Promise<void> => {
  l.hoert({ t: 'act', a });
  await flush();
};
/** Zeit vergeht, die Gäste melden sich wie sonst auch */
async function warte(ms: number, wer: Leitung[] = [ben]): Promise<void> {
  for (let t = 0; t < ms; t += 1000) {
    wer.forEach((l) => l.hoert({ t: 'ping' }));
    await wait(Math.min(1000, ms - t));
  }
}
const letzte = (l: Leitung): View => l.von('state').at(-1)!.s as View;

/** Der Gastgeber startet das gezogene Spiel */
async function los(): Promise<void> {
  expect(show().at).toBe('halt');
  frame.send({ t: 'act', a: { type: 'start' } });
  await flush();
  expect(show().at).toBe('spiel');
}
/** Vom Rad bis in die Lobby danach */
async function spiel(platz: Record<string, number>, mo?: Record<string, Record<string, number>>): Promise<void> {
  if (!show().next) frame.send({ t: 'spin' });
  await warte(6000);
  await los();
  ende(st(), platz, mo);
  hostCommit();
  await zug(ben, { type: 'ready' });
  frame.send({ t: 'act', a: { type: 'ready' } });
  await flush();
}

beforeEach(async () => {
  uhren();
  peers.length = 0;
  speicher();
  Object.assign(stueck, { da: true, fehlt: false, geholt: [] });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', {
    querySelectorAll: () => [],
    body: { classList: { toggle: () => undefined, contains: () => false } },
  });
  posted = [];
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  BOTS.hold = true;
  hostNew('Lena');
  App.code = 'SHOW';
  st().rules.fill = false;
  st().rules.turnSecs = 0;
  peers.at(-1)!.auf();
  await flush();
  ben = await kommt('Ben', BEN);
  frame.send({ t: 'show', of: 3 });
  await flush();
  expect(show().at).toBe('start');
});
afterEach(() => {
  if (H.hb) clearInterval(H.hb);
  H.hb = null;
  H.live = false;
  H.st = null;
  App.role = null;
  App.view = null;
  BOTS.hold = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Ablauf der Spielshow', () => {
  it('nach 6 Sekunden Rad sitzen alle in der Lobby mit dem Spiel, es beginnt erst, wenn der Gastgeber startet', async () => {
    await warte(30_000);
    // Das Rad dreht der Gastgeber
    expect(show().at).toBe('start');
    expect(letzte(ben).show).toBeUndefined();
    frame.send({ t: 'spin' });
    await flush();
    expect(letzte(ben)).toMatchObject({ phase: 'lobby', show: 6000, evening: { show: { at: 'rad', dreh: 1 } } });
    await warte(5000);
    expect(show().at).toBe('rad');
    // Neu gedreht läuft die Zeit neu
    frame.send({ t: 'spin' });
    await warte(5000);
    expect(show()).toMatchObject({ at: 'rad', neu: true });
    await warte(1000);
    expect(letzte(ben)).toMatchObject({ phase: 'lobby', evening: { show: { at: 'halt', next: st().game } } });
    expect(letzte(ben).show).toBeUndefined();
    // Auch wenn alle bereit sind, startet nichts
    await zug(ben, { type: 'ready' });
    frame.send({ t: 'act', a: { type: 'ready' } });
    await warte(120_000);
    expect(show().at).toBe('halt');
    expect(bridgeState().lobby!.seats.map((p) => p.ready)).toEqual([true, true]);
    await los();
    expect(letzte(ben)).toMatchObject({ phase: st().phase });
    expect(letzte(ben).show).toBeUndefined();
  });

  it('S4: Solange sich das Rad dreht, verbraucht ein zweiter Tipp das Neudrehen nicht', async () => {
    frame.send({ t: 'spin' });
    await warte(3000);
    frame.send({ t: 'spin' });
    await flush();
    expect(show()).toMatchObject({ at: 'rad', dreh: 1 });
    expect(show().neu).toBeUndefined();
    await warte(1000);
    frame.send({ t: 'spin' });
    await flush();
    expect(show()).toMatchObject({ at: 'rad', dreh: 2, neu: true });
  });

  it('nach dem Spiel wartet die Lobby, bis der Gastgeber dreht, auch wenn alle gestimmt haben', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    expect(show().at).toBe('wahl');
    expect(letzte(ben).show).toBeUndefined();
    const [a] = LIVE.filter((g) => !show().done.includes(g));
    await zug(ben, { type: 'vote', game: a });
    frame.send({ t: 'vote', game: a });
    await warte(300_000);
    expect(show().at).toBe('wahl');
    expect(brueck().wheel).toContainEqual({ game: a, weight: 3 });
    frame.send({ t: 'spin' });
    await flush();
    expect(show().at).toBe('rad');
    expect(st().votes).toEqual({ [App.me]: a, [BEN]: a });
    await warte(6000);
    await los();
    // Der Start einer Partie leert die Stimmen
    expect(st().votes).toBeUndefined();
  });

  it('P17: Wer bis nach dem Partieende über 75 Sekunden weg ist, sitzt mit seinen Sternen noch da, frei wird der Platz im Finale', async () => {
    const eva = await kommt('Eva', EVA);
    const platz = { [EVA]: 1, [BEN]: 2, [App.me]: 3 };
    const da = (): boolean => st().players.some((p) => p.id === EVA && !p.bot);
    const sterne = (): number | undefined => st().evening!.rows.find((r) => r.id === EVA)?.s;
    await spiel(platz);
    await zug(eva, { type: 'ready' });
    frame.send({ t: 'spin' });
    await warte(6000);
    await los();
    eva.close();
    await warte(110_000);
    expect([show().at, sterne()]).toEqual(['spiel', 3]);
    ende(st(), platz);
    hostCommit();
    await zug(ben, { type: 'ready' });
    frame.send({ t: 'act', a: { type: 'ready' } });
    // Treppe, Rad und Lobby mit dem gezogenen Spiel, der Herzschlag schlägt in jedem Teil mehrmals
    await warte(80_000);
    expect([show().at, sterne(), da()]).toEqual(['wahl', 6, true]);
    frame.send({ t: 'spin' });
    await warte(5000);
    expect([show().at, da()]).toEqual(['rad', true]);
    await warte(81_000);
    expect([show().at, da()]).toEqual(['halt', true]);
    await los();
    expect(da()).toBe(true);
    const neu = await kommt('Eva', EVA);
    expect(neu.von('welcome')).toMatchObject([{ pid: EVA }]);
    expect(st().players.find((p) => p.id === EVA)).toMatchObject({ name: 'Eva', online: true });
    expect([da(), sterne(), st().players.length]).toEqual([true, 6, 3]);
    // Am Ende des Abends gilt wieder die Frist der Lobby
    neu.close();
    await warte(80_000);
    ende(st(), platz);
    hostCommit();
    await zug(ben, { type: 'ready' });
    frame.send({ t: 'act', a: { type: 'ready' } });
    await flush();
    expect([show().at, sterne()! >= 9, da()]).toEqual(['finale', true, true]);
    await warte(6000);
    expect([show().at, sterne()! >= 9, da()]).toEqual(['finale', true, false]);
  });

  it('P17: Nach 10 Minuten ist auch in der Show Schluss, der Platz wird auf der nächsten Treppe frei, ganz allein wartet sie', async () => {
    const eva = await kommt('Eva', EVA);
    const da = (pid: string): boolean => st().players.some((p) => p.id === pid);
    /** Ein Spiel dauert `ms`, dann melden sich alle bereit, die noch da sind */
    const runde = async (ms: number, wer: Leitung[]): Promise<void> => {
      expect(show().at).toBe('spiel');
      await warte(ms, wer);
      ende(st(), { [EVA]: 1, [BEN]: 2, [App.me]: 3 });
      hostCommit();
      for (const l of wer) await zug(l, { type: 'ready' });
      frame.send({ t: 'act', a: { type: 'ready' } });
      await warte(6000, wer);
    };
    frame.send({ t: 'show', of: 7 });
    const dreh = async (wer: Leitung[]): Promise<void> => {
      frame.send({ t: 'spin' });
      await warte(6000, wer);
      await los();
    };
    await dreh([ben, eva]);
    eva.close();
    // Nach 9 Minuten sitzt sie noch da, und der Start des nächsten Spiels beginnt die Frist nicht neu
    await runde(540_000, [ben]);
    expect([show().at, da(EVA)]).toEqual(['wahl', true]);
    await dreh([ben]);
    await runde(60_000, [ben]);
    expect([show().at, da(EVA), da(BEN)]).toEqual(['wahl', false, true]);
    // Kommt sie doch noch, hat sie ihre Sterne
    const neu = await kommt('Eva', EVA);
    expect(st().evening!.rows.find((r) => r.id === EVA)).toMatchObject({ name: 'Eva', s: 6 });
    neu.close();
    ben.close();
    await dreh([]);
    await runde(660_000, []);
    expect([show().at, da(EVA), da(BEN)]).toEqual(['wahl', false, false]);
    expect(brueck().few).toBe(true);
  });

  it('P17: Vor dem ersten Rad wird ein verlassener Platz wie sonst nach 75 Sekunden frei', async () => {
    const eva = await kommt('Eva', EVA);
    eva.close();
    await warte(81_000);
    expect(show().at).toBe('start');
    expect(st().players.map((p) => p.id)).not.toContain(EVA);
  });

  it('das Rad holt das Stück des gezogenen Spiels gleich, fehlt es beim Start noch, holt der Start es nach', async () => {
    frame.send({ t: 'spin' });
    await flush();
    expect(stueck.geholt).toEqual([show().next]);
    await warte(6000);
    // Das Laden beim Drehen ist gescheitert, auch beim ersten Start noch
    Object.assign(stueck, { da: false, fehlt: true });
    frame.send({ t: 'act', a: { type: 'start' } });
    await flush();
    expect([show().at, st().phase]).toEqual(['halt', 'lobby']);
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'act', code: 'net.unavailable' });
    stueck.fehlt = false;
    await los();
    expect(stueck.geholt.slice(1)).toEqual([st().game, st().game]);
  });

  it('kennt der Kern das gezogene Spiel noch nicht, bleibt die Lobby stehen und dasselbe Spiel wartet', async () => {
    frame.send({ t: 'spin' });
    await warte(6000);
    const logik = vi.spyOn(lazyGames, 'logicOf').mockReturnValue(null);
    show().next = st().game = 'pasch';
    frame.send({ t: 'act', a: { type: 'start' } });
    await flush();
    expect([st().phase, show().at, show().next]).toEqual(['lobby', 'halt', 'pasch']);
    logik.mockRestore();
    await los();
    expect(st().game).toBe('pasch');
  });

  it('mit einem Menschen wartet die Show, kein Timer läuft weiter', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    quitPlayer(st(), BEN);
    hostCommit();
    await wait(60_000, 5000);
    expect([show().at, H.show, brueck().few]).toEqual(['wahl', 0, true]);
    frame.send({ t: 'spin' });
    await flush();
    expect(show().at).toBe('wahl');
  });

  it('füllt der Start mit KI auf, geht die Show nach dem Gehen des Zweiten allein weiter', async () => {
    Object.assign(st().rules, { fill: true, seats: 3 });
    await spiel({ [App.me]: 1, [BEN]: 2 });
    expect(st().players.filter((p) => p.bot)).toHaveLength(1);
    quitPlayer(st(), BEN);
    hostCommit();
    await flush();
    expect(show().at).toBe('wahl');
    frame.send({ t: 'spin' });
    await flush();
    expect(show()).toMatchObject({ at: 'rad', ki: true });
    await warte(6000);
    await los();
    // Der Start hat den Platz wieder aufgefüllt, alle KIs beginnen bei null
    const kis = st().players.filter((p) => p.bot);
    expect(kis).toHaveLength(2);
    for (const k of kis) expect(st().evening!.rows.find((r) => r.id === k.id)?.s).toBe(0);
    // Neuladen mitten im Spiel: Das Zählwerk der KI ist gespeichert
    const saved = asSavedHost(JSON.parse(JSON.stringify({ code: App.code, me: App.me, st: st(), ts: Date.now() })));
    expect(saved?.st.mo?.k?.alle).toBe(true);
  });

  it('nach dem Fortsetzen läuft die Frist neu an, ein alter Timer trifft den neuen Tisch nie', async () => {
    frame.send({ t: 'spin' });
    await flush();
    const alt = st();
    const neu = structuredClone(alt);
    H.st = neu;
    await warte(3000);
    hostCommit();
    expect(H.show - Date.now()).toBe(6000);
    await warte(5000);
    expect(alt.evening!.show!.at).toBe('rad');
    expect(neu.evening!.show!.at).toBe('rad');
    await warte(1000);
    expect(neu.evening!.show!.at).toBe('halt');
    expect(alt.evening!.show!.at).toBe('rad');
  });

  it('ein Gast, der von der Show nichts weiß, kommt mit „bereit“ bis zum Finale', async () => {
    const phasen = (): string[] => ben.von('state').map((m) => (m.s as View).phase);
    for (let i = 0; i < 3; i++) {
      frame.send({ t: 'spin' });
      await warte(6000);
      expect(phasen().at(-1)).toBe('lobby');
      await los();
      expect(phasen().at(-1)).toBe(st().phase);
      ende(st(), { [App.me]: 1, [BEN]: 2 });
      hostCommit();
      expect(phasen().at(-1)).toBe('over');
      // Nach dem Ergebnisblatt heißt der Knopf anders, mehr merkt er nicht
      expect(letzte(ben).eve?.[3]).toBe(1);
      frame.send({ t: 'act', a: { type: 'ready' } });
      await zug(ben, { type: 'ready' });
      expect(phasen().at(-1)).toBe('lobby');
    }
    expect(show().at).toBe('finale');
    expect(letzte(ben).evening!.show!.win).toEqual([App.me]);
  });
});

describe('Spielshow in der Brücke', () => {
  it('nimmt nur gültige Befehle an', () => {
    for (const c of [
      ...[
        { t: 'show', of: 0 },
        { t: 'show', of: 7 },
        { t: 'show', of: 5, off: ['pasch'] },
        { t: 'spin' },
        { t: 'finale' },
      ],
      ...[
        { t: 'showset', of: 7 },
        { t: 'showset', off: [] },
        { t: 'showset', of: 5, off: ['pasch', 'cabo'] },
      ],
    ])
      expect(asCommand(c)).toEqual(c);
    for (const of of [1, 4, '5', null, undefined]) expect(asCommand({ t: 'show', of })).toBeNull();
    for (const x of [{}, { of: 0 }, { of: 4 }, { of: 4, off: [] }, { off: 'pasch' }, { off: null }, { of: 7, off: {} }])
      expect(asCommand({ t: 'showset', ...x }), JSON.stringify(x)).toBeNull();
    // Ein Spiel, das es im Web noch nicht gibt, fällt nur aus der Liste
    expect(asCommand({ t: 'show', of: 3, off: ['skat', 'pasch', 7] })).toEqual({ t: 'show', of: 3, off: ['pasch'] });
    expect(asCommand({ t: 'weiter' })).toBeNull();
    for (const [datei, cmd] of [
      ['befehl-show-off.json', { t: 'show', of: 5, off: ['pasch'] }],
      ['befehl-showset.json', { t: 'showset', of: 7, off: [] }],
    ] as const)
      expect(
        asCommand(JSON.parse(readFileSync(new URL(`../fixtures/bridge/${datei}`, import.meta.url), 'utf8'))),
      ).toEqual(cmd);
  });

  it('nimmt Spiele vom Rad, ändert die Länge und sagt, was nicht geht', async () => {
    initBridge();
    const zuletzt = async (x: object): Promise<unknown> => {
      posted.length = 0;
      frame.send(x);
      await flush();
      const e = posted.filter((m) => m.e === 'error').at(-1);
      return e ? [e.op, e.code, e.text] : null;
    };
    const nur = (...an: string[]) => LIVE.filter((g) => !an.includes(g));
    expect(await zuletzt({ t: 'showset', off: nur('durak', 'cabo') })).toBeNull();
    expect(brueck().off).toEqual(nur('durak', 'cabo'));
    expect(
      brueck()
        .wheel.map((w) => w.game)
        .sort(),
    ).toEqual(['cabo', 'durak']);
    expect(letzte(ben).evening!.show!.off).toEqual(brueck().off);
    expect(await zuletzt({ t: 'showset', off: nur('durak') })).toEqual([
      ...['showset', 'show.least', 'Zwei Spiele müssen aufs Rad.'],
    ]);
    expect(await zuletzt({ t: 'show', of: 3, off: nur() })).toEqual(['show', 'show.least', expect.any(String)]);
    for (let i = 0; i < 3; i++) {
      if (i) expect(await zuletzt({ t: 'showset', of: 7 })).toBeNull();
      await spiel({ [App.me]: 1, [BEN]: 2 });
    }
    expect(brueck()).toMatchObject({ of: 7, at: 'wahl' });
    expect(await zuletzt({ t: 'showset', of: 3 })).toEqual(['showset', 'show.length', expect.any(String)]);
    // Zu „Nur ein Spiel“: Die Sterne sind weg, der Abend bleibt
    expect(await zuletzt({ t: 'show', of: 0 })).toBeNull();
    expect(await zuletzt({ t: 'act', a: { type: 'game', game: 'durak' } })).toBeNull();
    expect(await zuletzt({ t: 'act', a: { type: 'rules', rules: { fixed: true } } })).toBeNull();
    expect(bridgeState().lobby).toMatchObject({ evening: { games: 3 } });
    expect(bridgeState().lobby!.evening.show).toBeUndefined();
    expect(st().rules.fixed).toBe(true);
  });

  it('sagt dem Gastgeber, warum es allein nicht losgeht', async () => {
    expect(bridgeState().lobby).toMatchObject({ canStart: true, startWhy: '' });
    quitPlayer(st(), BEN);
    hostCommit();
    await flush();
    expect(bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'show.few' });
  });

  it('schickt in jedem Zustand, was im Vertrag steht', async () => {
    // Damit die Beispiele gleich bleiben
    let z = 0.37;
    vi.spyOn(Math, 'random').mockImplementation(() => (z = (z * 7.13 + 0.29) % 1));
    const eva = await kommt('Eva', EVA);
    frame.send({ t: 'act', a: { type: 'addbot' } });
    await flush();
    const ki = st().players.find((p) => p.bot)!;
    st().evening!.since = 1_798_300_000_000;
    // Feste Kennungen für Gastgeber und KI
    const beispiel = (zustand: Show['at']): Record<string, unknown> => {
      expect(show().at).toBe(zustand);
      const text = JSON.stringify(bridgeState().lobby!.evening)
        .replaceAll(App.me, 'h-lena')
        .replaceAll(ki.id, 'b-00000000002a')
        .replaceAll(ki.name, 'Kalle');
      return JSON.parse(text) as Record<string, unknown>;
    };
    const DIR = new URL('../fixtures/bridge/', import.meta.url);
    const pruefe = (zustand: Show['at'], name: string = zustand): BridgeShow => {
      const ist = beispiel(zustand);
      const datei = new URL(`evening-show-${name}.json`, DIR);
      if (process.env.SHOW_FIX) writeFileSync(datei, `${JSON.stringify(ist, null, 2)}\n`);
      expect(ist, zustand).toEqual(JSON.parse(readFileSync(datei, 'utf8')));
      return brueck();
    };
    const wer = [ben, eva];
    const bereit = async (): Promise<void> => {
      for (const l of wer) await zug(l, { type: 'ready' });
      frame.send({ t: 'act', a: { type: 'ready' } });
      await flush();
    };

    await zug(ben, { type: 'vote', game: 'pasch' });
    const start = pruefe('start');
    expect(start).toEqual({
      of: 3,
      played: [],
      at: 'start',
      wheel: LIVE.map((game) => ({ game, weight: game === 'pasch' ? 2 : 1 })),
      spin: 0,
      canRespin: false,
      off: [],
      few: false,
      ki: false,
      bonus: [],
    });
    const zeilen = () => bridgeState().lobby!.evening.rows;
    expect(zeilen().map((r) => [r.stars, r.newStars])).toEqual([
      [0, undefined],
      [0, undefined],
      [0, undefined],
      [undefined, undefined],
    ]);

    frame.send({ t: 'spin' });
    await flush();
    const rad = pruefe('rad');
    expect(rad).toMatchObject({ secs: 6, next: st().game, spin: 1, canRespin: true });
    expect(rad.wheel).toHaveLength(LIVE.length);
    expect(rad.pos).toBeGreaterThan(0);
    await warte(6000, wer);
    // Die Lobby danach: das gezogene Spiel, seine Stimmen und wer bereit ist
    await zug(ben, { type: 'ready' });
    const lobby = pruefe('halt', 'lobby');
    expect(lobby).toMatchObject({ next: st().game, canRespin: true, spin: 1 });
    expect(lobby.secs).toBeUndefined();
    await los();
    // Mitten in der Partie gibt es keinen Lobby-Block, den Zustand sieht nur, wer neu dazukommt
    frame.send({ t: 'act', a: { type: 'tolobby' } });
    await flush();
    const halt = pruefe('halt');
    expect(halt).toMatchObject({ next: st().game, canRespin: true, played: [] });
    expect(halt.wheel.map((w) => w.game)).not.toContain(st().game);
    expect(halt.secs).toBeUndefined();

    frame.send({ t: 'act', a: { type: 'start' } });
    await flush();
    ende(st(), { [ki.id]: 1, [App.me]: 2, [BEN]: 3, [EVA]: 4 }, { [BEN]: { bombe: 2, spion: 1 }, [EVA]: { s31: 3 } });
    await bereit();
    const wahl = pruefe('wahl');
    expect(wahl).toMatchObject({ result: { first: [App.me], last: [EVA] }, bonus: [], canRespin: false });
    expect(wahl.next).toBeUndefined();
    expect(wahl.wheel.map((w) => w.game)).toEqual(LIVE.filter((g) => g !== wahl.played[0]));
    expect(zeilen().map((r) => [r.stars, r.newStars])).toEqual([
      [3, 3],
      [2, 2],
      [1, 1],
      [undefined, undefined],
    ]);
    await wait(3000);
    expect(brueck().secs).toBeUndefined();

    await zug(eva, { type: 'heart', to: BEN });
    frame.send({ t: 'finale' });
    await flush();
    const finale = pruefe('finale');
    expect(finale.bonus).toHaveLength(3);
    expect(finale.winners!.length).toBeGreaterThan(0);
    expect(finale.wheel).toEqual([]);
    // Die Bonussterne sind in `stars` schon drin
    const bonus = (id: string): number => finale.bonus.filter((b) => b.ids.includes(id)).length;
    expect(zeilen().map((r) => (r.stars ?? 0) - bonus(r.id))).toEqual([3, 2, 1, 0]);

    // Allein gegen die KI: Sie steht auf der Treppe, zählt als Erste und gewinnt
    quitPlayer(st(), BEN);
    quitPlayer(st(), EVA);
    frame.send({ t: 'show', of: 3 });
    frame.send({ t: 'spin' });
    await warte(6000);
    await los();
    ende(st(), { [ki.id]: 1, [App.me]: 2 });
    frame.send({ t: 'act', a: { type: 'ready' } });
    await flush();
    const solo = pruefe('wahl', 'allein-wahl');
    expect(solo).toMatchObject({ few: false, ki: true, result: { first: [ki.id], last: [App.me] } });
    const dran = zeilen().filter((r) => r.stars !== undefined);
    expect(dran.map((r) => [r.bot, r.stars, r.newStars])).toEqual([
      [false, 0, 0],
      [true, 2, 2],
    ]);
    frame.send({ t: 'finale' });
    await flush();
    expect(pruefe('finale', 'allein-finale')).toMatchObject({ ki: true, winners: [ki.id] });
  });

  it('allein mit KI bleibt die Show nicht stehen, ganz allein schon', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    frame.send({ t: 'act', a: { type: 'addbot' } });
    quitPlayer(st(), BEN);
    hostCommit();
    await flush();
    expect(brueck()).toMatchObject({ at: 'wahl', few: false, ki: false });
    frame.send({ t: 'spin' });
    await flush();
    expect(show()).toMatchObject({ at: 'rad', ki: true });
    // Die KI geht beim Rad: Es hält wie sonst an und die Lobby sagt, warum es nicht weitergeht
    frame.send({ t: 'act', a: { type: 'rmbot', id: st().players.find((p) => p.bot)!.id } });
    await flush();
    await warte(6000, []);
    expect(brueck()).toMatchObject({ at: 'halt', few: true });
    expect(bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'show.few' });
  });
});
