/* Fehler bei Spicker aus der Suche vom 25.12.2026, jeder mit dem Ablauf, in dem er auftrat. */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { takeSeat } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, CbRules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

const zug = (st: State, pid: string, a: Action): void => expect(act(st, pid, a, rngF(5))).toBeNull();

/** Spicker mit h und den Genannten, h fängt an, alle haben ihre ersten zwei Karten angesehen */
function tisch(andere: string[], cb: Partial<CbRules> = {}): State {
  const st = newState('h', 'Mia');
  zug(st, 'h', { type: 'game', game: 'cabo' });
  zug(st, 'h', { type: 'rules', rules: { turnSecs: 20, cb } });
  for (const id of andere) addPlayer(st, id, id.toUpperCase());
  zug(st, 'h', { type: 'start' });
  st.cb!.start = 'h';
  for (const p of st.players) zug(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) });
  return st;
}

it('Wer einen KI-Platz übernimmt, für den spielt nach Ablauf der Uhr keine KI mit dem Wissen der alten', () => {
  const st = tisch(['a', 'b']);
  const b = st.players.find((p) => p.id === 'b')!;
  b.bot = true;
  expect(Object.keys(viewFor(st, 'b').cb!.know!)).toHaveLength(2);
  takeSeat(st, 'b', 'Neu');
  // Ansicht für den Ersatzzug (src/net/clock.ts): nur, was diese Person selbst gesehen hat
  expect(viewFor(st, 'b', true).cb!.know).toEqual({});
});
