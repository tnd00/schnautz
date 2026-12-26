/*
 * Schnautz, Sonderfälle der Regeln: Klopfen und Schieben mit Geber und Ausgeschiedenen, doppelt verlieren, 31 und Feuer
 * beim Geben, wer gibt und wer anfängt, kurzer Stapel. Die Erwartung kommt aus dem Regeltext (rules-doc.ts).
 */
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act, fallbackMove } from '../../src/game/actions';
import { quitPlayer } from '../../src/game/flow';
import { finishRound, handValue, szWhyNot } from '../../src/game/schnautz';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, Card, Player, Rules, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, rngF, schnautzResult } from './helpers';

/** Zweimal 9, dann 17 und 21 */
const LOW: readonly Card[] = ['C7', 'S8', 'H9'];
const LOW2: readonly Card[] = ['D9', 'H8', 'C8'];
const MID: readonly Card[] = ['D8', 'D9', 'S7'];
const HIGH: readonly Card[] = ['HA', 'HK', 'S9'];

const P = (st: State, id: string): Player => st.players[pIdx(st, id)];
const cur = (st: State): string => st.players[st.turn].id;
const livesOf = (st: State, ids: string[]): number[] => ids.map((id) => P(st, id).lives);

/** Wer noch mitspielt, reihum ab der Person am Zug */
function order(st: State): string[] {
  const n = st.players.length;
  const seats = st.players.map((_, i) => st.players[(st.turn + i) % n]);
  return seats.filter((p) => !p.out).map((p) => p.id);
}

/** Hände für alle, die noch mitspielen, ohne Angabe 21 */
const hands = (st: State, own: Record<string, readonly Card[]> = {}): Record<string, Card[]> =>
  Object.fromEntries(st.players.filter((p) => !p.out).map((p) => [p.id, [...(own[p.id] ?? HIGH)]]));

/** Tisch mit `n` Menschen ohne Uhr, gestartet. Die Saat wandert, bis niemand schon beim Geben 31 oder Feuer hat */
function table(n: number, rules: Partial<Rules> = {}): State {
  for (let seed = 1; seed < 99; seed++) {
    const st = newState('h', 'Host');
    const all: Partial<Rules> = { seats: n, turnSecs: 0, dealerChoice: false, ...rules };
    expect(act(st, 'h', { type: 'rules', rules: all })).toBeNull();
    for (let i = 1; i < n; i++) expect(addPlayer(st, `p${i}`, `P${i}`)).toBeNull();
    expect(act(st, 'h', { type: 'start' }, rngF(seed))).toBeNull();
    if (st.phase !== 'end') return st;
  }
  throw new Error('Keine Saat ohne 31 beim Geben');
}

/** Alle melden sich bereit, bis die nächste Runde beginnt, wieder ohne 31 beim Geben */
function ready(st: State): State {
  for (let seed = 1; seed < 99; seed++) {
    const t = structuredClone(st);
    for (const p of t.players)
      if (t.round === st.round && t.games === st.games) act(t, p.id, { type: 'ready' }, rngF(seed));
    if (t.phase === 'play') return t;
  }
  throw new Error('Keine Saat ohne 31 beim Geben');
}

const pass = (st: State, id: string): void => expect(act(st, id, { type: 'pass' }, rngF(7))).toBeNull();

/** Runde mit diesen Händen zu Ende spielen: Wer dran ist, klopft, sobald es geht, alle anderen schieben */
function knockRound(st: State, own: Record<string, readonly Card[]>): void {
  st.hands = hands(st, own);
  const ids = order(st);
  if (!st.rules.knockFirst) ids.forEach((id) => pass(st, id));
  expect(act(st, ids[0], { type: 'knock' })).toBeNull();
  ids.slice(1).forEach((id) => pass(st, id));
  expect(['end', 'over']).toContain(st.phase);
}

