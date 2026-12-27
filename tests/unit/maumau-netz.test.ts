/*
 * Mau-Mau beim Gastgeber und beim Gast: eine Uhr je Zug mit Zeit fürs Aussuchen der Farbe, bei Ablauf legt nie die KI.
 * Um Coins höchstens drei Runden. Jede Ansicht und jeder Stand kommt unverändert durch die Prüfung. Die Momente für die
 * Herausforderungen zählen nur, was jemand selbst getan hat.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MM_LOG } from '../../src/content/texts/maumau';
import { botDecide } from '../../src/bots/index';
import { registerBot } from '../../src/bots/lazy';
import { linesGame } from '../../src/bots/lines';
import { botMaumau } from '../../src/bots/maumau';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { DEFAULT_RULES, MM_WISH_SECS } from '../../src/game/constants';
import { ruleTags } from '../../src/game/games';
import { rj } from '../../src/game/reject';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { Action, Card, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { asReject } from '../../src/net/protocol';
import { MM_KINDS, sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

const spy = vi.fn(botMaumau);

function table(n: number, mm: Record<string, unknown> = {}): State {
  const rng = rngF(5);
  const st = newState('h', 'Hanna');
  act(st, 'h', { type: 'game', game: 'maumau' }, rng);
  expect(act(st, 'h', { type: 'rules', rules: { seats: 8, turnSecs: 20, mm } }, rng)).toBeNull();
  for (let i = 1; i < n; i++) expect(addPlayer(st, `p${i}`, `P${i}`)).toBeNull();
  st.players.forEach((p) => (p.online = true));
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  App.role = 'host';
  H.st = st;
  return st;
}

/** Feste Karten, h ist dran, oben liegt die 9 in Herz. Der Stapel gibt nur Karo her */
function lage(hands: Card[][], mm: Record<string, unknown> = {}): State {
  const st = table(hands.length, mm);
  const S = st.mm!;
  st.players.forEach((p, i) => (S.P[p.id] = hands[i]));
  S.pile = ['H9'];
  S.deck = ['D8', 'DK', 'D10', 'DD', 'D9', 'CD', 'SK', 'S10', 'CK', 'C10'];
  st.turn = 0;
  return st;
}
const go = (st: State, pid: string, a: Action, ki = false): void => {
  expect(act(st, pid, a, rngF(3), ki), `${pid}: ${JSON.stringify(a)}`).toBeNull();
};
const zahl = (st: State, id: string): Record<string, number> => st.mo?.n[id] ?? st.prev?.mo?.[id] ?? {};

beforeEach(() => {
  vi.useFakeTimers();
  registerBot('maumau', spy);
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
  it('eine Uhr je Zug, bei Ablauf ist genau dieser Zug vorbei, ohne die KI und ohne eine gelegte Karte', () => {
    const st = table(3);
    for (let i = 0; i < 15 && st.phase === 'play'; i++) {
      const [id, t] = [st.players[st.turn].id, st.mm!.t];
      hostClock(st, 0);
      expect(CLOCK.ids).toEqual(st.players[st.turn].away ? [] : [id]);
      // Für Abwesende misst awayMs die Denkzeit an der KI, gezogen wird auch dort ohne sie
      spy.mockClear();
      expect(expireClock()).toBe(true);
      expect(spy).not.toHaveBeenCalled();
      expect(st.mm!.t).toBeGreaterThan(t);
      expect(st.players[st.turn].id).not.toBe(id);
    }
    expect(st.log.filter((e) => e.k === 'mmplay')).toEqual([]);
  });

  it('beim Farbwunsch kommen 10 Sekunden dazu, die Uhr beginnt nicht neu. Danach gilt die häufigste Farbe', () => {
    const st = lage([
      ['CB', 'S7', 'SA', 'C8'],
      ['D7', 'H8'],
    ]);
    const vor = clockTurn(st);
    go(st, 'h', { type: 'mmplay', card: 'CB' });
    expect(st.mm!.pick).toBe(true);
    expect(clockTurn(st)).toEqual({ ...vor, extra: MM_WISH_SECS * 1000 });
    hostClock(st, 0);
    expect(expireClock()).toBe(true);
    expect(st.mm!.wish).toBe('S');
    expect(st.players[st.turn].id).toBe('p1');
  });

  it('Rufen und Strafen anderer ändern nichts an der Uhr der Person am Zug', () => {
    const st = lage([
      ['H8', 'SA'],
      ['D7', 'H10', 'HK'],
      ['HA', 'HD', 'C7'],
    ]);
    go(st, 'h', { type: 'mmplay', card: 'H8' });
    expect(st.players[st.turn].id).toBe('p2');
    const vor = clockTurn(st);
    expect(st.mm!.late).toEqual(['h']);
    // Nur der Gastgeber darf eine Frist beenden, von einem Gast bestraft das niemanden
    expect(act(st, 'p1', { type: 'mmlate', p: 'h' })).not.toBeNull();
    expect(st.mm!.P.h).toHaveLength(1);
    go(st, 'h', { type: 'mmlate', p: 'h' }, true);
    expect(st.mm!.P.h).toHaveLength(3);
    expect(clockTurn(st)).toEqual(vor);
  });
});

