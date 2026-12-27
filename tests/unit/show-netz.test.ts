/*
 * Spielshow am echten Gastgeber: Fristen (src/net/show.ts), was bei Gästen ankommt, und was die Brücke der App schickt.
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
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));
vi.mock('../../src/ui/feedback', async (o) => ({
  ...(await o<object>()),
  showReject: vi.fn(),
  toast: vi.fn(),
  annLeft: () => 0,
}));
const stueck = vi.hoisted(() => ({ fehlt: false, dauert: 0 }));
vi.mock('../../src/ui/game-ui', async (o) => ({
  ...(await o<object>()),
  gameMissing: () => false,
  loadGame: async () => {
    if (stueck.dauert) await new Promise((r) => setTimeout(r, stueck.dauert));
    if (stueck.fehlt) throw new Error('fehlt');
  },
}));

import '../../src/ui/pasch/index';
import '../../src/ui/schocken/index';
import '../../src/ui/romme/index';
import { LIVE } from './helpers';
import '../../src/ui/maumau/index';
import '../../src/ui/gier/index';
import '../../src/ui/cabo/index';
import { APP_VERSION } from '../../src/content/version';
import { quitPlayer } from '../../src/game/flow';
import * as lazyGames from '../../src/game/lazy-games';
import type { Action, Show, State, View } from '../../src/game/types';
import { asCommand, bridgeState, frame, type BridgeShow } from '../../src/native/bridge';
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

/** Vom Rad bis in die Lobby danach */
async function spiel(platz: Record<string, number>, mo?: Record<string, Record<string, number>>): Promise<void> {
  if (show().at !== 'rad') frame.send({ t: 'act', a: { type: 'start' } });
  await warte(9000);
  expect(show().at).toBe('spiel');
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
  Object.assign(stueck, { fehlt: false, dauert: 0 });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { querySelectorAll: () => [], body: { classList: { toggle: () => undefined } } });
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

