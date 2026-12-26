/*
 * Shithead: Sonderfälle der Regeln, die sonst kein Test festhält (wer anfängt, letzte Karte, abgeschaltete
 * Sonderkarten, zwei Decks, 4er-Fenster mit Weggehen). Jeder Fall verteilt seine Karten selbst und zieht über act().
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { quitPlayer } from '../../src/game/flow';
import { shTryWhy } from '../../src/game/shithead';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, LogEntry, ShPlayerState, ShRules, ShState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, rngF, shCardsOk } from './helpers';

/** Tisch mit `n` Menschen in der Tauschrunde: h ist Gastgeber auf Platz 0, dann p1, p2 und so weiter */
function table(n: number, sh: Partial<ShRules> = {}): State {
  const rng = rngF(7);
  const st = newState('h', 'Hanna');
  assert.equal(act(st, 'h', { type: 'game', game: 'shithead' }, rng), null);
  assert.equal(act(st, 'h', { type: 'rules', rules: { seats: n, sh } }, rng), null);
  for (let i = 1; i < n; i++) assert.equal(addPlayer(st, `p${i}`, `P${i}`), null);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  assert.equal(st.phase, 'swap');
  return st;
}

/** Verteilt genau diese Karten. Was hier nicht steht, gilt als verbrannt, der Nachziehstapel ist leer */
function cards(st: State, seats: Record<string, Partial<ShPlayerState>>, pile: Card[] = []): ShState {
  const S = st.sh;
  assert.ok(S);
  const rest = new Set([S.deck, S.pile, S.burned, ...Object.values(S.P).flatMap((P) => [P.hand, P.up, P.down])].flat());
  const take = (cs: Card[] = []): Card[] => {
    cs.forEach((c) => assert.ok(rest.delete(c), `${c} liegt schon woanders`));
    return cs.slice();
  };
  for (const p of st.players) {
    const x = seats[p.id] ?? {};
    S.P[p.id] = { hand: take(x.hand), up: take(x.up), down: take(x.down) };
  }
  S.pile = take(pile);
  S.deck = [];
  S.burned = [...rest];
  shCardsOk(st);
  return S;
}

/** Alle melden sich bereit, die Partie läuft. `turn` legt fest, welcher Platz dran ist */
function play(st: State, turn?: number): void {
  st.players.forEach((p) => assert.equal(act(st, p.id, { type: 'shready' }), null));
  assert.equal(st.phase, 'play');
  if (turn !== undefined) st.turn = turn;
}

const turnId = (st: State): string => st.players[st.turn]?.id;
const lastLog = (st: State, k: LogEntry['k']): LogEntry | undefined => st.log.filter((e) => e.k === k).at(-1);
const hand = (...idx: number[]): Action => ({ type: 'shplay', from: 'hand', idx });

describe('Shithead: Wer fängt an', () => {
  it('2, 3 und 10 zählen für die niedrigste Handkarte nur, wenn ihre Sonderregel aus ist', () => {
    // h hält die Karte, um die es geht, p1 die niedrigste normale, p2 nur Sonderkarten
    const cases: { rule: 'two' | 'three' | 'ten'; c: Card; normal: Card; p2: Card[] }[] = [
      { rule: 'two', c: 'C2', normal: 'C5', p2: ['C3', 'D3', 'C10'] },
      { rule: 'three', c: 'C3', normal: 'C5', p2: ['C2', 'D2', 'C10'] },
      { rule: 'ten', c: 'C10', normal: 'CB', p2: ['C2', 'D2', 'C3'] },
    ];
    for (const { rule, c, normal, p2 } of cases)
      for (const on of [true, false]) {
        const sh: Partial<ShRules> = {};
        sh[rule] = on;
        const st = table(3, sh);
        cards(st, { h: { hand: [c, 'HK', 'SK'] }, p1: { hand: [normal, 'DK', 'CK'] }, p2: { hand: p2 } });
        play(st);
        expect(turnId(st), `${rule} ${on}`).toBe(on ? 'p1' : 'h');
        expect(lastLog(st, 'shstart')).toMatchObject({ card: on ? normal : c });
      }
  });

  it('haben zwei dieselbe niedrigste Karte, fängt in drei Partien nicht immer dieselbe Person an', () => {
    const st = table(3);
    const starts: string[] = [];
    for (let g = 0; g < 3; g++) {
      if (g) assert.equal(act(st, 'h', { type: 'restart' }, rngF(20 + g)), null);
      cards(st, {
        h: { hand: ['C4', 'HK', 'SK'] },
        p1: { hand: ['C5', 'DK', 'CK'] },
        p2: { hand: ['D4', 'CD', 'HD'] },
      });
      play(st);
      starts.push(turnId(st));
    }
    expect(starts).not.toContain('p1');
    expect(new Set(starts)).toEqual(new Set(['h', 'p2']));
  });

  it('haben alle nur Sonderkarten auf der Hand, fängt trotzdem jemand an und kann legen', () => {
    const st = table(2);
    cards(st, { h: { hand: ['C2', 'C3', 'C10'] }, p1: { hand: ['D2', 'D3', 'D10'] } });
    play(st);
    const first = turnId(st);
    expect(['h', 'p1']).toContain(first);
    expect(lastLog(st, 'shstart')).toMatchObject({ p: first, card: null });
    expect(act(st, first, hand(0))).toBeNull();
    expect(['h', 'p1'].filter((id) => id !== first)).toEqual([turnId(st)]);
  });
});