describe('Regeln', () => {
  it('um Coins gibt es nie fünf Runden, auch wenn der Einsatz erst danach kommt', () => {
    const five = sanitizeRules({ mm: { rounds: 5 } });
    expect(five.mm.rounds).toBe(5);
    expect(sanitizeRules({ open: true, stake: 100 }, five).mm.rounds).toBe(3);
    expect(sanitizeRules({ open: true, stake: 100, mm: { rounds: 1 } }).mm.rounds).toBe(1);
    expect(sanitizeRules({ mm: { rounds: 4, stack: 'x', fremd: 1 } }).mm).toEqual(DEFAULT_RULES.mm);
  });

  it('fünf Runden sind eine Abweichung, sonst sähe der Server sie nicht', () => {
    expect(ruleTags(sanitizeRules({ mm: { rounds: 5 } }), 'maumau')).toContain('mm.rounds=5');
  });
});

describe('Beim Gast', () => {
  it('jede Ansicht und jeder Stand einer ganzen Partie kommt unverändert durch die Prüfung', () => {
    const alle = { ace: true, nine: true, eight: true, jack: true, noend: true };
    for (const [seed, n, mm] of [
      [3, 2, {}],
      [4, 8, {}],
      [5, 5, alle],
    ] as const) {
      const st = table(n, mm);
      const rng = rngF(seed);
      const same = (): void => {
        for (const p of st.players) {
          const v = JSON.parse(JSON.stringify(viewFor(st, p.id))) as View;
          const vor = structuredClone(v);
          expect(sanitizeView(v)).toBe(true);
          expect(v).toEqual(vor);
        }
        const s = JSON.parse(JSON.stringify(st)) as State;
        const vor = structuredClone(s);
        expect(sanitizeState(s)).toBe(true);
        expect(s).toEqual(vor);
      };
      for (let i = 0; st.phase !== 'over' && i < 4000; i++) {
        for (const p of st.players) {
          const a = botDecide(viewFor(st, p.id), rng, 'normal');
          if (!a) continue;
          expect(act(st, p.id, a, rng)).toBeNull();
          break;
        }
        if (i % 5 === 0 || st.mm?.drew || st.mm?.pick || st.mm?.skip) same();
      }
      expect(st.phase).toBe('over');
      same();
    }
  });

  it('kennt jede Logart, auch bevor das Stück mit den Sätzen da ist', () => {
    expect([...MM_KINDS].sort()).toEqual(Object.keys(MM_LOG).sort());
  });

  it('verwirft falsche Karten, Farben und Gründe', () => {
    const mit = (f: (v: View) => void): boolean => {
      const v = JSON.parse(JSON.stringify(viewFor(table(2), 'h'))) as View;
      f(v);
      return sanitizeView(v);
    };
    expect(mit(() => {})).toBe(true);
    expect(mit((v) => (v.mm!.pile[0] = '<b>'))).toBe(false);
    expect(mit((v) => (v.mm!.wish = 'X' as never))).toBe(false);
    expect(mit((v) => (v.mm!.start = '<b>'))).toBe(false);
    expect(mit((v) => (v.mm!.drew = '<b>'))).toBe(false);
    // Der Stapel ist in einer Ansicht nur eine Zahl
    expect(mit((v) => (v.mm!.deck = ['H7'] as never))).toBe(false);
    expect(mit((v) => v.log.push({ n: 99, k: 'mmstop', how: 'x' as never }))).toBe(false);
    expect(mit((v) => v.log.push({ n: 99, k: 'mmwish', p: 'h', s: 'x' as never }))).toBe(false);
    // Die Notbremse darf die Ansicht nie verwerfen, `why` gehört dem Gastgeberwechsel
    for (const how of ['brake', 'stuck'] as const)
      expect(mit((v) => v.log.push({ n: 99, k: 'mmstop', how }))).toBe(true);
  });

  it('nimmt Gründe mit Karte und Farbe an, mit anderem nicht', () => {
    expect(asReject(rj('mm.noMatch', { top: 'HB:2' }))).toEqual({ e: 'mm.noMatch', a: { top: 'HB:2' } });
    expect(asReject(rj('mm.wish', { s: 'H' }))).toEqual({ e: 'mm.wish', a: { s: 'H' } });
    expect(asReject(rj('mm.wish', { s: '<b>' }))).toBeNull();
  });
});

