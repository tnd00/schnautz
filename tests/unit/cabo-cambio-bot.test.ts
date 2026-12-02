/*
 * Cabo-KI mit den Hausregeln aus Cambio (2.13): roter König −1 in den Schätzungen, schwarzer König, Rufer geschützt und
 * fremde Karten schnappen. Die KI entscheidet nur aus ihrer Ansicht.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { botCabo, botCbGuess, botCbRecall } from '../../src/bots/cabo';
import { act } from '../../src/game/actions';
import { cbAct, cbWhyNot } from '../../src/game/cabo';
import { cbVal, rankOf, suitOf } from '../../src/game/cards';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, Card, CbRules, CbState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

function table(seed: number, rules: Partial<CbRules> = {}, n = 3): { st: State; C: CbState } {
  const rng = rngF(seed);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, cb: rules } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  st.players.forEach((p) => act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) }));
  assert.equal(st.phase, 'play');
  st.players.forEach((p) => (p.bot = true));
  return { st, C: st.cb! };
}

const at = (st: State, pid: string, a: Action) => cbAct(st, pid, pIdx(st, pid), a);
const cur = (st: State): string => st.players[st.turn].id;
const others = (st: State): string[] => st.players.filter((p) => p.id !== cur(st)).map((p) => p.id);
const black = (c: Card) => rankOf(c) === 'K' && (suitOf(c) === 'S' || suitOf(c) === 'C');
const bot = (st: State, pid: string) => botCabo(viewFor(st, pid, true));

/** Setzt eine Karte auf einen Platz, die alte nimmt ihren Ort ein (Hand, Stapel oder Ablage) */
function put(C: CbState, slot: { c: Card }, c: Card): void {
  if (slot.c === c) return;
  const where = Object.values(C.P)
    .flatMap((r) => r)
    .find((x) => x.c === c);
  if (where) where.c = slot.c;
  else {
    const arr = C.deck.includes(c) ? C.deck : C.pile;
    const i = arr.indexOf(c);
    assert(i >= 0, c);
    arr[i] = slot.c;
  }
  slot.c = c;
}
function find(C: CbState, val: number): Card {
  const c = C.deck.find((x) => cbVal(x) === val && !black(x));
  assert(c, `kein ${val} im Stapel`);
  return c;
}
/** Setzt die Werte einer Reihe, `knower` kennt sie danach */
function fill(C: CbState, pid: string, vals: number[], knower?: string): void {
  C.P[pid].forEach((s, i) => {
    put(C, s, find(C, vals[i % vals.length]));
    if (knower) know(C, knower, s);
  });
}
/** Legt `c` oben auf die Ablage */
function setTop(C: CbState, c: Card): void {
  const t = { c: C.pile.at(-1)! };
  put(C, t, c);
  C.pile[C.pile.length - 1] = c;
}
/** Die KI kennt `pid`s Platz frisch */
const know = (C: CbState, pid: string, slot: { id: number; c: Card }) =>
  ((C.know[pid] ??= {})[slot.id] = { c: slot.c, t: C.t });
/** Vergisst alles, damit nur gesetztes Wissen zählt */
const blank = (C: CbState) => Object.keys(C.know).forEach((k) => (C.know[k] = {}));

