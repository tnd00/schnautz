/*
 * Spicker (Kennung cabo): Sonderfälle aus dem Abgleich mit den Regeltexten. Könige, offene Karten, leerer Stapel, die
 * letzte Runde nach dem Ruf, zwei Decks, der Rückfall auf 50 über Runden hinweg, Gehen mitten im Zug und die Uhr beim
 * Ansehen. Am Ende die Zusatzregeln (2.33): vier Runden, fremde Karten tauschen, fünf Karten nach falschem Ruf.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { cbAct, cbWhyNot } from '../../src/game/cabo';
import { CB_ROUNDS } from '../../src/game/constants';
import { quitPlayer } from '../../src/game/flow';
import { reclaimSeat, takeSeat } from '../../src/game/seats';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, CaboResult, Card, CbRules, CbState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { codeOf, rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

const cur = (st: State): string => st.players[st.turn].id;

/** Gestarteter Tisch mit `n` Leuten, angesehen hat noch niemand */
function start(rules: Partial<CbRules>, n: number) {
  const rng = rngF(41);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: Math.max(4, n), cb: rules } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  assert.equal(st.phase, 'peek');
  return { st, rng };
}

const look = (st: State, id: string) => act(st, id, { type: 'cblook', ids: st.cb!.P[id].slice(0, 2).map((s) => s.id) });
const lookAll = (st: State): void => st.players.forEach((p) => expect(look(st, p.id)).toBeNull());

/** Tisch in der Runde. `ids` steht in Zugfolge, `ids[0]` ist dran */
function table(rules: Partial<CbRules> = {}, n = 3) {
  const { st, rng } = start(rules, n);
  lookAll(st);
  const ids = st.players.map((_, k) => st.players[(st.turn + k) % n].id);
  return { st, rng, ids, C: st.cb! };
}

/** Vertauscht zwei Karten, wo immer sie liegen. So bleibt das Deck vollständig */
function flip(C: CbState, a: Card, b: Card): void {
  const to = (c: Card): Card => (c === a ? b : c === b ? a : c);
  C.deck = C.deck.map(to);
  C.pile = C.pile.map(to);
  Object.values(C.P).forEach((r) => r.forEach((s) => (s.c = to(s.c))));
}

/** Gibt `id` genau diese höchstens vier Karten, überzählige wandern unter die Ablage */
function hand(C: CbState, id: string, cards: Card[]): void {
  C.pile.unshift(...C.P[id].splice(cards.length).map((s) => s.c));
  cards.forEach((c, i) => flip(C, C.P[id][i].c, c));
}

/** Diese Karte liegt oben auf der Ablage */
const onTop = (C: CbState, c: Card): void => flip(C, C.pile.at(-1)!, c);

/** Diese Karten kommen als Nächste vom Stapel, in dieser Reihenfolge */
const draws = (C: CbState, ...cards: Card[]): void =>
  cards.forEach((c, i) => flip(C, C.deck[C.deck.length - 1 - i], c));

/** Nur noch `n` Karten im Stapel, der Rest wandert unter die Ablage */
const leave = (C: CbState, n: number): void => {
  C.pile.unshift(...C.deck.splice(0, C.deck.length - n));
};

/** Wer dran ist, zieht vom Stapel, legt gleich ab und lässt eine Fähigkeit verfallen */
function pass(st: State): void {
  const id = cur(st);
  expect(act(st, id, { type: 'cbdraw', from: 'deck' })).toBeNull();
  expect(act(st, id, { type: 'cbdiscard' })).toBeNull();
  if (st.cb!.power) expect(act(st, id, { type: 'cbskip' })).toBeNull();
}

function result(st: State): CaboResult {
  const r = st.result!;
  assert.ok(r.reason === 'cabo');
  return r;
}

/** Letzte Karte vom Stapel, damit endet die Runde ohne Ruf */
function finish(st: State): CaboResult {
  leave(st.cb!, 1);
  pass(st);
  return result(st);
}

function cardsOk(C: CbState): void {
  const all: Card[] = [...C.deck, ...C.pile, ...Object.values(C.P).flatMap((r) => r.map((s) => s.c))];
  if (C.hold) all.push(C.hold.c);
  assert.equal(all.length, 52 * C.decks);
  assert.equal(new Set(all).size, all.length, 'doppelte Karten');
}

