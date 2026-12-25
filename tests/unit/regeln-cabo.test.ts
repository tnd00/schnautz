/*
 * Spicker (Kennung cabo): Sonderfälle aus dem Abgleich mit den Regeltexten. Könige, offene Karten, leerer Stapel, die
 * letzte Runde nach dem Ruf, zwei Decks, der Rückfall auf 50 über Runden hinweg, Gehen mitten im Zug und die Uhr beim
 * Ansehen.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { cbAct } from '../../src/game/cabo';
import { quitPlayer } from '../../src/game/flow';
import { reclaimSeat } from '../../src/game/seats';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, CaboResult, Card, CbRules, CbState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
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
