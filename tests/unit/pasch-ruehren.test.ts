/*
 * W87: Rührt am nativen Tisch ein Finger den eigenen Becher, schickt die App start mit finger und am Ende stop
 * (`paShake` in src/ui/pasch/throw.ts). Es klappert auch ohne „Schütteln zum Würfeln“, stop wirft nie und lässt nichts
 * zurück, was später klappert oder wirft. Mit falschen Zeitgebern, Klappern liest der Test an `isShaking`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import '../../src/ui/pasch/index';
import { App } from '../../src/ui/app';
import { setPref } from '../../src/ui/prefs';
import { SHAKE } from '../../src/ui/pasch/shake';
import { flyIn, isShaking, paShake, resetThrow } from '../../src/ui/pasch/throw';
import { paSkipOpen, rngF } from './helpers';
import { RUHIG } from './tisch-pasch-hilfe';

const doAct = vi.hoisted(() => vi.fn<(a: Action) => void>());
vi.mock('../../src/net/dispatch', () => ({ doAct }));
vi.mock('../../src/ui/sound', () => ({
  audio: () => null,
  master: vi.fn(),
  sfx: vi.fn(() => () => undefined),
  sfxCalm: vi.fn(),
  unlockAudio: vi.fn(),
  musicDuck: vi.fn(),
  musicSync: vi.fn(),
}));

let st: State;
const wuerfe = (): number => doAct.mock.calls.filter(([a]) => a.type === 'paroll').length;
const wait = (ms: number): void => void vi.advanceTimersByTime(ms);
/** Meine Würfel liegen, wie nach der Antwort des Gastgebers: Ab jetzt läuft die Nachlaufzeit */
function landung(): void {
  App.busy = false;
  flyIn(App.view!, { k: 'paroll', n: 99, p: 'h', d: [1, 2, 3, 4, 5] } as Extract<LogEntry, { k: 'paroll' }>);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', {
    ...RUHIG,
    hidden: false,
    activeElement: null,
    querySelector: (q: string) => (q === '#scr-game' ? { getClientRects: () => [{}] } : null),
    body: {
      classList: { contains: () => false, add: () => undefined, remove: () => undefined },
      style: { removeProperty: () => undefined },
    },
  });
  const rng = rngF(3);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  addPlayer(st, 'a', 'Ben');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  paSkipOpen(st, rng);
  st.turn = 0;
  Object.assign(App, { me: 'h', role: 'host', busy: false, code: 'TEST', view: viewFor(st, 'h') });
  doAct.mockClear();
  setPref('shake', true);
});

afterEach(() => {
  resetThrow();
  setPref('shake', true);
  Object.assign(App, { me: '', role: null, busy: false, code: '', view: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Becher rühren am nativen Tisch (W87)', () => {
  it('klappert mit finger auch ohne „Schütteln zum Würfeln“, auch wenn der Ticker prüft', () => {
    setPref('shake', false);
    expect(paShake('start')).toBe(false);
    expect(isShaking()).toBe(false);
    expect(paShake('start', true)).toBe(true);
    expect(isShaking()).toBe(true);
    wait(1000);
    expect(isShaking()).toBe(true);
  });

  it('stop beendet das Klappern ohne Wurf, auch ein end danach wirft nicht', () => {
    paShake('start', true);
    expect(paShake('stop')).toBe(true);
    expect(isShaking()).toBe(false);
    expect(paShake('end')).toBe(false);
    wait(5000);
    expect(isShaking()).toBe(false);
    expect(wuerfe()).toBe(0);
  });

  it('stop ohne start ist kein Fehler, auch wenn ich nicht dran bin oder kein Tisch da ist', () => {
    expect(paShake('stop')).toBe(true);
    st.turn = 1;
    App.view = viewFor(st, 'h');
    expect(paShake('stop')).toBe(true);
    App.view = null;
    expect(paShake('stop')).toBe(true);
    expect(isShaking()).toBe(false);
    expect(doAct).not.toHaveBeenCalled();
  });

  it('finger hebt nur den Schalter auf: Bin ich nicht mehr dran, hört das Klappern auf', () => {
    setPref('shake', false);
    paShake('start', true);
    st.turn = 1;
    App.view = viewFor(st, 'h');
    wait(300);
    expect(isShaking()).toBe(false);
    expect(paShake('start', true)).toBe(false);
  });

  it('stop räumt ein start aus dem Flug ab, nach der Landung klappert das nächste sofort', () => {
    paShake('start');
    paShake('end');
    expect(wuerfe()).toBe(1);
    // Im Flug: verworfen samt allem, was noch dazugehört, bis stop
    expect(paShake('start', true)).toBe(true);
    expect(isShaking()).toBe(false);
    paShake('stop');
    landung();
    wait(SHAKE.grace + 50);
    expect(paShake('start', true)).toBe(true);
    expect(isShaking()).toBe(true);
  });

  it('stop lässt die Sperre nach einem Wurf stehen', () => {
    paShake('start');
    paShake('end');
    paShake('stop');
    App.busy = false;
    paShake('start');
    paShake('end');
    expect(isShaking()).toBe(false);
    expect(wuerfe()).toBe(1);
  });

  it('ein start kurz nach der Landung wartet, mit finger auch ohne Schalter, und stop räumt es ab', () => {
    setPref('shake', false);
    landung();
    paShake('start', true);
    expect(isShaking()).toBe(false);
    wait(SHAKE.grace + 50);
    expect(isShaking()).toBe(true);
    paShake('stop');

    landung();
    paShake('start', true);
    paShake('stop');
    wait(SHAKE.grace + 1000);
    expect(isShaking()).toBe(false);
    expect(paShake('end')).toBe(false);
    expect(wuerfe()).toBe(0);
  });

  it('gleich wieder rühren: Das neue Klappern hat seine eigene Frist und sein eigenes finger', () => {
    paShake('start');
    wait(5000);
    paShake('stop');
    setPref('shake', false);
    wait(100);
    paShake('start', true);
    wait(300);
    expect(isShaking()).toBe(true);
    wait(5000);
    expect(isShaking()).toBe(true);
    wait(1000);
    expect(isShaking()).toBe(false);
  });
});
