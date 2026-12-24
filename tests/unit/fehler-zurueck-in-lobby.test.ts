/*
 * Früherer Fehler (3bf78ad): Ging der Tisch zurück in die Lobby, flogen Würfe, Reaktionen und Sprechblasen der alten
 * Partie noch über die Lobby. In der Lobby selbst gehen alle drei weiter. Einen Wurf, der schon fliegt, prüft
 * wurf-klang.test.ts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({ playToss: vi.fn(), emojiFly: vi.fn(), chatBubble: vi.fn() }));
vi.mock('../../src/ui/toss', async (orig) => ({
  ...(await orig<object>()),
  playToss: fx.playToss,
  clearTossMarks: vi.fn(),
}));
vi.mock('../../src/ui/animations', async (orig) => ({ ...(await orig<object>()), emojiFly: fx.emojiFly }));
vi.mock('../../src/ui/feedback', async (orig) => ({ ...(await orig<object>()), chatBubble: fx.chatBubble }));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), sfxCalm: vi.fn() }));
vi.mock('../../src/ui/screens', async (orig) => ({ ...(await orig<object>()), updateTitle: vi.fn() }));
vi.mock('../../src/ui/a11y/say', async (orig) => ({ ...(await orig<object>()), cosmSay: vi.fn() }));

import { act } from '../../src/game/actions';
import { EMOTES } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { effects } from '../../src/ui/effects';
import { liveFx } from '../../src/ui/livefx';
import { rngF } from './helpers';

let st: State;
const zug = (pid: string, a: Action): void => expect(act(st, pid, a, rngF(1))).toBeNull();
/** Reaktion, Nachricht und Wurf von a */
function zeichen(): void {
  zug('a', { type: 'emote', e: EMOTES[0] });
  zug('a', { type: 'chat', text: 'Na warte' });
  zug('a', { type: 'toss', item: 'tomato', to: 'h' });
}
/** Neue Ansicht in derselben Reihenfolge wie applyView: Sofortiges, dann die Effekte */
function ansicht(): void {
  const prev = App.view!;
  const v = viewFor(st, 'h');
  liveFx(v);
  App.view = v;
  effects(prev, v);
  App.seenN = v.log.at(-1)!.n;
}
const gespielt = (): number[] => [fx.emojiFly, fx.chatBubble, fx.playToss].map((f) => f.mock.calls.length);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('document', {
    hidden: false,
    body: { classList: { contains: () => false } },
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  zug('h', { type: 'game', game: 'durak' });
  zug('h', { type: 'start' });
  const v = viewFor(st, 'h');
  const n = v.log.at(-1)!.n;
  Object.assign(App, { me: 'h', role: 'host', view: v, seenN: n, fxN: n, fxSync: false, fxQuietUntil: 0 });
});
afterEach(() => {
  Object.assign(App, { me: '', role: null, view: null, seenN: 0, fxN: 0, fxSync: true });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Was mit dem Wechsel in die Lobby noch vom Tisch kommt, spielt dort nicht mehr, Neues in der Lobby schon', () => {
  zeichen();
  zug('h', { type: 'tolobby' });
  ansicht();
  vi.advanceTimersByTime(1000);
  expect(gespielt()).toEqual([0, 0, 0]);
  zeichen();
  ansicht();
  vi.advanceTimersByTime(1000);
  expect(gespielt()).toEqual([1, 1, 1]);
});

it('Eine Sprechblase vom Tisch fällt weg, wenn die Lobby kommt, bevor sie aufgeht', () => {
  zug('a', { type: 'chat', text: 'Na warte' });
  ansicht();
  vi.advanceTimersByTime(29);
  zug('h', { type: 'tolobby' });
  ansicht();
  vi.advanceTimersByTime(1000);
  expect(fx.chatBubble).not.toHaveBeenCalled();
  // Gegenprobe: Bleibt es bei der Lobby, geht sie auf
  zug('a', { type: 'chat', text: 'Bin da' });
  ansicht();
  vi.advanceTimersByTime(30);
  expect(fx.chatBubble).toHaveBeenCalledOnce();
});