describe('Shithead: Wer mit dem Zug fertig wird', () => {
  it('nach einer 10 oder der vierten Gleichen geht es daneben weiter, jede 8 lässt vorher jemanden aussetzen', () => {
    /** h legt die letzten Karten, alle anderen haben noch eine */
    const last = (n: number, h: Partial<ShPlayerState>, pile: Card[], a: Action): State => {
      const st = table(n);
      // p3 zählt nur an Tischen mit vier Plätzen
      const S = cards(st, { h, p1: { hand: ['HK'] }, p2: { hand: ['SK'] }, p3: { hand: ['DK'] } }, pile);
      play(st, 0);
      expect(act(st, 'h', a)).toBeNull();
      expect(S.finished).toEqual(['h']);
      return st;
    };
    const ten = last(4, { hand: ['C10'] }, ['CK'], hand(0));
    expect(ten.sh?.pile).toEqual([]);
    expect(turnId(ten)).toBe('p1');
    const four = last(4, { hand: ['C9'] }, ['H9', 'S9', 'D9'], hand(0));
    expect(four.sh?.pile).toEqual([]);
    expect(turnId(four)).toBe('p1');
    // Eine 8, hier als letzte verdeckte Karte: p1 setzt aus. Zwei vom Tisch: p1 und p2 setzen aus
    expect(turnId(last(4, { down: ['C8'] }, ['H5'], { type: 'shblind', i: 0 }))).toBe('p2');
    expect(turnId(last(4, { up: ['C8', 'D8'] }, ['H5'], { type: 'shplay', from: 'up', idx: [0, 1] }))).toBe('p3');
    // Mehr 8er als Leute übrig sind: p1, p2 und noch einmal p1 setzen aus
    expect(turnId(last(3, { hand: ['C8', 'D8', 'H8'] }, ['H5'], hand(0, 1, 2)))).toBe('p2');
  });

  it('wer mit dem Einwerfen die letzten Karten loswird, gibt an die Person nach sich weiter', () => {
    for (const [own, next] of [
      [['C9', 'D9', 'CK'], 'p3'],
      [['C9', 'D9'], 'h'],
    ] as const) {
      const st = table(4);
      const S = cards(st, { h: { hand: ['HK'] }, p1: { hand: ['SK'] }, p2: { hand: ['DK'] }, p3: { hand: [...own] } }, [
        'H9',
        'S9',
      ]);
      // Dran wäre p1, danach p2
      play(st, 1);
      expect(act(st, 'p3', { type: 'shbomb' })).toBeNull();
      expect(S.pile).toEqual([]);
      expect(S.finished).toEqual(next === 'p3' ? [] : ['p3']);
      expect(turnId(st)).toBe(next);
    }
  });
});

