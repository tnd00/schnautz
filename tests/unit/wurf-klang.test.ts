/*
 * W96: Am nativen Tisch fliegt ein Wurf in der App 650 ms, das Web lässt den Flug darunter weg (Klasse calm aus
 * src/native/tisch). Der Aufschlag samt Klang wartet deshalb so lange, außer „Ruhig“ ist wirklich an. Der Wurf geht
 * durch applyView wie am echten Tisch, mit falschen Zeitgebern.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { command, flush, start } from '../../src/native/tisch/index';
import { App, watch } from '../../src/ui/app';
import { applyView } from '../../src/ui/apply';
import { setPref } from '../../src/ui/prefs';
import { resetTableUI } from '../../src/ui/reset';
import { resetToss, TOSS } from '../../src/ui/toss';
import { rngF } from './helpers';

const sfx = vi.hoisted(() => vi.fn((_name: string, _vol?: number) => () => undefined));
// Ganz ersetzt: Mit dem Original im Schlepptau bekäme toss.ts über den Importkreis das echte sfx
vi.mock('../../src/ui/sound', () => ({
  sfx,
  sfxCalm: vi.fn(),
  audio: () => null,
  unlockAudio: vi.fn(),
  musicSync: vi.fn(),
  musicDuck: vi.fn(),
  setSbVolume: vi.fn(),
  renderSoundBtn: vi.fn(),
}));
vi.mock('../../src/ui/render/index', () => ({ render: () => watch.table?.() }));
vi.mock('../../src/ui/render/log', async (orig) => ({
  ...(await orig<object>()),
  renderLog: vi.fn(),
  resetLog: vi.fn(),
}));

/** classList mit Gedächtnis, denn „calm“ an html entscheidet über den Flug */
function classes(...have: string[]) {
  const set = new Set(have);
  return {
    add: (c: string) => void set.add(c),
    remove: (c: string) => void set.delete(c),
    toggle: (c: string, on?: boolean) => void ((on ?? !set.has(c)) ? set.add(c) : set.delete(c)),
    contains: (c: string) => set.has(c),
  };
}

/** Element, das alles schluckt */
const element = () => ({
  style: { setProperty: vi.fn(), removeProperty: vi.fn() },
  dataset: {},
  classList: classes('ingame'),
  append: vi.fn(),
  appendChild: vi.fn(),
  replaceChildren: vi.fn(),
  remove: vi.fn(),
  setAttribute: vi.fn(),
  addEventListener: vi.fn(),
  matches: () => false,
  querySelector: () => null,
  querySelectorAll: () => [],
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
});

const FLUG = 650;
let st: State;
let codes = 0;
const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const klang = (): number => sfx.mock.calls.filter(([name]) => name === 'splat').length;

/** Zug beim Gastgeber, danach seine neue Ansicht wie nach hostCommit */
function play(pid: string, a: Parameters<typeof act>[2]): void {
  expect(act(st, pid, a, rngF(1))).toBeNull();
  applyView(viewFor(st, 'h'));
}
const wirf = (von = 'a'): void => play(von, { type: 'toss', item: 'tomato', to: 'b' });

beforeEach(async () => {
  const el = element();
  vi.stubGlobal('document', {
    hidden: false,
    // Kacheln und Ebenen gibt es, damit der Wurf ein Ziel hat, ein Fenster liegt keins darüber
    querySelector: (q: string) => (q.includes('modal') ? null : el),
    querySelectorAll: () => [],
    getElementById: () => null,
    documentElement: { ...element(), classList: classes() },
    body: element(),
    head: element(),
    createElement: element,
  });
  vi.stubGlobal('window', {
    innerWidth: 390,
    innerHeight: 844,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.useFakeTimers();
  const rng = rngF(7);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Lena');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  Object.assign(App, { me: 'h', role: 'host', view: null, lastSig: null, seenN: 0, code: `WK${++codes}` });
  Object.assign(App, { fxSync: true, fxQuietUntil: 0, zerHide: '', busy: false });
  start({ post: vi.fn(), mine: vi.fn(), v: 1, chat: () => [], emote: vi.fn() });
  command({ t: 'tisch', an: true, v: 1 });
  applyView(viewFor(st, 'h'));
  flush();
  await wait(50);
  // Der native Tisch steht: calm ist gesetzt, die Vorliebe selbst nicht
  expect(document.documentElement.classList.contains('calm')).toBe(true);
  TOSS.sfxAt = 0;
  sfx.mockClear();
});

afterEach(() => {
  resetToss();
  command({ t: 'tisch', an: false });
  setPref('calm', 'auto');
  Object.assign(App, { me: '', role: null, view: null, code: '' });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Klang eines Wurfs am nativen Tisch (W96)', () => {
  it('kommt erst mit dem Aufschlag, genau einmal', async () => {
    wirf();
    await wait(FLUG - 1);
    expect(klang()).toBe(0);
    await wait(1);
    expect(klang()).toBe(1);
    await wait(5000);
    expect(klang()).toBe(1);
  });

  it('kommt mit „Ruhig“ sofort, denn dort fliegt nichts', () => {
    setPref('calm', 'on');
    wirf();
    expect(klang()).toBe(1);
  });

  it('kommt nicht nach, wenn man vorher vom Tisch geht', async () => {
    wirf();
    await wait(300);
    resetTableUI();
    await wait(5000);
    expect(klang()).toBe(0);
  });

  it('kommt nicht nach, wenn der Tisch vorher in die Lobby zurückgeht', async () => {
    wirf();
    await wait(300);
    play('h', { type: 'tolobby' });
    await wait(5000);
    expect(klang()).toBe(0);
  });

  it('kommt auch nicht nach, wenn der eigene Wurf noch auf das Karussell wartet', async () => {
    TOSS.waitUntil = Date.now() + 400;
    wirf('h');
    await wait(300);
    resetTableUI();
    await wait(5000);
    expect(klang()).toBe(0);
  });
});