describe('Spicker: gleiche Werte', () => {
  it('rote und schwarze Könige sind nicht gleich, weder beim Eintauschen noch beim Schnappen', () => {
    for (const [pair, same] of [
      [['HK', 'SK'], false],
      [['CK', 'SK'], true],
    ] as [Card[], boolean][]) {
      const { st, C, ids } = table();
      const a = ids[0];
      hand(C, a, [...pair, 'D5', 'D6']);
      draws(C, 'C9');
      const two = C.P[a].slice(0, 2).map((s) => s.id);
      expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
      expect(act(st, a, { type: 'cbswap', ids: two })).toBeNull();
      // Zwei schwarze gehen zusammen weg, gemischt bleiben beide offen liegen und es gibt eine Strafkarte
      expect(C.P[a]).toHaveLength(same ? 3 : 5);
      expect(C.P[a].filter((s) => s.up)).toHaveLength(same ? 0 : 2);
      expect(C.pile.at(-1)).toBe(same ? 'SK' : 'C9');
      cardsOk(C);
    }
    // Mit der Hausregel −1 genauso
    const { st, C, ids } = table({ snap: true, minus: true });
    const b = ids[1];
    hand(C, b, ['SK', 'DK', 'C5', 'C6']);
    onTop(C, 'HK');
    const [black, red] = C.P[b];
    expect(act(st, b, { type: 'cbsnap', id: black.id })).toBeNull();
    expect(black.up).toBe(true);
    expect(C.P[b]).toHaveLength(5);
    expect(act(st, b, { type: 'cbsnap', id: red.id })).toBeNull();
    expect(C.pile.at(-1)).toBe('DK');
    expect(C.P[b]).toHaveLength(4);
    cardsOk(C);
  });

  it('mehrere gleiche samt offener Karte: vom Stapel kommt die neue verdeckt, von der Ablage offen', () => {
    const { st, C, ids } = table({}, 2);
    const [a, b] = ids;
    hand(C, a, ['CA', 'S5', 'C7', 'D7']);
    onTop(C, 'H5');
    draws(C, 'C2', 'C9', 'D2');
    const [s1, s2, s3, s4] = C.P[a].map((s) => s.id);
    /** Was die andere Person in der Reihe sieht */
    const seen = () => viewFor(st, b).cb!.P[a].map((s) => s.c ?? null);
    expect(act(st, a, { type: 'cbdraw', from: 'pile', into: [s1] })).toBeNull();
    expect(seen()).toEqual(['H5', null, null, null]);
    pass(st);
    expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(st, a, { type: 'cbswap', ids: [s1, s2] })).toBeNull();
    expect(seen()).toEqual([null, null, null]);
    pass(st);
    expect(act(st, a, { type: 'cbdraw', from: 'pile', into: [s3, s4] })).toBeNull();
    expect(seen()).toEqual([null, 'D2']);
    expect(C.P[a].map((s) => s.c)).toEqual(['C9', 'D2']);
    cardsOk(C);
  });
});

describe('Spicker: leerer Stapel', () => {
  it('wer die letzte Karte zieht, darf ihre Fähigkeit noch nutzen, dann ist die Runde auch ohne Spick vorbei', () => {
    const { st, C, ids } = table({}, 2);
    const a = ids[0];
    draws(C, 'C7');
    leave(C, 1);
    expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(st, a, { type: 'cbdiscard' })).toBeNull();
    expect(C.deck).toHaveLength(0);
    expect(st.phase).toBe('play');
    const s = C.P[a][3];
    expect(act(st, a, { type: 'cbpeek', id: s.id })).toBeNull();
    expect(C.reveal[a].items).toEqual([{ owner: a, slot: s.id, c: s.c }]);
    expect(st.phase).toBe('end');
    expect(result(st)).toMatchObject({ caller: null, ok: null });
  });

  it('nimmt eine Strafkarte die letzte Karte, spielt erst zu Ende, wer schon gezogen hat', () => {
    const { st, C, ids } = table({ snap: true }, 2);
    const [a, b] = ids;
    hand(C, b, ['C9', 'D9', 'C10', 'D10']);
    onTop(C, 'H5');
    draws(C, 'C3');
    leave(C, 2);
    expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(st, b, { type: 'cbsnap', id: C.P[b][0].id })).toBeNull();
    expect(C.P[b]).toHaveLength(5);
    expect(C.deck).toHaveLength(0);
    expect([st.phase, cur(st)]).toEqual(['play', a]);
    expect(act(st, a, { type: 'cbswap', ids: [C.P[a][0].id] })).toBeNull();
    expect(C.P[a][0].c).toBe('C3');
    expect(st.phase).toBe('end');
    cardsOk(C);
  });

  it('ohne Stapel gibt es keine Strafkarte mehr, die falschen Karten liegen trotzdem offen', () => {
    const { st, C, ids } = table({ snap: true }, 2);
    const [a, b] = ids;
    hand(C, a, ['C9', 'D8', 'C2', 'D2']);
    hand(C, b, ['S9', 'H10', 'C10', 'D10']);
    onTop(C, 'H5');
    draws(C, 'C3');
    leave(C, 1);
    expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(st, b, { type: 'cbsnap', id: C.P[b][0].id })).toBeNull();
    expect(C.P[b].map((s) => !!s.up)).toEqual([true, false, false, false]);
    expect(act(st, a, { type: 'cbswap', ids: C.P[a].slice(0, 2).map((s) => s.id) })).toBeNull();
    expect(C.P[a].map((s) => !!s.up)).toEqual([true, true, false, false]);
    expect(C.pile.at(-1)).toBe('C3');
    expect(st.log.find((e) => e.k === 'cbswap')).not.toHaveProperty('pen');
    expect(st.phase).toBe('end');
    cardsOk(C);
  });
});