describe('Schnautz: Klopfen und Schieben', () => {
  it('die Wahl des Gebers ist kein Zug, klopfen darf auch er erst, wenn jeder einmal dran war', () => {
    const st = table(3, { dealerChoice: true });
    const dealer = st.players[st.dealer].id;
    st.hands = hands(st);
    st.spare = [...MID];
    expect(act(st, dealer, { type: 'keep' })).toBeNull();
    const [a, b, last] = order(st);
    expect(last).toBe(dealer);
    pass(st, a);
    pass(st, b);
    expect(codeOf(act(st, dealer, { type: 'knock' }))).toBe('sz.knockEarly');
    pass(st, dealer);
    expect(act(st, a, { type: 'knock' })).toBeNull();
  });

  it('„jeder einmal dran“ beginnt in jeder Runde neu und zählt nur, wer noch mitspielt', () => {
    const first = table(3);
    const gone = order(first)[1];
    P(first, gone).lives = 0;
    knockRound(first, { [gone]: LOW });
    expect(P(first, gone).out).toBe(true);
    const st = ready(first);
    st.hands = hands(st);
    const [a, b] = order(st);
    expect(codeOf(act(st, a, { type: 'knock' }))).toBe('sz.knockEarly');
    pass(st, a);
    pass(st, b);
    // Zwei Leute, zwei Züge: Jetzt geht es, am Knopf wie beim Gastgeber
    expect(szWhyNot(st, a, 'knock')).toBeNull();
    expect(act(st, a, { type: 'knock' })).toBeNull();
  });

  it('neue Mitte, sobald alle nacheinander schieben, die noch mitspielen, ein Tausch beginnt von vorn', () => {
    const first = table(4, { knockFirst: true });
    const gone = order(first)[1];
    P(first, gone).lives = 0;
    knockRound(first, { [gone]: LOW });
    const st = ready(first);
    st.hands = hands(st);
    st.middle = ['C7', 'D7', 'S7'];
    const renews = (): number => st.log.filter((e) => e.k === 'renew').length;
    const [a, b, c] = order(st);
    const before = renews();
    pass(st, a);
    pass(st, b);
    expect(act(st, c, { type: 'swap', h: 0, m: 0 })).toBeNull();
    pass(st, a);
    pass(st, b);
    expect(renews()).toBe(before);
    pass(st, c);
    expect(renews()).toBe(before + 1);
    expect(st.middle).toHaveLength(3);
  });

  it('zu acht reicht der Stapel einmal, dann kommt erst sein Rest und die Ablage wird neu gemischt', () => {
    const st = table(8);
    const rng = rngF(3);
    const allPass = (): void => order(st).forEach((id) => expect(act(st, id, { type: 'pass' }, rng)).toBeNull());
    // 32 Karten, 24 auf den Händen, drei in der Mitte: fünf im Stapel, nach der ersten neuen Mitte zwei
    expect(st.deck).toHaveLength(5);
    for (let i = 0; i < 6; i++) {
      const rest = st.deck.slice(0, 3);
      allPass();
      expect(st.middle).toHaveLength(3);
      expect(st.middle.slice(0, rest.length)).toEqual(rest);
      const all = [...st.deck, ...st.discard, ...st.middle, ...Object.values(st.hands).flat()];
      expect(all).toHaveLength(32);
      expect(new Set(all).size).toBe(32);
    }
  });

  it('geht der Klopfer, gilt sein Klopfen weiter: alle anderen einen Zug, sein Platz zahlt doppelt', () => {
    const st = table(3, { knockFirst: true, knockDouble: true });
    st.hands = hands(st);
    // Der Gastgeber kann nicht zur KI werden, also klopft jemand anderes
    if (cur(st) === 'h') pass(st, 'h');
    const [k, x, y] = order(st);
    st.hands[k] = [...LOW];
    expect(act(st, k, { type: 'knock' })).toBeNull();
    quitPlayer(st, k);
    expect(P(st, k).bot).toBe(true);
    pass(st, x);
    expect(st.phase).toBe('play');
    pass(st, y);
    expect(st.phase).toBe('end');
    expect(schnautzResult(st)).toMatchObject({ reason: 'knock', knocker: k, changes: { [k]: { n: 2, to: 'life' } } });
  });
});

