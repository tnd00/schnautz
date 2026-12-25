/*
 * Früherer Fehler (98124f9): Ein geplanter Spruch der KI kam erst an, als die Partie schon abgebrochen war, und stand
 * dann in der Lobby oder in der nächsten Partie. Die Sprüche plant der echte Gastgeber in src/net/bots.ts.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const hostCommit = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/host', async (orig) => ({ ...(await orig<object>()), hostCommit }));

import { loadTaunts } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { addBot, addLog, newState } from '../../src/game/state';
import type { Action, State } from '../../src/game/types';
import { botChatter, BOTS, resetBots } from '../../src/net/bots';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

let st: State;
const zug = (a: Action): void => expect(act(st, 'h', a, rngF(3))).toBeNull();
const chats = (): number => st.log.filter((e) => e.k === 'chat').length;

beforeAll(() => loadTaunts());
beforeEach(() => {
  vi.useFakeTimers();
  // Jeder Spruch kommt, und zwar so früh wie möglich
  vi.spyOn(Math, 'random').mockReturnValue(0);
  st = newState('h', 'Mia');
  st.rules.turnSecs = 0;
  zug({ type: 'game', game: 'schnautz' });
  expect(addBot(st, rngF(4))).toBeNull();
  zug({ type: 'start' });
  Object.assign(App, { role: 'host', me: 'h' });
  H.st = st;
  resetBots();
  BOTS.chatAt = 0;
  // Der erste Aufruf merkt sich nur den Stand, danach klopft die Person und eine KI plant ihren Spruch dazu
  botChatter();
  addLog(st, { k: 'knock', p: 'h' });
  botChatter();
  expect(chats()).toBe(0);
});
afterEach(() => {
  H.st = null;
  App.role = null;
  resetBots();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('Gegenprobe: Läuft die Partie weiter, kommt der Spruch der KI', () => {
  vi.advanceTimersByTime(5000);
  expect(chats()).toBe(1);
});

it.each(['tolobby', 'restart'] as const)('Nach „%s“ kommt kein Spruch zur alten Partie mehr an', (type) => {
  const games = st.games;
  zug({ type });
  // „Neue Partie“ läuft gleich wieder, dort zählt nur die Partienummer
  expect([st.phase === 'lobby', st.games > games]).toEqual(type === 'tolobby' ? [true, false] : [false, true]);
  vi.advanceTimersByTime(5000);
  expect(chats()).toBe(0);
});

it('Eine KI, die in der Lobby dazukommt, begrüßt die Leute (fehlte seit 98124f9)', () => {
  zug({ type: 'tolobby' });
  vi.advanceTimersByTime(5000);
  botChatter();
  BOTS.chatAt = 0;
  zug({ type: 'addbot' });
  botChatter();
  vi.advanceTimersByTime(5000);
  expect(chats()).toBe(1);
});