describe('Shithead: Bomben', () => {
  it('Einwerfen geht nur aus der Reihe, die gerade dran ist, offene Tischkarten erst bei leerer Hand', () => {
    const bomb = (h: Partial<ShPlayerState>) => {
      const st = table(2);
      cards(st, { h, p1: { hand: ['SK', 'DK'] } }, ['H9', 'S9']);
      play(st, 1);
      return { st, code: codeOf(act(st, 'h', { type: 'shbomb' })) };
    };
    expect(bomb({ hand: ['CK'], up: ['C9', 'D9'] }).code).toBe('sh.bombLate');
    // Auch nicht halb aus der Hand und halb vom Tisch
    expect(bomb({ hand: ['C9'], up: ['D9', 'CK'] }).code).toBe('sh.bombLate');
    const { st, code } = bomb({ up: ['C9', 'D9', 'CK'], down: ['C5'] });
    expect(code).toBeNull();
    expect(st.sh?.pile).toEqual([]);
    expect(st.sh?.P.h.up).toEqual(['CK']);
    expect(lastLog(st, 'shbomb')).toMatchObject({ p: 'h', cards: ['C9', 'D9'], src: 'up' });
  });

  it('vier 3en hintereinander sind eine Bombe, eine 3 zwischen vier Gleichen unterbricht die Reihe', () => {
    const st = table(2);
    const S = cards(st, { h: { hand: ['D3', 'C5'] }, p1: { hand: ['SK'] } }, ['HK', 'C3', 'H3', 'S3']);
    play(st, 0);
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(S.pile).toEqual([]);
    expect(lastLog(st, 'shburn')).toMatchObject({ p: 'h', four: true, cnt: 5 });
    expect(turnId(st)).toBe('h');

    const cut = table(2);
    const C = cards(cut, { h: { hand: ['C9', 'D9', 'C5'] }, p1: { hand: ['SK'] } }, ['H9', 'S9', 'C3']);
    play(cut, 0);
    expect(act(cut, 'h', hand(0, 1))).toBeNull();
    expect(C.pile).toEqual(['H9', 'S9', 'C3', 'C9', 'D9']);
    expect(turnId(cut)).toBe('p1');
  });

  it('mit zwei Decks verbrennen auch fünf Gleiche als eine Bombe', () => {
    const rest = { p1: { hand: ['HK'] }, p2: { hand: ['SK'] }, p3: { hand: ['DK'] }, p4: { hand: ['CA'] } };
    // Fünf auf einmal, dann zwei auf drei
    for (const [own, idx, pile] of [
      [['C9', 'D9', 'H9', 'S9', 'C9:2', 'CK'], [0, 1, 2, 3, 4], ['H5']],
      [
        ['C9', 'C9:2', 'CK'],
        [0, 1],
        ['H9', 'S9', 'D9'],
      ],
    ] as const) {
      const st = table(6);
      const S = cards(st, { ...rest, p5: { hand: ['HA'] }, h: { hand: [...own] } }, [...pile]);
      play(st, 0);
      expect(act(st, 'h', hand(...idx))).toBeNull();
      expect(S.pile).toEqual([]);
      expect(S.P.h.hand).toEqual(['CK']);
      expect(lastLog(st, 'shburn')).toMatchObject({ four: true, cnt: idx.length + pile.length });
      expect(S.bombs).toEqual({ h: 1 });
      expect(turnId(st)).toBe('h');
    }
  });

  it('ohne „10 verbrennt“ ist die 10 eine normale Karte, auch zusammen mit „4er reinwerfen“', () => {
    const lay10 = (sh: Partial<ShRules>, pile: Card[]) => {
      const st = table(2, sh);
      const S = cards(st, { h: { hand: ['C10', 'C5'] }, p1: { hand: ['SK', 'HA'] } }, pile);
      play(st, 0);
      return { st, S, code: codeOf(act(st, 'h', hand(0))) };
    };
    // Auf einer 7 geht sie nur mit der Sonderregel
    expect(lay10({ ten: true }, ['H7']).code).toBeNull();
    expect(lay10({ ten: false }, ['H7']).code).toBe('sh.noFit');
    // Auf einer 9 bleibt sie liegen: kein neuer Stapel, also auch kein 4er-Fenster
    const on9 = lay10({ ten: false, four: true }, ['H9']);
    expect(on9.code).toBeNull();
    expect(on9.S.pile).toEqual(['H9', 'C10']);
    expect(on9.S.win ?? null).toBeNull();
    expect(turnId(on9.st)).toBe('p1');
    // Vier davon sind eine Bombe wie jede andere, danach geht das Fenster auf
    const bomb = lay10({ ten: false, four: true }, ['H10', 'S10', 'D10']);
    expect(lastLog(bomb.st, 'shburn')).toMatchObject({ p: 'h', four: true, cnt: 4 });
    expect(bomb.S.win?.lock).toBe(true);
    expect(turnId(bomb.st)).toBe('h');
  });
});

