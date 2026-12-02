/*
 * Hausregeln aus Cambio (2.13), jede ein eigener Schalter: roter König −1, schwarzer König zum Ansehen und Tauschen,
 * fremde Karten schnappen, Rufer geschützt, Kamikaze abschaltbar.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { cbAct, cbPower, cbValAt, cbWhyNot } from '../../src/game/cabo';
import { cbVal, rankOf, suitOf } from '../../src/game/cards';
import { DEFAULT_RULES } from '../../src/game/constants';
import { addPlayer, migrate, newState, pIdx, sanitizeRules } from '../../src/game/state';
import type { Action, Card, CbRules, CbState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, rngF } from './helpers';

function table(seed: number, rules: Partial<CbRules> = {}, n = 3): { st: State; C: CbState } {
  const rng = rngF(seed);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, cb: rules } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  st.players.forEach((p) => act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) }));
  assert.equal(st.phase, 'play');
  return { st, C: st.cb! };
}

const at = (st: State, pid: string, a: Action) => cbAct(st, pid, pIdx(st, pid), a);
const cur = (st: State): string => st.players[st.turn].id;
const other = (st: State, not: string[] = []): string =>
  st.players.find((p) => p.id !== cur(st) && !not.includes(p.id))!.id;
const red = (c: Card) => rankOf(c) === 'K' && (suitOf(c) === 'H' || suitOf(c) === 'D');
const black = (c: Card) => rankOf(c) === 'K' && !red(c);

/** Legt eine Karte nach `pick` ans Ende des Stapels, die nächste gezogene ist sie */
function nextDraw(C: CbState, pick: (c: Card) => boolean): Card {
  const c = C.deck.find(pick)!;
  C.deck = C.deck.filter((x) => x !== c);
  C.deck.push(c);
  return c;
}

/** Setzt die Karten von `pid` (die alten kommen in den Stapel), Wissen über die Plätze ist weg */
function setHand(C: CbState, pid: string, cards: Card[]): void {
  C.P[pid].forEach((s, i) => {
    const c = cards[i];
    if (!c || c === s.c) return;
    const where = Object.values(C.P)
      .flatMap((r) => r)
      .find((x) => x.c === c);
    if (where) where.c = s.c;
    else {
      C.deck = C.deck.filter((x) => x !== c);
      C.deck.unshift(s.c);
    }
    s.c = c;
    delete s.up;
  });
}

function cardsOk(C: CbState): void {
  const all: Card[] = [...C.deck, ...C.pile, ...Object.values(C.P).flatMap((r) => r.map((s) => s.c))];
  if (C.hold) all.push(C.hold.c);
  assert.equal(all.length, 52 * C.decks);
  assert.equal(new Set(all).size, all.length, 'doppelte Karten');
}

/** Beendet die Runde: Die Person am Zug zieht die letzte Stapelkarte (ohne Fähigkeit) und legt sie ab */
function finish(st: State, C: CbState): void {
  const last = C.deck.find((c) => !cbPower(c, { king: true }))!;
  C.pile.unshift(...C.deck.filter((c) => c !== last));
  C.deck = [last];
  expect(at(st, cur(st), { type: 'cbdraw', from: 'deck' })).toBeNull();
  expect(at(st, cur(st), { type: 'cbdiscard' })).toBeNull();
  expect(st.phase === 'end' || st.phase === 'over').toBe(true);
}

/** Bringt die Person am Zug in die Königs-Fähigkeit */
function kingPower(st: State, C: CbState): string {
  const a = cur(st);
  nextDraw(C, black);
  expect(at(st, a, { type: 'cbdraw', from: 'deck' })).toBeNull();
  expect(at(st, a, { type: 'cbdiscard' })).toBeNull();
  return a;
}