describe('Spicker: nach dem Ruf', () => {
  it('jeder ist genau einmal dran, Schnappen kostet den letzten Zug nicht, ohne „Rufer geschützt“ schnappt auch der Rufer', () => {
    const { st, C, ids } = table({ snap: true });
    const [a, b, c] = ids;
    hand(C, a, ['H2', 'C6', 'D6', 'S6']);
    hand(C, b, ['S2', 'C7', 'D7', 'S7']);
    hand(C, c, ['D5', 'C8', 'D8', 'S8']);
    onTop(C, 'H5');
    draws(C, 'C2', 'C3');
    const snap = (id: string) => act(st, id, { type: 'cbsnap', id: C.P[id][0].id });
    expect(act(st, a, { type: 'cbcabo' })).toBeNull();
    // c schnappt vor dem eigenen letzten Zug, b legt eine 2 ab, darauf schnappen b nach dem letzten Zug und der Rufer
    expect(snap(c)).toBeNull();
    pass(st);
    expect(snap(b)).toBeNull();
    expect(snap(a)).toBeNull();
    expect(ids.map((id) => C.P[id].length)).toEqual([3, 3, 3]);
    expect([st.phase, cur(st)]).toEqual(['play', c]);
    pass(st);
    expect(st.phase).toBe('end');
    expect(st.log.filter((e) => e.k === 'cbdraw').map((e) => e.p)).toEqual([b, c]);
  });

  it('Rufer geschützt: schnappen geht in beide Richtungen nicht, spionieren schon', () => {
    const { st, C, ids } = table({ snap: true, steal: true, guard: true });
    const [a, b, c] = ids;
    hand(C, a, ['C5', 'D5', 'C4', 'D4']);
    onTop(C, 'H5');
    draws(C, 'C9');
    expect(act(st, a, { type: 'cbcabo' })).toBeNull();
    const steal: Action = { type: 'cbsnap', id: C.P[a][1].id, to: a, give: C.P[c][0].id };
    expect(codeOf(act(st, c, steal))).toBe('cb.guarded');
    expect(codeOf(act(st, a, { type: 'cbsnap', id: C.P[a][0].id }))).toBe('cb.guardSelf');
    expect(C.P[a].map((s) => s.c)).toEqual(['C5', 'D5', 'C4', 'D4']);
    expect(act(st, b, { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(st, b, { type: 'cbdiscard' })).toBeNull();
    const s = C.P[a][2];
    expect(act(st, b, { type: 'cbspy', to: a, id: s.id })).toBeNull();
    expect(C.reveal[b].items).toEqual([{ owner: a, slot: s.id, c: 'C4' }]);
  });

  it('Rufer mit Summe unter 0: Gleichstand reicht, hat jemand noch weniger, gibt es 10 obendrauf', () => {
    for (const [other, ok, score] of [
      [['DK'], true, -1],
      [['DK', 'HK:2'], false, 9],
    ] as [Card[], boolean, number][]) {
      const { st, C, ids } = table({ minus: true }, 7);
      const [a, b] = ids;
      hand(C, a, ['HK']);
      hand(C, b, other);
      expect(act(st, a, { type: 'cbcabo' })).toBeNull();
      for (let i = 0; i < 6; i++) pass(st);
      const r = result(st);
      expect(r.ok).toBe(ok);
      expect(r.scores).toMatchObject({ [a]: score, [b]: -other.length });
    }
  });
});

describe('Spicker: Wertung und nächste Runde', () => {
  it('Kamikaze geht mit zwei Decks aus beliebigen zwei schwarzen Königen, mit einer Karte mehr zählt alles normal', () => {
    for (const five of [false, true]) {
      const { st, C, ids } = table({}, 7);
      const [a, b] = ids;
      hand(C, a, ['SK', 'HD', 'SK:2', 'HD:2']);
      draws(C, 'C3', 'DK');
      if (five) {
        // König und Dame zusammen sind daneben, die letzte Karte kommt als Strafkarte und zählt 0
        leave(C, 2);
        expect(act(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
        expect(act(st, a, { type: 'cbswap', ids: C.P[a].slice(0, 2).map((s) => s.id) })).toBeNull();
        expect(C.P[a]).toHaveLength(5);
      } else finish(st);
      const r = result(st);
      expect(r.sums[a]).toBe(50);
      expect(r.kami).toBe(five ? null : a);
      expect(r.scores[a]).toBe(five ? 50 : 0);
      expect(r.scores[b]).toBe(five ? r.sums[b] : 50);
    }
  });

  it('genau 100 fällt je Partie nur einmal, beim zweiten Mal bleibt es stehen und erst 101 ist über dem Ziel', () => {
    const { st, rng } = table({}, 2);
    /** Runde ohne Ruf beenden: p1 stand bei 95 und bekommt den Wert von `c` dazu */
    const round = (c: Card): CaboResult => {
      st.players[1].cbp = 95;
      hand(st.cb!, 'h', ['HA']);
      hand(st.cb!, 'p1', [c]);
      return finish(st);
    };
    const next = (): void => {
      st.players.forEach((p) => expect(act(st, p.id, { type: 'ready' }, rng)).toBeNull());
      lookAll(st);
    };
    expect(round('C5').resets).toEqual(['p1']);
    expect(st.players[1].cbp).toBe(50);
    next();
    expect(round('C5')).toMatchObject({ resets: [], totals: { p1: 100 } });
    expect(st.phase).toBe('end');
    next();
    expect(round('C6').totals.p1).toBe(101);
    expect(st.phase).toBe('over');
  });

  it('die nächste Runde beginnt, wer die wenigsten Punkte bekam, nicht wer die kleinste Summe hatte', () => {
    const { st, C, ids, rng } = table();
    const [a, b, c] = ids;
    hand(C, a, ['HA']);
    hand(C, b, ['C5']);
    hand(C, c, ['SK', 'CK', 'HD', 'DD']);
    expect(finish(st).scores).toEqual({ [a]: 50, [b]: 50, [c]: 0 });
    ids.forEach((id) => expect(act(st, id, { type: 'ready' }, rng)).toBeNull());
    lookAll(st);
    expect([st.phase, cur(st)]).toEqual(['play', c]);
  });
});

describe('Spicker: Karenz bei fremden Karten', () => {
  it('auch fremd geschnappt zählt die eben überdeckte Karte, nach einer Sekunde ist es zu spät', () => {
    const { st, C, ids } = table({ snap: true, steal: true });
    const [a, b, c] = ids;
    hand(C, b, ['S5', 'D5', 'C7', 'C8']);
    onTop(C, 'H5');
    draws(C, 'C2');
    const at = (id: string, x: Action, now: number) => cbAct(st, id, pIdx(st, id), x, undefined, now);
    const steal = (k: number): Action => ({
      type: 'cbsnap',
      id: C.P[b][k].id,
      to: b,
      give: C.P[c][0].id,
      top: 'H5',
    });
    expect(at(a, { type: 'cbdraw', from: 'deck' }, 5000)).toBeNull();
    expect(at(a, { type: 'cbdiscard' }, 5000)).toBeNull();
    const give = C.P[c][0];
    expect(at(c, steal(0), 5999)).toBeNull();
    expect(C.pile.slice(-3)).toEqual(['H5', 'S5', 'C2']);
    expect(C.P[b][0]).toBe(give);
    // Die zweite 5 kommt zu spät, das kostet nichts
    expect(codeOf(at(c, steal(1), 6000))).toBe('cb.snapLate');
    expect([C.P[b].length, C.P[c].length]).toEqual([4, 3]);
    cardsOk(C);
  });
});

describe('Spicker: gehen und Uhr', () => {
  it('geht jemand mit einer Karte von der Ablage, tauscht die KI sie ein und der Platz kommt samt Karten zurück', () => {
    const { st, C } = table({}, 2);
    // Der Gastgeber wird nie zur KI, deshalb ist der Gast dran
    if (cur(st) === 'h') pass(st);
    hand(C, 'p1', ['HA', 'CA', 'C2', 'C3']);
    onTop(C, 'SK');
    C.know = {};
    expect(act(st, 'p1', { type: 'cbdraw', from: 'pile' })).toBeNull();
    quitPlayer(st, 'p1');
    expect(st.players[1].bot).toBe(true);
    expect(cur(st)).toBe('p1');
    // Ablegen wäre ihr lieber (13 ist teuer), das geht mit einer Karte von der Ablage aber nicht
    const a = botDecide(viewFor(st, 'p1'), () => 0.99);
    expect(act(st, 'p1', a!)).toBeNull();
    expect(C.hold).toBeNull();
    expect(cur(st)).toBe('h');
    reclaimSeat(st, 'p1');
    expect(st.players[1].bot).toBeUndefined();
    expect(C.P.p1).toHaveLength(4);
    expect(C.P.p1.filter((s) => s.up).map((s) => s.c)).toEqual(['SK']);
    cardsOk(C);
  });

  it('geht beim Ansehen die letzte Person, beginnt die Runde erst, wenn ihre KI zwei Karten gesehen hat', () => {
    const { st } = start({}, 2);
    expect(look(st, 'h')).toBeNull();
    quitPlayer(st, 'p1');
    expect(st.phase).toBe('peek');
    const a = botDecide(viewFor(st, 'p1'));
    expect(act(st, 'p1', a!)).toBeNull();
    expect(st.phase).toBe('play');
    expect(Object.keys(st.cb!.know.p1)).toHaveLength(2);
  });

  it('läuft die Uhr beim Ansehen ab, sieht jeder zwei eigene Karten und wer anfängt, hat noch den ganzen Zug', () => {
    vi.useFakeTimers();
    try {
      resetClock();
      const { st } = start({}, 2);
      st.rules.turnSecs = 20;
      // Wer zuletzt ansieht, fängt auch an
      st.cb!.start = 'p1';
      App.role = 'host';
      H.st = st;
      hostClock(st, 0);
      expect(CLOCK.total).toBe(40_000);
      expect(expireClock()).toBe(true);
      expect([st.phase, cur(st)]).toEqual(['play', 'p1']);
      expect(st.log.some((e) => e.k === 'cbdraw' || e.k === 'cbcabo')).toBe(false);
      for (const id of ['h', 'p1']) {
        const own = st.cb!.P[id].map((s) => s.id);
        const items = viewFor(st, id).cb!.reveal!.items;
        expect(items).toHaveLength(2);
        expect(items.every((x) => x.owner === id && own.includes(x.slot))).toBe(true);
      }
    } finally {
      resetClock();
      H.st = null;
      App.role = null;
      vi.useRealTimers();
    }
  });
});

describe('Spicker: mitten im Zug, leerer Stapel und Gleichstand', () => {
  it('geht jemand mit gezogener Karte oder offener Fähigkeit, macht die KI dort weiter und zieht nicht noch einmal', () => {
    for (const power of [false, true]) {
      const { st, C, rng } = table({}, 2);
      // Der Gastgeber wird nie zur KI, deshalb ist der Gast dran
      if (cur(st) === 'h') pass(st);
      hand(C, 'p1', ['H2', 'C3', 'D3', 'S4']);
      draws(C, 'C7');
      expect(act(st, 'p1', { type: 'cbdraw', from: 'deck' })).toBeNull();
      if (power) expect(act(st, 'p1', { type: 'cbdiscard' })).toBeNull();
      const left = C.deck.length;
      quitPlayer(st, 'p1');
      expect(cur(st)).toBe('p1');
      expect(power ? C.power?.kind : C.hold?.c).toBe(power ? 'peek' : 'C7');
      for (let i = 0; i < 4 && cur(st) === 'p1'; i++) {
        const a = botDecide(viewFor(st, 'p1', true), rng);
        expect(act(st, 'p1', a!, rng)).toBeNull();
      }
      expect([cur(st), C.hold, C.power]).toEqual(['h', null, null]);
      expect(C.deck).toHaveLength(left);
      cardsOk(C);
    }
  });

  it('ist der Stapel nach dem Ruf leer, ist die Runde sofort vorbei, auch wenn noch zwei dran wären, und der Ruf zählt', () => {
    const { st, C, ids } = table({}, 4);
    const [a, b, c, d] = ids;
    hand(C, a, ['HA']);
    hand(C, b, ['C5']);
    hand(C, c, ['C6']);
    hand(C, d, ['D7']);
    expect(act(st, a, { type: 'cbcabo' })).toBeNull();
    leave(C, 1);
    pass(st);
    expect(st.phase).toBe('end');
    expect(result(st)).toMatchObject({ caller: a, ok: true, scores: { [a]: 0, [b]: 5, [c]: 6, [d]: 7 } });
  });

  it('haben alle gleich wenig bekommen, beginnt die nächste Runde reihum die Person nach dem letzten Start', () => {
    const { st, ids, rng } = table();
    const tie = (): string => {
      (['C5', 'D5', 'H5'] as const).forEach((x, i) => hand(st.cb!, ids[i], [x]));
      finish(st);
      ids.forEach((id) => expect(act(st, id, { type: 'ready' }, rng)).toBeNull());
      lookAll(st);
      return cur(st);
    };
    expect([tie(), tie(), tie()]).toEqual([ids[1], ids[2], ids[0]]);
  });
});

/** Alle bereit, die nächste Runde beginnt mit dem Ansehen */
function weiter(st: State, rng: () => number): void {
  st.players.forEach((p) => expect(act(st, p.id, { type: 'ready' }, rng)).toBeNull());
  expect(st.phase).toBe('peek');
}

/** Ansicht und Stand überstehen das Netz unverändert (die Prüfung ändert an Ort und Stelle) */
function netz(st: State): void {
  const raw = (x: unknown) => JSON.parse(JSON.stringify(x));
  for (const p of st.players) {
    const v = raw(viewFor(st, p.id));
    expect(sanitizeView(v)).toBeTruthy();
    expect(v.cb).toEqual(raw(viewFor(st, p.id).cb));
    expect(v.log).toEqual(raw(viewFor(st, p.id).log));
  }
  const x = raw(st);
  expect(sanitizeState(x)).toBeTruthy();
  expect(x.cb).toEqual(raw(st.cb));
}

describe('Zusatzregel „Vier Runden“', () => {
  it('Schluss ist genau nach Runde 4, vorher auch mit 300 Punkten nicht, und genau 100 bleibt stehen', () => {
    for (const rounds of [true, false]) {
      const { st, rng } = start({ rounds }, 3);
      for (let r = 1; r <= CB_ROUNDS; r++) {
        lookAll(st);
        expect([st.round, st.phase]).toEqual([r, 'play']);
        const C = st.cb!;
        // p1 landet in Runde 1 auf genau 100, p2 steht mit der Regel längst über jedem Ziel
        if (r === 1) {
          st.players[1].cbp = 95;
          if (rounds) st.players[2].cbp = 300;
        }
        hand(C, 'h', ['CA']);
        hand(C, 'p1', ['C5']);
        hand(C, 'p2', ['C6']);
        const res = finish(st);
        if (r === 1) {
          expect(res.resets).toEqual(rounds ? [] : ['p1']);
          expect(st.players[1].cbp).toBe(rounds ? 100 : 50);
        }
        if (r === CB_ROUNDS) break;
        expect(st.phase).toBe('end');
        weiter(st, rng);
      }
      // Ohne die Regel ist nach vier Runden niemand über 100, die Partie geht weiter
      expect(st.phase).toBe(rounds ? 'over' : 'end');
      if (!rounds) continue;
      expect(st.winner).toBe('h');
      expect(st.players.map((p) => [p.cbp, p.place])).toEqual([
        [4, 1],
        [115, 2],
        [324, 3],
      ]);
    }
  });

  it('die nächste Partie zählt wieder von Runde 1', () => {
    const { st, rng } = start({ rounds: true }, 2);
    for (let r = 1; r <= CB_ROUNDS; r++) {
      lookAll(st);
      hand(st.cb!, 'h', ['CA']);
      finish(st);
      if (r < CB_ROUNDS) weiter(st, rng);
    }
    expect(st.phase).toBe('over');
    weiter(st, rng);
    expect(st.round).toBe(1);
  });
});

describe('Zusatzregel „Fremde Karten tauschen“', () => {
  /** Wer dran ist, hat einen Buben abgelegt */
  function blind(rules: Partial<CbRules> = {}, n = 4) {
    const t = table({ among: true, ...rules }, n);
    draws(t.C, 'CB');
    expect(act(t.st, t.ids[0], { type: 'cbdraw', from: 'deck' })).toBeNull();
    expect(act(t.st, t.ids[0], { type: 'cbdiscard' })).toBeNull();
    expect(t.C.power?.kind).toBe('swap');
    return t;
  }
  const paar = (C: CbState, from: string, i: number, to: string, j: number): Action => ({
    type: 'cbblind',
    from,
    id: C.P[from][i].id,
    to,
    oid: C.P[to][j].id,
  });

  it('zwei fremde Karten wechseln den Platz, Wissen, Offen und Einblendung wandern bei allen mit', () => {
    const { st, C, ids } = blind();
    const [a, b, c, d] = ids;
    const [x, y] = [C.P[b][1], C.P[c][3]];
    const [xc, yc] = [x.c, y.c];
    y.up = true;
    C.know = { [a]: { [x.id]: { c: xc, t: 0 } }, [b]: { [y.id]: { c: yc, t: 1 } }, [d]: {} };
    // Wer gerade noch eine der beiden ansieht, sieht sie danach am neuen Platz, in beide Richtungen
    const items = [
      { owner: b, slot: x.id, c: xc },
      { owner: c, slot: y.id, c: yc },
    ];
    C.reveal = { [d]: { id: 9, t: C.t, items } };
    const mine = JSON.stringify(C.P[a]);
    expect(act(st, a, paar(C, b, 1, c, 3))).toBeNull();
    expect([x.c, y.c, !!x.up, !!y.up]).toEqual([yc, xc, true, false]);
    expect(C.know).toEqual({ [a]: { [y.id]: { c: xc, t: 0 } }, [b]: { [x.id]: { c: yc, t: 1 } }, [d]: {} });
    expect(C.reveal[d].items).toEqual([
      { owner: c, slot: y.id, c: xc },
      { owner: b, slot: x.id, c: yc },
    ]);
    // Die eigene Reihe bleibt liegen, der Zug ist vorbei
    expect(JSON.stringify(C.P[a])).toBe(mine);
    expect([cur(st), C.power]).toEqual([b, null]);
    const name = (id: string) => st.players[pIdx(st, id)].name;
    expect(st.log.at(-1)).toMatchObject({
      ...{ k: 'cbblind', p: a, from: b, fn: name(b), to: c, tn: name(c), id: x.id, oid: y.id, at: 2, oat: 4 },
    });
    cardsOk(C);
    netz(st);
  });

  it('ohne „offen liegen“ kommt eine offene Karte verdeckt an, gesehen haben sie alle', () => {
    const { st, C, ids } = blind({ open: false });
    const [a, b, c, d] = ids;
    C.P[b][0].up = true;
    const card = C.P[b][0].c;
    expect(act(st, a, paar(C, b, 0, c, 0))).toBeNull();
    expect([!!C.P[b][0].up, !!C.P[c][0].up]).toEqual([false, false]);
    for (const id of [a, b, c, d]) expect(C.know[id][C.P[c][0].id].c).toBe(card);
  });

  it('auch ohne eigene Karten, mit einer eigenen geht es wie immer', () => {
    const { st, C, ids } = blind();
    const [a, b, c] = ids;
    hand(C, a, []);
    expect(cbWhyNot(viewFor(st, a), a, paar(C, b, 0, c, 0))).toBeNull();
    expect(act(st, a, paar(C, b, 0, c, 0))).toBeNull();
    const t = blind();
    const own: Action = { type: 'cbblind', id: t.C.P[t.ids[0]][0].id, to: t.ids[1], oid: t.C.P[t.ids[1]][0].id };
    // Sich selbst als erste Person zu nennen heißt dasselbe
    for (const x of [own, { ...own, from: t.ids[0] }]) {
      const st2 = structuredClone(t.st);
      expect(act(st2, t.ids[0], x)).toBeNull();
      expect(st2.log.at(-1)).not.toHaveProperty('from');
    }
  });

  it('nie zwei Karten derselben Person, nie die rufende (beide Seiten), nie Unsinn, und ohne Regel gar nicht', () => {
    const { st, C, ids } = blind({ guard: true });
    const [a, b, c, d] = ids;
    C.cabo = c;
    C.left = [a, b];
    const alt = JSON.stringify(st);
    const nein = (x: Action): string | null | undefined => {
      const code = codeOf(act(st, a, x));
      // Der Tisch nennt denselben Grund wie der Gastgeber, und nichts ändert sich
      expect(cbWhyNot(viewFor(st, a), a, x)?.e).toBe(code);
      expect(JSON.stringify(st)).toBe(alt);
      return code;
    };
    expect(nein(paar(C, b, 0, b, 1))).toBe('cb.pickPair');
    expect(nein(paar(C, b, 0, b, 0))).toBe('cb.pickPair');
    expect(nein(paar(C, b, 0, c, 0))).toBe('cb.guarded');
    expect(nein(paar(C, c, 0, b, 0))).toBe('cb.guarded');
    expect(nein(paar(C, b, 0, a, 0))).toBe('cb.pickOther');
    expect(nein({ ...paar(C, b, 0, d, 0), oid: C.P[b][1].id } as Action)).toBe('cb.pickPair');
    for (const from of ['x', '__proto__', null, 3, [b]])
      expect(nein({ ...paar(C, b, 0, d, 0), from } as unknown as Action)).toBe('cb.pickOther');
    expect(act(st, a, paar(C, b, 0, d, 0))).toBeNull();
    const aus = blind({ among: false });
    expect(codeOf(act(aus.st, aus.ids[0], paar(aus.C, aus.ids[1], 0, aus.ids[2], 0)))).toBe('cb.amongOff');
  });

  describe('KI', () => {
    const weiss = (C: CbState, wer: string, s: { id: number; c: Card }) =>
      ((C.know[wer] ??= {})[s.id] = { c: s.c, t: C.t });
    /** Eigene Karten bekannt und niedrig, b hält einen bekannten König */
    function lage(rules: Partial<CbRules> = {}) {
      const t = blind(rules);
      const [a, b] = t.ids;
      t.C.know = {};
      hand(t.C, a, ['CA', 'C2', 'D2', 'C3']);
      hand(t.C, b, ['SK', 'S5', 'S6', 'S7']);
      t.C.P[a].forEach((s) => weiss(t.C, a, s));
      weiss(t.C, a, t.C.P[b][0]);
      const ki = () => botDecide(viewFor(t.st, a, true), () => 0.99, 'normal');
      return { ...t, ki };
    }

    it('gibt eine bekannte hohe Karte der Person mit den wenigsten Punkten oder der, die gerufen hat', () => {
      const { st, C, ids, ki } = lage();
      const [, b, c, d] = ids;
      st.players[pIdx(st, b)].cbp = 40;
      st.players[pIdx(st, c)].cbp = 30;
      st.players[pIdx(st, d)].cbp = 10;
      expect(ki()).toMatchObject({ type: 'cbblind', from: b, id: C.P[b][0].id, to: d });
      C.cabo = c;
      const a = ki()!;
      expect(a).toMatchObject({ type: 'cbblind', from: b, id: C.P[b][0].id, to: c });
      expect(act(st, ids[0], a)).toBeNull();
      expect(C.P[c].map((s) => s.c)).toContain('SK');
    });

    it('lässt es, wenn sie nichts Hohes kennt, die Karte schon dort liegt, die Person geschützt oder die Regel aus ist', () => {
      const ohne = lage();
      ohne.C.know[ohne.ids[0]] = Object.fromEntries(
        Object.entries(ohne.C.know[ohne.ids[0]]).filter(([id]) => Number(id) !== ohne.C.P[ohne.ids[1]][0].id),
      );
      expect(ohne.ki()).toEqual({ type: 'cbskip' });
      const dort = lage();
      dort.C.cabo = dort.ids[1];
      expect(dort.ki()).toEqual({ type: 'cbskip' });
      const zu = lage({ guard: true });
      zu.C.cabo = zu.ids[2];
      expect(zu.ki()).toMatchObject({ type: 'cbblind', from: zu.ids[1], to: zu.ids[3] });
      expect(lage({ among: false }).ki()).toEqual({ type: 'cbskip' });
    });
  });
});

describe('Zusatzregel „Falsch gerufen, fünf Karten“', () => {
  /** ids[0] ruft, die anderen haben `low` oder viel, danach ist die Runde vorbei */
  function ruf(rules: Partial<CbRules>, low: boolean, n = 3) {
    const t = table({ fifth: true, ...rules }, n);
    hand(t.C, t.ids[0], ['C5']);
    hand(t.C, t.ids[1], [low ? 'CA' : 'C9']);
    expect(act(t.st, t.ids[0], { type: 'cbcabo' })).toBeNull();
    for (let i = 1; i < n; i++) pass(t.st);
    expect(t.st.phase).toBe('end');
    return t;
  }

  it('wer falsch ruft, bekommt in der nächsten Runde fünf Karten, sieht nur zwei an, danach wieder vier', () => {
    const { st, ids, rng } = ruf({}, true);
    const a = ids[0];
    expect(result(st)).toMatchObject({ ok: false, scores: { [a]: 15 } });
    expect(st.cb!.five).toBe(a);
    netz(st);
    weiter(st, rng);
    const C = st.cb!;
    expect(ids.map((id) => C.P[id].length)).toEqual([5, 4, 4]);
    expect(C).not.toHaveProperty('five');
    expect(st.log.at(-1)).toMatchObject({ k: 'cbdeal', r: 2, five: a });
    netz(st);
    cardsOk(C);
    expect(codeOf(act(st, a, { type: 'cblook', ids: C.P[a].slice(0, 3).map((s) => s.id) }))).toBe('cb.pickTwo');
    lookAll(st);
    expect(Object.keys(C.know[a])).toHaveLength(2);
    // Runde 2 ohne Ruf, danach wieder vier für alle
    finish(st);
    weiter(st, rng);
    expect(ids.map((id) => st.cb!.P[id].length)).toEqual([4, 4, 4]);
    expect(st.log.at(-1)).not.toHaveProperty('five');
  });

  it('nicht nach richtigem Ruf, nicht nach Kamikaze von jemand anderem und nicht ohne die Regel', () => {
    for (const fall of ['richtig', 'kamikaze', 'aus'] as const) {
      const t = table({ fifth: fall !== 'aus' });
      const [a, b] = t.ids;
      hand(t.C, a, ['C5']);
      hand(t.C, b, fall === 'kamikaze' ? ['SK', 'CK', 'HD', 'DD'] : [fall === 'aus' ? 'CA' : 'C9']);
      expect(act(t.st, a, { type: 'cbcabo' })).toBeNull();
      pass(t.st);
      pass(t.st);
      expect(result(t.st).ok).toBe({ richtig: true, kamikaze: null, aus: false }[fall]);
      expect(t.st.cb).not.toHaveProperty('five');
      weiter(t.st, t.rng);
      expect(t.ids.map((id) => t.st.cb!.P[id].length)).toEqual([4, 4, 4]);
    }
  });

  it('der Merker hängt am Platz: Er bleibt, wenn die KI übernimmt, jemand zurückkommt oder sich neu hinsetzt', () => {
    for (const wie of ['ki', 'zurück', 'neu'] as const) {
      const { st, ids, rng } = ruf({}, true);
      // Der Gastgeber wird nie zur KI, dann trägt hier ein Gast den Merker
      const a = ids[0] === 'h' ? 'p1' : ids[0];
      st.cb!.five = a;
      quitPlayer(st, a, rng);
      if (wie === 'zurück') reclaimSeat(st, a);
      if (wie === 'neu') takeSeat(st, a, 'Uschi');
      if (st.phase === 'end') act(st, 'h', { type: 'force' }, rng);
      expect(st.phase, wie).toBe('peek');
      expect(Object.values(st.cb!.P).map((r) => r.length)).toEqual(st.players.map((p) => (p.id === a ? 5 : 4)));
    }
  });

  it('endet die Partie mit dem falschen Ruf, beginnt die nächste mit vier Karten für alle', () => {
    const t = table({ fifth: true });
    const [a, b] = t.ids;
    t.st.players[pIdx(t.st, a)].cbp = 99;
    hand(t.C, a, ['C5']);
    hand(t.C, b, ['CA']);
    expect(act(t.st, a, { type: 'cbcabo' })).toBeNull();
    pass(t.st);
    pass(t.st);
    expect(t.st.phase).toBe('over');
    expect(t.st.cb).not.toHaveProperty('five');
    weiter(t.st, t.rng);
    expect(Object.values(t.st.cb!.P).map((r) => r.length)).toEqual([4, 4, 4]);
  });

  it('mit fünf Leuten und einem Deck reicht es auch', () => {
    const { st, ids, rng } = ruf({}, true, 5);
    weiter(st, rng);
    expect(ids.map((id) => st.cb!.P[id].length)).toEqual([5, 4, 4, 4, 4]);
    cardsOk(st.cb!);
  });
});
