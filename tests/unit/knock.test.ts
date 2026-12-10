import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { toBot } from '../../src/game/flow';
import { helloSeat, mustKnock, seatGuest } from '../../src/game/seats';
import { newState, pIdx } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { rngF } from './helpers';

const fresh = () => 'p-0123456789ab';

/** Tisch mit Gastgeber, Lena und zwei KIs, auf Wunsch schon in der Partie */
function table(running: boolean, open = false): State {
  const rng = rngF(7);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'rules', rules: { fill: true, seats: 4 } }, rng);
  seatGuest(st, 'p-lena', 'Lena');
  if (open) st.rules.open = true;
  if (running) act(st, 'h', { type: 'start' }, rng);
  return st;
}

const knocks = (st: State, pid: string, key: string, name: string, keys: Record<string, string> = {}) =>
  mustKnock(st, helloSeat(st, keys, {}, pid, key, name, fresh), name);

describe('W51: Anklopfen', () => {
  it('in der Lobby nie, auch nicht auf einen KI-Platz am vollen Tisch', () => {
    const st = table(false);
    act(st, 'h', { type: 'addbot' }, rngF(1));
    act(st, 'h', { type: 'addbot' }, rngF(2));
    expect(st.players).toHaveLength(4);
    expect(knocks(st, 'p-neu000000000', 'k', 'Mia')).toBe(false);
  });

  it('mitten in der Partie, wenn ein Fremder einen KI-Platz übernähme', () => {
    const st = table(true);
    expect(st.phase).not.toBe('lobby');
    expect(knocks(st, 'p-neu000000000', 'k', 'Mia')).toBe(true);
    // Auch mit der ID eines KI-Platzes (helloSeat sagt take)
    const bot = st.players.find((p) => p.bot)!;
    expect(knocks(st, bot.id, 'k', 'Mia')).toBe(true);
  });

  it('an offenen Tischen nie', () => {
    expect(knocks(table(true, true), 'p-neu000000000', 'k', 'Mia')).toBe(false);
  });

  it('wer seinen Platz zurückholt, klopft nicht an', () => {
    const st = table(true);
    // Lena ging mitten in der Partie, ihr Platz ist jetzt eine KI: mit Schlüssel oder gleichem Namen zurück
    toBot(st, 'p-lena');
    expect(st.players[pIdx(st, 'p-lena')].bot).toBe(true);
    expect(knocks(st, 'p-lena', 'lenas-schluessel', 'Lena', { 'p-lena': 'lenas-schluessel' })).toBe(false);
    expect(knocks(st, 'p-neu000000000', 'k', 'Lena')).toBe(false);
    // Offline auf dem eigenen Platz, gleicher Name: kein Anklopfen
    const st2 = table(true);
    st2.players[pIdx(st2, 'p-lena')].online = false;
    expect(knocks(st2, 'p-neu000000000', 'k', 'Lena')).toBe(false);
  });

  it('ohne freien KI-Platz kein Anklopfen, dann kommt die normale Absage', () => {
    const st = table(true);
    for (const p of st.players) delete p.bot;
    expect(knocks(st, 'p-neu000000000', 'k', 'Mia')).toBe(false);
  });
});
