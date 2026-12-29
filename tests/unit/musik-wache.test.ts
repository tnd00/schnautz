/*
 * N1 (28.12.2026): iPhone stumm und wieder laut, die Musik blieb weg. Solange sie laufen soll, sieht die App von selbst
 * nach, ob die Uhr des Audio-Kontexts läuft, und wirft ihn sonst an. Steht sie, kommt alle 2,5 Sekunden ein Versuch, auch
 * nach langem Stumm: Der Abstand wuchs bis auf eine Minute, so lange blieb es nach dem Umschalten still
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
const ac = {
  state: 'running',
  currentTime: 1,
  createGain: () => ({
    ...node(),
    gain: { value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    context: ac,
  }),
  createBufferSource: node,
  decodeAudioData: () => Promise.resolve({}),
};
const { revive, dlog, geraet, pause } = vi.hoisted(() => ({
  revive: vi.fn(),
  dlog: vi.fn(),
  geraet: { app: true, lief: true },
  pause: { on: false },
}));

vi.mock('../../src/ui/sound', () => ({
  audio: () => (ac.state === 'running' ? ac : null),
  onceRan: () => (geraet.lief ? ac : null),
  master: () => ({}),
  MUSIC_FAV: { piece: '' },
  MUSIC_HALL: { on: false },
  MUSIC_PAUSE: pause,
  revive,
  sfx: vi.fn(),
  sfxCount: () => 0,
  unlockAudio: vi.fn(),
}));
vi.mock('../../src/ui/app', () => ({ App: { muted: false, view: { game: 'pasch' } } }));
vi.mock('../../src/ui/ceremony', () => ({ ZER: { on: false } }));
vi.mock('../../src/ui/devlog', () => ({ dlog }));
vi.mock('../../src/ui/dom', () => ({ $: () => ({ hidden: false }) }));
vi.mock('../../src/ui/screens', () => ({ screenNow: 'lobby' }));
vi.mock('../../src/ui/native', () => ({ isApp: () => geraet.app }));
vi.mock('../../src/ui/prefs', () => ({ prefs: () => ({ music: true, musicTable: true, musicVol: 1, tableVol: 1 }) }));

const geht = () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  revive.mockClear();
  dlog.mockClear();
  Object.assign(geraet, { app: true, lief: true });
  pause.on = false;
  ac.state = 'running';
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener: () => undefined,
    body: { classList: { contains: () => false } },
  });
  vi.stubGlobal('fetch', geht);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Zeit vergeht, mit `laeuft` auch auf der Uhr des Kontexts */
const warte = async (sek: number, laeuft = false): Promise<void> => {
  for (let i = 0; i < sek; i++) {
    if (laeuft) ac.currentTime++;
    await vi.advanceTimersByTimeAsync(1000);
  }
};

it('läuft die Uhr, fasst sie nichts an, steht sie, kommt alle 2,5 Sekunden ein Versuch, auch nach langem Stumm', async () => {
  const { sync } = await import('../../src/ui/music');
  sync();
  await warte(60, true);
  expect(revive).not.toHaveBeenCalled();
  // Ab jetzt steht sie, zehn Minuten lang
  await warte(600);
  const n = revive.mock.calls.length;
  expect(n).toBeGreaterThan(200);
  // Der Schalter geht um: Der nächste Versuch kommt binnen 2,5 Sekunden
  await vi.advanceTimersByTimeAsync(2500);
  expect(revive).toHaveBeenCalledTimes(n + 1);
  // Das Protokoll fürs Dev-Menü nennt den Stillstand einmal
  expect(dlog).toHaveBeenCalledTimes(1);
  // Läuft sie wieder, ist Ruhe, und beim nächsten Stillstand geht es kurz an
  await warte(60, true);
  const ruhig = revive.mock.calls.length;
  await warte(60, true);
  expect(revive).toHaveBeenCalledTimes(ruhig);
  await warte(9);
  expect(revive.mock.calls.length).toBeGreaterThan(ruhig);
});

it('meldet iOS eine Unterbrechung, kommt die Musik von allein zurück', async () => {
  const { musicStatus, sync } = await import('../../src/ui/music');
  sync();
  await warte(20, true);
  // Anruf: Der Kontext heißt nicht mehr running, onstatechange ruft sync
  ac.state = 'interrupted';
  sync();
  expect(musicStatus().want).toBe('');
  // Die ersten zwei Versuche gehen ins Leere, der dritte klappt
  revive.mockImplementation(() => {
    if (revive.mock.calls.length < 3) return;
    ac.state = 'running';
    sync();
  });
  await warte(5);
  expect(revive).toHaveBeenCalledTimes(1);
  await warte(4);
  expect(revive).toHaveBeenCalledTimes(3);
  expect(musicStatus().want).toBe('lobby');
  await warte(60, true);
  expect(revive).toHaveBeenCalledTimes(3);
  revive.mockReset();
});

