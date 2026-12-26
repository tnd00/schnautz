/*
 * Rommé beim Gastgeber und beim Gast (2.35): Läuft die Uhr ab, zieht für einen Menschen nie die KI, es gibt nur Ziehen
 * und Ablegen. Eine KI klopft auch außer der Reihe. Jede Ansicht und jeder Stand kommt unverändert durch die Prüfung.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { registerBot } from '../../src/bots/lazy';
import { botRomme } from '../../src/bots/romme';
import { act, fallbackMove } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { matchOf } from '../../src/game/result';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { Card, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { hostAutoNext, stopAutoNext } from '../../src/net/autonext';
import { BOTS, botTick, resetBots } from '../../src/net/bots';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { RO_LOG } from '../../src/content/texts/romme';
import { RO_KINDS, sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

const spy = vi.fn(botRomme);

function table(n: number, ro: Record<string, unknown> = {}, bots = 0): State {
  const rng = rngF(5);
  const st = newState('h', 'Hanna');
  act(st, 'h', { type: 'game', game: 'romme' }, rng);
  expect(act(st, 'h', { type: 'rules', rules: { seats: 6, turnSecs: 45, ro } }, rng)).toBeNull();
  for (let i = 1; i < n; i++) expect(addPlayer(st, `p${i}`, `P${i}`)).toBeNull();
  for (let i = 0; i < bots; i++) expect(addBot(st, rng)).toBeNull();
  st.players.forEach((p) => (p.online = true));
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  App.role = 'host';
  H.st = st;
  return st;
}

beforeEach(() => {
  vi.useFakeTimers();
  registerBot('romme', spy);
  spy.mockClear();
  resetClock();
  resetBots();
});
afterEach(() => {
  resetClock();
  resetBots();
  H.st = null;
  App.role = null;
  stopAutoNext();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Rommé beim Gastgeber', () => {
  it('eine Uhr je Zug, bei Ablauf nur ziehen und ablegen, auch mitten im Auslegen, nie die KI', () => {
    const st = table(3);
    for (let i = 0; i < 15; i++) {
      const id = st.players[st.turn].id;
      hostClock(st, 0);
      // Wer weg ist, bekommt eine kurze Uhr ohne Anzeige
      expect(CLOCK.ids).toEqual(st.players[st.turn].away ? [] : [id]);
      const key = clockTurn(st).key;
      const hand = st.ro!.P[id].length;
      // Am Anfang zieht jede zweite Person selbst, danach kommt niemand mehr
      if (i < 6 && i % 2) {
        expect(act(st, id, { type: 'rodraw', from: 'deck' })).toBeNull();
        // Ziehen gibt keine neue Zeit
        expect(clockTurn(st).key).toBe(key);
      }
      // Für Abwesende misst awayMs nur die Denkzeit an der KI, gezogen wird auch dort ohne sie
      spy.mockClear();
      expect(expireClock()).toBe(true);
      expect(spy).not.toHaveBeenCalled();
      expect(st.ro!.P[id]).toHaveLength(hand);
      expect(st.players[st.turn].id).not.toBe(id);
    }
    expect(st.players.every((p) => p.away)).toBe(true);
    expect(st.log.filter((e) => e.k === 'rolay' || (e.k === 'rodrop' && e.lay))).toEqual([]);
  });

  it('„Für … spielen“ bei einer Person ohne Netz fragt die KI auch nicht', () => {
    const st = table(3);
    st.turn = 1;
    st.players[1].online = false;
    expect(act(st, 'h', { type: 'skip' }, rngF(1))).toBeNull();
    expect(st.players[st.turn].id).toBe('p2');
    expect(spy).not.toHaveBeenCalled();
  });

  it('eine KI klopft, während ein Mensch dran ist, und bekommt die Karte', () => {
    const st = table(2, { klopfen: true }, 1);
    const S = st.ro!;
    const ki = st.players.find((p) => p.bot)!.id;
    st.turn = 0;
    // Die 7 fehlt der KI zur Reihe, die Ablage kommt von p1
    S.P[ki] = ['H5', 'H6', 'H8', 'H9', 'C2'] as Card[];
    S.pile = ['H7'];
    S.top = 'p1';
    S.open = [ki];
    // Die KI übersieht Gelegenheiten zufällig, hier nicht
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.advanceTimersByTime(5000);
    botTick();
    expect(BOTS.timer).not.toBeNull();
    vi.advanceTimersByTime(4000);
    expect(st.log.some((e) => e.k === 'roknock' && e.p === ki)).toBe(true);
    expect(st.players[st.turn].id).toBe('h');
    expect(act(st, 'h', { type: 'rodraw', from: 'deck' })).toBeNull();
    expect(S.P[ki]).toContain('H7');
  });

  it('auch vor einer KI, die dran ist: erst klopfen, dann ziehen', () => {
    const st = table(1, { klopfen: true }, 2);
    const S = st.ro!;
    const [dran, will] = st.players.filter((p) => p.bot).map((p) => p.id);
    st.turn = 1;
    S.P[dran] = ['C2', 'D4', 'S9', 'DK'] as Card[];
    S.P[will] = ['H5', 'H6', 'H8', 'H9', 'C2:2'] as Card[];
    S.pile = ['H7'];
    S.top = 'h';
    S.open = [will];
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.advanceTimersByTime(5000);
    for (let i = 0; i < 2; i++) {
      botTick();
      vi.advanceTimersByTime(4000);
    }
    const order = st.log.filter((e) => e.k === 'roknock' || e.k === 'rodraw').map((e) => [e.k, e.p]);
    expect(order).toEqual([
      ['roknock', will],
      ['rodraw', dran],
    ]);
  });

  it('nach dem Rundenende läuft der Countdown zur nächsten Runde', () => {
    const st = table(2, { rounds: 3 });
    const rng = rngF(2);
    const key = matchOf(viewFor(st, 'h'), 'TEST1');
    for (let i = 0; st.phase === 'play' && i < 400; i++) fallbackMove(st, st.players[st.turn].id, rng);
    expect(st.phase).toBe('end');
    expect(hostAutoNext(st, [])).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(st.phase).toBe('play');
    expect(st.ro!.r).toBe(2);
    // Um Coins gilt ein Einsatz für alle Runden, der Schlüssel der Partie bleibt also gleich
    expect(matchOf(viewFor(st, 'h'), 'TEST1')).toEqual(key);
  });
});

describe('Rommé beim Gast', () => {
  it('jede Ansicht und jeder Stand einer ganzen Partie kommt unverändert durch die Prüfung', () => {
    for (const [seed, n] of [
      [3, 2],
      [4, 6],
    ] as const) {
      const st = table(n, { klopfen: true, late: true, rounds: 3 });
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
      for (let i = 0; st.phase !== 'over' && i < 3000; i++) {
        for (const p of st.players) {
          const a = botDecide(viewFor(st, p.id), rng, 'normal');
          if (!a) continue;
          expect(act(st, p.id, a, rng)).toBeNull();
          break;
        }
        if (i % 3 === 0 || st.ro?.ops.length) same();
      }
      expect(st.phase).toBe('over');
      same();
    }
  });

  it('kennt jede Logart von Rommé, auch bevor das Stück mit den Sätzen da ist', () => {
    expect([...RO_KINDS].sort()).toEqual(Object.keys(RO_LOG).sort());
  });

  it('verwirft falsche Karten und Figuren, Joker nur bei Rommé', () => {
    const fresh = (): View => {
      const st = table(2);
      st.ro!.figs = [{ id: 1, by: 'h', k: 'run', c: ['H5', 'X1', 'H7'], at: 5 }];
      return JSON.parse(JSON.stringify(viewFor(st, 'h'))) as View;
    };
    const mit = (f: (v: View) => void): boolean => {
      const v = fresh();
      f(v);
      return sanitizeView(v);
    };
    expect(mit(() => {})).toBe(true);
    for (const c of ['X7', 'X0', '<b>', 'HX']) expect(mit((v) => (v.ro!.figs[0].c[1] = c as Card))).toBe(false);
    expect(mit((v) => (v.ro!.figs[0].k = 'x' as never))).toBe(false);
    expect(mit((v) => (v.ro!.figs[0].by = '<b>'))).toBe(false);
    // Der Stapel ist in einer Ansicht nur eine Zahl
    expect(mit((v) => (v.ro!.deck = ['H5'] as never))).toBe(false);
    expect(mit((v) => (v.ro!.pile = Array<Card>(5000).fill('H5')))).toBe(false);
    expect(mit((v) => (v.ro!.figs = Array(5000).fill(v.ro!.figs[0])))).toBe(false);
    // Was nie in eine Ansicht gehört, fällt weg
    const viel = fresh();
    Object.assign(viel.ro!, { base: { hand: ['H5'], figs: [] }, ops: [{ k: 'lay', f: 1, c: ['H5'] }] });
    expect(sanitizeView(viel)).toBe(true);
    expect(viel).toEqual(fresh());
    const st = newState('h', 'Hanna');
    act(st, 'h', { type: 'game', game: 'durak' });
    addPlayer(st, 'a', 'Lena');
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    const dk = JSON.parse(JSON.stringify(viewFor(st, 'h'))) as View;
    (dk.dk!.P as Record<string, unknown>).h = ['X1'];
    expect(sanitizeView(dk)).toBe(false);
  });
});