describe('Fristen der Spielshow', () => {
  it('nach 9 Sekunden Rad beginnt das Spiel von selbst, alle sehen die Zeit', async () => {
    await warte(30_000);
    // Das erste Rad dreht der Gastgeber
    expect(show().at).toBe('start');
    expect(letzte(ben).show).toBeUndefined();
    frame.send({ t: 'spin' });
    await flush();
    expect(show().at).toBe('rad');
    expect(letzte(ben)).toMatchObject({ phase: 'lobby', show: 9000, evening: { show: { at: 'rad', dreh: 1 } } });
    await warte(8000);
    expect(show().at).toBe('rad');
    // Neu gedreht läuft die Zeit neu
    frame.send({ t: 'spin' });
    await warte(8000);
    expect(show()).toMatchObject({ at: 'rad', neu: true });
    await warte(1000);
    expect(show().at).toBe('spiel');
    expect(st().phase).not.toBe('lobby');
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

  it('nach dem Spiel 6 Sekunden Treppe und 15 zum Abstimmen, dann dreht es', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    expect(show().at).toBe('wahl');
    expect(letzte(ben).show).toBe(21_000);
    await warte(20_000);
    expect(show().at).toBe('wahl');
    await warte(1000);
    expect(show().at).toBe('rad');
    await warte(9000);
    expect(show().at).toBe('spiel');
  });

  it('alle übersprungen: die 15 Sekunden beginnen sofort. Alle gestimmt: es dreht gleich, aber nie vor dem Ende der Treppe', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    await zug(ben, { type: 'weiter' });
    expect(letzte(ben).show).toBe(21_000);
    await warte(2000);
    frame.send({ t: 'weiter' });
    await flush();
    expect(letzte(ben).show).toBe(15_000);
    const offen = LIVE.filter((g) => !show().done.includes(g));
    // Eine Stimme für das eben gespielte Spiel steht auf keinem Feld und zählt nicht als gestimmt
    await zug(ben, { type: 'vote', game: show().done[0] });
    frame.send({ t: 'vote', game: offen[0] });
    await warte(1000);
    expect(show().at).toBe('wahl');
    await zug(ben, { type: 'vote', game: offen[1] });
    await wait(1);
    expect(show().at).toBe('rad');
    expect(offen).toContain(show().next);

    await spiel({ [App.me]: 1, [BEN]: 2 });
    const rest = offen.filter((g) => !show().done.includes(g));
    await zug(ben, { type: 'vote', game: rest[0] });
    frame.send({ t: 'vote', game: rest[0] });
    await flush();
    expect(letzte(ben).show).toBe(6000);
    // Eine zurückgenommene Stimme gibt die Zeit zurück
    await zug(ben, { type: 'vote', game: null });
    expect(letzte(ben).show).toBe(21_000);
    await zug(ben, { type: 'vote', game: rest[0] });
    await warte(5000);
    expect(show().at).toBe('wahl');
    await warte(1000);
    expect(show().at).toBe('rad');
  });

  it('wer weg oder offline ist, hält Treppe und Abstimmen nicht auf', async () => {
    const eva = await kommt('Eva', EVA);
    await spiel({ [App.me]: 1, [BEN]: 2, [EVA]: 3 });
    // Eva hat sich nie bereit gemeldet, erst ohne ihre Verbindung geht es weiter
    expect(st().phase).toBe('over');
    eva.close();
    await flush();
    expect(show().at).toBe('wahl');
    await zug(ben, { type: 'weiter' });
    frame.send({ t: 'weiter' });
    await flush();
    expect(letzte(ben).show).toBe(15_000);
    st().players.find((p) => p.id === BEN)!.away = true;
    frame.send({ t: 'vote', game: LIVE.find((g) => !show().done.includes(g))! });
    await warte(1000);
    expect(show().at).toBe('rad');
    // Ihr Platz bleibt beim Start trotzdem stehen
    await warte(8000);
    expect(show().at).toBe('spiel');
    expect(st().players.map((p) => p.id)).toContain(EVA);
  });

  it('P17: Wer bis nach dem Partieende über 75 Sekunden weg ist, sitzt mit seinen Sternen noch da, frei wird der Platz im Finale', async () => {
    const eva = await kommt('Eva', EVA);
    const platz = { [EVA]: 1, [BEN]: 2, [App.me]: 3 };
    const da = (): boolean => st().players.some((p) => p.id === EVA && !p.bot);
    const sterne = (): number | undefined => st().evening!.rows.find((r) => r.id === EVA)?.s;
    await spiel(platz);
    await zug(eva, { type: 'ready' });
    eva.close();
    await warte(30_000);
    expect([show().at, sterne()]).toEqual(['spiel', 3]);
    await warte(80_000);
    ende(st(), platz);
    hostCommit();
    await zug(ben, { type: 'ready' });
    frame.send({ t: 'act', a: { type: 'ready' } });
    // Treppe, Abstimmen und Rad, der Herzschlag schlägt in jedem Teil mehrmals
    await warte(20_000);
    expect([show().at, sterne(), da()]).toEqual(['wahl', 6, true]);
    await warte(8000);
    expect([show().at, da()]).toEqual(['rad', true]);
    await warte(5000);
    expect([show().at, da()]).toEqual(['spiel', true]);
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

  it('P17: Nach 10 Minuten ist auch in der Show Schluss, der Platz wird auf der nächsten Treppe frei, zu zweit hält sie an', async () => {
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
    frame.send({ t: 'spin' });
    await warte(9000);
    eva.close();
    // Nach 9 Minuten sitzt sie noch da, und der Start des nächsten Spiels beginnt die Frist nicht neu
    await runde(540_000, [ben]);
    expect([show().at, da(EVA)]).toEqual(['wahl', true]);
    await warte(24_000);
    await runde(60_000, [ben]);
    expect([show().at, da(EVA), da(BEN)]).toEqual(['wahl', false, true]);
    // Kommt sie doch noch, hat sie ihre Sterne
    const neu = await kommt('Eva', EVA);
    expect(st().evening!.rows.find((r) => r.id === EVA)).toMatchObject({ name: 'Eva', s: 6 });
    neu.close();
    ben.close();
    await warte(24_000, []);
    await runde(660_000, []);
    expect([show().at, da(EVA), da(BEN)]).toEqual(['halt', false, false]);
  });

  it('P17: Vor dem ersten Rad wird ein verlassener Platz wie sonst nach 75 Sekunden frei', async () => {
    const eva = await kommt('Eva', EVA);
    eva.close();
    await warte(81_000);
    expect(show().at).toBe('start');
    expect(st().players.map((p) => p.id)).not.toContain(EVA);
  });

  it('fehlt das Stück beim Start, wartet das Rad darauf, kommt es nicht, hält die Show an', async () => {
    stueck.dauert = 9000;
    frame.send({ t: 'spin' });
    await warte(17_000);
    expect(show().at).toBe('rad');
    await warte(1000);
    expect(show().at).toBe('spiel');
    frame.send({ t: 'act', a: { type: 'tolobby' } });
    await flush();
    expect(show().at).toBe('halt');
    // Auch ein Start, den der Kern ablehnt, bleibt nicht am Rad hängen
    frame.send({ t: 'spin' });
    await flush();
    st().rules.seats = 8;
    for (let i = 0; i < 7; i++) st().players.push({ ...structuredClone(st().players[1]), id: `x${i}`, name: `X${i}` });
    await warte(19_000);
    expect(show().at).toBe('halt');
    expect(show().next).toBe(st().game);
    expect(letzte(ben).evening?.show?.at).toBe('halt');
  });

  it('scheitert das Laden, beginnt nichts mit halbem Stück', async () => {
    stueck.fehlt = true;
    frame.send({ t: 'spin' });
    await flush();
    const logik = vi.spyOn(lazyGames, 'logicOf').mockReturnValue(null);
    show().next = st().game = 'pasch';
    await warte(9000);
    expect(st().phase).toBe('lobby');
    expect(show()).toMatchObject({ at: 'halt', next: 'pasch' });
    expect(letzte(ben).show).toBeUndefined();
    // Später noch einmal: dasselbe Spiel beginnt
    logik.mockRestore();
    stueck.fehlt = false;
    frame.send({ t: 'act', a: { type: 'start' } });
    await flush();
    expect(show().at).toBe('spiel');
    expect(st().game).toBe('pasch');
  });

  it('mit einem Menschen hält die Show an, kein Timer läuft weiter', async () => {
    await spiel({ [App.me]: 1, [BEN]: 2 });
    quitPlayer(st(), BEN);
    hostCommit();
    await flush();
    expect(show().at).toBe('halt');
    expect(H.show).toBe(0);
    await wait(60_000, 5000);
    expect(show().at).toBe('halt');
  });

  it('füllt der Start mit KI auf, geht die Show nach dem Gehen des Zweiten von selbst allein weiter', async () => {
    Object.assign(st().rules, { fill: true, seats: 3 });
    await spiel({ [App.me]: 1, [BEN]: 2 });
    expect(st().players.filter((p) => p.bot)).toHaveLength(1);
    quitPlayer(st(), BEN);
    hostCommit();
    await flush();
    expect(show().at).toBe('wahl');
    await warte(21_000);
    expect(show()).toMatchObject({ at: 'rad', ki: true });
    await warte(9000);
    expect(show().at).toBe('spiel');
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
    expect(H.show - Date.now()).toBe(9000);
    await warte(8000);
    expect(alt.evening!.show!.at).toBe('rad');
    expect(neu.evening!.show!.at).toBe('rad');
    await warte(1000);
    expect(neu.evening!.show!.at).toBe('spiel');
    expect(alt.evening!.show!.at).toBe('rad');
  });

  it('ein Gast, der von der Show nichts weiß, kommt mit „bereit“ bis zum Finale', async () => {
    const phasen = (): string[] => ben.von('state').map((m) => (m.s as View).phase);
    for (let i = 0; i < 3; i++) {
      if (!i) frame.send({ t: 'spin' });
      await warte(30_000);
      expect(show().at, `Spiel ${i + 1}`).toBe('spiel');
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
    for (const c of [{ t: 'show', of: 0 }, { t: 'show', of: 7 }, { t: 'spin' }, { t: 'finale' }, { t: 'weiter' }])
      expect(asCommand(c)).toEqual(c);
    for (const of of [1, 4, '5', null, undefined]) expect(asCommand({ t: 'show', of })).toBeNull();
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
    expect(rad).toMatchObject({ secs: 9, next: st().game, spin: 1, canRespin: true });
    expect(rad.wheel).toHaveLength(LIVE.length);
    expect(rad.pos).toBeGreaterThan(0);
    await warte(9000, wer);
    // Mitten in der Partie gibt es keinen Lobby-Block, den Zustand sieht nur, wer neu dazukommt
    expect(show().at).toBe('spiel');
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
    expect(wahl).toMatchObject({ secs: 21, result: { first: [App.me], last: [EVA] }, bonus: [], canRespin: false });
    expect(wahl.next).toBeUndefined();
    expect(wahl.wheel.map((w) => w.game)).toEqual(LIVE.filter((g) => g !== wahl.played[0]));
    expect(zeilen().map((r) => [r.stars, r.newStars])).toEqual([
      [3, 3],
      [2, 2],
      [1, 1],
      [undefined, undefined],
    ]);
    await wait(3000);
    expect(brueck().secs).toBe(18);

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
    await flush();
    await warte(9000);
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
    await warte(21_000);
    expect(show()).toMatchObject({ at: 'rad', ki: true });
    // Die KI geht beim Rad: Es hält an und sagt, warum
    frame.send({ t: 'act', a: { type: 'rmbot', id: st().players.find((p) => p.bot)!.id } });
    await flush();
    expect(brueck()).toMatchObject({ at: 'halt', few: true });
    expect(bridgeState().lobby).toMatchObject({ canStart: false, startWhy: 'show.few' });
  });
});
