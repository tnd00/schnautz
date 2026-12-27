/* 2.30: Am Tisch bleiben die Lobby-Stücke nicht entpackt im Speicher (rund 28 MB je Stück) und umgekehrt. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
const param = () => ({ value: 1, setTargetAtTime: vi.fn() });
const ac = {
  state: 'running',
  currentTime: 0,
  createGain: () => ({ ...node(), gain: param(), context: ac }),
  createBufferSource: node,
  decodeAudioData: () => Promise.resolve({}),
};
const look = { ingame: false, tischmusik: true };

vi.mock('../../src/ui/sound', () => ({
  audio: () => ac,
  master: () => ({}),
  MUSIC_FAV: { piece: '' },
  MUSIC_HALL: { on: false },
  MUSIC_PAUSE: { on: false },
  sfx: vi.fn(),
  sfxCount: () => 0,
  unlockAudio: vi.fn(),
}));
vi.mock('../../src/ui/app', () => ({ App: { muted: false, view: { game: 'pasch' } } }));
vi.mock('../../src/ui/ceremony', () => ({ ZER: { on: false } }));
vi.mock('../../src/ui/dom', () => ({ $: () => ({ hidden: false }) }));
vi.mock('../../src/ui/screens', () => ({ screenNow: 'lobby' }));
vi.mock('../../src/ui/native', () => ({ isApp: () => true }));
vi.mock('../../src/ui/prefs', () => ({
  prefs: () => ({ music: true, musicTable: look.tischmusik, musicVol: 1, tableVol: 1 }),
}));

beforeEach(() => {
  vi.useFakeTimers();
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

it('behält nur die Stücke der laufenden Musik und lädt die anderen beim Zurückkommen neu', async () => {
  const { sync, musicStatus } = await import('../../src/ui/music');
  const { App } = await import('../../src/ui/app');
  const to = async (ingame: boolean): Promise<string[]> => {
    look.ingame = ingame;
    sync();
    await vi.advanceTimersByTimeAsync(100);
    return musicStatus().ready.sort();
  };
  expect(await to(false)).toEqual(['lobbyA', 'lobbyC']);
  expect(await to(true)).toEqual(['pasch']);
  expect(musicStatus().cur).toBe('table');
  expect(await to(false)).toEqual(['lobbyA', 'lobbyC']);
  expect(musicStatus().cur).toBe('lobby');
  // Tischmusik aus: Es startet nichts Neues, die Lobby-Stücke gehen trotzdem
  look.tischmusik = false;
  expect(await to(true)).toEqual([]);
  // Ton aus und wieder an: Das Stück bleibt liegen
  look.tischmusik = true;
  expect(await to(true)).toEqual(['pasch']);
  App.muted = true;
  expect(await to(true)).toEqual(['pasch']);
  App.muted = false;
});

it('Rommé spielt sein eigenes Stück, auch als Lieblingsstück aus der App an einem anderen Tisch', async () => {
  const geholt = vi.fn((_url: string) => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }));
  vi.stubGlobal('fetch', geholt);
  const { sync, musicStatus } = await import('../../src/ui/music');
  const { App } = await import('../../src/ui/app');
  const { MUSIC_FAV } = await import('../../src/ui/sound');
  look.ingame = true;
  App.view!.game = 'romme';
  sync();
  await vi.advanceTimersByTimeAsync(100);
  expect(musicStatus().ready).toEqual(['romme']);
  expect(geholt.mock.calls.map(([u]) => u)).toEqual([expect.stringContaining('table-rm')]);
  App.view!.game = 'pasch';
  MUSIC_FAV.piece = 'romme';
  sync();
  await vi.advanceTimersByTimeAsync(100);
  expect(musicStatus().ready).toEqual(['romme']);
  MUSIC_FAV.piece = '';
});