describe('Shithead: 4er reinwerfen', () => {
  it('passt die verdeckte Karte nicht, kommt sie mit dem Stapel auf die Hand und das Fenster geht auf', () => {
    const st = table(3, { four: true });
    const S = cards(st, { h: { down: ['C5', 'HD'] }, p1: { hand: ['HK'] }, p2: { hand: ['C4', 'SK'] } }, ['DK']);
    play(st, 0);
    expect(act(st, 'h', { type: 'shblind', i: 0 })).toBeNull();
    expect(S.P.h).toEqual({ hand: ['C5', 'DK'], up: [], down: ['HD'] });
    expect(S.pile).toEqual([]);
    expect(turnId(st)).toBe('p1');
    expect(S.win?.lock).toBe(true);
    expect(act(st, 'p2', { type: 'shthrow' })).toBeNull();
    expect(S.pile).toEqual(['C4']);
  });

  it('die vierte 4 ist auch ohne „Bombe einwerfen“ eine Bombe, wer sie reinwirft, ist dran', () => {
    const st = table(3, { four: true, cut: false });
    const S = cards(st, {
      h: { hand: ['H4', 'S4', 'HK'] },
      p1: { hand: ['C4', 'DK'] },
      p2: { hand: ['D4', 'SK'] },
    });
    play(st, 1);
    expect(codeOf(act(st, 'h', { type: 'shbomb' }))).toBe('sh.cutOff');
    expect(act(st, 'p1', { type: 'shthrow' })).toBeNull();
    expect(act(st, 'h', { type: 'shthrow' })).toBeNull();
    expect(S.pile).toEqual(['C4', 'H4', 'S4']);
    expect(turnId(st)).toBe('p1');
    expect(act(st, 'p2', { type: 'shthrow' })).toBeNull();
    expect(S.pile).toEqual([]);
    expect(turnId(st)).toBe('p2');
    expect(lastLog(st, 'shburn')).toMatchObject({ p: 'p2', four: true, cnt: 4 });
  });

  it('wird jemand außer der Reihe durch Reinwerfen fertig, bleibt der Zug, wo er war', () => {
    const st = table(3, { four: true });
    const S = cards(st, { h: { hand: ['HK', 'H5'] }, p1: { up: ['C4'] }, p2: { hand: ['SK', 'S6'] } });
    play(st, 0);
    expect(act(st, 'p1', { type: 'shthrow' })).toBeNull();
    expect(S.finished).toEqual(['p1']);
    expect(turnId(st)).toBe('h');
    act(st, 'h', { type: 'shunlock', id: S.win?.id ?? -1 });
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(turnId(st)).toBe('p2');

    // Zu zweit ist die Partie damit aus, Shithead ist, wer gerade dran war
    const two = table(2, { four: true });
    cards(two, { h: { hand: ['HK', 'H5'] }, p1: { up: ['C4'] } });
    play(two, 0);
    expect(act(two, 'p1', { type: 'shthrow' })).toBeNull();
    expect(two.phase).toBe('over');
    expect(two.result).toMatchObject({ reason: 'shithead', ranking: ['p1'], shithead: 'h' });
  });

  it('geht der Gastgeber während der Sperre im eigenen Zug, hebt nur der neue sie auf', () => {
    const st = table(3, { four: true });
    const S = cards(st, { h: { hand: ['C5', 'C9'] }, p1: { hand: ['HK', 'SK'] }, p2: { hand: ['DK', 'CK'] } });
    play(st, 0);
    const id = S.win?.id ?? -1;
    expect(act(st, 'h', { type: 'host', id: 'p1' })).toBeNull();
    quitPlayer(st, 'h', rngF(1));
    expect(st.players[0].bot).toBe(true);
    // Zug und Sperre bleiben, auch die KI legt erst danach
    expect(turnId(st)).toBe('h');
    expect(codeOf(act(st, 'h', hand(0)))).toBe('sh.winLock');
    act(st, 'h', { type: 'shunlock', id });
    expect(S.win?.lock).toBe(true);
    act(st, 'p1', { type: 'shunlock', id });
    expect(S.win?.lock).toBe(false);
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(S.pile).toEqual(['C5']);
    expect(turnId(st)).toBe('p1');
  });
});

