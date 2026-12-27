/*
 * Endspiele nur unter KIs, die sich im Kreis drehten (gefunden in 87.000 Partien, Stand 2.35.0): Bei leerem Stapel
 * spielten Durak- und Shithead-KIs immer dieselben Züge. Ab dem dritten Mal derselben Lage wählt die KI frei
 * (`isLoop` in src/net/pace.ts). Spielt noch ein Mensch mit, ändert sich nichts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { livePlayers } from '../../src/game/games';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { GameKind, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { isLoop } from '../../src/net/pace';
import { rngF } from './helpers';

const KREISE: [game: GameKind, rules: object, n: number, seed: number][] = [
  ['durak', {}, 6, 9101613],
  ['durak', { dk: { transfer: true, show: true } }, 2, 9100693],
  ['durak', {}, 4, 9002371],
  ['shithead', {}, 4, 9002589],
];

beforeAll(async () => {
  await import('../../src/ui/durak/index');
});

/** Ein Zug am Tisch, `los` wie beim Gastgeber (net/bots.ts) */
function schritt(st: State, rng: Rng, los: boolean): boolean {
  if (st.sh?.win?.lock) return !act(st, 'p0', { type: 'shunlock', id: st.sh.win.id }, rng);
  if (st.dk?.end) return !act(st, 'p0', { type: 'dkunlock', id: st.dk.end.id }, rng);
  let was = false;
  for (const p of st.players) {
    const a = botDecide(viewFor(st, p.id, true), rng, 'normal', los);
    if (!a || act(st, p.id, a, rng)) continue;
    was = true;
    if (a.type !== 'ready') return true;
  }
  return was;
}

/** Spielt höchstens `max` Züge. `mensch`: Einer der noch Spielenden ist keine KI */
function partie([game, rules, n, seed]: (typeof KREISE)[number], max: number, frei: boolean, mensch = false) {
  const rng = rngF(seed);
  const st = newState('p0', 'P0');
  st.rules.seats = 8;
  st.game = game;
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  st.rules = sanitizeRules({ seats: 8, turnSecs: 0, ...rules });
  act(st, 'p0', { type: 'start' }, rng);
  st.players.forEach((p) => (p.bot = true));
  let k = 0;
  let los = 0;
  for (; st.phase !== 'over' && k < max; k++) {
    if (mensch) st.players.forEach((p) => (p.bot = p !== livePlayers(st)[0]));
    const kreis = isLoop(st);
    if (kreis) los++;
    if (!schritt(st, rng, frei && kreis)) break;
  }
  return { st, k, los };
}

describe('Endspiele nur unter KIs enden', () => {
  it.each(KREISE)('%s %j zu %i (%i): drehte sich im Kreis, endet jetzt', (...f) => {
    expect(partie(f, 1000, false).st.phase).toBe('play');
    const { st, k, los } = partie(f, 1000, true);
    expect(st.phase).toBe('over');
    expect(los).toBeGreaterThan(0);
    expect(k).toBeLessThan(700);
  });

  it.each(KREISE)('%s %j zu %i (%i): endet auch mit anderem Zufall', (...f) => {
    const { st } = partie(f, 300, false);
    for (let r = 0; r < 12; r++) {
      const c = structuredClone(st);
      const q = rngF(500 + r);
      let k = 0;
      while (c.phase !== 'over' && k < 1500 && schritt(c, q, isLoop(c))) k++;
      expect(c.phase, `Zufall ${r} nach ${k} Zügen`).toBe('over');
    }
  });

  it.each(KREISE)('%s %j zu %i (%i): Spielt ein Mensch mit, zählt nichts', (...f) => {
    expect(partie(f, 600, true, true).los).toBe(0);
  });
});
