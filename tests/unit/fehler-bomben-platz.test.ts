/*
 * Bomben im Ergebnis (W36) gehören der Person, nicht dem Platz: Was die KI oder jemand davor an diesem Platz geworfen
 * hat, meldete die App sonst als eigene Bombe.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { quitPlayer } from '../../src/game/flow';
import { resultOf } from '../../src/game/result';
import { seatGuest } from '../../src/game/seats';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { playOut, rngF } from './helpers';

/** Partie zu dritt, `g` ist ein Mensch. `fours` zählt aus dem Verlauf, wer am Platz `g` Bomben warf */
function table(seed: number) {
  const rng = rngF(seed);
  const st = newState('h', 'Hanna');
  act(st, 'h', { type: 'game', game: 'shithead' }, rng);
  addPlayer(st, 'g', 'Gast');
  addPlayer(st, 'x', 'Xaver');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const fours = { human: 0, bot: 0 };
  let n = st.n;
  const play = (until: (s: State) => boolean): void => {
    const see = (): void => {
      for (const e of st.log)
        if (e.n > n && e.k === 'shburn' && e.four && e.p === 'g') fours[isBot() ? 'bot' : 'human']++;
      n = st.n;
    };
    playOut(st, rng, (s) => (see(), until(s)));
    see();
  };
  const isBot = (): boolean => !!st.players[pIdx(st, 'g')].bot;
  return { st, rng, fours, play };
}

/** Der erste Startwert, bei dem die KI am Platz `g` eine Bombe wirft und die Partie danach noch läuft */
function botBombs() {
  for (let seed = 1; seed < 200; seed++) {
    const t = table(seed);
    t.play((s) => s.phase === 'play');
    quitPlayer(t.st, 'g', t.rng);
    t.play(() => t.fours.bot > 0);
    if (t.st.phase === 'play') return t;
  }
  throw new Error('keine Bombe der KI gefunden');
}

it('wer den Platz einer KI übernimmt, bekommt im Ergebnis nur die eigenen Bomben', () => {
  const { st, fours, play } = botBombs();
  expect(seatGuest(st, 'neu', 'Nele')).toEqual({ id: 'g' });
  play(() => false);
  expect(st.phase).toBe('over');
  expect(resultOf(viewFor(st, 'g'), 'ABCD')?.bombs).toBe(fours.human);
});

it('wer zurückkommt, bekommt die Bomben der KI aus der Zwischenzeit nicht', () => {
  const { st, fours, play } = botBombs();
  expect(seatGuest(st, 'neu', 'Gast')).toEqual({ id: 'g' });
  play(() => false);
  expect(st.phase).toBe('over');
  expect(resultOf(viewFor(st, 'g'), 'ABCD')?.bombs).toBe(fours.human);
});

it('wer übernimmt, bekommt auch die Bomben der Person davor nicht', () => {
  for (let seed = 1; seed < 200; seed++) {
    const { st, rng, fours, play } = table(seed);
    play(() => fours.human > 0);
    if (st.phase !== 'play') continue;
    quitPlayer(st, 'g', rng);
    expect(seatGuest(st, 'neu', 'Nele')).toEqual({ id: 'g' });
    fours.human = 0;
    play(() => false);
    expect(resultOf(viewFor(st, 'g'), 'ABCD')?.bombs).toBe(fours.human);
    return;
  }
  throw new Error('keine Bombe gefunden');
});
