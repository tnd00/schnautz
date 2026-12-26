/* Frage 87: Wer selbst mitten aus einer Partie um Coins geht, meldet es der App (`left`), bevor der Stand weg ist. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const hostLeave = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/handover', () => ({ hostLeave }));
vi.mock('../../src/ui/apply', () => ({ applyView: vi.fn() }));
vi.mock('../../src/ui/screens', () => ({
  setNet: vi.fn(),
  setWait: vi.fn(),
  updateTitle: vi.fn(),
  showScreen: vi.fn(),
}));
vi.mock('../../src/ui/reset', () => ({ resetTableUI: vi.fn() }));
vi.mock('../../src/ui/start', () => ({ initStart: vi.fn(), renderResume: vi.fn(), showStartError: vi.fn() }));

import { act } from '../../src/game/actions';
import { matchOf } from '../../src/game/result';
import { addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App, watch } from '../../src/ui/app';
import { leaveTable } from '../../src/ui/events';
import { rngF } from './helpers';

function tisch(stake: boolean): State {
  const st = newState('h', 'Mia');
  addPlayer(st, 'p1', 'Ben');
  act(st, 'h', { type: 'rules', rules: { dealerChoice: false } }, rngF(2));
  expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
  if (stake) Object.assign(st.rules, { open: true, stake: 100 });
  return st;
}

/** Geht als `me`, bis der Tisch weg ist, und nennt, was die App erfährt */
async function geht(st: State, me: string, ...wie: Parameters<typeof leaveTable>): Promise<unknown[]> {
  Object.assign(App, { me, role: me === 'h' ? 'host' : 'guest', code: 'ABCDE', view: viewFor(st, me) });
  const left: unknown[] = [];
  watch.left = (v) => left.push(matchOf(v, App.code));
  leaveTable(...wie);
  await vi.waitFor(() => expect(App.view).toBeNull());
  return left;
}

beforeEach(() => {
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  vi.stubGlobal('document', { querySelector: () => ({ innerHTML: '' }) });
});
afterEach(() => {
  delete watch.left;
  Object.assign(App, { me: '', role: null, code: '', view: null });
  vi.unstubAllGlobals();
});

it('Gast und Gastgeber melden die laufende Partie wie in `result`, der Gastgeber mit und ohne Nachfolger', async () => {
  for (const [me, online] of [
    ['p1', true],
    ['h', true],
    ['h', false],
  ] as const) {
    const st = tisch(true);
    st.players.forEach((p) => (p.online = p.id === 'h' || online));
    hostLeave.mockClear();
    const [m, ...mehr] = (await geht(st, me)) as { table: string; n: number }[];
    expect(mehr).toEqual([]);
    expect(hostLeave).toHaveBeenCalledTimes(me === 'h' && online ? 1 : 0);
    expect(m, me).toEqual(matchOf(viewFor(st, me), 'ABCDE'));
    expect(m.table).toMatch(/^ABCDE-\d+$/);
    // Das Beispiel für die App hat dieselben Felder
    const f = JSON.parse(readFileSync(new URL('../fixtures/bridge/nachricht-left.json', import.meta.url), 'utf8'));
    expect(Object.keys(f).sort()).toEqual(['e', ...Object.keys(m)].sort());
  }
});

it('nichts ohne Einsatz, nach dem Ende und wenn die Uhr jemanden vom Platz nimmt', async () => {
  expect(await geht(tisch(false), 'p1')).toEqual([]);
  expect(await geht(tisch(true), 'h', 'slow')).toEqual([]);
  // Der Server hat das Setzen abgelehnt (`leave` mit why aus der App)
  expect(await geht(tisch(true), 'p1', undefined, false)).toEqual([]);
  const over = tisch(true);
  over.phase = 'over';
  expect(await geht(over, 'p1')).toEqual([]);
  const vorher = tisch(true);
  vorher.phase = 'lobby';
  expect(await geht(vorher, 'p1')).toEqual([]);
});
