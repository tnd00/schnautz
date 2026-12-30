/*
 * Brücke zur Swift-Hülle (web-wuensche.md W1 bis W5): Signatur des Stands, Befehle über dieselben Wege wie die Knöpfe
 * der Startseite, Fehler als Ereignis mit Code (W5). Stufe 2 steht in bridge-stufe2.test.ts.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeState } from '../../src/native/bridge';

const guestStart = vi.hoisted(() => vi.fn());
const unlockAudio = vi.hoisted(() => vi.fn());
/** Felder der Startseite, mehr braucht der Weg über die Knöpfe nicht */
const els = vi.hoisted(
  () => new Map<string, { value: string; hidden: boolean; textContent: string; focus: () => void }>(),
);

vi.mock('../../src/net/guest', async (orig) => ({ ...(await orig<object>()), guestStart }));
// Die Gerätekennung kommt hier nie an, Stufe 2 prüft sie (bridge-stufe2.test.ts)
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), unlockAudio }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), toast: vi.fn(), shakeEl: vi.fn() }));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: (sel: string) => {
    if (!els.has(sel)) els.set(sel, { value: '', hidden: false, textContent: '', focus: () => {} });
    return els.get(sel);
  },
}));

/** Speicher wie im Browser, nur im Arbeitsspeicher */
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
let SS: typeof import('../../src/ui/storage').SS;
let LS: typeof import('../../src/ui/storage').LS;
let posted: unknown[];
let ready: unknown[];

beforeEach(async () => {
  els.clear();
  guestStart.mockClear();
  unlockAudio.mockClear();
  posted = [];
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: unknown) => posted.push(m) } } });
  vi.resetModules();
  br = await import('../../src/native/bridge');
  ({ SS, LS } = await import('../../src/ui/storage'));
  // Seit der Hub-Startseite (2.17) schaltet startJoin über syncCode Klassen am body, erst nach dem Laden der Module
  vi.stubGlobal('document', { body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } } });
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  br.initBridge();
  ready = posted;
  posted = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const base: BridgeState = {
  screen: 'start',
  role: null,
  code: '',
  net: 'off',
  name: 'Tina',
  version: '2.16.1',
  game: null,
  phase: null,
  seats: 0,
  open: false,
  fixedGame: false,
  openLocked: false,
  device: '',
  blocked: [],
  lastGame: 'shithead',
  prefs: {
    look: 'sticker',
    sound: true,
    haptic: true,
    soundboard: true,
    auto: true,
    deck: 'vinyl',
    volume: 100,
    turnTone: 'away',
    music: true,
    musicVol: 50,
    musicTable: true,
    tableVol: 60,
    calm: 'auto',
    drag: true,
    dragSame: true,
    hitZones: false,
    zoom: false,
    shake: true,
    dev: false,
  },
  games: [],
};

const errors = () => posted.filter((m) => (m as { e: string }).e === 'error');