describe('Shithead: Decks und Uhr', () => {
  it('das zweite Deck ab 5 zählt KIs mit und gilt nie für vier', () => {
    /** Nur der Gastgeber ist ein Mensch, der Start füllt mit KI auf */
    const decks = (n: number, deck5: boolean): number | undefined => {
      const st = newState('h', 'Hanna');
      assert.equal(act(st, 'h', { type: 'game', game: 'shithead' }, rngF(9)), null);
      assert.equal(act(st, 'h', { type: 'rules', rules: { seats: n, fill: true, sh: { deck5 } } }, rngF(9)), null);
      assert.equal(act(st, 'h', { type: 'start' }, rngF(9)), null);
      expect(st.players).toHaveLength(n);
      shCardsOk(st);
      return st.sh?.decks;
    };
    expect(decks(4, true)).toBe(1);
    expect(decks(5, false)).toBe(1);
    expect(decks(5, true)).toBe(2);
    expect(decks(6, false)).toBe(2);
  });

  it('nach einer 10 läuft für dieselbe Person eine neue Uhr, ein abgelehnter Zug startet keine', () => {
    const st = table(2);
    cards(st, { h: { hand: ['C10', 'C5'] }, p1: { hand: ['SK'] } }, ['HK']);
    play(st, 0);
    const before = clockTurn(st);
    expect(before.ids).toEqual(['h']);
    expect(act(st, 'h', hand(0))).toBeNull();
    const after = clockTurn(st);
    expect(after.ids).toEqual(['h']);
    expect(after.key).not.toBe(before.key);
    expect(codeOf(act(st, 'p1', hand(0)))).toBe('any.notYourTurn');
    expect(clockTurn(st).key).toBe(after.key);
  });
});

/** Diese Karten liegen als Nächste im Nachziehstapel, vorher galten sie als verbrannt */
function stock(S: ShState, ...cs: Card[]): void {
  cs.forEach((c) => assert.ok(S.burned.includes(c), `${c} liegt schon woanders`));
  S.burned = S.burned.filter((c) => !cs.includes(c));
  S.deck = cs.slice();
}

describe('Shithead: Nachziehen', () => {
  const rest = { p1: { hand: ['HK'] as Card[] }, p2: { hand: ['SK'] as Card[] } };

  it('nach dem Legen wieder auf drei Handkarten, wer mehr hat, zieht nicht, ein kurzer Stapel gibt nur seinen Rest', () => {
    const cases: { own: Card[]; idx: number[]; deck: Card[]; after: Card[]; left: number }[] = [
      { own: ['C5', 'D5', 'CK'], idx: [0, 1], deck: ['S6', 'S9', 'SB'], after: ['CK', 'S6', 'S9'], left: 1 },
      { own: ['C5', 'C6', 'C9', 'CB', 'CK'], idx: [0], deck: ['S6'], after: ['C6', 'C9', 'CB', 'CK'], left: 1 },
      { own: ['C5', 'D5', 'CK'], idx: [0, 1], deck: ['S6'], after: ['CK', 'S6'], left: 0 },
    ];
    for (const { own, idx, deck, after, left } of cases) {
      const st = table(3);
      const S = cards(st, { h: { hand: own }, ...rest });
      stock(S, ...deck);
      play(st, 0);
      expect(act(st, 'h', hand(...idx))).toBeNull();
      expect([...S.P.h.hand].sort()).toEqual([...after].sort());
      expect(S.deck).toHaveLength(left);
      shCardsOk(st);
    }
  });

  it('auch nach dem Einwerfen einer Bombe und nach dem Reinwerfen der 4er', () => {
    const bomb = table(3);
    const B = cards(bomb, { h: { hand: ['HD'] }, p1: { hand: ['HK'] }, p2: { hand: ['C9', 'D9', 'CK'] } }, [
      'H9',
      'S9',
    ]);
    stock(B, 'S6', 'S5', 'SB');
    play(bomb, 0);
    expect(act(bomb, 'p2', { type: 'shbomb' })).toBeNull();
    expect([...B.P.p2.hand].sort()).toEqual(['CK', 'S5', 'S6']);

    const four = table(3, { four: true });
    const F = cards(four, { h: { hand: ['HD'] }, p1: { hand: ['HK'] }, p2: { hand: ['C4', 'D4', 'CK'] } });
    stock(F, 'S6', 'S5', 'SB');
    play(four, 0);
    expect(act(four, 'p2', { type: 'shthrow' })).toBeNull();
    expect(F.pile).toEqual(['C4', 'D4']);
    expect([...F.P.p2.hand].sort()).toEqual(['CK', 'S5', 'S6']);
  });
});

