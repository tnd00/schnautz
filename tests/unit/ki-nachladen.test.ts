/*
 * 2.30: Die KI von Spicker kommt mit dem Tisch-Stück. Scheitert das Laden (Netz weg, neuer Stand), versucht es der
 * Tisch weiter, und sobald das Stück da ist, zieht die KI, ohne dass jemand etwas tun muss (Bedingung von a0, 24.12.2026).
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Das Stück: So oft scheitert es noch, danach trägt es sich ein wie src/ui/cabo/index.ts */
const piece = vi.hoisted(() => ({ fails: 2, tries: 0, there: false, add: () => undefined as void }));
vi.mock('../../src/ui/game-ui', async (orig) => ({
  ...(await orig<object>()),
  gameMissing: (g: string) => g === 'cabo' && !piece.there,
  loadGame: async () => {
    piece.tries++;
    if (piece.fails-- > 0) throw new Error('weg');
    piece.there = true;
    piece.add();
  },
}));
vi.mock('../../src/ui/screens', () => ({ setNet: vi.fn(), setWait: vi.fn(), showScreen: vi.fn() }));
// Gezeichnet wird hier nichts: Die erste Ansicht nach dem Laden kommt bis zum Verlauf
const drawn = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/socke', () => ({ sockeSync: drawn }));
vi.mock('../../src/ui/ceremony', async (orig) => ({ ...(await orig<object>()), ceremonyGuard: vi.fn() }));
vi.mock('../../src/ui/livefx', () => ({ liveFx: vi.fn() }));
vi.mock('../../src/ui/render/index', () => ({ render: vi.fn() }));
vi.mock('../../src/ui/render/log', () => ({ renderLog: vi.fn() }));
vi.mock('../../src/ui/effects', () => ({ effects: vi.fn(), hostNote: vi.fn() }));
vi.mock('../../src/ui/clock', () => ({ syncClock: vi.fn() }));
vi.mock('../../src/ui/nextround', () => ({ syncNext: vi.fn() }));
vi.mock('../../src/ui/toss', async (orig) => ({ ...(await orig<object>()), placePick: vi.fn() }));
vi.mock('../../src/ui/shithead/window', () => ({ syncWin: vi.fn() }));

import { botCabo } from '../../src/bots/cabo';
import { registerBot } from '../../src/bots/lazy';
import { act } from '../../src/game/actions';
// Lädt sonst mit PeerJS, das es hier nicht gibt
import '../../src/net/bots';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { H, hostCommit } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { showScreen } from '../../src/ui/screens';

let st: State;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  Object.assign(piece, { fails: 2, tries: 0, there: false, add: () => registerBot('cabo', botCabo) });
  drawn.mockClear();
  st = newState('h', 'Host');
  st.rules.fill = false;
  st.rules.turnSecs = 0;
  expect(act(st, 'h', { type: 'game', game: 'cabo' })).toBeNull();
  for (let i = 0; i < 2; i++) expect(addBot(st)).toBeNull();
  expect(act(st, 'h', { type: 'start' })).toBeNull();
  Object.assign(App, { role: 'host', me: 'h', code: 'ABCDE', view: null });
  Object.assign(H, { st, live: true, keys: {}, alias: {}, conns: new Map(), commitN: st.n, call: null, goAt: 0 });
});
afterEach(async () => {
  Object.assign(H, { st: null, live: false });
  App.role = null;
  await wait(60_000);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Als Erstes, danach ist die KI eingetragen und bleibt es
it('läuft die Uhr beim Ansehen ab, bevor das Stück da ist, wartet die Runde nicht ewig auf die Person', async () => {
  piece.fails = 99;
  st.rules.turnSecs = 20;
  hostCommit();
  await wait(60_000);
  expect(piece.there).toBe(false);
  expect(st.players.find((p) => p.id === 'h')!.ready).toBe(true);
});

it('beginnt damit die Runde, bleibt der erste Zug dieser Person offen', async () => {
  piece.fails = 99;
  st = newState('h', 'Host');
  addPlayer(st, 'p1', 'Paul');
  Object.assign(st.rules, { fill: false, turnSecs: 20 });
  expect(act(st, 'h', { type: 'game', game: 'cabo' })).toBeNull();
  expect(act(st, 'h', { type: 'start' })).toBeNull();
  Object.assign(H, { st, commitN: st.n });
  const first = st.players[st.turn].id;
  const other = first === 'h' ? 'p1' : 'h';
  const ids = st.cb!.P[other].slice(0, 2).map((s) => s!.id);
  expect(act(st, other, { type: 'cblook', ids })).toBeNull();
  hostCommit();
  for (let i = 0; i < 90 && st.phase === 'peek'; i++) await wait(1000);
  expect([st.phase, st.cb!.t, st.players[st.turn].id]).toEqual(['play', 0, first]);
});

it('scheitert das Stück zweimal, lädt der Tisch weiter und die KI zieht dann von selbst', async () => {
  const n = st.n;
  hostCommit();
  await wait(5900);
  expect([piece.tries, piece.there, st.n]).toEqual([2, false, n]);
  expect(showScreen).toHaveBeenCalledWith('wait');
  await wait(200);
  expect([piece.tries, piece.there]).toEqual([3, true]);
  // Die wartende Ansicht wird gezeigt, und ohne neuen Zug von außen geht es weiter
  expect(drawn).toHaveBeenCalled();
  await wait(15_000);
  expect(st.players.filter((p) => p.bot).every((p) => p.ready || st.phase !== 'peek')).toBe(true);
  expect(st.n).toBeGreaterThan(n);
});

it('wer den Tisch verlässt, lädt nicht weiter', async () => {
  piece.fails = 99;
  hostCommit();
  await wait(3100);
  expect(piece.tries).toBe(2);
  App.role = null;
  await wait(60_000);
  expect(piece.tries).toBe(2);
});

it('nimmt der Gastgeber inzwischen ein anderes Spiel, legt sich die alte Ansicht nach dem Laden nicht darüber', async () => {
  expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
  piece.fails = 3;
  hostCommit();
  await wait(1000);
  expect(act(st, 'h', { type: 'game', game: 'durak' })).toBeNull();
  hostCommit();
  await wait(20_000);
  expect(App.view?.game).toBe('durak');
  // Zurück zu Spicker lädt es neu, bis es klappt
  expect(act(st, 'h', { type: 'game', game: 'cabo' })).toBeNull();
  hostCommit();
  await wait(20_000);
  expect([piece.there, App.view?.game]).toEqual([true, 'cabo']);
});

it('wer geht, während das Stück lädt, bekommt den verlassenen Tisch nicht zurück, der nächste lädt neu', async () => {
  piece.fails = 1;
  piece.add = () => void Object.assign(App, { role: null, view: null });
  hostCommit();
  await wait(4000);
  expect(piece.there).toBe(true);
  expect(App.view).toBeNull();
  // Ein anderer Tisch mit demselben Spiel, noch bevor der alte Zeitgeber abläuft
  Object.assign(piece, { fails: 1, tries: 0, there: false, add: () => registerBot('cabo', botCabo) });
  App.role = 'host';
  hostCommit();
  await wait(1000);
  App.code = 'FGHIJ';
  hostCommit();
  await wait(10);
  expect([piece.there, App.view?.game]).toEqual([true, 'cabo']);
});
