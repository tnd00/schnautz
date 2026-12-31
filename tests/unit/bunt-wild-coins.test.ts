/* „Wild“ um Coins, wenn BU_WILD_COINS an ist. Aus prüft es bunt-wild.test.ts („Um Coins“) */
import { expect, it, vi } from 'vitest';
import { buLogic, buRules } from '../../src/game/bunt';
import { buCards } from '../../src/game/bunt-karten';
import { ruleTags } from '../../src/game/games';
import { act } from '../../src/game/actions';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import { sanitizeState } from '../../src/net/sanitize-view';
import { ruleDefs } from '../../src/ui/render/gamesettings';
import { alleKarten, tisch } from './bunt-tisch';
import { rngF } from './helpers';

vi.mock('../../src/game/constants', async (orig) => ({ ...(await orig<object>()), BU_WILD_COINS: true }));

const um = { rounds: 1, stack: true, swap: false, draw: false, catch: true };

it('nur „Wild“ ist um Coins zu wählen, alles andere bleibt fest, auch wenn ein Gastgeber es in seinen Stand schreibt', () => {
  for (const wild of [true, false]) {
    const st = tisch(4, { wild, swap: true, draw: true, stack: false, rounds: 3 });
    Object.assign(st.rules, { open: true, stake: 100 });
    expect(buLogic.begin(st, rngF(7), true)).toBeNull();
    expect(buRules(st)).toEqual({ ...um, wild });
    expect(alleKarten(st).sort()).toEqual([...buCards(wild)].sort());
    const gast = JSON.parse(JSON.stringify(st)) as typeof st;
    expect(sanitizeState(gast)).toBe(true);
    expect(gast.rules.bu).toEqual({ ...um, wild });
  }
});

it('das Verzeichnis nennt „Wild“ auch um Coins, und in den Einstellungen ist nur dieser Schalter frei', () => {
  const r = sanitizeRules({ open: true, stake: 100, bu: { wild: true, swap: true } }, undefined, 'bunt');
  expect(ruleTags(r, 'bunt').filter((t) => t.startsWith('bu.'))).toEqual(['bu.wild']);
  expect(
    ruleDefs(r, 'bunt')
      .filter((d) => !d.lock)
      .map((d) => d.key),
  ).toEqual(['wild']);
});

it('wer bereit war, muss es nach dem Umschalten noch einmal sagen: Gespielt wird mit anderen Karten', () => {
  const st = newState('h', 'Mia');
  st.game = 'bunt';
  addPlayer(st, 'g', 'Ben');
  st.players[0].cosm = { vis: true };
  st.rules = sanitizeRules({ open: true, stake: 100 }, st.rules, 'bunt');
  st.players[1].ready = true;
  expect(act(st, 'h', { type: 'rules', rules: { bu: { wild: true } } })).toBeNull();
  expect(st.rules.bu.wild).toBe(true);
  expect(st.players[1].ready).toBe(false);
});
