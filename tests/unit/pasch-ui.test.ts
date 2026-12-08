import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, PaState, State } from '../../src/game/types';
import { paDone, paPicks, paStich, stichTimes } from '../../src/ui/pasch/logic';
import { rngF } from './helpers';

registerLogic('pasch', paLogic);

function table(n: number, short = false): State {
  const rng = rngF(3);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, fill: false, pa: { short } } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}
const pa = (st: State) => st.pa as PaState;

describe('Pasch am Tisch: Vorschläge', () => {
  it('sind leer, bevor gewürfelt ist und wenn ich nicht dran bin', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(paPicks(st, me)).toEqual([]);
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, other)).toEqual([]);
  });

  it('nennen die drei erlaubten Felder mit den meisten Punkten, bei Gleichstand in Blockreihenfolge', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).dice = [6, 6, 6, 2, 3];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([
      { f: 'k3', pts: 23 },
      { f: 'chance', pts: 23 },
      { f: 'n6', pts: 18 },
    ]);
    pa(st).P[me].k3 = 23;
    expect(paPicks(st, me).map((p) => p.f)).toEqual(['chance', 'n6', 'n3']);
  });

  it('lassen beim Joker nur das erzwungene obere Feld zu', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    pa(st).P[me].pasch = 50;
    pa(st).dice = [4, 4, 4, 4, 4];
    pa(st).roll = 1;
    expect(paPicks(st, me)).toEqual([{ f: 'n4', pts: 20 }]);
  });

  it('zählen in der kurzen Partie nur sieben Felder', () => {
    const st = table(2, true);
    const me = st.players[st.turn].id;
    pa(st).P[me].n1 = 3;
    expect(paDone(st, me)).toEqual({ done: 1, all: 7 });
  });
});

describe('Pasch am Tisch: Stechen', () => {
  it('liest nur die Stechrunden der laufenden Partie', () => {
    const log = [
      { n: 1, k: 'pastich', d: { a: [1, 1, 1, 1, 1] } },
      { n: 2, k: 'game', g: 2, game: 'pasch' },
      { n: 3, k: 'pastich', d: { a: [6, 6, 6, 6, 6], b: [6, 6, 6, 6, 6] } },
      { n: 4, k: 'pastich', d: { a: [1, 2, 3, 4, 5], b: [2, 2, 2, 2, 2] } },
      { n: 5, k: 'paend', p: 'a' },
    ] as LogEntry[];
    expect(paStich(log).map((e) => e.n)).toEqual([3, 4]);
  });

  it('verteilt die Zeilen in der Zeit, die die Zeremonie wartet', () => {
    expect(stichTimes(2, 1800)).toEqual([500, 1400]);
    expect(stichTimes(1, 1800)).toEqual([500]);
    const t = stichTimes(4, 3600);
    expect(t[0]).toBe(500);
    expect(t[3]).toBeLessThanOrEqual(3600 - 400);
  });
});
