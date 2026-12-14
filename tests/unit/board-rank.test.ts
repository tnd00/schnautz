/*
 * Bestenliste (src/ui/render/board.ts, KW1): Plätze als Abzeichen in Tinte mit Zahl, gleich für alle, Platz 1
 * kräftiger (k1), keine bunten Medaillen.
 */
import { expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { boardHTML } from '../../src/ui/render/board';
import { playOut, rngF } from './helpers';

it('zeigt Plätze als Abzeichen mit Zahl statt Medaillen', () => {
  const rng = rngF(7);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game: 'shithead' }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  playOut(st, rngF(11));
  expect(st.phase).toBe('over');
  const v = viewFor(st, 'a');
  App.me = v.me;
  const html = boardHTML(v);
  expect(html).not.toMatch(/🥇|🥈|🥉/u);
  expect(html.match(/class="lbk k1">1</g)).toHaveLength(1);
  for (const n of [2, 3]) expect(html).toContain(`class="lbk">${n}<`);
});