describe('Cambio-Schalter in den Regeln', () => {
  it('stehen auf aus, Kamikaze auf an, und kommen geprüft vom Netz und aus alten Speichern', () => {
    expect(DEFAULT_RULES.cb).toMatchObject({ minus: false, king: false, steal: false, guard: false, kami: true });
    const r = sanitizeRules({ cb: { minus: 1, king: true, steal: 'ja', guard: true, kami: false, evil: true } });
    expect(r.cb).toMatchObject({ minus: true, king: true, steal: true, guard: true, kami: false });
    expect('evil' in r.cb).toBe(false);
    const st = newState('h', 'Host');
    st.rules.cb = { target: 100, snap: false, open: true } as CbRules;
    migrate(st);
    expect(st.rules.cb).toEqual(DEFAULT_RULES.cb);
  });
});

describe('Roter König −1', () => {
  it('zählt 0 ohne Schalter und −1 mit, auch in der Summe der Runde', () => {
    const on = { rules: { ...DEFAULT_RULES, cb: { ...DEFAULT_RULES.cb, minus: true } } };
    expect(cbVal('HK')).toBe(0);
    expect(cbValAt(on, 'DK')).toBe(-1);
    expect(cbValAt(on, 'SK')).toBe(13);
    expect(cbValAt({ rules: DEFAULT_RULES }, 'HK')).toBe(0);
    for (const minus of [false, true]) {
      const { st, C } = table(11, { minus });
      const b = other(st);
      setHand(C, b, ['HK', 'DK', 'C2', 'SA']);
      finish(st, C);
      const r = st.result as { sums: Record<string, number> };
      expect(r.sums[b]).toBe(minus ? 1 : 3);
    }
  });

  it('wer erfolgreich ruft und weniger als 0 hat, behält die negative Summe', () => {
    const { st, C } = table(22, { minus: true });
    const a = cur(st);
    setHand(C, a, ['HK', 'DK', 'HA']);
    C.P[a].pop();
    st.players.filter((p) => p.id !== a).forEach((p) => setHand(C, p.id, ['S9', 'C9', 'H9', 'D9'].slice()));
    expect(at(st, a, { type: 'cbcabo' })).toBeNull();
    while (st.phase === 'play') {
      const x = cur(st);
      nextDraw(C, (c) => !cbPower(c, undefined) && rankOf(c) !== 'K');
      at(st, x, { type: 'cbdraw', from: 'deck' });
      at(st, x, { type: 'cbdiscard' });
    }
    const r = st.result as { sums: Record<string, number>; scores: Record<string, number>; ok: boolean };
    expect(r.sums[a]).toBe(-1);
    expect(r.ok).toBe(true);
    expect(r.scores[a]).toBe(-1);
  });
});

describe('Kamikaze abschaltbar', () => {
  it('zählt mit Schalter aus wie eine normale Hand', () => {
    for (const kami of [true, false]) {
      const { st, C } = table(12, { kami });
      const b = other(st);
      setHand(C, b, ['HD', 'DD', 'SK', 'CK']);
      finish(st, C);
      const r = st.result as { kami: string | null; sums: Record<string, number> };
      expect(r.kami).toBe(kami ? b : null);
      expect(r.sums[b]).toBe(50);
    }
  });
});

