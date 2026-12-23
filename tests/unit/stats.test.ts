/** Spiel-Log in Supabase (src/net/stats.ts): welche Einträge im Verlauf welche Zeile ergeben. */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { setReign } from '../../src/game/games';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { statRows, tischRow } from '../../src/net/stats';
import { rngF } from './helpers';

function table(game: GameKind): State {
  const rng = rngF(5);
  const st = newState('h', 'Gastgeber');
  addPlayer(st, 'p1', 'Gast');
  addBot(st, rng);
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { dealerChoice: false } }, rng);
  return st;
}

describe('statRows', () => {
  // W98: Postgres lehnt ein halbes Emoji ab, dann fehlte die Zeile. So ein Name steht noch in alten gespeicherten Tischen
  it('schickt nie ein halbes Emoji', () => {
    const st = table('schnautz');
    st.players[1].name = 'Gast\ud83d';
    expect(tischRow(st, 'ABC12').leute).toEqual(['Gastgeber', 'Gast']);
  });

  it('meldet den Start jeder Partie mit Menschen und KIs, sonst nichts', () => {
    for (const game of ['schnautz', 'shithead', 'durak', 'cabo', 'pasch'] as const) {
      const st = table(game);
      const from = st.n;
      expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
      const rows = statRows(
        st,
        st.log.filter((e) => e.n > from),
        'ABC12',
        1000,
      );
      expect(rows).toEqual([
        expect.objectContaining({
          art: 'start',
          tisch: 'ABC12',
          partie: 1,
          spiel: game,
          leute: ['Gastgeber', 'Gast'],
          kis: 1,
        }),
      ]);
    }
  });

  it('Ende mit Sieger, Verlierer und Dauer, Abbruch mit Spiel', () => {
    const st = table('durak');
    const from = st.n;
    act(st, 'h', { type: 'start' }, rngF(1));
    statRows(
      st,
      st.log.filter((e) => e.n > from),
      'XY',
      1000,
    );
    setReign(st, 'durak', 'h', 'p1');
    const end = statRows(st, [{ n: st.n + 1, k: 'dkend', p: 'p1' }], 'XY', 61_000);
    expect(end).toEqual([
      expect.objectContaining({
        art: 'ende',
        partie: 1,
        spiel: 'durak',
        sieger: 'Gastgeber',
        verlierer: 'Gast',
        dauer_s: 60,
      }),
    ]);
    const ab = statRows(st, [{ n: st.n + 2, k: 'abort', p: 'h', game: 'durak' }], 'XY', 70_000);
    expect(ab).toEqual([expect.objectContaining({ art: 'abbruch', spiel: 'durak', partie: 1 })]);
    // Chat, Züge und Reaktionen ergeben keine Zeile
    expect(statRows(st, [{ n: st.n + 3, k: 'chat', p: 'h', text: 'hi' }], 'XY', 0)).toEqual([]);
  });

  it('Schnautz-Ende über szend mit Sieger und wer zuletzt unterging', () => {
    const st = table('schnautz');
    act(st, 'h', { type: 'start' }, rngF(1));
    setReign(st, 'schnautz', 'p1');
    const end = statRows(st, [{ n: st.n + 1, k: 'szend', p: 'p1', down: ['h'] }], 'XY', 0);
    expect(end).toEqual([
      expect.objectContaining({ art: 'ende', spiel: 'schnautz', sieger: 'Gast', verlierer: 'Gastgeber' }),
    ]);
  });

  it('Tisch mit dem Gastgeber, Namen und Code gekürzt wie in der Tabelle', () => {
    const st = newState('h', 'Bartholomäus-Kim-Lang');
    expect(tischRow(st, 'ABCDEFGHIJKLMNOP')).toMatchObject({
      art: 'tisch',
      tisch: 'ABCDEFGHIJKL',
      leute: ['Bartholomäus-Kim'],
      kis: 0,
    });
  });
});
