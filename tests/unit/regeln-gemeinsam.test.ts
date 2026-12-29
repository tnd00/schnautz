/*
 * Regeln, die in allen Spielen gelten: Zeitlimit und Abwesende, Tippen, Revanche. Nur Sonderfälle, die clock, afk, bets
 * und rematch nicht haben. Die Erwartung kommt aus dem Regeltext (rules-doc.ts).
 */
import { describe, expect, it } from 'vitest';
import { act, fallbackMove } from '../../src/game/actions';
import { betPart, shSettleBets } from '../../src/game/bets';
import { clockTurn, countTimeout, noteTimeout } from '../../src/game/clock';
import { paTotal } from '../../src/game/pasch';
import { settleDuel } from '../../src/game/rematch';
import { addBot, addPlayer, newState, pIdx, statsOf } from '../../src/game/state';
import type { Action, Card, GameKind, Player, Rules, State } from '../../src/game/types';
import { codeOf, paSkipOpen, PLAYABLE, playOut, rngF } from './helpers';

const LOW: readonly Card[] = ['C7', 'S8', 'H9'];
const HIGH: readonly Card[] = ['HA', 'HK', 'S9'];

const P = (st: State, id: string): Player => st.players[pIdx(st, id)];

/** Lobby mit `n` Menschen (h, p1, p2 …), ohne Uhr, wenn `rules` nichts anderes sagt */
function lobby(game: GameKind, n: number, rules: Partial<Rules> = {}): State {
  const st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'game', game })).toBeNull();
  const all: Partial<Rules> = { seats: n, turnSecs: 0, ...rules };
  expect(act(st, 'h', { type: 'rules', rules: all })).toBeNull();
  for (let i = 1; i < n; i++) expect(addPlayer(st, `p${i}`, `P${i}`)).toBeNull();
  return st;
}

/** Schnautz geben lassen, mit einer Saat, bei der nicht schon jemand 31 oder Feuer hat */
function deal(st: State, a: Action): State {
  for (let seed = 1; seed < 99; seed++) {
    const t = structuredClone(st);
    for (const p of t.players) if (t.phase === st.phase && t.round === st.round) act(t, p.id, a, rngF(seed));
    if (t.phase === 'play' && t.round === st.round + 1) return t;
  }
  throw new Error('Keine Saat ohne 31 beim Geben');
}

/** Schnautz zu dritt, alle schwimmen schon. Je Runde steht da, wer untergeht, geklopft und geschoben wird echt */
function sink(...rounds: string[][]): State {
  let st = deal(lobby('schnautz', 3, { knockFirst: true, dealerChoice: false }), { type: 'start' });
  st.players.forEach((p) => (p.lives = 0));
  for (const [i, down] of rounds.entries()) {
    if (i) st = deal(st, { type: 'ready' });
    const live = st.players.filter((p) => !p.out).map((p) => p.id);
    st.hands = Object.fromEntries(live.map((id) => [id, [...(down.includes(id) ? LOW : HIGH)]]));
    for (const k of live.keys())
      expect(act(st, st.players[st.turn].id, { type: k ? 'pass' : 'knock' }, rngF(7))).toBeNull();
    expect(st.players.filter((p) => p.out && p.outRound === st.round).map((p) => p.id)).toEqual(down);
  }
  expect(st.phase).toBe('over');
  return st;
}

/** Ausgang eines Duells dieser Partie aus Sicht von `by` */
function duel(st: State, by: string, vs: string): string | undefined {
  st.rematchDuel = { by, vs, game: st.games, n: 1 };
  settleDuel(st);
  return st.rematchDuel.res;
}

/** Wie src/net/clock.ts beim Ablauf: Meldung, Ersatzzug der KI, zählen */
function timeout(st: State, id: string): void {
  const from = st.n;
  const { ids, swap } = clockTurn(st);
  expect(ids).toContain(id);
  noteTimeout(st, id);
  fallbackMove(st, id, rngF(7));
  countTimeout(st, id, from, swap);
}

