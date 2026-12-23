/*
 * W90 (2.28): „Bereit“ in der Lobby. Nur ein Zeichen für die anderen, gestartet wird weiter vom Gastgeber. Es fällt
 * zurück, sobald etwas anderes gilt: neues Spiel, neuer Einsatz, Start.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, mkPlayer, newState } from '../../src/game/state';
import type { Action, GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { setOpenGuard } from '../../src/game/open-guard';
import { PLAYABLE, rngF } from './helpers';

function lobby(game: GameKind = 'shithead'): State {
  const st = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  addPlayer(st, 'k', 'Kim');
  st.game = game;
  st.players.forEach((p, i) => (p.sl = String(i).repeat(32)));
  return st;
}
const go = (st: State, pid: string, a: Action): void => expect(act(st, pid, a, rngF(3))).toBeNull();
const bereit = (st: State): string[] => st.players.filter((p) => p.ready).map((p) => p.id);

describe('W90 Bereit in der Lobby', () => {
  it('setzt nur das Zeichen, alle sehen es, auch wenn alle bereit sind, startet nichts', () => {
    const st = lobby();
    const n = st.log.length;
    go(st, 'g', { type: 'ready' });
    expect(bereit(st)).toEqual(['g']);
    expect(viewFor(st, 'k').players.map((p) => p.ready)).toEqual([false, true, false]);
    for (const id of ['h', 'g', 'k', 'g']) go(st, id, { type: 'ready' });
    expect(bereit(st)).toEqual(['h', 'g', 'k']);
    expect(st).toMatchObject({ phase: 'lobby', sh: null });
    expect(st.log).toHaveLength(n);
    // Wer neu dazukommt, ist es nicht
    addPlayer(st, 'n', 'Nora');
    expect(bereit(st)).toEqual(['h', 'g', 'k']);
  });

  it('gilt nicht für eine KI', () => {
    const st = lobby();
    st.players.push(mkPlayer('b-1', 'Kalle', 3, true));
    go(st, 'b-1', { type: 'ready' });
    expect(bereit(st)).toEqual([]);
  });

  it('fällt bei neuem Spiel und neuem Einsatz zurück, bei allem anderen nicht', () => {
    setOpenGuard({ names: () => true, name: () => true, chat: () => true, phrase: () => undefined } as never);
    const st = lobby();
    const alle = (): void => ['g', 'k'].forEach((id) => go(st, id, { type: 'ready' }));
    alle();
    go(st, 'h', { type: 'game', game: 'shithead' });
    go(st, 'h', { type: 'rules', rules: { lives: 4 } });
    go(st, 'g', { type: 'vote', game: 'durak' });
    expect(bereit(st)).toEqual(['g', 'k']);
    go(st, 'h', { type: 'game', game: 'durak' });
    expect(bereit(st)).toEqual([]);
    alle();
    go(st, 'h', { type: 'rules', rules: { open: true, stake: 100 } });
    expect(st.rules.stake).toBe(100);
    expect(bereit(st)).toEqual([]);
    // W100: Um Coins geht Bereit nur mit Konto
    st.players.forEach((p, i) => (p.acc = `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`));
    alle();
    // Wieder privat heißt ohne Einsatz
    go(st, 'h', { type: 'rules', rules: { open: false } });
    expect(st.rules.stake).toBeUndefined();
    expect(bereit(st)).toEqual([]);
    setOpenGuard(null as never);
  });

  it.each(PLAYABLE)('%s: Nach dem Start ist niemand mehr bereit, die Lobby danach beginnt neu', (game) => {
    const st = lobby(game);
    for (const id of ['h', 'g', 'k']) go(st, id, { type: 'ready' });
    go(st, 'h', { type: 'start' });
    expect(st.phase).not.toBe('lobby');
    expect(bereit(st)).toEqual([]);
    go(st, 'h', { type: 'tolobby' });
    expect(bereit(st)).toEqual([]);
  });
});
