/*
 * Brücke 2.17 (web-wuensche.md W22 bis W25): alle Einstellungen im Stand und im Befehl prefs, Dev-Menü als Bogen
 * (Fehlerwege), Lobby-Musik in der Spielhalle, Punkt-Pfade aus nativen Einstellungen, Inhalte über get.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../../src/content/version';

const toggleSound = vi.hoisted(() => vi.fn());
const toggleSb = vi.hoisted(() => vi.fn());
const setLook = vi.hoisted(() => vi.fn(async (_d: string) => true));
const setDeck = vi.hoisted(() => vi.fn());
const musicSync = vi.hoisted(() => vi.fn());
const setSbVolume = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());

vi.mock('../../src/ui/events', async (orig) => ({ ...(await orig<object>()), toggleSound, toggleSb }));
vi.mock('../../src/ui/look', async (orig) => ({ ...(await orig<object>()), setLook, setDeck }));
vi.mock('../../src/ui/sound', async (orig) => ({
  ...(await orig<object>()),
  musicSync,
  setSbVolume,
  renderSoundBtn: vi.fn(),
  unlockAudio: vi.fn(),
}));
vi.mock('../../src/ui/prefs', async (orig) => ({ ...(await orig<object>()), applyCalm: vi.fn() }));
vi.mock('../../src/core/api', async (orig) => ({ ...(await orig<object>()), send }));
vi.mock('../../src/net/device', () => ({ deviceHash: async () => 'ab'.repeat(8) }));
vi.mock('../../src/ui/dom', async (orig) => ({ ...(await orig<object>()), $: () => ({ value: '', hidden: true }) }));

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

type Bridge = typeof import('../../src/native/bridge');
let br: Bridge;
let posted: Record<string, unknown>[];

beforeEach(async () => {
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
  vi.clearAllMocks();
  br = await import('../../src/native/bridge');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('W22: alle Einstellungen', () => {
  it('der Stand nennt jede Einstellung, Lautstärken in Prozent, Zug-Ton wie im Web-Teil', async () => {
    const { setPref } = await import('../../src/ui/prefs');
    setPref('volume', 0.7);
    setPref('turnTone', 'off');
    const p = br.bridgeState().prefs;
    expect(Object.keys(p).sort()).toEqual(
      [
        'auto',
        'calm',
        'deck',
        'dev',
        'drag',
        'dragSame',
        'haptic',
        'hitZones',
        'look',
        'music',
        'musicTable',
        'musicVol',
        'shake',
        'sound',
        'soundboard',
        'tableVol',
        'turnTone',
        'volume',
        'zoom',
      ].sort(),
    );
    expect(p.volume).toBe(70);
    expect(p.turnTone).toBe('off');
    expect(['vinyl', 'classic']).toContain(p.deck);
  });

  it('vinyl-ein-deck: Vinyl dunkel aus einer älteren App wird Vinyl, nie abgelehnt', () => {
    expect(br.asCommand({ t: 'prefs', deck: 'vinyl-dark' })).toEqual({ t: 'prefs', deck: 'vinyl' });
  });

  it('prefs prüft jedes Feld einzeln, falsche Werte fallen weg, der Rest gilt', () => {
    expect(br.asCommand({ t: 'prefs', volume: 150, deck: 'holz', calm: 'on', drag: 'ja', zoom: true })).toEqual({
      t: 'prefs',
      calm: 'on',
      zoom: true,
    });
    expect(br.asCommand({ t: 'prefs', look: 'neon', sound: false })).toEqual({ t: 'prefs', sound: false });
  });

  it('prefs wendet an wie die Bögen: Lautstärken, Musik, Ruhig, Zug-Ton, Deck, Dev', async () => {
    const { prefs } = await import('../../src/ui/prefs');
    const { LS } = await import('../../src/ui/storage');
    br.frame.send({
      t: 'prefs',
      volume: 40,
      musicVol: 25,
      tableVol: 10,
      music: false,
      musicTable: true,
      calm: 'off',
      turnTone: 'off',
      deck: 'classic',
      drag: false,
      shake: false,
      dev: true,
    });
    const p = prefs();
    expect(p.volume).toBeCloseTo(0.4);
    expect(p.musicVol).toBeCloseTo(0.25);
    expect(p.tableVol).toBeCloseTo(0.1);
    expect(p.music).toBe(false);
    expect(p.calm).toBe('off');
    expect(p.turnTone).toBe('off');
    expect(p.drag).toBe(false);
    expect(p.shake).toBe(false);
    expect(setDeck).toHaveBeenCalledWith('classic');
    expect(setSbVolume).toHaveBeenCalled();
    expect(musicSync).toHaveBeenCalled();
    expect(LS.get('dev', false)).toBe(true);
  });
});

describe('W23: Dev-Menü als Bogen', () => {
  it('andere Namen und ein gesperrtes Dev-Menü kommen als error', () => {
    br.frame.send({ t: 'sheet', name: 'ton' });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'sheet', code: 'sheet.unknown' });
    br.frame.send({ t: 'sheet', name: 'dev' });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'sheet', code: 'sheet.locked' });
  });
});

describe('W24: Lobby-Musik in der Spielhalle', () => {
  it('hallMusic schaltet den Wunsch und führt die Musik nach', async () => {
    const { MUSIC_HALL } = await import('../../src/ui/sound');
    br.frame.send({ t: 'hallMusic', on: true });
    expect(MUSIC_HALL.on).toBe(true);
    expect(musicSync).toHaveBeenCalled();
    br.frame.send({ t: 'hallMusic', on: false });
    expect(MUSIC_HALL.on).toBe(false);
  });
});

describe('W77: Musik pausieren während einer Vorschau der App', () => {
  it('musicPause setzt den Merker und führt die Musik nach, on ohne Boolean ist kein Befehl', async () => {
    const { MUSIC_PAUSE } = await import('../../src/ui/sound');
    br.frame.send({ t: 'musicPause', on: true });
    expect(MUSIC_PAUSE.on).toBe(true);
    expect(musicSync).toHaveBeenCalled();
    br.frame.send({ t: 'musicPause', on: false });
    expect(MUSIC_PAUSE.on).toBe(false);
    expect(br.asCommand({ t: 'musicPause', on: 'ja' })).toBeNull();
    expect(br.asCommand({ t: 'musicPause' })).toBeNull();
  });
});

describe('W25: Punkt-Pfade und Inhalte', () => {
  it('Einstellungen aus der App klappen Punkt-Pfade in Unterobjekte auf', () => {
    expect(br.nestRules({ lives: 3, 'pa.call': true, 'pa.order': false, 'cb.target': 80 })).toEqual({
      lives: 3,
      pa: { call: true, order: false },
      cb: { target: 80 },
    });
    expect(br.nestRules({ '__proto__.x': 1, 'constructor.y': 2 })).toEqual({});
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { 'pa.call': true } } });
    expect(send).toHaveBeenCalledWith({ t: 'act', a: { type: 'rules', rules: { pa: { call: true } } } });
  });

  it('get prüft was und Spiel, ohne Tisch gibt es keine Einstellungen und keine Bestenliste', async () => {
    expect(br.asCommand({ t: 'get', what: 'kekse' })).toBeNull();
    expect(br.asCommand({ t: 'get', what: 'rules', game: 'mau' })).toEqual({ t: 'get', what: 'rules' });
    br.frame.send({ t: 'get', what: 'gamesettings' });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'get', code: 'get.noTable' });
    br.frame.send({ t: 'get', what: 'board' });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'get', code: 'get.noTable' });
    br.frame.send({ t: 'get', what: 'rules' });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'get', code: 'get.noGame' });
  });

  it('get changelog liefert den Changelog in seiner Form', async () => {
    br.frame.send({ t: 'get', what: 'changelog' });
    // Der Changelog lädt nach (in CI über eine Sekunde), ein state-Post darf danach kommen
    const got = () => posted.find((p) => p.e === 'data' && p.what === 'changelog');
    await vi.waitFor(() => expect(got()).toBeTruthy(), { timeout: 10_000 });
    const data = got()!.data as { v: string; date: string; title: string; groups: { h: string }[] }[];
    // Der oberste Eintrag gehört immer zur Version aus package.json
    expect(data[0]).toMatchObject({ v: APP_VERSION });
    expect(Object.keys(data[0]).sort()).toEqual(['date', 'groups', 'title', 'v']);
    // Die Beispieldatei für Swift bleibt beim echten Changelog
    const { readFileSync } = await import('node:fs');
    const file = JSON.parse(readFileSync(new URL('../fixtures/bridge/data-changelog.json', import.meta.url), 'utf8'));
    expect(file).toEqual({ e: 'data', what: 'changelog', data });
  });
});
