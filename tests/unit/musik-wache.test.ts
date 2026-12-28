/*
 * N1 (28.12.2026): iPhone stumm und wieder laut, die Musik blieb weg. Solange sie laufen soll, sieht die App von selbst
 * nach, ob die Uhr des Audio-Kontexts läuft, und wirft ihn sonst an. Je Prüfung höchstens ein Versuch, der Abstand wächst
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
const { revive, dlog, geraet } = vi.hoisted(() => ({ revive: vi.fn(), dlog: vi.fn(), geraet: { app: true } }));

vi.mock('../../src/ui/sound', () => ({
  audio: () => ac,
  master: () => ({}),
  MUSIC_FAV: { piece: '' },
  MUSIC_HALL: { on: false },
  MUSIC_PAUSE: { on: false },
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
  geraet.app = true;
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

it('läuft die Uhr, fasst sie nichts an, steht sie, kommt ein Versuch je Prüfung in wachsendem Abstand', async () => {
  const { sync } = await import('../../src/ui/music');
  sync();
  warte(60, true);
  expect(revive).not.toHaveBeenCalled();
  // Ab jetzt steht sie: Versuche nach 4, 12, 28, 60, 120 und 180 Sekunden, dann jede Minute
  const nach = [5, 13, 29, 61, 121, 181, 241].map((bis, i, alle) => {
    warte(bis - (alle[i - 1] ?? 0));
    return revive.mock.calls.length;
  });
  expect(nach).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(dlog).toHaveBeenCalledTimes(7);
  // Läuft sie wieder, ist Ruhe, und beim nächsten Stillstand geht es kurz an
  warte(60, true);
  const ruhig = revive.mock.calls.length;
  warte(60, true);
  expect(revive).toHaveBeenCalledTimes(ruhig);
  warte(9);
  expect(revive).toHaveBeenCalledTimes(ruhig + 1);
});

it('schweigt die Musik mit Absicht oder ist es der Browser, passiert nichts', async () => {
  const { App } = await import('../../src/ui/app');
  const { sync } = await import('../../src/ui/music');
  sync();
  App.muted = true;
  sync();
  warte(300);
  App.muted = false;
  geraet.app = false;
  sync();
  warte(300);
  expect(revive).not.toHaveBeenCalled();
});
