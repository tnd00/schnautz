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
  createGain: () => ({ ...node(), gain: { value: 1, setTargetAtTime: vi.fn() }, context: ac }),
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
  vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Zeit vergeht, mit `laeuft` auch auf der Uhr des Kontexts */
const warte = (sek: number, laeuft = false): void => {
  for (let i = 0; i < sek; i++) {
    if (laeuft) ac.currentTime++;
    vi.advanceTimersByTime(1000);
  }
};

it('läuft die Uhr, fasst sie nichts an, steht sie, kommt alle 2,5 Sekunden ein Versuch, auch nach langem Stumm', async () => {
  const { sync } = await import('../../src/ui/music');
  sync();
  warte(60, true);
  expect(revive).not.toHaveBeenCalled();
  // Ab jetzt steht sie, zehn Minuten lang
  warte(600);
  const n = revive.mock.calls.length;
  expect(n).toBeGreaterThan(200);
  // Der Schalter geht um: Der nächste Versuch kommt binnen 2,5 Sekunden
  vi.advanceTimersByTime(2500);
  expect(revive).toHaveBeenCalledTimes(n + 1);
  // Das Protokoll fürs Dev-Menü nennt den Stillstand einmal
  expect(dlog).toHaveBeenCalledTimes(1);
  // Läuft sie wieder, ist Ruhe, und beim nächsten Stillstand geht es kurz an
  warte(60, true);
  const ruhig = revive.mock.calls.length;
  warte(60, true);
  expect(revive).toHaveBeenCalledTimes(ruhig);
  warte(9);
  expect(revive.mock.calls.length).toBeGreaterThan(ruhig);
});

it('meldet iOS eine Unterbrechung, kommt die Musik von allein zurück', async () => {
  const { musicStatus, sync } = await import('../../src/ui/music');
  sync();
  warte(20, true);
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
  warte(5);
  expect(revive).toHaveBeenCalledTimes(1);
  warte(4);
  expect(revive).toHaveBeenCalledTimes(3);
  expect(musicStatus().want).toBe('lobby');
  warte(60, true);
  expect(revive).toHaveBeenCalledTimes(3);
  revive.mockReset();
});

it('bleibt der Kontext nach dem Anhalten stehen (suspended), gibt es weitere Versuche', async () => {
  const { sync } = await import('../../src/ui/music');
  sync();
  warte(20, true);
  // Die Uhr steht, der Versuch hält ihn an und bekommt ihn nicht wieder zum Laufen
  revive.mockImplementation(() => {
    ac.state = 'suspended';
    sync();
  });
  warte(9);
  const n = revive.mock.calls.length;
  expect(n).toBeGreaterThan(0);
  warte(10);
  expect(revive.mock.calls.length).toBeGreaterThan(n + 2);
  revive.mockReset();
});

it('schweigt die Musik mit Absicht, lief noch nie Ton oder ist es der Browser, passiert nichts', async () => {
  const { App } = await import('../../src/ui/app');
  const { sync } = await import('../../src/ui/music');
  ac.state = 'suspended';
  const ruhe = (): void => {
    sync();
    warte(300);
    expect(revive).not.toHaveBeenCalled();
  };
  App.muted = true;
  ruhe();
  App.muted = false;
  // Die App spielt ein Stück vor oder zeigt ein Video
  pause.on = true;
  ruhe();
  pause.on = false;
  geraet.lief = false;
  ruhe();
  geraet.lief = true;
  geraet.app = false;
  ruhe();
  // Gegenprobe: Ohne einen dieser Gründe käme ein Versuch
  geraet.app = true;
  sync();
  warte(5);
  expect(revive).toHaveBeenCalledTimes(1);
});