describe('Schnautz: Wer verliert', () => {
  it('Klopfer verliert doppelt: bei Gleichstand unten nur er, liegt er oben, kostet es ihn nichts', () => {
    const st = table(3, { knockFirst: true, knockDouble: true });
    const [a, b, c] = order(st);
    knockRound(st, { [a]: LOW, [b]: LOW2 });
    expect(schnautzResult(st).changes).toEqual({ [a]: { n: 2, to: 'life' }, [b]: { n: 1, to: 'life' } });
    expect(livesOf(st, [a, b, c])).toEqual([1, 2, 3]);
    const next = ready(st);
    const [k, x] = order(next);
    knockRound(next, { [x]: LOW });
    expect(schnautzResult(next)).toMatchObject({ knocker: k, losers: [x] });
    expect(schnautzResult(next).changes).toEqual({ [x]: { n: 1, to: 'life' } });
  });

  it('31 nach dem Klopfen beendet die Runde sofort, der Klopfer mit dem wenigsten zahlt trotzdem doppelt', () => {
    const st = table(3, { knockFirst: true, knockDouble: true });
    const [a, b, c] = order(st);
    st.hands = { [a]: [...LOW], [b]: ['HA', 'HK', 'S7'], [c]: [...MID] };
    st.middle = ['H10', 'C8', 'D7'];
    expect(act(st, a, { type: 'knock' })).toBeNull();
    expect(act(st, b, { type: 'swap', h: 2, m: 0 })).toBeNull();
    expect(schnautzResult(st)).toMatchObject({ reason: 'schnautz', by: b, knocker: a, losers: [a] });
    // c kam nicht mehr dran und verliert auch nichts
    expect(codeOf(act(st, c, { type: 'pass' }))).toBe('any.roundOver');
    expect(livesOf(st, [a, b, c])).toEqual([1, 3, 3]);
  });

  it('Feuer geht vor 31 und zählt auch im blind genommenen zweiten Blatt', () => {
    const st = table(3, { dealerChoice: true });
    const dealer = st.players[st.dealer].id;
    const [x, y] = st.players.map((p) => p.id).filter((id) => id !== dealer);
    st.hands = hands(st, { [dealer]: LOW, [x]: ['HA', 'HK', 'H10'], [y]: MID });
    st.spare = ['CA', 'SA', 'DA'];
    expect(act(st, dealer, { type: 'take' })).toBeNull();
    // Bei Feuer verlieren alle anderen ein Leben, auch wer selbst 31 hat
    expect(schnautzResult(st)).toMatchObject({ reason: 'feuer', by: dealer, losers: [x, y] });
    expect(livesOf(st, [dealer, x, y])).toEqual([3, 2, 2]);
    expect(st.middle).toEqual(LOW);
  });

  it('haben zwei beim Geben 31, verliert keiner von beiden, nur wer am wenigsten hat', () => {
    const st = table(3, { dealerChoice: true });
    const dealer = st.players[st.dealer].id;
    const [x, y] = st.players.map((p) => p.id).filter((id) => id !== dealer);
    st.hands = hands(st, { [dealer]: LOW, [x]: ['HA', 'HK', 'H10'], [y]: ['SA', 'SD', 'S10'] });
    st.spare = [...MID];
    expect(act(st, dealer, { type: 'keep' })).toBeNull();
    expect(schnautzResult(st)).toMatchObject({ reason: 'schnautz', losers: [dealer] });
    expect(livesOf(st, [dealer, x, y])).toEqual([2, 3, 3]);
  });

  it('schwimmen die letzten beiden und haben gleich viel, geht niemand unter', () => {
    const first = table(2, { knockFirst: true });
    first.players.forEach((p) => (p.lives = 0));
    const [a, b] = order(first);
    knockRound(first, { [a]: LOW, [b]: LOW2 });
    expect(first.phase).toBe('end');
    expect(schnautzResult(first).losers).toEqual([]);
    const st = ready(first);
    const [k, x] = order(st);
    knockRound(st, { [x]: LOW });
    expect(st).toMatchObject({ phase: 'over', winner: k });
    expect(P(st, x).out).toBe(true);
  });
});