describe('Shithead: Legen, Aufnehmen und Weggehen', () => {
  const four = (h: Card[]) => ({ h: { hand: h }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] }, p3: { hand: ['DK'] } });

  it('zwei 8er mitten in der Partie lassen zwei Leute aussetzen, ohne die Sonderregel niemanden', () => {
    for (const [eight, next] of [
      [true, 'p3'],
      [false, 'p1'],
    ] as const) {
      const st = table(4, { eight });
      cards(st, four(['C8', 'D8', 'CK']) as Record<string, Partial<ShPlayerState>>, ['H5']);
      play(st, 0);
      expect(act(st, 'h', hand(0, 1))).toBeNull();
      expect(turnId(st), `8er ${eight}`).toBe(next);
    }
  });

  it('ohne Sonderregel sind 2 und 7 normale Karten: die 2 passt nicht auf den König, auf die 7 geht wieder Höheres', () => {
    for (const on of [true, false]) {
      const two = table(3, { two: on });
      cards(two, { h: { hand: ['C2', 'C5'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] } }, ['DK']);
      play(two, 0);
      expect(act(two, 'h', hand(0)) === null, `2 auf König, Regel ${on}`).toBe(on);
      const seven = table(3, { seven: on });
      cards(seven, { h: { hand: ['CB', 'C5'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] } }, ['D7']);
      play(seven, 0);
      const i = seven.sh!.P.h.hand.indexOf('CB');
      expect(act(seven, 'h', hand(i)) === null, `Bube auf 7, Regel ${on}`).toBe(!on);
    }
  });

  it('Aufnehmen bringt den ganzen Stapel auf die Hand und der Zug ist vorbei', () => {
    const st = table(3);
    const S = cards(st, { h: { hand: ['C5'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] } }, ['H6', 'S9', 'D3', 'DB']);
    play(st, 0);
    expect(act(st, 'h', { type: 'shpickup' })).toBeNull();
    expect([...S.P.h.hand].sort()).toEqual(['C5', 'D3', 'DB', 'H6', 'S9']);
    expect(S.pile).toEqual([]);
    expect(turnId(st)).toBe('p1');
  });

  it('geht jemand nach der 10, bevor der zweite Zug kommt, spielt ihn die KI und danach ist die nächste Person dran', () => {
    const st = table(3);
    const S = cards(st, { h: { hand: ['HK'] }, p1: { hand: ['C10', 'C5', 'C6'] }, p2: { hand: ['SK'] } }, ['DK']);
    play(st, 1);
    expect(act(st, 'p1', hand(S.P.p1.hand.indexOf('C10')))).toBeNull();
    expect([S.pile, turnId(st)]).toEqual([[], 'p1']);
    quitPlayer(st, 'p1');
    expect(turnId(st)).toBe('p1');
    const a = botDecide(viewFor(st, 'p1', true), rngF(3));
    expect(act(st, 'p1', a!)).toBeNull();
    expect(S.pile).toHaveLength(1);
    expect(turnId(st)).toBe('p2');
  });
});