describe('Schwarzer König ansehen und tauschen', () => {
  it('hat ohne Schalter keine Fähigkeit', () => {
    const { st, C } = table(13);
    const a = cur(st);
    nextDraw(C, black);
    at(st, a, { type: 'cbdraw', from: 'deck' });
    expect(at(st, a, { type: 'cbdiscard' })).toBeNull();
    expect(C.power).toBeNull();
    expect(cur(st)).not.toBe(a);
  });

  it('zeigt eine eigene und eine fremde Karte, dann tauschen samt Wissen', () => {
    const { st, C } = table(14, { king: true });
    const a = kingPower(st, C);
    expect(C.power?.kind).toBe('king');
    expect(codeOf(at(st, a, { type: 'cbtrade' }))).toBe('cb.noTrade');
    const b = other(st);
    const mine = C.P[a][2];
    const theirs = C.P[b][3];
    const [mc, tc] = [mine.c, theirs.c];
    const n0 = st.n;
    expect(at(st, a, { type: 'cbking', id: mine.id, to: b, oid: theirs.id })).toBeNull();
    expect(cur(st)).toBe(a);
    expect(C.reveal[a].items.map((x) => x.c)).toEqual([mc, tc]);
    expect(C.know[a][theirs.id]?.c).toBe(tc);
    expect(codeOf(at(st, a, { type: 'cbking', id: mine.id, to: b, oid: theirs.id }))).toBe('cb.noKing');
    // Fremde sehen in der Ansicht nur die Plätze, nicht die Karten
    const vb = JSON.stringify(viewFor(st, b).cb?.reveal ?? null);
    expect(vb).not.toContain(`"${tc}"`);
    expect(at(st, a, { type: 'cbtrade' })).toBeNull();
    expect([mine.c, theirs.c]).toEqual([tc, mc]);
    // Die Einblendung wandert mit den Karten
    expect(C.reveal[a].items).toEqual(
      expect.arrayContaining([
        { owner: b, slot: theirs.id, c: mc },
        { owner: a, slot: mine.id, c: tc },
      ]),
    );
    expect(C.know[a][mine.id]?.c).toBe(tc);
    expect(cur(st)).not.toBe(a);
    expect(st.log.filter((e) => e.n > n0).map((e) => e.k)).toEqual(['cbking', 'cbblind']);
    expect(st.log.at(-1)).toMatchObject({ k: 'cbblind', king: true, id: mine.id, oid: theirs.id });
    cardsOk(C);
  });

  it('behalten beendet den Zug ohne Tausch', () => {
    const { st, C } = table(15, { king: true });
    const a = kingPower(st, C);
    const b = other(st);
    const [mc, tc] = [C.P[a][0].c, C.P[b][0].c];
    at(st, a, { type: 'cbking', id: C.P[a][0].id, to: b, oid: C.P[b][0].id });
    expect(at(st, a, { type: 'cbskip' })).toBeNull();
    expect([C.P[a][0].c, C.P[b][0].c]).toEqual([mc, tc]);
    expect(cur(st)).not.toBe(a);
  });

  it('ist eine der Karten weggeschnappt, geht nur noch behalten', () => {
    const { st, C } = table(16, { king: true, snap: true });
    const a = kingPower(st, C);
    const b = other(st);
    at(st, a, { type: 'cbking', id: C.P[a][0].id, to: b, oid: C.P[b][0].id });
    C.P[b].shift();
    expect(codeOf(at(st, a, { type: 'cbtrade' }))).toBe('cb.kingGone');
    expect(codeOf(cbWhyNot(st, a, { type: 'cbtrade' }))).toBe('cb.kingGone');
  });
});

describe('Rufer geschützt', () => {
  it('kein Blindtausch und kein König mit der Person, die gerufen hat, ohne Schalter schon', () => {
    for (const guard of [true, false]) {
      const { st, C } = table(17, { guard, king: true });
      const caller = cur(st);
      expect(at(st, caller, { type: 'cbcabo' })).toBeNull();
      const a = cur(st);
      nextDraw(C, (c) => cbPower(c, undefined) === 'swap');
      at(st, a, { type: 'cbdraw', from: 'deck' });
      at(st, a, { type: 'cbdiscard' });
      const blind: Action = { type: 'cbblind', id: C.P[a][0].id, to: caller, oid: C.P[caller][0].id };
      expect(codeOf(cbWhyNot(st, a, blind))).toBe(guard ? 'cb.guarded' : null);
      expect(codeOf(at(st, a, blind))).toBe(guard ? 'cb.guarded' : null);
      if (guard) {
        const third = other(st, [caller]);
        expect(at(st, a, { type: 'cbblind', id: C.P[a][0].id, to: third, oid: C.P[third][0].id })).toBeNull();
      }
    }
  });
});