describe('Schnautz: Runden und Partien', () => {
  it('bei mehreren Verlierern fängt einer von ihnen an, es gibt der Platz davor, wer raus ist, gibt nicht', () => {
    const first = table(4, { knockFirst: true });
    const [a, b, c, d] = order(first);
    knockRound(first, { [c]: LOW, [d]: LOW2 });
    const second = ready(first);
    expect([c, d]).toContain(cur(second));
    // b geht unter und sitzt direkt vor c. Dann beginnt der Platz nach b und a gibt
    P(second, b).lives = 0;
    knockRound(second, { [b]: LOW });
    expect(P(second, b).out).toBe(true);
    const third = ready(second);
    expect(cur(third)).toBe(c);
    expect(third.players[third.dealer].id).toBe(a);
    expect(Object.keys(third.hands).sort()).toEqual([a, c, d].sort());
  });

  it('der letzte Verlierer fängt auch an, wenn die nächste Partie über die Lobby beginnt', () => {
    // Beide Plätze einmal, dieselbe Saat für den Geber: Zufall allein träfe nur einen davon
    for (const loser of ['h', 'p1']) {
      const st = table(2, { knockFirst: true });
      P(st, loser).lives = 0;
      knockRound(st, { [loser]: LOW });
      expect(st.phase).toBe('over');
      expect(act(st, 'h', { type: 'tolobby' })).toBeNull();
      expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
      expect(st.log.filter((e) => e.k === 'round').at(-1)).toMatchObject({ r: 1, start: loser });
      expect(P(st, loser).out).toBe(false);
    }
  });

  it('nach der Runde wartet niemand auf Ausgeschiedene, nach der Partie sind alle gefragt', () => {
    const first = table(3, { knockFirst: true });
    const [a, b, c] = order(first);
    P(first, b).lives = P(first, c).lives = 0;
    knockRound(first, { [b]: LOW });
    const t = structuredClone(first);
    expect(act(t, a, { type: 'ready' }, rngF(1))).toBeNull();
    expect(t.round).toBe(1);
    expect(act(t, c, { type: 'ready' }, rngF(1))).toBeNull();
    expect(t.round).toBe(2);
    const st = ready(first);
    knockRound(st, { [c]: LOW });
    expect(st).toMatchObject({ phase: 'over', winner: a, games: 1 });
    for (const id of [a, c]) expect(act(st, id, { type: 'ready' }, rngF(1))).toBeNull();
    expect(st.games).toBe(1);
    expect(act(st, b, { type: 'ready' }, rngF(1))).toBeNull();
    expect(st.games).toBe(2);
  });

  it('Leben gehen von 1 bis 6 und gelten für alle am Tisch', () => {
    const st = newState('h', 'Host');
    expect(addPlayer(st, 'p1', 'P1')).toBeNull();
    for (const [want, got] of [
      [5, 5],
      [6, 6],
      [7, 6],
      [1, 1],
      [0, 1],
    ]) {
      expect(act(st, 'h', { type: 'rules', rules: { lives: want } })).toBeNull();
      expect(st.rules.lives).toBe(got);
      expect(livesOf(st, ['h', 'p1'])).toEqual([got, got]);
    }
  });
});