it('bleibt der Kontext nach dem Anhalten stehen (suspended), gibt es weitere Versuche', async () => {
  const { sync } = await import('../../src/ui/music');
  sync();
  await warte(20, true);
  // Die Uhr steht, der Versuch hält ihn an und bekommt ihn nicht wieder zum Laufen
  revive.mockImplementation(() => {
    ac.state = 'suspended';
    sync();
  });
  await warte(9);
  const n = revive.mock.calls.length;
  expect(n).toBeGreaterThan(0);
  await warte(10);
  expect(revive.mock.calls.length).toBeGreaterThan(n + 2);
  revive.mockReset();
});

it('schweigt die Musik mit Absicht, lief noch nie Ton oder ist es der Browser, passiert nichts', async () => {
  const { App } = await import('../../src/ui/app');
  const { sync } = await import('../../src/ui/music');
  ac.state = 'suspended';
  const ruhe = async (): Promise<void> => {
    sync();
    await warte(300);
    expect(revive).not.toHaveBeenCalled();
  };
  App.muted = true;
  await ruhe();
  App.muted = false;
  // Die App spielt ein Stück vor oder zeigt ein Video
  pause.on = true;
  await ruhe();
  pause.on = false;
  geraet.lief = false;
  await ruhe();
  geraet.lief = true;
  geraet.app = false;
  await ruhe();
  // Gegenprobe: Ohne einen dieser Gründe käme ein Versuch
  geraet.app = true;
  sync();
  await warte(5);
  expect(revive).toHaveBeenCalledTimes(1);
});

it('T9: Klänge da, nur die Musik fehlt. Scheitert ihr Laden einmal, kommt sie trotzdem', async () => {
  const { musicStatus, sync } = await import('../../src/ui/music');
  vi.stubGlobal('fetch', () => Promise.reject(new Error('weg')));
  sync();
  await warte(3, true);
  expect(musicStatus()).toMatchObject({ want: 'lobby', cur: '' });
  vi.stubGlobal('fetch', geht);
  await warte(6, true);
  expect(musicStatus().cur).toBe('lobby');
  // Die Uhr lief die ganze Zeit, am Kontext war nichts zu tun
  expect(revive).not.toHaveBeenCalled();
});

it('T9: Endet das Laden nie, hilft „Ton“ aus und an nicht, die Prüfung schon', async () => {
  const { App } = await import('../../src/ui/app');
  const { musicStatus, sync } = await import('../../src/ui/music');
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  sync();
  await warte(1, true);
  vi.stubGlobal('fetch', geht);
  App.muted = true;
  sync();
  App.muted = false;
  sync();
  await warte(2, true);
  expect(musicStatus()).toMatchObject({ want: 'lobby', cur: '' });
  await warte(6, true);
  expect(musicStatus().cur).toBe('lobby');
});

it('T9: Lädt das Stück gar nicht, bleibt es bei wenigen Versuchen', async () => {
  const { sync } = await import('../../src/ui/music');
  const holen = vi.fn(() => Promise.reject(new Error('weg')));
  vi.stubGlobal('fetch', holen);
  sync();
  await warte(600, true);
  expect(holen.mock.calls.length).toBeGreaterThan(10);
  expect(holen.mock.calls.length).toBeLessThan(25);
});

it('T9: Scheitert ein altes Laden erst, wenn das neue schon spielt, bleibt das neue im Speicher', async () => {
  const { App } = await import('../../src/ui/app');
  const { musicStatus, sync } = await import('../../src/ui/music');
  const alte: ((e: Error) => void)[] = [];
  vi.stubGlobal('fetch', () => new Promise((_, weg) => void alte.push(weg)));
  sync();
  await warte(1, true);
  const holen = vi.fn(geht);
  vi.stubGlobal('fetch', holen);
  await warte(8, true);
  expect(musicStatus().cur).toBe('lobby');
  const n = holen.mock.calls.length;
  expect(alte.length).toBeGreaterThan(0);
  for (const weg of alte) weg(new Error('zu spät'));
  await warte(1, true);
  App.muted = true;
  sync();
  App.muted = false;
  sync();
  await warte(1, true);
  expect(musicStatus().cur).toBe('lobby');
  expect(holen).toHaveBeenCalledTimes(n);
});