describe('Shithead: 9 dreht die Richtung', () => {
  const four = {
    h: { hand: ['C9', 'D9', 'CK'] as Card[] },
    p1: { hand: ['C5', 'HK'] as Card[] },
    p2: { hand: ['S9', 'SK'] as Card[] },
    p3: { hand: ['D5', 'DK', 'DA'] as Card[] },
  };

  it('nach einer 9 geht es andersherum weiter, die nächste 9 dreht zurück', () => {
    const st = table(4, { nine: true });
    const S = cards(st, four, ['H5']);
    play(st, 0);
    expect(S.rev).toBeUndefined();
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(S.rev).toBe(true);
    expect(lastLog(st, 'shturn')?.p).toBe('h');
    expect(turnId(st)).toBe('p3');
    expect(act(st, 'p3', hand(1))).toBeNull();
    expect(turnId(st)).toBe('p2');
    expect(act(st, 'p2', { type: 'shpickup' })).toBeNull();
    // Auch Aufnehmen gibt rückwärts weiter
    expect(turnId(st)).toBe('p1');
    expect(act(st, 'p1', hand(0))).toBeNull();
    expect(turnId(st)).toBe('h');
    expect(act(st, 'h', hand(0))).toBeNull();
    // Zurückgedreht ist wie nie gedreht, das Feld ist weg
    expect('rev' in S).toBe(false);
    expect(turnId(st)).toBe('p1');
  });

  it('zwei 9er heben sich auf, drei drehen, ohne die Regel dreht keine', () => {
    for (const { own, idx, nine, next } of [
      { own: ['C9', 'D9', 'CK'], idx: [0, 1], nine: true, next: 'p1' },
      { own: ['C9', 'D9', 'S9', 'CK'], idx: [0, 1, 2], nine: true, next: 'p3' },
      { own: ['C9', 'CK'], idx: [0], nine: false, next: 'p1' },
    ] as { own: Card[]; idx: number[]; nine: boolean; next: string }[]) {
      const st = table(4, { nine });
      cards(st, { h: { hand: own }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] }, p3: { hand: ['DK'] } }, ['H5']);
      play(st, 0);
      expect(act(st, 'h', hand(...idx))).toBeNull();
      expect(turnId(st)).toBe(next);
      expect(!!lastLog(st, 'shturn')).toBe(next === 'p3');
    }
  });

  it('verbrennt der Stapel dabei, dreht nichts, weder bei der vierten Gleichen noch beim Einwerfen', () => {
    const st = table(3, { nine: true });
    const S = cards(st, { h: { hand: ['C9', 'CK'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] } }, ['S9', 'H9', 'D9']);
    play(st, 0);
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(lastLog(st, 'shburn')).toMatchObject({ four: true });
    expect([S.rev, turnId(st)]).toEqual([undefined, 'h']);

    const cut = table(3, { nine: true });
    const C = cards(cut, { h: { hand: ['CK'] }, p1: { hand: ['HK'] }, p2: { hand: ['C9', 'SK'] } }, ['S9', 'H9', 'D9']);
    play(cut, 0);
    expect(act(cut, 'p2', { type: 'shbomb' })).toBeNull();
    expect([C.rev, turnId(cut)]).toEqual([undefined, 'p2']);
  });

  it('8 lässt in der neuen Richtung aussetzen, Fertige werden übersprungen', () => {
    const st = table(5, { nine: true });
    const S = cards(
      st,
      { h: { hand: ['CK'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] }, p4: { hand: ['C8', 'C5'] } },
      ['H5'],
    );
    play(st, 4);
    S.finished.push('p3');
    S.rev = true;
    expect(act(st, 'p4', hand(0))).toBeNull();
    // p3 ist fertig, p2 setzt aus
    expect(turnId(st)).toBe('p1');
  });

  it('wer mit einer 9 fertig wird, dreht noch, zu zweit dreht nichts mehr', () => {
    const st = table(3, { nine: true });
    const S = cards(st, { h: { hand: ['C9'] }, p1: { hand: ['HK', 'D9'] }, p2: { hand: ['SK', 'S9'] } }, ['H5']);
    play(st, 0);
    expect(act(st, 'h', hand(0))).toBeNull();
    expect(S.finished).toEqual(['h']);
    expect(turnId(st)).toBe('p2');
    const n = st.log.filter((e) => e.k === 'shturn').length;
    expect(act(st, 'p2', hand(1))).toBeNull();
    expect(st.log.filter((e) => e.k === 'shturn')).toHaveLength(n);
    expect(turnId(st)).toBe('p1');
  });

  it('die nächste Partie beginnt wieder im Uhrzeigersinn', () => {
    const st = table(3, { nine: true });
    const S = cards(st, { h: { hand: ['C9', 'CK'] }, p1: { hand: ['HK'] }, p2: { hand: ['SK'] } }, ['H5']);
    play(st, 0);
    act(st, 'h', hand(0));
    expect(S.rev).toBe(true);
    expect(act(st, 'h', { type: 'restart' })).toBeNull();
    expect(st.sh && 'rev' in st.sh).toBe(false);
  });
});