describe('Schnautz: Ende mitten in der Runde', () => {
  it('31 oder Feuer durch einen Tausch beendet die Runde sofort, mit einer Karte und mit allen drei', () => {
    const one = { type: 'swap', h: 2, m: 0 } as const;
    const all = { type: 'swapAll' } as const;
    const cases: { a: Action; own: Card[]; middle: Card[]; reason: 'schnautz' | 'feuer' }[] = [
      { a: one, own: ['HA', 'HK', 'S9'], middle: ['H10', 'CB', 'D7'], reason: 'schnautz' },
      { a: one, own: ['CA', 'SA', 'S9'], middle: ['DA', 'CB', 'D7'], reason: 'feuer' },
      { a: all, own: ['S9', 'CB', 'D7'], middle: ['HA', 'HK', 'H10'], reason: 'schnautz' },
      { a: all, own: ['S9', 'CB', 'D7'], middle: ['CA', 'SA', 'DA'], reason: 'feuer' },
    ];
    for (const { a, own, middle, reason } of cases) {
      const st = table(3, { feuer: true });
      const [x, y, z] = order(st);
      st.hands = { [x]: own, [y]: [...LOW], [z]: [...MID] };
      st.middle = middle;
      expect(act(st, x, a)).toBeNull();
      const at = `${a.type} ${reason}`;
      expect(st.phase, at).toBe('end');
      // Bei 31 zahlt nur, wer am wenigsten hat, bei Feuer alle anderen
      expect(schnautzResult(st), at).toMatchObject({ reason, by: x });
      expect([...schnautzResult(st).losers].sort(), at).toEqual(reason === 'feuer' ? [y, z].sort() : [y]);
      expect(livesOf(st, [x, y, z]), at).toEqual([3, 2, reason === 'feuer' ? 2 : 3]);
      expect(codeOf(act(st, y, { type: 'pass' })), at).toBe('any.roundOver');
    }
  });

  it('zwei Leben für den Klopfer: aus 3 wird 1, mit 2 schwimmt er, mit einem oder keinem ist er raus', () => {
    for (const [lives, left, to] of [
      [3, 1, 'life'],
      [2, 0, 'swim'],
      [1, 0, 'out'],
      [0, 0, 'out'],
    ] as const) {
      const st = table(4, { knockFirst: true, knockDouble: true });
      const [a] = order(st);
      P(st, a).lives = lives;
      knockRound(st, { [a]: LOW });
      expect(schnautzResult(st).changes, `${lives} Leben`).toEqual({ [a]: { n: 2, to } });
      expect([P(st, a).lives, !!P(st, a).out], `${lives} Leben`).toEqual([left, to === 'out']);
    }
    // Ohne die Hausregel kostet es auch den Klopfer nur eins
    const st = table(4, { knockFirst: true, knockDouble: false });
    const [a] = order(st);
    knockRound(st, { [a]: LOW });
    expect(schnautzResult(st).changes).toEqual({ [a]: { n: 1, to: 'life' } });
  });

  it('nach dem Klopfen ist jede übrige Person genau einmal dran, wer raus ist, zählt nicht', () => {
    const st = table(4, { knockFirst: true });
    const [a, b, c, d] = order(st);
    Object.assign(P(st, b), { out: true, lives: 0 });
    st.hands = hands(st, { [a]: MID });
    expect(act(st, a, { type: 'knock' })).toBeNull();
    expect(cur(st)).toBe(c);
    pass(st, c);
    expect([st.phase, cur(st)]).toEqual(['play', d]);
    pass(st, d);
    expect(schnautzResult(st)).toMatchObject({ reason: 'knock', by: a, losers: [a] });
  });

  it('geht der Geber vor seiner Wahl, wählt die KI für ihn und die Runde geht nach ihm los', () => {
    const st = table(3, { dealerChoice: true });
    // Der Gastgeber wird nie zur KI, also gibt ein Gast
    st.dealer = st.turn = 1;
    const dealer = 'p1';
    expect([st.phase, cur(st)]).toEqual(['choose', dealer]);
    st.hands = hands(st, { [dealer]: LOW });
    st.spare = [...MID];
    quitPlayer(st, dealer);
    expect([st.phase, cur(st)]).toEqual(['choose', dealer]);
    const a = botDecide(viewFor(st, dealer, true), rngF(3));
    expect(act(st, dealer, a!)).toBeNull();
    expect(st.phase).toBe('play');
    expect(cur(st)).toBe(st.players[(st.dealer + 1) % 3].id);
  });
});

/** Beendet die Runde mit genau diesen Händen, ohne Klopfer */
function lose(st: State, own: Record<string, readonly Card[]>): void {
  st.hands = hands(st, own);
  finishRound(st, 'knock', null);
}

