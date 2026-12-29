/*
 * Musik am Tisch hört auf das Spiel (GameUI.music): Stille nach „Futsch“ und die Trommel, die mit der Tischmusik läuft.
 * Hier steht nur die Musik selbst, was Gier will, prüft gier-klang.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GAMES } from '../../src/game/games';
import type { GameKind } from '../../src/game/types';

const param = () => ({ value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() });
type Gain = { gain: ReturnType<typeof param>; connect: ReturnType<typeof vi.fn> };
const gains: Gain[] = [];
type Quelle = { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; loopStart: number; loopEnd: number };
/** Laufende Schleifen in der Reihenfolge ihres Starts, zuerst die Tischmusik, danach je Trommel eine */
const quellen: Quelle[] = [];
const ac = {
  state: 'running',
  currentTime: 0,
  createGain: () => {
    const g = { connect: vi.fn(), disconnect: vi.fn(), gain: param(), context: ac };
    gains.push(g);
    return g;
  },
  createBufferSource: () => {
    const q = { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), loopStart: 0, loopEnd: 0 };
    quellen.push(q);
    return q;
  },
  decodeAudioData: () => Promise.resolve({}),
};
type Wunsch = { still: boolean; drum?: { gain: number; who: string } };
const look = { ingame: true, lobby: true, tischmusik: true, wunsch: undefined as Wunsch | undefined };
const App = { muted: false, view: { game: 'gier' } as { game: string } | null };
const MUSIC_PAUSE = { on: false };
const MUSIC_FAV = { piece: '' };

vi.mock('../../src/ui/sound', () => ({
  audio: () => ac,
  master: () => ({}),
  get MUSIC_FAV() {
    return MUSIC_FAV;
  },
  MUSIC_HALL: { on: false },
  get MUSIC_PAUSE() {
    return MUSIC_PAUSE;
  },
  sfx: vi.fn(),
  sfxCount: () => 0,
  unlockAudio: vi.fn(),
}));
vi.mock('../../src/ui/game-ui', () => ({
  lazyUI: (g: string) => (g === 'gier' ? { music: () => look.wunsch } : null),
}));
vi.mock('../../src/ui/app', () => ({
  get App() {
    return App;
  },
}));
vi.mock('../../src/ui/ceremony', () => ({ ZER: { on: false } }));
vi.mock('../../src/ui/dom', () => ({ $: () => ({ hidden: !look.lobby }) }));
vi.mock('../../src/ui/screens', () => ({ screenNow: 'lobby' }));
vi.mock('../../src/ui/native', () => ({ isApp: () => true }));
vi.mock('../../src/ui/prefs', () => ({
  prefs: () => ({ music: true, musicTable: look.tischmusik, musicVol: 1, tableVol: 0.6 }),
}));

const trommel = (gain: number, who = 'p1'): Wunsch => ({ still: false, drum: { gain, who } });
/** Musik abgleichen und sagen, wie laut die Tischmusik danach werden soll */
async function laut(): Promise<number | undefined> {
  const { sync } = await import('../../src/ui/music');
  sync();
  await vi.advanceTimersByTimeAsync(50);
  // Der Ausgang der Musik ist der erste Regler dieses Tests, danach kommen Quelle und Trommel
  return gains[0]?.gain.setTargetAtTime.mock.lastCall?.[0] as number | undefined;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  gains.length = 0;
  quellen.length = 0;
  ac.currentTime = 0;
  Object.assign(look, { ingame: true, lobby: true, tischmusik: true, wunsch: undefined });
  Object.assign(App, { muted: false, view: { game: 'gier' } });
  MUSIC_PAUSE.on = false;
  MUSIC_FAV.piece = '';
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener: () => undefined,
    body: { classList: { contains: () => look.ingame } },
  });
  vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('schweigt, solange das Spiel es will, und kommt danach von selbst wieder', async () => {
  const normal = await laut();
  expect(normal).toBeGreaterThan(0);
  look.wunsch = { still: true };
  expect(await laut()).toBe(0);
  look.wunsch = { still: false };
  expect(await laut()).toBe(normal);
});

it('neu geladen mitten in der Stille: Die Musik beginnt stumm und kommt mit der nächsten Runde', async () => {
  look.wunsch = { still: true };
  expect(await laut()).toBe(0);
  look.wunsch = { still: false };
  expect(await laut()).toBeGreaterThan(0);
});

it('Spielwechsel oder kein Tisch mehr: die Stille bleibt nicht hängen', async () => {
  const normal = await laut();
  look.wunsch = { still: true };
  expect(await laut()).toBe(0);
  App.view = { game: 'pasch' };
  gains.length = 0;
  expect(await laut()).toBe(normal);
  // In der Lobby gilt der Wunsch des Tisches nicht, auch wenn die alte Ansicht noch da ist
  App.view = { game: 'gier' };
  look.ingame = false;
  gains.length = 0;
  expect(await laut()).toBeGreaterThan(0);
});