describe('Fremde Karten schnappen', () => {
  /** Ablage oben `top`, `b` hat eine gleiche Karte an Platz 1, Schnappen ist an */
  function setup(seed: number, rules: Partial<CbRules>) {
    const { st, C } = table(seed, { snap: true, ...rules });
    const a = cur(st);
    const b = other(st);
    const c = other(st, [b]);
    const top = C.deck.find((x) => rankOf(x) === '5')!;
    C.deck = C.deck.filter((x) => x !== top);
    C.pile.push(top);
    const twin = C.deck.find((x) => rankOf(x) === '5')!;
    setHand(C, b, [C.P[b][0].c, twin]);
    setHand(
      C,
      c,
      C.P[c].map((s) => s.c).map((x) => (rankOf(x) === '5' ? C.deck.find((d) => rankOf(d) === '9')! : x)),
    );
    return { st, C, a, b, c, top, twin };
  }

  it('ist ohne Schalter aus', () => {
    const { st, C, b, c } = setup(18, {});
    const a: Action = { type: 'cbsnap', id: C.P[b][1].id, to: b, give: C.P[c][0].id };
    expect(codeOf(at(st, c, a))).toBe('cb.stealOff');
    expect(codeOf(cbWhyNot(viewFor(st, c), c, a))).toBe('cb.stealOff');
  });

  it('passt die Karte, landet sie auf der Ablage und die Person bekommt die abgegebene Karte an ihre Stelle', () => {
    const { st, C, b, c, twin } = setup(19, { steal: true });
    const slot = C.P[b][1];
    const give = C.P[c][2];
    const [nb, nc] = [C.P[b].length, C.P[c].length];
    expect(codeOf(at(st, c, { type: 'cbsnap', id: slot.id, to: b }))).toBe('cb.pickGive');
    expect(cbWhyNot(viewFor(st, c), c, { type: 'cbsnap', id: slot.id, to: b, give: give.id })).toBeNull();
    expect(at(st, c, { type: 'cbsnap', id: slot.id, to: b, give: give.id })).toBeNull();
    expect(C.pile.at(-1)).toBe(twin);
    expect(C.P[b]).toHaveLength(nb);
    expect(C.P[b][1]).toBe(give);
    expect(C.P[c]).toHaveLength(nc - 1);
    expect(st.log.at(-1)).toMatchObject({ k: 'cbsnap', p: c, ok: true, to: b, id: slot.id, give: give.id });
    cardsOk(C);
  });

  it('daneben kostet eine Strafkarte, die fremde Karte bleibt verdeckt, aber alle kennen sie', () => {
    const { st, C, b, c } = setup(20, { steal: true });
    const slot = C.P[b][0];
    const nc = C.P[c].length;
    expect(at(st, c, { type: 'cbsnap', id: slot.id, to: b, give: C.P[c][0].id })).toBeNull();
    expect(slot.up).toBeUndefined();
    expect(C.P[b]).toContain(slot);
    expect(C.P[c]).toHaveLength(nc + 1);
    st.players.forEach((p) => expect(C.know[p.id]?.[slot.id]?.c).toBe(slot.c));
    expect(st.log.at(-1)).toMatchObject({ k: 'cbsnap', p: c, ok: false, to: b });
    cardsOk(C);
  });

  it('nicht bei der Person, die gerufen hat, wenn sie geschützt ist', () => {
    const { st, C, a, b } = setup(21, { steal: true, guard: true });
    // `b` ruft, dafür muss `b` dran sein
    st.turn = pIdx(st, b);
    expect(at(st, b, { type: 'cbcabo' })).toBeNull();
    const snapper = a === cur(st) ? other(st, [b]) : a;
    const s: Action = { type: 'cbsnap', id: C.P[b][1].id, to: b, give: C.P[snapper][0].id };
    expect(codeOf(at(st, snapper, s))).toBe('cb.guarded');
  });
});
