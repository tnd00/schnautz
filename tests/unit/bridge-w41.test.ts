/*
 * Brücke W41 (2.19.1): Läuft eine Partie, fehlt der Block lobby. Dann trägt der Stand `party` mit Plätzen, Platzzahl
 * und Stimmen für die nächste Partie, damit die App „Wer ist da“ und „Als Nächstes“ auch in der Spielhalle zeigt.
 * Das Beispiel nachricht-state-party-partie.json entsteht hier (neu schreiben mit BRIDGE_FIXTURES=1).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../src/game/types';
import { rngF } from './helpers';

const scr = vi.hoisted(() => ({ now: 'game' }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

const FILE = new URL('../fixtures/bridge/nachricht-state-party-partie.json', import.meta.url);
let br: typeof import('../../src/native/bridge');

beforeEach(async () => {
  scr.now = 'game';
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.resetModules();
  br = await import('../../src/native/bridge');
});

afterEach(async () => {
  const { App } = await import('../../src/ui/app');
  App.role = null;
  App.view = null;
  vi.unstubAllGlobals();
});

/** Party zu viert (zwei Menschen, zwei KI), Shithead läuft, Ben hat schon für Durak gestimmt */
async function running(): Promise<State> {
  const { newState, addPlayer } = await import('../../src/game/state');
  const { act } = await import('../../src/game/actions');
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game: 'shithead' });
  act(st, 'h', { type: 'rules', rules: { seats: 4 } });
  addPlayer(st, 'g', 'Ben');
  act(st, 'h', { type: 'addbot' });
  act(st, 'h', { type: 'addbot' });
  // Feste Kennungen und Namen der KI, damit das Beispiel gleich bleibt
  Object.assign(st.players[2], { id: 'b-00000000002a', name: 'Uschi' });
  Object.assign(st.players[3], { id: 'b-00000000002b', name: 'Manni' });
  st.evening!.since = 1765289000000;
  expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
  expect(act(st, 'g', { type: 'vote', game: 'durak' })).toBeNull();
  return st;
}

async function show(st: State, me: string) {
  const { App } = await import('../../src/ui/app');
  const { viewFor } = await import('../../src/game/view');
  Object.assign(App, { role: me === st.host ? 'host' : 'guest', me, code: 'PRTY7' });
  App.view = viewFor(st, me);
  return br.bridgeState();
}

describe('W41 Plätze der Party während der Partie', () => {
  it('schickt party statt lobby, solange die Partie läuft', async () => {
    const st = await running();
    const s = await show(st, 'g');
    expect(s.lobby).toBeUndefined();
    expect(s.party?.seats.map((p) => [p.name, p.bot, p.me, p.host])).toEqual([
      ['Tina', false, false, true],
      ['Ben', false, true, false],
      [st.players[2].name, true, false, false],
      [st.players[3].name, true, false, false],
    ]);
    expect(s.party?.limit).toBe(4);
    expect(s.party?.votes).toEqual([{ game: 'durak', count: 1, ids: ['g'] }]);
    expect(s.party?.myVote).toBe('durak');
    const msg = { e: 'state', state: { ...s, name: '', version: 'x' } };
    if (process.env.BRIDGE_FIXTURES) writeFileSync(FILE, `${JSON.stringify(msg, null, 2)}\n`);
    const want = JSON.parse(readFileSync(FILE, 'utf8')) as typeof msg;
    expect(want.state.party).toEqual(s.party);
    expect(Object.keys(want.state).sort()).toEqual(Object.keys(msg.state).sort());
  });

  it('in der Lobby kein party, dort steht alles in lobby', async () => {
    const { newState } = await import('../../src/game/state');
    scr.now = 'lobby';
    const s = await show(newState('h', 'Tina'), 'h');
    expect(s.party).toBeUndefined();
    expect(s.lobby).toBeDefined();
  });
});
