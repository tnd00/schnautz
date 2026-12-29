/*
 * Lobby und zurück an den Tisch: Die App leert ihr Bild beim Eintritt in die Lobby. Die nächste Partie muss also eine
 * Szene schicken, auch wenn sie genauso aussieht wie die letzte vor der Lobby.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { command, flush, start } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { LS } from '../../src/ui/storage';
import { rngF } from './helpers';
import { leer, RUHIG } from './tisch-pasch-hilfe';

vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));

let post: unknown[] = [];
/** Szenen gehen als fertiger Text hinaus, alles andere als Objekt */
const szenen = (): number => post.filter((m) => typeof m === 'string').length;

beforeEach(() => {
  vi.stubGlobal('document', { ...RUHIG, hidden: false });
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  post = [];
  // Auch Spiele, die es erst ab einer späteren Version gibt
  const echt = LS.get.bind(LS);
  vi.spyOn(LS, 'get').mockImplementation(((k: string, d: unknown) =>
    k === 'allgames' ? true : echt(k, d as never)) as never);
  leer();
});
afterEach(async () => {
  command({ t: 'tisch', an: false });
  Object.assign(App, { view: null, me: '', code: '', role: null });
  // `an: false` zeichnet den Verlauf gleich danach neu, im nächsten Fall gäbe es dafür schon eine Ansicht, aber kein DOM
  await new Promise((r) => setTimeout(r));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(['pasch', 'maumau', 'gier', 'bunt'] as const)(
  '%s: abgebrochen vor dem ersten Zug und neu gestartet, die Szene kommt wieder',
  async (game) => {
    const st: State = newState('h', 'Tina');
    addPlayer(st, 'g', 'Ben');
    const zeige = (): void => {
      App.view = viewFor(st, 'h');
      flush();
    };
    expect(act(st, 'h', { type: 'game', game })).toBeNull();
    Object.assign(App, { me: 'h', code: 'ABCDE', role: 'host' });
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    App.view = viewFor(st, 'h');
    start({ post: (m) => void post.push(m), mine: () => undefined, v: 1, chat: () => [], emote: () => undefined });
    command({ t: 'tisch', an: true, v: 1 });
    await vi.waitFor(() => (flush(), expect(szenen()).toBe(1)));
    expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
    zeige();
    expect(szenen(), 'Lobby hat keine Szene').toBe(1);
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    zeige();
    expect(szenen(), 'zweite Partie').toBe(2);
  },
);