/** Bringt die Person am Zug in die Königs-Fähigkeit */
function kingPower(st: State, C: CbState): string {
  const a = cur(st);
  const k = C.deck.find(black)!;
  C.deck = C.deck.filter((x) => x !== k);
  C.deck.push(k);
  expect(at(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
  expect(at(st, a, { type: 'cbdiscard' })).toBeNull();
  expect(C.power?.kind).toBe('king');
  return a;
}

describe('Cabo-KI: roter König −1', () => {
  it('schätzt den roten König mit −1, ohne Schalter mit 0', () => {
    for (const minus of [false, true]) {
      const { st, C } = table(31, { minus });
      const a = cur(st);
      blank(C);
      const s = C.P[a][0];
      put(C, s, 'HK');
      know(C, a, s);
      const v = viewFor(st, a, true);
      expect(botCbRecall(v, a, v.cb!.P[a][0])).toBe(minus ? -1 : 0);
      expect(botCbGuess(v)).toBe((minus ? -1 : 0) + 6.5 * (C.P[a].length - 1));
    }
  });

  it('schnappt den eigenen roten König auf einen roten König auch mit −1', () => {
    const { st, C } = table(32, { minus: true, snap: true });
    const b = others(st)[0];
    blank(C);
    const s = C.P[b][0];
    put(C, s, 'HK');
    setTop(C, 'DK');
    let snaps = 0;
    for (let t = 0; t < 40; t++) {
      C.t = t;
      know(C, b, s);
      if (bot(st, b)?.type === 'cbsnap') snaps++;
    }
    expect(snaps).toBeGreaterThan(20);
  });
});

describe('Cabo-KI: schwarzer König', () => {
  it('sieht die hohe eigene und eine bekannte niedrige fremde an und tauscht dann', () => {
    const { st, C } = table(33, { king: true });
    const a = kingPower(st, C);
    const [b] = others(st);
    blank(C);
    fill(C, a, [2, 12, 3, 4], a);
    const low = C.P[b][2];
    put(C, low, find(C, 1));
    know(C, a, low);
    const look = bot(st, a);
    expect(look).toEqual({ type: 'cbking', id: C.P[a][1].id, to: b, oid: low.id });
    expect(at(st, a, look!)).toBeNull();
    expect(C.power?.look).toEqual({ id: C.P[a][1].id, to: b, oid: low.id });
    expect(bot(st, a)).toEqual({ type: 'cbtrade' });
    expect(at(st, a, { type: 'cbtrade' })).toBeNull();
  });

  it('ohne Wissen fremd bei der Person mit den wenigsten Punkten, behält, wenn die fremde nicht niedriger ist', () => {
    const { st, C } = table(34, { king: true });
    const a = kingPower(st, C);
    const [b, c] = others(st);
    st.players[pIdx(st, b)].cbp = 30;
    st.players[pIdx(st, c)].cbp = 5;
    blank(C);
    fill(C, a, [3, 4, 2, 1], a);
    fill(C, c, [11, 12, 10, 9]);
    const look = bot(st, a);
    assert(look?.type === 'cbking');
    expect(look.to).toBe(c);
    expect(at(st, a, look)).toBeNull();
    // Nach dem Ansehen kennt sie beide Karten aus ihrer Ansicht
    const v = viewFor(st, a, true);
    expect(v.cb!.know![look.oid]).toBeDefined();
    expect(bot(st, a)).toEqual({ type: 'cbskip' });
  });

  it('lässt den Tausch, wenn die fremde Karte inzwischen weggeschnappt ist', () => {
    const { st, C } = table(35, { king: true, snap: true });
    const a = kingPower(st, C);
    const [b] = others(st);
    blank(C);
    fill(C, a, [10, 9], a);
    const low = C.P[b][0];
    put(C, low, find(C, 1));
    know(C, a, low);
    const look = bot(st, a)!;
    expect(at(st, a, look)).toBeNull();
    C.P[b] = C.P[b].filter((s) => s.id !== low.id);
    expect(cbWhyNot(st, a, { type: 'cbtrade' })).not.toBeNull();
    expect(bot(st, a)).toEqual({ type: 'cbskip' });
  });
});

describe('Cabo-KI: Rufer geschützt', () => {
  it('sieht beim König und tauscht blind nie mit der Person, die gerufen hat', () => {
    for (const kind of ['king', 'swap'] as const) {
      const { st, C } = table(36, { king: true, guard: true });
      const a = kind === 'king' ? kingPower(st, C) : cur(st);
      if (kind === 'swap') C.power = { by: a, kind: 'swap', c: C.pile.at(-1)! };
      const [b, c] = others(st);
      C.cabo = b;
      blank(C);
      fill(C, a, [12, 11], a);
      fill(C, b, [1, 2], a);
      const x = bot(st, a)!;
      if (x.type === 'cbking' || x.type === 'cbblind') {
        expect(x.to).toBe(c);
        expect(cbWhyNot(st, a, x)).toBeNull();
      } else expect(x).toEqual({ type: 'cbskip' });
      // Ohne Schutz nimmt sie die bekannte niedrige Karte der rufenden Person
      st.rules.cb.guard = false;
      expect(bot(st, a)).toMatchObject({ to: b });
    }
  });
});

describe('Cabo-KI: fremd schnappen', () => {
  it('schnappt eine bekannte fremde Karte mit dem Wert oben und gibt ihre schlechteste ab', () => {
    const { st, C } = table(37, { snap: true, steal: true });
    const [b, c] = others(st);
    blank(C);
    const top = C.pile.at(-1)!;
    // Die schlechteste eigene liegt immer auf Platz 4, keine eigene passt zur Ablage
    fill(
      C,
      b,
      [1, 2, 3, 9].map((x) => (x === cbVal(top) ? 5 : x)),
      b,
    );
    const target = C.P[c][1];
    put(
      C,
      target,
      C.deck.find((x) => cbVal(x) === cbVal(top))!,
    );
    let steals = 0;
    const N = 200;
    for (let t = 0; t < N; t++) {
      C.t = t;
      C.P[b].forEach((s) => know(C, b, s));
      know(C, b, target);
      const x = bot(st, b);
      if (x?.type !== 'cbsnap') continue;
      steals++;
      expect(x).toEqual({ type: 'cbsnap', id: target.id, top, to: c, give: C.P[b][3].id });
      expect(cbWhyNot(st, b, x)).toBeNull();
    }
    expect(steals / N).toBeGreaterThan(0.65);
    expect(steals / N).toBeLessThan(0.85);
    // Ohne Hausregel, ohne Schnappen oder bei geschützter rufender Person nicht
    for (const off of [{ steal: false }, { snap: false }, { guard: true }]) {
      Object.assign(st.rules.cb, { snap: true, steal: true, guard: false }, off);
      C.cabo = off.guard ? c : null;
      for (let t = 0; t < 20; t++) {
        C.t = t;
        know(C, b, target);
        expect(bot(st, b)?.type).not.toBe('cbsnap');
      }
    }
  });
});

describe('Cabo-KI mit allen Hausregeln', () => {
  it('spielt Partien ohne ungültigen Zug zu Ende', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const rng = rngF(seed);
      const st = newState('p0', 'P0');
      for (let i = 1; i < 4; i++) addPlayer(st, `p${i}`, `P${i}`);
      act(st, 'p0', { type: 'game', game: 'cabo' }, rng);
      const cb = { snap: true, minus: true, king: true, steal: true, guard: true, kami: true };
      act(st, 'p0', { type: 'rules', rules: { turnSecs: 0, seats: 4, cb } }, rng);
      st.players.forEach((p) => (p.bot = true));
      act(st, 'p0', { type: 'start' }, rng);
      for (let n = 0; st.phase !== 'over'; n++) {
        assert(n < 20_000, 'Partie endet nicht');
        if (st.phase === 'end') {
          st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
          continue;
        }
        const id = st.players.map((p) => p.id).find((pid) => botCabo(viewFor(st, pid), rng));
        assert(id, `kein Zug in Phase ${st.phase}`);
        const a = botCabo(viewFor(st, id), rng)!;
        expect(act(st, id, a, rng), JSON.stringify(a)).toBeNull();
      }
    }
  });
});