it('die Trommel wird mit jeder Karte lauter, ohne neu zu beginnen, und hängt an der Tischmusik', async () => {
  look.wunsch = trommel(0.15);
  await laut();
  expect(quellen).toHaveLength(2);
  // Ausgang der Musik, Quelle der Musik, Ausgang der Trommel, Quelle der Trommel
  const g = gains[2];
  expect(g.connect).toHaveBeenCalledWith(gains[0]);
  expect(g.gain.setTargetAtTime.mock.lastCall![0]).toBeCloseTo(2);
  look.wunsch = trommel(0.3);
  await laut();
  expect(quellen).toHaveLength(2);
  expect(g.gain.setTargetAtTime.mock.lastCall![0]).toBeCloseTo(4);
  // Jemand anderes ist dran: aus und neu
  look.wunsch = trommel(0.15, 'h');
  await laut();
  expect(quellen[1].stop).toHaveBeenCalledTimes(1);
  expect(quellen).toHaveLength(3);
  look.wunsch = { still: false };
  await laut();
  expect(quellen[2].stop).toHaveBeenCalledTimes(1);
  expect(quellen[0].stop).not.toHaveBeenCalled();
});

it('die Trommel setzt an der Stelle im Takt ein, an der die Musik gerade steht, und bleibt auf ihr', async () => {
  await laut();
  const musik = quellen[0].loopEnd - quellen[0].loopStart;
  ac.currentTime = 2 * musik + 20;
  look.wunsch = trommel(0.15);
  await laut();
  const { loopStart, loopEnd, start } = quellen[1];
  const lang = loopEnd - loopStart;
  // Vier Trommelschleifen sind genau eine Musikschleife
  expect(lang * 4).toBeCloseTo(musik, 6);
  expect(start.mock.lastCall![1] - loopStart).toBeCloseTo(20 % lang, 6);
  expect(20 % lang).toBeGreaterThan(1);
});

it('bei einem Lieblingsstück aus der App bleibt die Trommel stumm', async () => {
  MUSIC_FAV.piece = 'pasch';
  look.wunsch = trommel(0.3);
  await laut();
  expect(quellen).toHaveLength(1);
});

it('nach „Futsch“ gehen Musik und Trommel im selben Abgleich aus', async () => {
  look.wunsch = trommel(0.3);
  await laut();
  look.wunsch = { still: true };
  const { sync } = await import('../../src/ui/music');
  sync();
  expect(gains[0].gain.setTargetAtTime.mock.lastCall![0]).toBe(0);
  expect(quellen[1].stop).toHaveBeenCalledTimes(1);
});

it('ist die Trommel erst geladen, wenn schon jemand anderes dran ist, beginnt sie nicht doppelt', async () => {
  await laut();
  const { sync } = await import('../../src/ui/music');
  look.wunsch = trommel(0.15, 'p1');
  sync();
  look.wunsch = trommel(0.15, 'h');
  sync();
  await vi.advanceTimersByTimeAsync(50);
  expect(quellen).toHaveLength(2);
});

it.each([
  ['Ton aus', () => (App.muted = true)],
  ['Tischmusik aus', () => (look.tischmusik = false)],
  ['Pause der App', () => (MUSIC_PAUSE.on = true)],
  ['Tisch verlassen', () => (look.ingame = false)],
])('%s: die Trommel geht mit der Tischmusik aus', async (_n, aus) => {
  look.wunsch = trommel(0.15);
  await laut();
  expect(quellen).toHaveLength(2);
  aus();
  await laut();
  expect(quellen[1].stop).toHaveBeenCalledTimes(1);
  expect(quellen.filter((q) => q.loopEnd - q.loopStart < 10)).toHaveLength(1);
});

it('neues Spiel, während das Stück des alten noch lädt: Es läuft das Stück des neuen', async () => {
  const { sync } = await import('../../src/ui/music');
  const da: (() => void)[] = [];
  vi.stubGlobal(
    'fetch',
    () => new Promise((r) => da.push(() => r({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }))),
  );
  App.view = { game: 'pasch' };
  sync();
  look.ingame = false;
  look.lobby = false;
  sync();
  look.ingame = true;
  App.view = { game: 'durak' };
  sync();
  da.forEach((f) => f());
  await vi.advanceTimersByTimeAsync(50);
  // Durak ist 60 Sekunden lang, Pasch 38
  expect(quellen.map((q) => Math.round(q.loopEnd - q.loopStart))).toEqual([60]);
});

/** Länge der Schleife in Sekunden, daran ist das Stück zu erkennen. Klingelstreich leiht es von Schnautz, Bunt von Mau-Mau */
const LANG: Record<GameKind, number> = {
  schnautz: 77,
  shithead: 77,
  durak: 60,
  cabo: 60,
  pasch: 38,
  schocken: 55,
  romme: 59,
  maumau: 56,
  bunt: 56,
  gier: 34,
  glocke: 77,
  raus: 36,
};
it.each(GAMES)('%s: Ohne Wahl und mit „Jedem Spiel seins“ läuft das eigene Stück, nie das der Lobby', async (g) => {
  const geladen: string[] = [];
  vi.stubGlobal('fetch', (u: string) => {
    geladen.push(u);
    return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });
  });
  App.view = { game: g };
  for (const piece of ['', 'standard']) {
    MUSIC_FAV.piece = piece;
    await laut();
  }
  expect(quellen.map((q) => Math.round(q.loopEnd - q.loopStart))).toEqual([LANG[g]]);
  expect(geladen.join()).not.toContain('lobby');
  // Gegenprobe: Ein gewähltes Lobby-Stück läuft am Tisch
  MUSIC_FAV.piece = 'lobby-c';
  await laut();
  expect(geladen.at(-1)).toContain('lobby-c');
});