describe('Schnautz: Nur einer schwimmt', () => {
  const solo = { oneSwim: true, lives: 1 };

  it('wer als Erstes kein Leben mehr hat, schwimmt, danach ist mit dem letzten Leben sofort raus', () => {
    const st = table(4, solo);
    lose(st, { p1: LOW });
    expect(P(st, 'p1')).toMatchObject({ lives: 0, out: false });
    const next = ready(st);
    lose(next, { p2: LOW });
    expect(P(next, 'p2')).toMatchObject({ lives: 0, out: true, outRound: 2 });
    expect(schnautzResult(next).changes.p2).toEqual({ n: 1, to: 'out' });
    // Bestenliste: nur das Leben, untergegangen ist hier niemand
    expect(P(next, 'p2').stats?.schnautz?.coasters).toBe(1);
    // Wer schwimmt, geht weiter erst mit der nächsten verlorenen Runde unter
    const last = ready(next);
    lose(last, { p1: LOW });
    expect(P(last, 'p1')).toMatchObject({ out: true, outRound: 3 });
    expect(P(last, 'p1').stats?.schnautz?.coasters).toBe(2);
  });

  it('verlieren mehrere in derselben Runde ihr erstes letztes Leben, schwimmen alle', () => {
    const st = table(4, solo);
    lose(st, { p1: LOW, p2: LOW });
    expect(['p1', 'p2'].map((id) => schnautzResult(st).changes[id].to)).toEqual(['swim', 'swim']);
    const next = ready(st);
    lose(next, { p3: LOW });
    expect(P(next, 'p3').out).toBe(true);
  });

  it('ist die schwimmende Person schon untergegangen, schwimmt trotzdem niemand mehr', () => {
    const st = table(4, solo);
    lose(st, { p1: LOW });
    const gone = ready(st);
    lose(gone, { p1: LOW });
    expect(P(gone, 'p1').out).toBe(true);
    const next = ready(gone);
    lose(next, { p2: LOW });
    expect(P(next, 'p2').out).toBe(true);
  });

  it('ein doppelt zahlender Klopfer verliert mit zwei Leben beide und ist raus, sobald schon jemand schwamm', () => {
    const st = table(3, { oneSwim: true, lives: 2, knockDouble: true, knockFirst: true });
    P(st, 'p1').lives = 0;
    st.knocker = 'p2';
    lose(st, { p2: LOW });
    expect(P(st, 'p2')).toMatchObject({ lives: 0, out: true });
    expect(P(st, 'p2').stats?.schnautz?.coasters).toBe(2);
    // Mit einem Leben kostet ihn das Doppelte auch nur dieses eine
    const one = table(3, { oneSwim: true, lives: 1, knockDouble: true, knockFirst: true });
    P(one, 'p1').lives = 0;
    one.knocker = 'p2';
    lose(one, { p2: LOW });
    expect(P(one, 'p2').stats?.schnautz?.coasters).toBe(1);
  });

  it('wer nie mitgespielt hat und auf seinem Platz nur zuschaut, zählt nicht als geschwommen', () => {
    const st = table(4, solo);
    Object.assign(P(st, 'p3'), { out: true, lives: 0 });
    delete P(st, 'p3').outRound;
    lose(st, { p1: LOW });
    expect(P(st, 'p1')).toMatchObject({ lives: 0, out: false });
  });

  it('ohne die Regel schwimmen beide', () => {
    const st = table(4, { lives: 1 });
    lose(st, { p1: LOW });
    const next = ready(st);
    lose(next, { p2: LOW });
    expect(P(next, 'p2')).toMatchObject({ lives: 0, out: false });
  });
});

describe('Schnautz: Unter 21 zahlt mit', () => {
  const TWENTY: readonly Card[] = ['SK', 'S10', 'C7'];
  /** 21 und 26 */
  const TOP: readonly Card[] = ['DA', 'DK', 'C8'];
  const TOP26: readonly Card[] = ['CA', 'C7', 'C8'];

  const losersOf = (st: State): string[] => [...schnautzResult(st).losers].sort();

  it('alle bis 20 zahlen, dazu der kleinste Wert darüber', () => {
    const st = table(4, { low21: true });
    lose(st, { h: TOP26, p1: LOW, p2: TWENTY, p3: TOP });
    expect(handValue(TWENTY.slice()).v).toBe(20);
    expect(losersOf(st)).toEqual(['p1', 'p2', 'p3']);
    expect(livesOf(st, ['h', 'p1', 'p2', 'p3'])).toEqual([3, 2, 2, 2]);
    const off = table(4);
    lose(off, { h: TOP26, p1: LOW, p2: TWENTY, p3: TOP });
    expect(losersOf(off)).toEqual(['p1']);
  });

  it('der höchste Wert am Tisch zahlt nie, auch nicht unter 21 oder als einziger darüber', () => {
    const low = table(3, { low21: true });
    lose(low, { h: MID, p1: LOW, p2: LOW2 });
    expect(losersOf(low)).toEqual(['p1', 'p2']);
    const one = table(3, { low21: true });
    lose(one, { h: TOP, p1: LOW, p2: TWENTY });
    expect(losersOf(one)).toEqual(['p1', 'p2']);
    const two = table(3, { low21: true });
    lose(two, { h: MID, p1: MID, p2: LOW });
    expect(losersOf(two)).toEqual(['p2']);
  });

  it('haben alle gleich viel, verliert niemand, bei Feuer gilt nur Feuer', () => {
    const tie = table(3, { low21: true });
    lose(tie, { h: LOW, p1: LOW, p2: LOW2 });
    expect(losersOf(tie)).toEqual([]);
    const fire = table(3, { low21: true, feuer: true });
    fire.hands = hands(fire, { h: ['CA', 'DA', 'HA'], p1: LOW, p2: TOP26 });
    finishRound(fire, 'feuer', 'h');
    expect(losersOf(fire)).toEqual(['p1', 'p2']);
  });

  it('es bleibt immer jemand übrig, auch wenn alle ihr letztes Leben haben', () => {
    const st = table(3, { low21: true, lives: 1 });
    st.players.forEach((p) => (p.lives = 0));
    lose(st, { h: MID, p1: LOW, p2: LOW2 });
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('h');
  });
});