describe('Momente', () => {
  /** Drei Siebenen hintereinander, p2 zieht sechs. `ki`: Wer legt die letzte mit der KI? */
  const kette = (ki = false): State => {
    const st = lage([
      ['H7', 'C8', 'C9'],
      ['S7', 'C10', 'S9'],
      ['D7', 'S8', 'CK'],
      ['HK', 'HD', 'H10'],
    ]);
    go(st, 'h', { type: 'mmplay', card: 'H7' });
    go(st, 'p1', { type: 'mmplay', card: 'S7' });
    go(st, 'p2', { type: 'mmplay', card: 'D7' }, ki);
    go(st, 'p3', { type: 'mmdraw' });
    expect(st.mm!.P.p3).toHaveLength(9);
    return st;
  };
  it('ladung: ab sechs Karten, für die Person mit der letzten 7, nicht für die KI', () => {
    const st = kette();
    expect(zahl(st, 'p2')).toEqual({ ladung: 1 });
    expect(zahl(st, 'p1')).toEqual({});
    expect(zahl(kette(true), 'p2')).toEqual({});
    const vier = lage([
      ['H7', 'C8', 'C9'],
      ['S7', 'C10', 'S9'],
      ['HK', 'HD', 'H10'],
    ]);
    go(vier, 'h', { type: 'mmplay', card: 'H7' });
    go(vier, 'p1', { type: 'mmplay', card: 'S7' });
    go(vier, 'p2', { type: 'mmdraw' });
    expect(zahl(vier, 'p1')).toEqual({});
  });

  /** h macht mit `last` aus. `zieht`: vorher eine Karte ziehen und behalten, `ki`: die vorletzte legt die KI */
  const raus = (last: Card, zieht = false, ki = false): State => {
    const st = lage(
      [
        ['H10', last],
        ['C8', 'C9', 'SK', 'SD'],
      ],
      { rounds: 1 },
    );
    if (zieht) {
      st.mm!.deck.push('S8');
      go(st, 'h', { type: 'mmdraw' });
      go(st, 'p1', { type: 'mmdraw' });
      st.mm!.P.h = ['H10', last];
      st.mm!.pile = ['H9'];
      st.turn = 0;
      delete st.mm!.drew;
    }
    go(st, 'h', { type: 'mmmau' }, ki);
    go(st, 'h', { type: 'mmplay', card: 'H10' }, ki);
    st.turn = 0;
    delete st.mm!.drew;
    go(st, 'h', { type: 'mmplay', card: last });
    expect(st.phase).toBe('over');
    return st;
  };
  it('bube: mit einem Buben als letzter Karte. trocken: ohne eine Karte zu ziehen', () => {
    expect(zahl(raus('CB'), 'h')).toEqual({ bube: 1, trocken: 1 });
    expect(zahl(raus('HK'), 'h')).toEqual({ trocken: 1 });
    expect(zahl(raus('HK', true), 'h')).toEqual({});
    // Saß zwischendurch die KI am Platz, zählt die trockene Runde nicht
    expect(zahl(raus('CB', false, true), 'h')).toEqual({ bube: 1 });
  });
});

it('KI-Sprüche finden ihr Spiel über die Vorsilbe', () => {
  const G = { scWin: 'schocken', mockScLose: 'schocken', roOut: 'romme', mockRoJoker: 'romme' };
  for (const [k, g] of Object.entries({
    ...G,
    mmMau: 'maumau',
    mockMmForgot: 'maumau',
    paNull: 'pasch',
    mockPaStrich: 'pasch',
  }))
    expect(linesGame(k), k).toBe(g);
});