describe('Zeitlimit', () => {
  it('ohne Zeitlimit läuft in keinem Spiel eine Uhr, auch nicht beim Tauschen, Ansehen und Wählen', () => {
    for (const game of PLAYABLE)
      for (const turnSecs of [0, 20]) {
        const st = lobby(game, 3, { turnSecs });
        expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
        expect(clockTurn(st).ids.length > 0, `${game} ${st.phase} mit ${turnSecs} s`).toBe(turnSecs > 0);
      }
  });

  it('weg ist, wessen Uhr genau dreimal hintereinander abläuft, die Wahl als Geber ist auch ein Zug', () => {
    const st = lobby('schnautz', 2, { turnSecs: 20, dealerChoice: true });
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    const dealer = st.players[st.dealer].id;
    const other = st.players.find((p) => p.id !== dealer)!.id;
    st.hands = { [dealer]: [...LOW], [other]: [...HIGH] };
    st.spare = ['D8', 'D9', 'S7'];
    timeout(st, dealer);
    expect(act(st, other, { type: 'pass' }, rngF(7))).toBeNull();
    timeout(st, dealer);
    expect(P(st, dealer).away).toBeUndefined();
    expect(act(st, other, { type: 'pass' }, rngF(7))).toBeNull();
    timeout(st, dealer);
    expect(P(st, dealer).away).toBe(true);
    expect(P(st, other).away).toBeUndefined();
  });

  it('Tauschrunde und Ansehen zählen nicht als verpasst, der erste Zug danach schon', () => {
    for (const game of ['shithead', 'cabo'] as const) {
      const st = lobby(game, 2, { turnSecs: 20 });
      expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
      const phase = st.phase;
      timeout(st, 'p1');
      expect(P(st, 'p1').ready, game).toBe(true);
      timeout(st, 'h');
      expect(phase).not.toBe('play');
      expect(st.phase, game).toBe('play');
      expect(
        st.players.map((p) => p.afk ?? 0),
        game,
      ).toEqual([0, 0]);
      const [who] = clockTurn(st).ids;
      timeout(st, who);
      expect(P(st, who).afk, game).toBe(1);
    }
  });

  it('wer weg ist, kommt mit eigenem Zug oder „Ich bin wieder da“ zurück, nicht mit Emote oder Chat', () => {
    let st = lobby('schnautz', 2, { turnSecs: 20, dealerChoice: false });
    st = deal(st, { type: 'start' });
    if (st.players[st.turn].id === 'h') expect(act(st, 'h', { type: 'pass' })).toBeNull();
    Object.assign(P(st, 'p1'), { afk: 3, away: true });
    expect(act(st, 'p1', { type: 'emote', e: '😂' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'emote', p: 'p1' });
    expect(act(st, 'p1', { type: 'chat', text: 'Moin' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'chat', p: 'p1' });
    expect(codeOf(act(st, 'p1', { type: 'knock' }))).toBe('sz.knockEarly');
    expect(P(st, 'p1').away).toBe(true);
    const back = structuredClone(st);
    expect(act(back, 'p1', { type: 'here' })).toBeNull();
    expect(P(back, 'p1').away).toBeUndefined();
    expect(act(st, 'p1', { type: 'pass' }, rngF(7))).toBeNull();
    expect(P(st, 'p1').away).toBeUndefined();
  });
});

describe('Tippen', () => {
  /** Mitten in der Partie, noch niemand fertig */
  function playing(game: 'shithead' | 'durak', n: number): State {
    const st = lobby(game, n);
    expect(act(st, 'h', { type: 'start' }, rngF(4))).toBeNull();
    if (st.phase === 'swap') st.players.forEach((p) => act(st, p.id, { type: 'shready' }, rngF(4)));
    expect(st.phase).toBe('play');
    return st;
  }

  it('ein Treffer bringt so viele Punkte, wie beim Tippen im Rennen sind, weniger einen, auch zu acht', () => {
    for (const game of ['shithead', 'durak'] as const) {
      const st = playing(game, 8);
      const ids = st.players.map((p) => p.id);
      const loser = ids[7];
      // Nacheinander fertig: Es bleiben 7, 6, 5, 4, 3 und 2 im Rennen
      for (const id of ids.slice(0, 6)) {
        betPart(st)?.finished.push(id);
        expect(act(st, id, { type: 'shbet', on: loser })).toBeNull();
      }
      betPart(st)?.finished.push(ids[6]);
      expect(codeOf(act(st, ids[6], { type: 'shbet', on: loser }))).toBe('bet.closed');
      expect(shSettleBets(st, loser).map((b) => (b.ok ? b.q : 0))).toEqual([6, 5, 4, 3, 2, 1]);
      expect(statsOf(P(st, ids[0]), game).betPts).toBe(6);
    }
  });

  it('getippt wird einmal pro Partie, auch wenn die Person, auf die man tippt, danach fertig wird', () => {
    const st = playing('shithead', 4);
    const [a, b, c, d] = st.players.map((p) => p.id);
    betPart(st)?.finished.push(a);
    expect(act(st, a, { type: 'shbet', on: b })).toBeNull();
    betPart(st)?.finished.push(b);
    expect(codeOf(act(st, a, { type: 'shbet', on: c }))).toBe('bet.twice');
    expect(act(st, b, { type: 'shbet', on: c })).toBeNull();
    expect(shSettleBets(st, d)).toMatchObject([
      { p: a, on: b, ok: false },
      { p: b, on: c, ok: false },
    ]);
  });
});

describe('Revanche', () => {
  it('fordern darf, wen der Regeltext nennt, der Sieger nie', () => {
    for (const game of PLAYABLE)
      for (const seed of [1, 2]) {
        const st = newState('h', 'Host');
        st.game = game;
        for (let i = 0; i < 3; i++) addBot(st, rngF(seed * 10 + i));
        const rng = rngF(seed);
        expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
        if (game === 'pasch') paSkipOpen(st, rng);
        for (let r = 0; st.phase !== 'over' && r < 60; r++) {
          if (r) st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
          playOut(st, rng);
        }
        expect(st.phase, game).toBe('over');
        const pts = (p: Player): number =>
          game === 'pasch' ? -paTotal(st.pa!.P[p.id], st.pa!.x[p.id] ?? 0) : (p.cbp ?? 0);
        const worst = Math.max(...st.players.map(pts));
        const may: Record<GameKind, (p: Player) => boolean> = {
          schnautz: (p) => p.outRound === st.round,
          shithead: (p) => p.id === st.sh?.shithead,
          durak: (p) => p.id === st.dk?.durak,
          // Die meisten Punkte bei Spicker, die wenigsten bei Pasch
          cabo: (p) => !!st.winner && pts(p) === worst,
          pasch: (p) => pts(p) === worst,
          schocken: (p) => p.id === st.reigns?.schocken?.lose,
          romme: (p) => st.ro!.sum[p.id] === Math.max(...Object.values(st.ro!.sum)),
          maumau: (p) => p.id === st.reigns?.maumau?.lose,
          bunt: (p) => p.id === st.reigns?.bunt?.lose,
          gier: (p) => st.gi!.sum[p.id] === Math.min(...Object.values(st.gi!.sum)),
          glocke: (p) => p.place === Math.max(...st.players.map((q) => q.place ?? 0)),
          raus: (p) => p.place === Math.max(...st.players.map((q) => q.place ?? 0)),
        };
        const want = st.players.filter((p) => p.id !== st.winner && may[game](p)).map((p) => p.id);
        expect([...(st.rematch?.can ?? [])].sort(), `${game} ${seed}`).toEqual(want.sort());
      }
  });

  it('fliegen bei Schnautz zwei zugleich raus, gilt die erste Forderung, die zweite Person ist einfach bereit', () => {
    const st = sink(['h', 'p1']);
    expect(st.winner).toBe('p2');
    expect(st.rematch?.can).toEqual(['h', 'p1']);
    expect(act(st, 'p1', { type: 'rematch' }, rngF(1))).toBeNull();
    expect(act(st, 'h', { type: 'rematch' }, rngF(1))).toBeNull();
    expect(P(st, 'h').ready).toBe(true);
    expect(st.log.filter((e) => e.k === 'rematch')).toHaveLength(1);
    expect(st.rematchDuel).toMatchObject({ by: 'p1', vs: 'p2' });
    // Der Sieger muss annehmen, dann erst geht es los
    expect(st.games).toBe(1);
    expect(act(st, 'p2', { type: 'ready' }, rngF(1))).toBeNull();
    expect(st.games).toBe(2);
  });

  it('bei Schnautz gewinnt das Duell, wer länger durchhält, in derselben Runde raus ist unentschieden', () => {
    const far = sink(['p1'], ['h']);
    expect(duel(far, 'h', 'p1')).toBe('won');
    expect(duel(far, 'p1', 'h')).toBe('lost');
    expect(duel(far, 'p2', 'h')).toBe('won');
    expect(duel(far, 'h', 'p2')).toBe('lost');
    const same = sink(['h', 'p1']);
    expect(duel(same, 'h', 'p1')).toBe('tie');
    expect(duel(same, 'h', 'p2')).toBe('lost');
  });

  it('in allen anderen Spielen zählt der bessere Platz, auch bei gleichen Punkten', () => {
    const at = (game: GameKind, h: Partial<Player>, p1: Partial<Player>): State => {
      const st = lobby(game, 2);
      Object.assign(P(st, 'h'), h);
      Object.assign(P(st, 'p1'), p1);
      return st;
    };
    expect(duel(at('shithead', { place: 1 }, { place: 4 }), 'h', 'p1')).toBe('won');
    expect(duel(at('durak', { place: 3 }, { place: 2 }), 'h', 'p1')).toBe('lost');
    expect(duel(at('cabo', { cbp: 40, place: 1 }, { cbp: 40, place: 2 }), 'h', 'p1')).toBe('won');
    expect(duel(at('cabo', { cbp: 40, place: 2 }, { cbp: 40, place: 2 }), 'h', 'p1')).toBe('tie');
    // Pasch: Das Stechen entscheidet auch das Duell
    expect(duel(at('pasch', { place: 2 }, { place: 1 }), 'h', 'p1')).toBe('lost');
  });
});
