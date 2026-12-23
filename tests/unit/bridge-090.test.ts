/*
 * Brücke 0.9.0 (W63, W64, W67): Phrasen als Kennung, Lieblingsstück nur am Gerät, Einstellungen eines Spiels ohne Tisch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('Brücke 0.9.0', () => {
  it('W63: chat mit Kennung trägt den Namen der Phrase, Krummes fällt weg', () => {
    expect(br.asCommand({ t: 'chat', phrase: 'phrase.oha' })).toEqual({ t: 'chat', text: '', phrase: 'oha' });
    expect(br.asCommand({ t: 'chat', phrase: 'phrase.__proto__' })).toBeNull();
    expect(br.asCommand({ t: 'chat', phrase: 'oha' })).toBeNull();
    expect(br.asCommand({ t: 'chat', text: 'Hallo' })).toEqual({ t: 'chat', text: 'Hallo' });
  });

  it('W63: die Texte der Phrasen liegen nicht im Einstieg der Brücke', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../src/native/bridge.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^import .*texts\/quick/mu);
    const cosm = readFileSync(new URL('../../src/game/cosmetics.ts', import.meta.url), 'utf8');
    expect(cosm).not.toMatch(/^import .*texts\/quick/mu);
  });

  it('W63: phrase in cosmetics ist eine Liste wie wurf', () => {
    expect(br.asCommand({ t: 'cosmetics', equip: { phrase: ['phrase.oha', 3] }, visible: false })).toEqual({
      t: 'cosmetics',
      equip: { phrase: ['phrase.oha'] },
      visible: false,
    });
  });

  it('W64: musik bleibt auf dem Gerät und schaltet das Lieblingsstück', async () => {
    const { MUSIC_FAV } = await import('../../src/ui/sound');
    const c = br.asCommand({ t: 'cosmetics', equip: { musik: 'musik.pasch' }, visible: false });
    expect(c).toEqual({ t: 'cosmetics', equip: {}, visible: false, musik: 'musik.pasch' });
    br.frame.send({ t: 'cosmetics', equip: { musik: 'musik.pasch' }, visible: false });
    expect(MUSIC_FAV.piece).toBe('pasch');
    expect(musicSync).toHaveBeenCalled();
    expect(posted.some((m) => m.e === 'error')).toBe(false);
    br.frame.send({ t: 'cosmetics', equip: {}, visible: false });
    expect(MUSIC_FAV.piece).toBe('');
    // Abgewählt bei sonst gleicher Ausrüstung: wieder Standard
    br.frame.send({ t: 'cosmetics', equip: { wurf: ['wurf.tomato'], musik: 'musik.durak' }, visible: false });
    expect(MUSIC_FAV.piece).toBe('durak');
    br.frame.send({ t: 'cosmetics', equip: { wurf: ['wurf.tomato'] }, visible: false });
    expect(MUSIC_FAV.piece).toBe('');
  });

  it('W62: Ablehnungen tragen min und max als Zahlen für die Texte der App', async () => {
    const { watch } = await import('../../src/ui/app');
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { turnSecs: 90 } } });
    watch.rej?.('open.turn', 'rules', 'Am offenen Tisch geht die Zugzeit von 15 bis 30 Sekunden.', {
      min: 15,
      max: 30,
    });
    expect(posted.at(-1)).toMatchObject({ e: 'error', op: 'act', code: 'open.turn', min: 15, max: 30 });
    br.frame.send({ t: 'act', a: { type: 'rules', rules: { lives: 3 } } });
    watch.rej?.('open.rules', 'rules', 'Sonderregeln gibt es hier nur mit Premium.', { max: 0, g: 'schnautz' });
    expect(posted.at(-1)).toEqual({
      e: 'error',
      op: 'act',
      code: 'open.rules',
      text: 'Sonderregeln gibt es hier nur mit Premium.',
      max: 0,
    });
  });

  it('W67: gamesettings mit Spiel ohne Tisch liefert die Standardregeln', async () => {
    br.frame.send({ t: 'get', what: 'gamesettings', game: 'durak' });
    await vi.waitFor(() => expect(posted.at(-1)).toMatchObject({ e: 'data', what: 'gamesettings', game: 'durak' }), {
      timeout: 20_000,
    });
    const data = posted.at(-1)!.data as { game: string; items: unknown[] };
    expect(data.game).toBe('durak');
    expect(data.items.length).toBeGreaterThan(0);
  });
});