describe('Shithead: Vom Stapel probieren', () => {
  const seats = {
    h: { hand: ['C5', 'D5', 'C6'] as Card[] },
    p1: { hand: ['HK'] as Card[] },
    p2: { hand: ['SK'] as Card[] },
  };
  const TRY: Action = { type: 'shtry' };

  /** h ist dran, auf dem Stapel liegt eine Dame, oben auf dem Nachziehstapel liegen `deck` */
  function luck(deck: Card[], sh: Partial<ShRules> = {}, pile: Card[] = ['HD']): State {
    const st = table(3, { luck: true, ...sh });
    stock(cards(st, seats, pile), ...deck);
    play(st, 0);
    return st;
  }

  it('passt die oberste Karte, gilt sie wie gelegt und der Zug ist vorbei', () => {
    const st = luck(['DK', 'S6']);
    expect(act(st, 'h', TRY)).toBeNull();
    expect(st.sh).toMatchObject({ pile: ['HD', 'DK'], deck: ['S6'] });
    expect(st.sh?.P.h.hand).toEqual(['C5', 'D5', 'C6']);
    expect(lastLog(st, 'shplay')).toMatchObject({ p: 'h', cards: ['DK'], src: 'deck' });
    expect(turnId(st)).toBe('p1');
    shCardsOk(st);
  });

  it('passt sie nicht, nimmt man den Stapel samt Karte auf', () => {
    const st = luck(['D6', 'S6']);
    expect(act(st, 'h', TRY)).toBeNull();
    expect(st.sh?.pile).toEqual([]);
    expect([...(st.sh?.P.h.hand as Card[])].sort()).toEqual(['C5', 'C6', 'D5', 'D6', 'HD']);
    expect(lastLog(st, 'shblindfail')).toMatchObject({ p: 'h', card: 'D6', cnt: 2, src: 'deck' });
    expect(turnId(st)).toBe('p1');
    shCardsOk(st);
  });

  it('Sonderkarten wirken wie gelegt: 10 verbrennt, 8 lässt aussetzen, 9 dreht, die vierte Gleiche ist eine Bombe', () => {
    const ten = luck(['D10', 'S6']);
    expect(act(ten, 'h', TRY)).toBeNull();
    expect(ten.sh?.pile).toEqual([]);
    expect(turnId(ten)).toBe('h');
    const eight = luck(['D8', 'S6'], {}, ['H6']);
    expect(act(eight, 'h', TRY)).toBeNull();
    expect(turnId(eight)).toBe('p2');
    const nine = luck(['D9', 'S6'], { nine: true }, ['H8']);
    expect(act(nine, 'h', TRY)).toBeNull();
    expect(turnId(nine)).toBe('p2');
    const four = luck(['DD', 'S6'], {}, ['HD', 'SD', 'CD']);
    expect(act(four, 'h', TRY)).toBeNull();
    expect(lastLog(four, 'shburn')).toMatchObject({ four: true });
    expect(turnId(four)).toBe('h');
  });

  it('nennt den Grund: Regel aus, Stapel leer, nicht dran, 4er-Sperre', () => {
    const off = luck(['DK'], { luck: false });
    expect(codeOf(act(off, 'h', TRY))).toBe('sh.luckOff');
    const empty = luck([]);
    expect(codeOf(act(empty, 'h', TRY))).toBe('sh.luckEmpty');
    const st = luck(['DK']);
    expect(codeOf(act(st, 'p1', TRY))).toBe('any.notYourTurn');
    const lock = luck(['DK'], { four: true }, []);
    expect(codeOf(act(lock, 'h', TRY))).toBe('sh.winLock');
    for (const [t, id] of [
      [off, 'h'],
      [empty, 'h'],
      [st, 'p1'],
      [lock, 'h'],
    ] as [State, string][]) {
      const why = shTryWhy(viewFor(t, id), id);
      expect(why).toEqual(act(t, id, TRY));
    }
    expect(shTryWhy(viewFor(st, 'h'), 'h')).toBeNull();
  });

  it('die Karte kennt vorher niemand, die Ansicht nennt nur die Zahl', () => {
    const st = luck(['DK', 'S6']);
    for (const p of st.players) {
      const v = viewFor(st, p.id);
      expect(v.sh?.deck).toBe(2);
      expect(JSON.stringify(v)).not.toContain('"DK"');
    }
  });

  it('KI und Ersatzzug probieren statt aufzunehmen, wenn keine Handkarte passt', () => {
    const st = luck(['DK', 'S6']);
    expect(botDecide(viewFor(st, 'h'), rngF(3))).toEqual(TRY);
    fallbackMove(st, 'h');
    expect(lastLog(st, 'shplay')).toMatchObject({ src: 'deck' });
    const off = luck(['DK', 'S6'], { luck: false });
    expect(botDecide(viewFor(off, 'h'), rngF(3))).toEqual({ type: 'shpickup' });
    fallbackMove(off, 'h');
    expect(lastLog(off, 'shpickup')).toBeTruthy();
    // Passt eine Handkarte, wird gelegt
    const fits = luck(['DK', 'S6'], {}, ['H4']);
    expect(botDecide(viewFor(fits, 'h'), rngF(3))?.type).toBe('shplay');
  });
});
