/*
 * Frage 89: Wer um Coins den Tisch auflöst, hat abgebrochen. Hier die Form der Wertung, an der der Server das erkennt
 * (konto_melden, Migration 80), die Rückfragen dazu und Spicker. Die Abläufe über das Netz spielt funkloch.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEAT } from '../../src/content/texts/seat';
import { UI_TEXT } from '../../src/content/texts/ui-sheets';
import { abortRanking } from '../../src/game/abort';
import { act } from '../../src/game/actions';
import { cbValAt } from '../../src/game/cabo';
import { GAMES } from '../../src/game/games';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App, watch } from '../../src/ui/app';
import { askLeave } from '../../src/ui/events';
import { abortQuestion } from '../../src/ui/render/result';
import { playOut, rngF } from './helpers';
import '../../src/ui/pasch/index';
import '../../src/ui/romme/index';
import '../../src/ui/schocken/index';

function tisch(game: GameKind, seed = 3): State {
  const rng = rngF(seed);
  const st = newState('h', 'Mia');
  addPlayer(st, 'p1', 'Ben');
  addPlayer(st, 'p2', 'Lena');
  if (game !== 'schnautz') expect(act(st, 'h', { type: 'game', game }, rng)).toBeNull();
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, dealerChoice: false } }, rng);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  Object.assign(st.rules, { open: true, stake: 400 });
  return st;
}

describe('Form der Wertung', () => {
  it.each(GAMES)('%s: Wer abbricht, steht allein ganz hinten und als gegangen, in jeder Phase', (game) => {
    for (let seed = 1; seed <= 12; seed++) {
      const st = tisch(game, seed);
      const ziel = st.n + seed * 6;
      playOut(st, rngF(seed), (s) => s.n >= ziel || s.phase === 'over');
      if (st.phase === 'over') continue;
      const rk = abortRanking(st, 'h');
      const [id, place, f] = rk.at(-1)!;
      expect([id, f! & 1]).toEqual(['h', 1]);
      expect(rk).toHaveLength(3);
      for (const [, p, x = 0] of rk.slice(0, -1)) expect([p < place, x & 1]).toEqual([true, 0]);
    }
  });

  it('Vor dem Geben stehen alle als gegangen auf Platz 1', () => {
    const st = tisch('schnautz');
    st.phase = 'pot';
    expect(abortRanking(st, 'h')).toEqual([
      ['h', 1, 1],
      ['p1', 1, 1],
      ['p2', 1, 1],
    ]);
  });
});

describe('Spicker: Beim Abbruch zählt nur, was offen liegt', () => {
  it('Ohne offene Karte teilen sich alle anderen Platz 1', () => {
    const rk = abortRanking(tisch('cabo'), 'h');
    expect(rk.map(([id, p, f = 0]) => [id, p, f])).toEqual([
      ['p1', 1, 0],
      ['p2', 1, 0],
      ['h', 3, 1],
    ]);
  });

  it('Gastgeber und Nachfolger werten denselben Stand gleich, auch mit offenen Karten', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const st = tisch('cabo', seed);
      const P = st.cb!.P;
      const auf = P[seed % 2 ? 'p1' : 'p2'][0];
      auf.up = true;
      const rk = abortRanking(st, 'h');
      for (const id of ['h', 'p1', 'p2']) expect(abortRanking(viewFor(st, id), 'h')).toEqual(rk);
      // Wer die offene Karte hat, steht nur hinten, wenn sie etwas zählt
      if (cbValAt(st, auf.c) > 0) expect(rk[0][0]).toBe(seed % 2 ? 'p2' : 'p1');
    }
  });
});

describe('Rückfragen', () => {
  afterEach(() => {
    delete watch.own;
    Object.assign(App, { me: '', role: null, view: null });
  });
  function fragt(st: State): { text: string; ja: () => void; mal: () => number; ging: () => boolean } {
    Object.assign(App, { me: 'h', role: 'host', view: viewFor(st, 'h') });
    watch.own = () => true;
    let [text, n]: [string, number] = ['', 0];
    let ja = (): void => undefined;
    const leave = vi.fn();
    askLeave((t, _ok, yes) => ([text, ja, n] = [t, yes, n + 1]), leave);
    return {
      get text() {
        return text;
      },
      ja: () => ja(),
      mal: () => n,
      ging: () => leave.mock.calls.length > 0,
    };
  }
  /** Niemand kann übernehmen */
  const allein = (st: State): State => (st.players.slice(1).forEach((p) => (p.online = false)), st);

  it('Auflösen nennt den Verlust, solange die Partie läuft', () => {
    expect(fragt(allein(tisch('schnautz'))).text).toBe(SEAT.closeStakeLost(400));
  });

  it('Sind alle anderen selbst gegangen, sagt sie, dass Weiterspielen gewinnt', () => {
    const st = tisch('schnautz');
    st.players.slice(1).forEach((p) => Object.assign(p, { bot: true, gone: true }));
    expect(fragt(st).text).toBe(SEAT.closeStakeGone(400));
  });

  describe('Q36: Haben genau zwei gesetzt, gewinnt beim Abbruch die andere Person', () => {
    const UM = { bot: true, gone: true, left: true };
    it.each([
      ['drei spielen', {}, false],
      ['zwei spielen, dazu eine KI', { bot: true }, true],
      ['drei haben gesetzt, eine Person ist gegangen', UM, false],
      ['eine Person ging, bevor sie gesetzt hat', { bot: true, gone: true }, true],
    ])('%s', (_was, p2, zwei) => {
      const st = tisch('schnautz');
      Object.assign(st.players[2], p2);
      expect(abortQuestion(viewFor(st, 'h'))).toBe(zwei ? UI_TEXT.ask.stakeTwo : UI_TEXT.ask.stake);
      const frage = zwei ? SEAT.closeStakeTwo(400) : SEAT.closeStakeLost(400);
      expect(fragt(allein(st)).text).toBe(frage);
    });

    it('Ist das Gegenüber gegangen, verspricht die Frage ihm keinen Gewinn', () => {
      const st = tisch('schnautz');
      Object.assign(st.players[1], UM);
      Object.assign(st.players[2], { bot: true });
      expect(abortQuestion(viewFor(st, 'h'))).toBe(UI_TEXT.ask.stake);
      expect(fragt(st).text).toBe(SEAT.closeStakeGone(400));
    });
  });

  it('Vor dem Geben kommen die Einsätze zurück, wird danach gegeben, fragt das Ja noch einmal', () => {
    const st = allein(tisch('schnautz'));
    st.phase = 'pot';
    const f = fragt(st);
    expect(f.text).toBe(SEAT.closeStake);
    st.phase = 'play';
    App.view = viewFor(st, 'h');
    f.ja();
    expect([f.mal(), f.ging(), f.text]).toEqual([2, false, SEAT.closeStakeLost(400)]);
    f.ja();
    expect(f.ging()).toBe(true);
  });

  it('Wer vor dem Geben geht, während jemand bleibt, verliert den Einsatz trotzdem', () => {
    const st = tisch('schnautz');
    st.players.forEach((p) => (p.online = true));
    st.phase = 'pot';
    expect(fragt(st).text).toBe(SEAT.leaveStakeTo('Ben', 400));
  });

  it('„Zur Lobby“ droht vor dem Geben nicht mit dem Verlust', () => {
    const st = tisch('schnautz');
    expect(abortQuestion(viewFor(st, 'h'))).toBe(UI_TEXT.ask.stake);
    st.phase = 'pot';
    expect(abortQuestion(viewFor(st, 'h'))).toBe(UI_TEXT.ask.stakeBack);
  });
});
