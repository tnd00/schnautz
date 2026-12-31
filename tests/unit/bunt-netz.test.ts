/*
 * Bunt beim Gastgeber und beim Gast: eine Uhr je Zug mit Zeit fürs Aussuchen, bei Ablauf zieht nie die KI. Jede Ansicht
 * und jeder Stand einer ganzen Partie kommt unverändert durch die Prüfung, sonst flöge ein Gast mitten im Spiel hinaus.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { botBunt } from '../../src/bots/bunt';
import { registerBot } from '../../src/bots/lazy';
import { linesGame } from '../../src/bots/lines';
import { clockTurn } from '../../src/game/clock';
import { BU_PICK_SECS } from '../../src/game/constants';
import type { State, View } from '../../src/game/types';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { act, arten, bu, dran, eintrag, karte, lage, leg, ok, sicht, tisch } from './bunt-tisch';
import { rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

const spy = vi.fn(botBunt);
/** Mit Uhr am Tisch des Gastgebers */
function uhr(st: State): State {
  st.rules.turnSecs = 20;
  st.players.forEach((p) => (p.online = true));
  App.role = 'host';
  return (H.st = st);
}
const ablauf = (st: State): void => {
  hostClock(st, 0);
  expect(expireClock()).toBe(true);
};

beforeEach(() => {
  vi.useFakeTimers();
  registerBot('bunt', spy);
  spy.mockClear();
  resetClock();
});
afterEach(() => {
  resetClock();
  H.st = null;
  App.role = null;
  vi.useRealTimers();
});

describe('Uhr', () => {
  it('eine Uhr je Zug, bei Ablauf ist genau dieser Zug vorbei, ohne die KI', () => {
    const st = uhr(tisch(3));
    for (let i = 0; i < 15 && st.phase === 'play'; i++) {
      const [id, t] = [dran(st), bu(st).t];
      hostClock(st, 0);
      expect(CLOCK.ids).toEqual(st.players[st.turn].away ? [] : [id]);
      spy.mockClear();
      expect(expireClock()).toBe(true);
      expect(spy).not.toHaveBeenCalled();
      expect(bu(st).t).toBeGreaterThan(t);
    }
    expect(bu(st).t).toBeGreaterThan(10);
  });

  it('Farbe und Tausch: Zeit dazu, ohne neu zu beginnen. Danach gilt die häufigste Farbe und die kleinste Hand', () => {
    const st = uhr(lage(['w 31 32 45', '16 18', '22 23']));
    const vor = clockTurn(st);
    leg(st, 'w');
    expect(clockTurn(st)).toEqual({ ...vor, extra: BU_PICK_SECS * 1000 });
    ablauf(st);
    expect(eintrag(st, 'buwish')).toMatchObject({ p: 'h', f: 3, auto: true });
    expect(dran(st)).toBe('p1');

    const tausch = uhr(lage(['17 31 32', '16 18 19', '22 23'], {}, { swap: true }));
    leg(tausch, '17');
    ablauf(tausch);
    expect(eintrag(tausch, 'buswap')).toMatchObject({ p: 'h', to: 'p2', auto: true });
  });

  it('Um Coins legt die Uhr, sonst zieht sie', () => {
    const coins = lage(['16 31 32', '18 28 38', '22 23 24']);
    Object.assign(coins.rules, { open: true, stake: 100 });
    ablauf(uhr(coins));
    expect(eintrag(coins, 'buplay')).toMatchObject({ p: 'h', c: karte('16'), auto: true });
    const frei = lage(['16 31 32', '18 28 38', '22 23 24']);
    ablauf(uhr(frei));
    expect(arten(frei)).toContain('budraw');
    expect(eintrag(frei, 'buplay')).toBeUndefined();
  });

  it('Rufen und Strafen anderer ändern nichts an der Uhr der Person am Zug', () => {
    const st = uhr(lage(['16 31', '18 28 38', '22 23 24']));
    leg(st, '16');
    const vor = clockTurn(st);
    expect(bu(st).late).toEqual(['h']);
    ok(st, { type: 'buruf' }, 'h');
    expect(clockTurn(st)).toEqual(vor);
  });
});

it('Jede Ansicht und jeder Stand einer ganzen Partie kommt unverändert durch die Prüfung', () => {
  const alle = { rounds: 3, stack: true, swap: true, draw: true, catch: false, wild: true };
  const gesehen = new Set<string>();
  for (const [seed, n, regeln] of [
    [3, 2, {}],
    [4, 8, {}],
    [5, 5, alle],
    [6, 3, alle],
  ] as const) {
    const st = tisch(n, regeln, seed);
    const rng = rngF(seed);
    const gleich = (): void => {
      for (const p of st.players) {
        const v = JSON.parse(JSON.stringify(sicht(st, p.id))) as View;
        const vor = structuredClone(v);
        expect(sanitizeView(v), `${n} Leute, Zug ${bu(st).t}`).toBe(true);
        expect(v).toEqual(vor);
      }
      const s = JSON.parse(JSON.stringify(st)) as State;
      const vor = structuredClone(s);
      expect(sanitizeState(s)).toBe(true);
      expect(s).toEqual(vor);
    };
    for (let i = 0; st.phase !== 'over' && i < 4000; i++) {
      let zug = false;
      for (const p of st.players) {
        const a = botDecide(sicht(st, p.id), rng, 'normal');
        if (!a) continue;
        expect(act(st, p.id, a as Parameters<typeof act>[2], rng)).toBeNull();
        zug = true;
        break;
      }
      // Beim ersten Mal jeder Logart sofort, sonst jeden fünften Zug
      const neu = st.log.some((e) => !gesehen.has(e.k));
      st.log.forEach((e) => gesehen.add(e.k));
      if (neu || i % 5 === 0 || bu(st).drew || bu(st).pick || bu(st).seat) gleich();
      expect(zug, `niemand zieht in ${st.phase}`).toBe(true);
    }
    expect(st.phase).toBe('over');
    gleich();
  }
  expect([...gesehen]).toEqual(expect.arrayContaining(['buwish', 'buswap', 'bugive', 'budraw', 'buruf', 'buend']));
});

it('KI-Sprüche finden ihr Spiel über die Vorsilbe', () => {
  expect(['buRuf', 'mockBuForgot'].map(linesGame)).toEqual(['bunt', 'bunt']);
});