describe('Signatur des Stands', () => {
  it('ändert sich mit Bildschirm, Verbindung und Phase', () => {
    const s = br.bridgeSig(base);
    expect(br.bridgeSig({ ...base, screen: 'wait' })).not.toBe(s);
    expect(br.bridgeSig({ ...base, net: 'connecting' })).not.toBe(s);
    expect(br.bridgeSig({ ...base, phase: 'lobby' })).not.toBe(s);
    expect(br.bridgeSig({ ...base, seats: 2 })).not.toBe(s);
  });

  it('bleibt gleich, wenn sich nur der Name ändert', () => {
    expect(br.bridgeSig({ ...base, name: 'Lena' })).toBe(br.bridgeSig(base));
  });

  it('nennt Version und gemerkten Namen', () => {
    LS.set('name', 'Tina');
    const s = br.bridgeState();
    expect(s.name).toBe('Tina');
    expect(s.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(s).toMatchObject({ screen: 'start', role: null, seats: 0, game: null, phase: null });
  });
});

describe('Beitreten über die Brücke', () => {
  it('nimmt den Weg der Startseite: Code gesäubert, Name gemerkt, Ton frei, neuer Platz', () => {
    br.frame.send({ t: 'join', code: 'ab-cd e', name: 'Tina' });
    expect(posted[0]).toEqual({ e: 'busy', op: 'join' });
    expect(unlockAudio).toHaveBeenCalled();
    expect(LS.get('name', '')).toBe('Tina');
    expect(guestStart).toHaveBeenCalledTimes(1);
    const [code, name, pid, key] = guestStart.mock.calls[0] as string[];
    expect([code, name]).toEqual(['ABCDE', 'Tina']);
    expect(pid).toMatch(/^p/);
    expect(key).toMatch(/^k/);
  });

  it('kehrt mit pid und key aus dem Tab an den eigenen Platz zurück', () => {
    SS.set('pid:ABCDE', 'p-alt');
    SS.set('key:ABCDE', 'k-alt');
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina' });
    expect(guestStart.mock.calls[0]).toEqual(['ABCDE', 'Tina', 'p-alt', 'k-alt']);
  });

  it('merkt Tische aus der Liste in otcode', () => {
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina', fromList: true });
    expect(SS.get('otcode', '')).toBe('ABCDE');
  });

  it('vergisst die Liste, wenn man mit Code oder Einladung kommt', () => {
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina', fromList: true });
    // Inzwischen ist der Tisch privat, jemand schickt den Code: Als Gast aus der Liste käme man nicht mehr hinein
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina' });
    expect(guestStart).toHaveBeenCalledTimes(2);
    expect(SS.get('otcode', '')).toBe('');
  });

  it('meldet einen falschen Code als Fehler, ohne beizutreten', () => {
    br.frame.send({ t: 'join', code: 'abc', name: 'Tina' });
    expect(guestStart).not.toHaveBeenCalled();
    expect(posted).toContainEqual({ e: 'error', op: 'join', code: 'start.code', text: 'Der Code hat fünf Zeichen.' });
  });

  it('meldet einen fehlenden Namen als Fehler', () => {
    br.frame.send({ t: 'join', code: 'abcde', name: '  ' });
    expect(guestStart).not.toHaveBeenCalled();
    expect(posted).toContainEqual({ e: 'error', op: 'join', code: 'start.name', text: 'Sag kurz, wie du heißt.' });
  });
});

describe('Ereignisse an Swift', () => {
  it('meldet ready einmal, danach im Takt jede Änderung der Signatur', async () => {
    expect(ready).toEqual([{ e: 'ready', state: br.bridgeState(), bridge: 5 }]);
    expect((globalThis as { schnautzFrame?: unknown }).schnautzFrame).toBe(br.frame);
    const { App } = await import('../../src/ui/app');
    App.net = 'connecting';
    vi.advanceTimersByTime(300);
    expect(posted).toEqual([{ e: 'state', state: br.bridgeState() }]);
    expect(posted[0]).toMatchObject({ state: { net: 'connecting' } });
    vi.advanceTimersByTime(1000);
    expect(posted).toHaveLength(1);
  });

  it('meldet über den Haken sofort, ohne auf den Takt zu warten', async () => {
    const { App, watch } = await import('../../src/ui/app');
    App.role = 'guest';
    App.code = 'ABCDE';
    watch.fn?.();
    watch.fn?.();
    await Promise.resolve();
    expect(posted).toEqual([{ e: 'state', state: br.bridgeState() }]);
    App.role = null;
    App.code = '';
  });

  it('2.30: Lehnt der Server einen Tisch um Coins ab, kommt der Grund wie im Beispiel', async () => {
    const { showStartError } = await import('../../src/ui/start');
    const { REJECT_TEXT } = await import('../../src/content/texts/reject');
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina' });
    showStartError(REJECT_TEXT['stake.table'] as string, 'stake.table');
    const f = new URL('../fixtures/bridge/nachricht-error-table.json', import.meta.url);
    expect(errors()).toEqual([JSON.parse(readFileSync(f, 'utf8'))]);
  });

  it('schickt Fehler der Startseite mit dem letzten Befehl als op', async () => {
    const { showStartError } = await import('../../src/ui/start');
    br.frame.send({ t: 'join', code: 'abcde', name: 'Tina' });
    showStartError('');
    showStartError('Der Tisch ist voll.', 'seat.full');
    showStartError('Der Tisch läuft jetzt im anderen Tab.');
    expect(errors()).toEqual([
      { e: 'error', op: 'join', code: 'seat.full', text: 'Der Tisch ist voll.' },
      { e: 'error', op: 'join', code: 'start.other', text: 'Der Tisch läuft jetzt im anderen Tab.' },
    ]);
  });
});