describe('Schnautz: Ohne Schieben', () => {
  it('Schieben wird mit Grund abgelehnt, tauschen und klopfen gehen', () => {
    const st = table(3, { noPass: true, knockFirst: true });
    const id = cur(st);
    const before = JSON.stringify(st);
    expect(codeOf(act(st, id, { type: 'pass' }))).toBe('sz.noPass');
    expect(JSON.stringify(st)).toBe(before);
    expect(codeOf(szWhyNot(st, id, 'pass'))).toBe('sz.noPass');
    // Wer nicht dran ist, hört das zuerst
    expect(codeOf(szWhyNot(st, order(st)[1], 'pass'))).toBe('any.notYourTurn');
    expect(szWhyNot(st, id, 'swap')).toBeNull();
    expect(act(st, id, { type: 'knock' })).toBeNull();
    expect(szWhyNot(table(3), id, 'pass')).toBeNull();
  });

  it('der Ersatzzug nimmt den besten Tausch, sonst klopft er', () => {
    const st = table(3, { noPass: true, knockFirst: true });
    const id = cur(st);
    st.hands = hands(st, { [id]: ['H8', 'H9', 'C7'] });
    st.middle = ['H10', 'S7', 'D7'];
    fallbackMove(st, id);
    expect([...st.hands[id]].sort()).toEqual(['H10', 'H8', 'H9']);
    const now = cur(st);
    expect(now).not.toBe(id);
    st.hands[now] = ['SA', 'SK', 'S8'];
    st.middle = ['C7', 'D7', 'D8'];
    fallbackMove(st, now);
    expect(st.knocker).toBe(now);
  });

  it('darf noch niemand klopfen oder ist schon geklopft, tauscht er mit dem kleinsten Verlust', () => {
    const early = table(3, { noPass: true });
    const id = cur(early);
    early.hands = hands(early, { [id]: ['SA', 'SK', 'C8'] });
    early.middle = ['C7', 'D7', 'D8'];
    fallbackMove(early, id);
    expect(early.knocker).toBeNull();
    expect(cur(early)).not.toBe(id);
    expect(handValue(early.hands[id]).v).toBe(21);

    const late = table(3, { noPass: true, knockFirst: true });
    expect(act(late, cur(late), { type: 'knock' })).toBeNull();
    for (let i = 0; i < 2; i++) fallbackMove(late, cur(late));
    expect(late.phase).toBe('end');
  });

  it('ist jemand offline, spielt der Gastgeber für ihn und die Runde geht weiter', () => {
    const st = table(3, { noPass: true });
    const id = order(st).find((x) => x !== 'h') as string;
    st.turn = pIdx(st, id);
    P(st, id).online = false;
    expect(act(st, 'h', { type: 'skip' })).toBeNull();
    expect(cur(st)).not.toBe(id);
  });

  it('KIs und Ersatzzüge bringen jede Runde zu Ende, ohne je zu schieben', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = rngF(seed);
      const st = table(2 + (seed % 5), { noPass: true, knockFirst: seed % 2 === 0, low21: seed % 3 === 0 });
      let n = 0;
      while (st.phase === 'play') {
        const id = cur(st);
        if (seed % 4 === 0) fallbackMove(st, id, rng);
        else {
          const a = botDecide(viewFor(st, id), rng) as Action;
          expect(a.type).not.toBe('pass');
          expect(act(st, id, a, rng)).toBeNull();
        }
        expect(++n, `Saat ${seed} dreht sich im Kreis`).toBeLessThan(st.players.length * 14);
      }
    }
  });
});
