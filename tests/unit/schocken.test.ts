/*
 * Schocken (src/game/schocken.ts): Werte der Würfe, Zug mit Vorgabe, Rauslegen und Drehen, Lüften, Hälften und Finale,
 * Plätze. Dazu der Wächter für den verdeckten Wurf und viele Zufallspartien, die alle enden müssen.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { act, fallbackMove } from '../../src/game/actions';
import { abortRanking } from '../../src/game/abort';
import { DEFAULT_RULES, SC_CAPS } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { scHalves, scLogic, scRank, scValue, scWhyNot } from '../../src/game/schocken';
import { addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { Action, Rng, ScRules, ScState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

beforeAll(() => registerLogic('schocken', scLogic));

const R0 = DEFAULT_RULES.sc;
const S = (st: State): ScState => st.sc!;
const dran = (st: State): string => st.players[st.turn].id;
/** Zufall mit festen Augen, der Reihe nach. Zu wenige sind ein Fehler im Test */
const augen = (...d: number[]): Rng => {
  let i = 0;
  return () => {
    if (i >= d.length) throw new Error('mehr Würfe als erwartet');
    return (d[i++] - 0.5) / 6;
  };
};
const ok = (st: State, a: Action, rng?: Rng, pid = dran(st)): void => expect(act(st, pid, a, rng)).toBeNull();
const nein = (st: State, a: Action, pid = dran(st)): string | undefined => {
  const vorher = JSON.stringify(st);
  const why = act(st, pid, a);
  expect(scWhyNot(viewFor(st, pid), pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
};

/** Tisch mit `n` Leuten, `h` beginnt */
function tisch(n: number, sc: Partial<ScRules> = {}): State {
  const st = newState('h', 'Mia');
  st.game = 'schocken';
  st.rules = sanitizeRules({ turnSecs: 0, seats: Math.max(n, 4), sc }, st.rules);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  ok(st, { type: 'start' }, augen(1, 2, 5, ...Array.from({ length: n - 1 }, () => [6, 6, 5]).flat()), 'h');
  expect(dran(st)).toBe('h');
  return st;
}
/** Die Person am Zug wirft offen und lässt stehen */
const steht = (st: State, ...d: number[]): void => {
  ok(st, { type: 'scthrow' }, augen(...d));
  ok(st, { type: 'scstand' });
};
/** Vorgabe zwei: Die erste Person wirft zweimal, alle anderen lassen nach dem ersten Wurf stehen. Der letzte lüftet */
function runde(st: State, ...w: number[][]): void {
  ok(st, { type: 'scthrow' }, augen(2, 3, 5));
  ok(st, { type: 'scthrow' }, augen(...w[0]));
  ok(st, { type: 'scstand' });
  for (const d of w.slice(1)) steht(st, ...d);
}
const wert = (d: number[], one = true, R: Partial<ScRules> = {}) =>
  scValue({ d, ...(one ? { one: true as const } : {}) }, { ...R0, ...R });

describe('Was ein Wurf wert ist', () => {
  it('Reihenfolge und Deckel wie in der Tabelle', () => {
    const hoch: [number[], number][] = [
      [[1, 1, 1], SC_CAPS],
      [[4, 1, 2], 7],
      [[1, 6, 1], 6],
      [[1, 1, 5], 5],
      [[4, 1, 1], 4],
      [[1, 3, 1], 3],
      [[6, 6, 6], 3],
      [[2, 2, 2], 3],
      [[1, 2, 1], 2],
      [[5, 4, 6], 2],
      [[3, 2, 1], 2],
      [[6, 6, 5], 1],
      [[6, 6, 4], 1],
      [[2, 2, 1], 1],
    ];
    const v = hoch.map(([d]) => wert(d).v);
    expect(v).toEqual([...v].sort((a, b) => b - a));
    expect(new Set(v).size).toBe(v.length);
    expect(hoch.map(([d]) => wert(d).c)).toEqual(hoch.map(([, c]) => c));
  });

  it('Jule, General und Straße nur aus einem Wurf, Schock immer', () => {
    for (const d of [
      [1, 2, 4],
      [5, 5, 5],
      [2, 3, 4],
    ])
      expect(wert(d, false)).toMatchObject({ k: 'plain', c: 1 });
    expect(wert([1, 1, 1], false)).toMatchObject({ k: 'aus' });
    expect(wert([1, 1, 4], false)).toMatchObject({ k: 'schock', c: 4 });
    expect(wert([1, 1, 2], false)).toMatchObject({ k: 'doof', c: 2 });
  });

  it('Zusatzregeln verschieben nur ihren Wurf', () => {
    expect(wert([1, 2, 4], true, { jule: false })).toMatchObject({ k: 'plain', c: 1 });
    expect(wert([1, 1, 2]).v).toBeLessThan(wert([2, 2, 2]).v);
    expect(wert([1, 1, 2], true, { doof: true }).v).toBeGreaterThan(wert([6, 6, 6]).v);
    expect(wert([1, 1, 2], true, { doof: true }).v).toBeLessThan(wert([1, 1, 3]).v);
    expect(wert([1, 2, 2]).k).toBe('plain');
    expect(wert([1, 2, 2], true, { nine: true })).toMatchObject({ k: 'nine', c: 9 });
    expect(wert([1, 2, 2], true, { nine: true }).v).toBeGreaterThan(wert([1, 2, 4]).v);
    expect(wert([1, 2, 2], true, { nine: true }).v).toBeLessThan(wert([1, 1, 1]).v);
    expect(wert([1, 2, 2], false, { nine: true }).k).toBe('plain');
    expect(wert([1, 1, 1]).v).toBe(wert([1, 1, 1], false).v);
    expect(wert([1, 1, 1], true, { hand: true }).v).toBeGreaterThan(wert([1, 1, 1], false, { hand: true }).v);
  });

  it('gleiche Würfe: weniger Versuche sind mehr, dann der frühere', () => {
    const c = (n: number) => ({ d: [6, 5, 3], n });
    expect(scRank({ a: c(2), b: c(1), c: c(2) }, ['a', 'b', 'c'], R0)).toEqual(['b', 'a', 'c']);
  });
});

describe('Anwürfeln', () => {
  it('der niedrigste Wurf beginnt, Gleiche stechen allein', () => {
    const st = newState('h', 'Mia');
    st.game = 'schocken';
    for (const id of ['a', 'b']) addPlayer(st, id, id);
    ok(st, { type: 'start' }, augen(2, 2, 1, 6, 5, 3, 1, 2, 2, /* Stechen */ 6, 6, 1, 5, 3, 1), 'h');
    const w = st.log.flatMap((e) => (e.k === 'scopen' ? [e] : []));
    expect(w.map((e) => Object.keys(e.w))).toEqual([
      ['h', 'a', 'b'],
      ['h', 'b'],
    ]);
    expect(w.map((e) => e.first)).toEqual([undefined, 'b']);
    expect(dran(st)).toBe('b');
    expect(S(st).order).toEqual(['b', 'h', 'a']);
    expect(S(st)).toMatchObject({ pot: SC_CAPS, half: 1, r: 1, max: 0 });
  });
});

describe('Ein Zug', () => {
  it('die erste Person setzt mit dem Stehenlassen die Vorgabe', () => {
    const st = tisch(3);
    expect(nein(st, { type: 'scstand' })).toBe('sc.noRoll');
    ok(st, { type: 'scthrow' }, augen(6, 4, 2));
    ok(st, { type: 'scthrow' }, augen(6, 5, 3));
    ok(st, { type: 'scstand' });
    expect(S(st)).toMatchObject({ max: 2, cups: { h: { d: [6, 5, 3], n: 2, one: true } }, roll: 0 });
    expect(st.log.at(-1)).toMatchObject({ k: 'scstand', p: 'h', r: 2, max: true });
    expect(dran(st)).toBe('p1');
    steht(st, 5, 5, 4);
    expect(st.log.at(-1)).not.toHaveProperty('max');
  });

  it('der letzte erlaubte Wurf beendet den Zug und bleibt verdeckt', () => {
    const st = tisch(3);
    ok(st, { type: 'scthrow' }, augen(1, 4, 2));
    ok(st, { type: 'schold', i: 0 });
    ok(st, { type: 'scthrow' }, augen(3, 5));
    // Kein Zufall: Die Augen gibt es noch gar nicht
    ok(st, { type: 'scthrow' }, augen());
    expect(S(st)).toMatchObject({ max: 3, cups: { h: { d: [1, 0, 0], n: 3 } } });
    expect(S(st).cups.h.one).toBeUndefined();
    const e = st.log.at(-1)!;
    expect(e).toMatchObject({ k: 'scthrow', r: 3, c: 2, u: true, h: [0] });
    expect(e).not.toHaveProperty('d');
    expect(dran(st)).toBe('p1');
  });

  it('Rausgelegtes geht bis zum nächsten Wurf zurück, dann liegt es fest', () => {
    const st = tisch(2);
    expect(nein(st, { type: 'schold', i: 0 })).toBe('sc.noRoll');
    ok(st, { type: 'scthrow' }, augen(1, 4, 2));
    ok(st, { type: 'schold', i: 1 });
    ok(st, { type: 'schold', i: 1 });
    expect(S(st).held).toEqual([false, false, false]);
    for (const i of [0, 1, 2]) ok(st, { type: 'schold', i });
    expect(nein(st, { type: 'scthrow' })).toBe('sc.allHeld');
    expect(nein(st, { type: 'schold', i: 3 })).toBe('sc.noDie');
    // Namen von Listenmethoden treffen auch etwas, das wahr ist
    for (const i of ['every', 'length', '0', -1, 0.5, null])
      expect(nein(st, { type: 'schold', i } as unknown as Action), String(i)).toBe('sc.noDie');
    ok(st, { type: 'schold', i: 1 });
    ok(st, { type: 'schold', i: 2 });
    ok(st, { type: 'scthrow' }, augen(6, 6));
    expect(S(st)).toMatchObject({ dice: [1, 6, 6], fix: [0] });
    expect(nein(st, { type: 'schold', i: 0 })).toBe('sc.fixed');
    // Auch mit `keep` bleibt liegen, was fest liegt
    ok(st, { type: 'scthrow', keep: [1] }, augen());
    expect(S(st).cups.h.d).toEqual([1, 6, 0]);
  });

  it('krumme Listen von rausgelegten Würfeln lehnt er ab', () => {
    const st = tisch(2);
    ok(st, { type: 'scthrow' }, augen(1, 4, 2));
    for (const keep of [[0, 0], [5], [-1], ['0'], 'x', [0.5]])
      expect(nein(st, { type: 'scthrow', keep } as unknown as Action)).toBe('sc.noDie');
    expect(nein(st, { type: 'scthrow', keep: [0, 1, 2] })).toBe('sc.allHeld');
  });

  it('„Nur Einsen rauslegen“ gilt fürs Tippen und für die KI', () => {
    const st = tisch(2, { ones: true });
    ok(st, { type: 'scthrow' }, augen(1, 4, 2));
    expect(nein(st, { type: 'schold', i: 1 })).toBe('sc.onesOnly');
    expect(nein(st, { type: 'scthrow', keep: [0, 1] })).toBe('sc.onesOnly');
    ok(st, { type: 'scthrow', keep: [0] }, augen(2, 2));
    expect(S(st).fix).toEqual([0]);
  });

  it('zwei Sechsen drehen: eine Eins liegt fest, danach muss man weiterwerfen', () => {
    const st = tisch(2);
    ok(st, { type: 'scthrow' }, augen(6, 6, 4));
    ok(st, { type: 'scturn' });
    expect(S(st)).toMatchObject({ dice: [1, 0, 4], held: [true, false, false], fix: [0], must: true });
    expect(nein(st, { type: 'scstand' })).toBe('sc.must');
    expect(nein(st, { type: 'scturn' })).toBe('sc.must');
    expect(nein(st, { type: 'schold', i: 1 })).toBe('sc.noDie');
    ok(st, { type: 'schold', i: 2 });
    ok(st, { type: 'scthrow' }, augen(1));
    expect(S(st)).toMatchObject({ dice: [1, 1, 4], roll: 2 });
    expect(S(st).must).toBeUndefined();
    ok(st, { type: 'scstand' });
    expect(S(st).cups.h.one).toBeUndefined();
  });

  it('drei Sechsen: ohne Zusatzregel bleibt die dritte liegen, mit ihr werden es zwei Einsen', () => {
    const st = tisch(2);
    ok(st, { type: 'scthrow' }, augen(6, 6, 6));
    ok(st, { type: 'scturn' });
    expect(S(st)).toMatchObject({ dice: [1, 0, 6], fix: [0] });
    const zwei = tisch(2, { three: true });
    ok(zwei, { type: 'scthrow' }, augen(6, 6, 6));
    ok(zwei, { type: 'scturn' });
    expect(S(zwei)).toMatchObject({ dice: [1, 1, 0], fix: [0, 1] });
    expect(zwei.log.at(-1)).toMatchObject({ k: 'scturn', c: 2 });
  });

  it('drehen geht nur mit zwei Sechsen aus demselben Wurf', () => {
    const st = tisch(2);
    ok(st, { type: 'scthrow' }, augen(6, 3, 2));
    expect(nein(st, { type: 'scturn' })).toBe('sc.noSixes');
    ok(st, { type: 'scthrow', keep: [0] }, augen(6, 2));
    expect(nein(st, { type: 'scturn' })).toBe('sc.noSixes');
  });

  it('nicht dran heißt nicht dran', () => {
    const st = tisch(2);
    expect(nein(st, { type: 'scthrow' }, 'p1')).toBe('any.notYourTurn');
  });
});

describe('Lüften', () => {
  it('Deckel kommen aus der Mitte, höchstens der Rest, dann vom höchsten Wurf', () => {
    const st = tisch(3);
    runde(st, [6, 1, 1], [6, 5, 2], [2, 2, 1]);
    expect(S(st)).toMatchObject({ pot: 7, P: { h: 0, p1: 0, p2: 6 }, r: 2, half: 1, max: 0 });
    expect(S(st).lift).toMatchObject({ hi: 'h', lo: 'p2', c: 6, m: 2, r: 1 });
    expect(S(st).lift).not.toHaveProperty('from');
    // Wer Deckel bekam, beginnt
    expect(dran(st)).toBe('p2');
    expect(S(st).order).toEqual(['p2', 'h', 'p1']);
    runde(st, [6, 1, 1], [6, 5, 2], [2, 2, 1]);
    expect(S(st)).toMatchObject({ pot: 1, P: { h: 0, p1: 6, p2: 6 } });
    // Nur noch einer in der Mitte: p1 wirft hoch, h bekommt den Rest
    runde(st, [6, 1, 1], [6, 5, 2], [2, 2, 1]);
    expect(S(st)).toMatchObject({ pot: 0, P: { h: 1, p1: 6, p2: 6 } });
    runde(st, [5, 3, 2], [1, 1, 4], [6, 5, 2].reverse());
    const L = S(st).lift!;
    expect(L.from).toBe(L.hi);
    expect(Object.values(S(st).P).reduce((a, b) => a + b, 0)).toBe(SC_CAPS);
  });

  it('bei leerer Mitte ist raus, wer keine Deckel hat, auch wer den letzten abgibt', () => {
    const st = tisch(3);
    Object.assign(S(st), { pot: 0, P: { h: 1, p1: 5, p2: 7 }, got: { h: 1, p1: 5, p2: 7 } });
    runde(st, [1, 1, 5], [6, 5, 2], [6, 5, 3]);
    // h gibt nur, was da ist
    expect(S(st)).toMatchObject({ P: { h: 0, p1: 6, p2: 7 }, order: ['p1', 'p2'], got: { h: 1, p1: 6, p2: 7 } });
    expect(S(st).lift).toMatchObject({ from: 'h', c: 1 });
  });

  it('Schock aus gibt dem niedrigsten Wurf sofort alle, auch die verteilten', () => {
    const st = tisch(3);
    Object.assign(S(st), { pot: 4, P: { h: 3, p1: 2, p2: 4 } });
    runde(st, [1, 1, 1], [6, 5, 2], [6, 5, 3]);
    expect(S(st).lift).toMatchObject({ hi: 'h', lo: 'p1', c: 11, all: true });
    expect(S(st)).toMatchObject({ pot: 0, P: { h: 0, p1: 13, p2: 0 }, lost: ['p1'] });
    expect(st.phase).toBe('end');
    expect(st.log.at(-1)).toMatchObject({ k: 'schalf', p: 'p1', half: 1, z: ['h', 'p2'] });
  });
});

describe('Hälften, Finale und Plätze', () => {
  /** Die laufende Hälfte endet sofort: die Person am Zug wirft Schock aus, `lo` am niedrigsten */
  const verliert = (st: State, lo: string): void => {
    ok(st, { type: 'scthrow' }, augen(2, 3, 5));
    const first = dran(st);
    ok(st, { type: 'scthrow' }, augen(...(first === lo ? [2, 2, 1] : [1, 1, 1])));
    ok(st, { type: 'scstand' });
    const aus = first === lo ? S(st).order[1] : first;
    while (st.phase === 'play' && S(st).order.some((id) => !S(st).cups[id]) && Object.keys(S(st).cups).length) {
      const id = dran(st);
      steht(st, ...(id === lo ? [2, 2, 1] : id === aus ? [1, 1, 1] : [6, 5, 4 - 1]));
    }
  };
  const bereit = (st: State): void => {
    for (const p of st.players) act(st, p.id, { type: 'ready' });
  };

  it('zwei Verschiedene spielen das Finale, die anderen schauen zu', () => {
    const st = tisch(4);
    verliert(st, 'p1');
    expect(st.phase).toBe('end');
    bereit(st);
    expect(S(st)).toMatchObject({ half: 2, pot: SC_CAPS, r: 1 });
    // Die nächste Hälfte beginnt, wer die letzte verlor
    expect(dran(st)).toBe('p1');
    verliert(st, 'p2');
    bereit(st);
    expect(S(st)).toMatchObject({ half: 3, order: ['p2', 'p1'] });
    expect(st.log.at(-1)).toMatchObject({ k: 'scnew', p: 'p2', half: 3, ids: ['p2', 'p1'] });
    verliert(st, 'p1');
    expect(st.phase).toBe('over');
    const platz = Object.fromEntries(st.players.map((p) => [p.id, p.place]));
    expect(platz.p1).toBe(4);
    expect(platz.p2).toBe(3);
    expect(st.log.find((e) => e.k === 'scend')).toMatchObject({ p: 'p1' });
    expect(st.reigns?.schocken?.lose).toBe('p1');
    expect(st.rematch?.can).toEqual(['p1']);
  });

  it('wer beide Hälften verliert, hat sofort verloren', () => {
    const st = tisch(3);
    verliert(st, 'p1');
    bereit(st);
    verliert(st, 'p1');
    expect(st.phase).toBe('over');
    expect(st.players.find((p) => p.id === 'p1')?.place).toBe(3);
  });

  it('nur eine Hälfte: danach ist Schluss', () => {
    const st = tisch(2, { halves: 1 });
    verliert(st, 'p1');
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('h');
  });

  it('Auto heißt ab 7 Leuten eine Hälfte, um Coins immer zwei', () => {
    const t = (n: number, halves: number, stake?: number) =>
      scHalves({ players: Array(n).fill(null), rules: { sc: { ...R0, halves }, stake } } as never);
    expect([t(6, 0), t(7, 0), t(8, 2), t(2, 1), t(6, 1, 100)]).toEqual([2, 1, 2, 1, 2]);
    expect(sanitizeRules({ open: true, stake: 100, sc: { halves: 1 } }).sc.halves).toBe(
      sanitizeRules({ open: true, stake: 100 }).stake ? 0 : 1,
    );
  });

  it('Plätze nach kassierten Deckeln, höchsten Würfen und bestem Wurf, erst dann geteilt', () => {
    const ende = (got: number[], top: number[], best: number[]) => {
      const st = tisch(4, { halves: 1 });
      const ids = ['h', 'p1', 'p2', 'p3'];
      const je = (x: number[]) => Object.fromEntries(ids.map((id, i) => [id, x[i]]));
      Object.assign(S(st), { got: je(got), top: je(top), best: je(best), pot: 0, P: { h: 0, p1: 0, p2: 0, p3: 13 } });
      S(st).P.p2 = 1;
      S(st).P.p3 = 12;
      Object.assign(S(st), { order: ['p2', 'p3'] });
      st.turn = 2;
      ok(st, { type: 'scthrow' }, augen(6, 5, 3));
      ok(st, { type: 'scstand' });
      ok(st, { type: 'scthrow' }, augen(5, 3, 2));
      expect(st.phase).toBe('over');
      return { platz: st.players.map((p) => p.place), sieger: st.winner, krone: st.reigns?.schocken?.win ?? null };
    };
    expect(ende([3, 2, 5, 12], [0, 0, 0, 0], [9, 9, 9, 9])).toMatchObject({ platz: [2, 1, 3, 4], sieger: 'p1' });
    expect(ende([2, 2, 5, 12], [1, 3, 0, 0], [9, 9, 9, 9])).toMatchObject({ platz: [2, 1, 3, 4] });
    expect(ende([2, 2, 5, 12], [1, 1, 0, 0], [700, 600, 9, 9])).toMatchObject({ platz: [1, 2, 3, 4] });
    expect(ende([2, 2, 5, 12], [1, 1, 0, 0], [700, 700, 9, 9])).toEqual({
      platz: [1, 1, 3, 4],
      sieger: null,
      krone: null,
    });
  });

  it('Abbruch: verlorene Hälfte zuerst, dann kassierte Deckel, wer abbricht, ist Letzter', () => {
    const st = tisch(4);
    Object.assign(S(st), { lost: ['p1'], got: { h: 0, p1: 13, p2: 20, p3: 4 } });
    expect(abortRanking(st, 'h').map(([id, place]) => [id, place])).toEqual([
      ['p3', 1],
      ['p2', 2],
      ['p1', 3],
      ['h', 4],
    ]);
  });
});

describe('Der verdeckte Wurf verrät nichts', () => {
  it('vor dem Lüften stehen seine Augen in keiner Ansicht und in keinem Stand', () => {
    const st = tisch(3);
    ok(st, { type: 'scthrow' }, augen(1, 4, 2));
    ok(st, { type: 'schold', i: 0 });
    ok(st, { type: 'scstand' });
    // Vorgabe eins: p1 wirft einmal, der Wurf liegt sofort verdeckt. Das Lüften würfelt erst danach
    ok(st, { type: 'scthrow' }, augen());
    for (const x of [st, ...st.players.map((p) => viewFor(st, p.id))]) {
      expect(x.sc!.cups.p1).toEqual({ d: [0, 0, 0], n: 1, one: true });
      expect(x.sc!.dice).toEqual([0, 0, 0]);
      expect(JSON.stringify(x.log.filter((e) => e.k === 'scthrow' && e.p === 'p1'))).not.toContain('"d"');
    }
    ok(st, { type: 'scthrow' }, augen(5, 5, 4, 6, 3, 3));
    expect(S(st).lift!.w).toMatchObject({ p1: { d: [5, 5, 4] }, p2: { d: [6, 3, 3] } });
  });
});

describe('Zufallspartien', () => {
  it('300 Partien mit allen Schaltern enden, Deckel gehen nie verloren', () => {
    for (let g = 0; g < 300; g++) {
      const rng = rngF(g * 13 + 5);
      const an = (): boolean => rng() < 0.5;
      const n = 2 + (g % 7);
      const st = newState('h', 'Mia');
      st.game = 'schocken';
      const sc = { halves: g % 3, jule: an(), doof: an(), ones: an(), nine: an(), three: an(), hand: an() };
      st.rules = sanitizeRules({ turnSecs: 0, seats: Math.max(4, n), sc }, st.rules);
      for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
      ok(st, { type: 'start' }, rng, 'h');
      let schritte = 0;
      while (st.phase !== 'over') {
        expect(schritte++, `Partie ${g} hängt`).toBeLessThan(20_000);
        if (st.phase === 'end') {
          for (const p of st.players) act(st, p.id, { type: 'ready' }, rng);
          continue;
        }
        const T = S(st);
        const summe = T.pot + Object.values(T.P).reduce((a, b) => a + b, 0);
        expect(summe).toBe(SC_CAPS);
        const id = dran(st);
        const wahl: Action[] = [
          { type: 'scthrow' },
          { type: 'scstand' },
          { type: 'scturn' },
          { type: 'schold', i: Math.floor(rng() * 3) },
          { type: 'scthrow', keep: [Math.floor(rng() * 3)] },
        ];
        const a = wahl[Math.floor(rng() * wahl.length)];
        const why = scWhyNot(st, id, a);
        expect(act(st, id, a, rng)).toEqual(why);
        if (why && rng() < 0.2) fallbackMove(st, id, rng);
      }
      const plaetze = st.players.map((p) => p.place ?? 0).sort((a, b) => a - b);
      expect(plaetze[0]).toBe(1);
      expect(plaetze.at(-1)).toBe(n);
      expect(plaetze.at(-2)).toBeLessThan(n);
    }
  });
});
