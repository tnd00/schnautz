/*
 * Cabo-Regeln aus 2.9: Karenz beim Schnappen (1 s nach dem Überdecken), 10 s mehr für Fähigkeiten, Schalter
 * „offen liegen“ und die KI, die etwa jedes vierte Mal übersieht, dass sie schnappen könnte. Zeit kommt immer als
 * `now` an cbAct, nie aus einer echten Uhr.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it, vi } from 'vitest';
import { botCabo, SNAP_SEEN } from '../../src/bots/cabo';
import { act } from '../../src/game/actions';
import { CB_CLOCK, CB_SNAP_GRACE_MS, cbAct, cbPower } from '../../src/game/cabo';
import { cbVal, rankOf } from '../../src/game/cards';
import { CB_POWER_SECS, clockTurn } from '../../src/game/clock';
import { DEFAULT_RULES } from '../../src/game/constants';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, Card, CbRules, CbState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, hostClock, resetClock } from '../../src/net/clock';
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

/** Zug mit eingespeister Zeit */
const at = (st: State, pid: string, a: Action, now?: number) => cbAct(st, pid, pIdx(st, pid), a, undefined, now);
const cur = (st: State): string => st.players[st.turn].id;
const other = (st: State, not: string[] = []): string =>
  st.players.find((p) => p.id !== cur(st) && !not.includes(p.id))!.id;

/** Legt eine Karte nach `pick` ans Ende des Stapels, die nächste gezogene ist sie */
function nextDraw(C: CbState, pick: (c: Card) => boolean): Card {
  const c = C.deck.find(pick)!;
  C.deck = C.deck.filter((x) => x !== c);
  C.deck.push(c);
  return c;
}

/** Legt eine Stapelkarte oben auf die Ablage, von deren Wert noch zwei im Stapel sind (Könige zählen je nach Farbe) */
function freshTop(C: CbState): Card {
  const twins = (c: Card) => C.deck.filter((d) => d !== c && cbVal(d) === cbVal(c)).length;
  const c = C.deck.find((x) => rankOf(x) !== 'K' && twins(x) >= 2)!;
  C.deck = C.deck.filter((x) => x !== c);
  C.pile.push(c);
  return c;
}

/** Gibt `pid` an erster Stelle eine Karte mit dem Wert von `like` aus dem Stapel (die alte kommt in den Stapel) */
function giveTwin(C: CbState, pid: string, like: Card): Card {
  const twin = C.deck.find((c) => cbVal(c) === cbVal(like))!;
  C.deck = C.deck.filter((c) => c !== twin);
  C.deck.unshift(C.P[pid][0].c);
  C.P[pid][0].c = twin;
  delete C.P[pid][0].up;
  return twin;
}

function cardsOk(C: CbState): void {
  const all: Card[] = [...C.deck, ...C.pile, ...Object.values(C.P).flatMap((r) => r.map((s) => s.c))];
  if (C.hold) all.push(C.hold.c);
  assert.equal(all.length, 52 * C.decks);
  assert.equal(new Set(all).size, all.length, 'doppelte Karten');
}

/** Die Person am Zug zieht eine Karte ohne Fähigkeit mit anderem Wert als `not` und legt sie zur Zeit `now` ab. */
function coverWith(st: State, C: CbState, not: Card, now?: number): Card {
  const a = cur(st);
  const c = nextDraw(C, (x) => !cbPower(x, undefined) && cbVal(x) !== cbVal(not));
  expect(at(st, a, { type: 'cbdraw', from: 'deck' }, now)).toBeNull();
  expect(at(st, a, { type: 'cbdiscard' }, now)).toBeNull();
  return c;
}

describe('Cabo-Karenz beim Schnappen', () => {
  it('zählt den Schnapp auf eine eben überdeckte Karte, die Karte kommt direkt auf die gesehene', () => {
    expect(CB_SNAP_GRACE_MS).toBe(1000);
    const { st, C } = table(5, { snap: true });
    const b = other(st);
    const seen = freshTop(C);
    const twin = giveTwin(C, b, seen);
    const len = C.P[b].length;
    const cover = coverWith(st, C, seen, 10_000);
    expect(C.pile.at(-1)).toBe(cover);
    const n0 = st.n;
    expect(at(st, b, { type: 'cbsnap', id: C.P[b][0].id, top: seen }, 10_000 + CB_SNAP_GRACE_MS - 1)).toBeNull();
    expect(C.pile.slice(-3)).toEqual([seen, twin, cover]);
    expect(C.P[b]).toHaveLength(len - 1);
    expect(st.log.filter((e) => e.n > n0)).toMatchObject([{ k: 'cbsnap', p: b, ok: true, c: twin }]);
    cardsOk(C);
  });

  it('nach einer Sekunde oder ohne Uhr ist es zu spät, ohne Strafkarte', () => {
    const { st, C } = table(6, { snap: true });
    const b = other(st);
    const seen = freshTop(C);
    giveTwin(C, b, seen);
    coverWith(st, C, seen, 20_000);
    const before = JSON.stringify({ C, n: st.n });
    const snap = (id: number, now?: number) => at(st, b, { type: 'cbsnap', id, top: seen }, now);
    expect(codeOf(snap(C.P[b][0].id, 20_000 + CB_SNAP_GRACE_MS))).toBe('cb.snapLate');
    expect(codeOf(snap(C.P[b][0].id))).toBe('cb.snapLate');
    expect(JSON.stringify({ C, n: st.n })).toBe(before);
    // Auf die aktuelle Oberkarte gilt alles wie bisher: daneben kostet eine Strafkarte
    const top = C.pile.at(-1)!;
    const miss = C.P[b].find((s) => cbVal(s.c) !== cbVal(top))!;
    expect(at(st, b, { type: 'cbsnap', id: miss.id, top }, 20_100)).toBeNull();
    expect(miss.up).toBe(true);
    cardsOk(C);
  });

  it('mit „Mehr Zeit“ zählt jede Karte, die in den letzten 5 Sekunden oben lag, danach gilt wieder das Übliche', () => {
    const lage = (slow: boolean) => {
      const { st, C } = table(5, { snap: true, slow });
      const b = other(st);
      const seen = freshTop(C);
      const twin = giveTwin(C, b, seen);
      const cover = coverWith(st, C, seen, 10_000);
      const snap = (top: Card, ms: number) => at(st, b, { type: 'cbsnap', id: C.P[b][0].id, top }, 10_000 + ms);
      return { st, C, b, seen, twin, cover, snap, len: C.P[b].length };
    };
    // Erst „Schnappen“, dann die Karte: Beim zweiten Tipp liegt schon die nächste oben
    const mit = lage(true);
    expect(mit.snap(mit.cover, 4900)).toBeNull();
    expect(mit.C.pile.slice(-3)).toEqual([mit.seen, mit.twin, mit.cover]);
    expect(mit.C.P[mit.b]).toHaveLength(mit.len - 1);
    cardsOk(mit.C);
    // Mit der gesehenen Karte ebenso
    expect(lage(true).snap(mit.seen, 4900)).toBeNull();
    // Nach 5 Sekunden: zu spät ohne Strafe, auf die Oberkarte daneben mit Strafkarte
    const alt = lage(true);
    expect(codeOf(alt.snap(alt.seen, 5000))).toBe('cb.snapLate');
    expect(alt.C.P[alt.b]).toHaveLength(alt.len);
    expect(alt.snap(alt.cover, 5000)).toBeNull();
    expect(alt.C.P[alt.b]).toHaveLength(alt.len + 1);
    expect(alt.st.log.at(-1)).toMatchObject({ k: 'cbsnap', ok: false });
    // Ohne den Schalter ist es sofort daneben
    const ohne = lage(false);
    expect(ohne.snap(ohne.cover, 500)).toBeNull();
    expect(ohne.C.P[ohne.b]).toHaveLength(ohne.len + 1);
  });

  it('falscher Wert in der Karenz ist daneben: Karte offen, Strafkarte, nichts auf die Ablage', () => {
    const { st, C } = table(6, { snap: true });
    const b = other(st);
    const seen = freshTop(C);
    coverWith(st, C, seen, 20_000);
    const pile = [...C.pile];
    const len = C.P[b].length;
    const wrong = C.P[b].find((s) => cbVal(s.c) !== cbVal(seen))!;
    const n0 = st.n;
    expect(at(st, b, { type: 'cbsnap', id: wrong.id, top: seen }, 20_100)).toBeNull();
    expect(wrong.up).toBe(true);
    expect(C.P[b]).toHaveLength(len + 1);
    expect(C.pile).toEqual(pile);
    expect(st.log.filter((e) => e.n > n0)).toMatchObject([{ k: 'cbsnap', p: b, ok: false, c: wrong.c }]);
    cardsOk(C);
  });

  it('gilt für alle, die dieselbe Karte gesehen haben, und kommt nie in die Ansicht', () => {
    const { st, C } = table(7, { snap: true });
    const b = other(st);
    const c = other(st, [b]);
    const seen = freshTop(C);
    const tb = giveTwin(C, b, seen);
    const tc = giveTwin(C, c, seen);
    const cover = coverWith(st, C, seen, 5000);
    expect(at(st, b, { type: 'cbsnap', id: C.P[b][0].id, top: seen }, 5300)).toBeNull();
    expect(at(st, c, { type: 'cbsnap', id: C.P[c][0].id, top: seen }, 5600)).toBeNull();
    expect(C.pile.slice(-4)).toEqual([seen, tc, tb, cover]);
    // Zeitpunkte bleiben beim Gastgeber: Ansicht und Speicherstand kennen sie nicht
    expect(JSON.stringify(viewFor(st, b))).not.toContain('5000');
    expect(JSON.stringify(st)).not.toContain('5000');
    cardsOk(C);
  });

  it('bekommt die Uhr des Gastgebers über CB_CLOCK, wenn act sie nicht mitgibt', () => {
    const { st, C } = table(8, { snap: true });
    const b = other(st);
    const seen = freshTop(C);
    giveTwin(C, b, seen);
    let t = 1000;
    CB_CLOCK.now = () => t;
    try {
      coverWith(st, C, seen);
      t += 400;
      expect(act(st, b, { type: 'cbsnap', id: C.P[b][0].id, top: seen })).toBeNull();
    } finally {
      CB_CLOCK.now = null;
    }
    expect(C.pile.at(-2)).not.toBe(seen);
    cardsOk(C);
  });
});

describe('Cabo: mehr Zeit für Fähigkeiten', () => {
  it('gibt nach dem Ablegen einer Karte mit Fähigkeit 10 s dazu, ohne die Uhr neu zu starten', () => {
    expect(CB_POWER_SECS).toBe(10);
    const { st, C } = table(9);
    st.rules.turnSecs = 20;
    const a = cur(st);
    const t0 = clockTurn(st);
    expect(t0).toMatchObject({ ids: [a], extra: 0 });
    nextDraw(C, (x) => cbPower(x, undefined) === 'peek');
    act(st, a, { type: 'cbdraw', from: 'deck' });
    expect(clockTurn(st)).toMatchObject({ key: t0.key, extra: 0 });
    act(st, a, { type: 'cbdiscard' });
    expect(C.power?.kind).toBe('peek');
    expect(clockTurn(st)).toMatchObject({ key: t0.key, extra: CB_POWER_SECS * 1000 });
    act(st, a, { type: 'cbpeek', id: C.P[a][0].id });
    const t1 = clockTurn(st);
    expect(t1.key).not.toBe(t0.key);
    expect(t1.extra).toBe(0);
    // Ohne Fähigkeit gibt es nichts dazu
    const b = cur(st);
    nextDraw(C, (x) => !cbPower(x, undefined));
    act(st, b, { type: 'cbdraw', from: 'deck' });
    act(st, b, { type: 'cbdiscard' });
    expect(clockTurn(st).extra).toBe(0);
  });
  it('die Uhr beim Gastgeber verlängert sich um die 10 s, ohne neu zu beginnen', () => {
    vi.useFakeTimers();
    try {
      resetClock();
      const { st, C } = table(9);
      st.rules.turnSecs = 20;
      const a = cur(st);
      hostClock(st, 0);
      const until0 = CLOCK.until;
      nextDraw(C, (x) => cbPower(x, undefined) === 'peek');
      act(st, a, { type: 'cbdraw', from: 'deck' });
      act(st, a, { type: 'cbdiscard' });
      hostClock(st, 0);
      expect(CLOCK.until - until0).toBe(CB_POWER_SECS * 1000);
      // Nochmal zeichnen gibt nichts doppelt dazu
      hostClock(st, 0);
      expect(CLOCK.until - until0).toBe(CB_POWER_SECS * 1000);
    } finally {
      resetClock();
      vi.useRealTimers();
    }
  });
});

describe('Cabo-Schalter „offen liegen“', () => {
  it('steht im Original an, aus bleibt die Karte von der Ablage verdeckt und alle merken sie sich', () => {
    expect(DEFAULT_RULES.cb.open).toBe(true);
    const { st, C } = table(10, { open: false });
    const a = cur(st);
    const b = other(st);
    const top = C.pile.at(-1)!;
    const slot = C.P[a][1];
    const n0 = st.n;
    expect(act(st, a, { type: 'cbdraw', from: 'pile', into: [slot.id] })).toBeNull();
    expect(slot.c).toBe(top);
    expect(slot.up).toBeUndefined();
    expect(st.log.filter((e) => e.n > n0).find((e) => e.k === 'cbswap')).not.toHaveProperty('up');
    // Wer sie genommen hat, kennt sie, die anderen haben sie auf der Ablage gesehen
    for (const id of Object.keys(C.P)) expect(C.know[id]?.[slot.id]?.c).toBe(top);
    const vb = viewFor(st, b);
    expect(vb.cb?.P[a].find((s) => s.id === slot.id)).toEqual({ id: slot.id });
    // Eine KI an b sieht ihr Wissen, ein Mensch nicht
    expect(viewFor(st, b, true).cb?.know?.[slot.id]?.c).toBe(top);
    expect(vb.cb?.know).toBeUndefined();
    cardsOk(C);
  });

  it('Blindtausch: offen wandert mit, aus kommt die offene Karte verdeckt an, Strafen bleiben offen', () => {
    for (const open of [true, false]) {
      const { st, C } = table(11, { open });
      const a = cur(st);
      const b = other(st);
      // Falscher Tausch von zwei ungleichen Karten: offen plus Strafkarte, auch ohne „offen liegen“
      const [x, y] = C.P[a];
      if (cbVal(x.c) === cbVal(y.c)) {
        const i = C.deck.findIndex((c) => cbVal(c) !== cbVal(y.c));
        [x.c, C.deck[i]] = [C.deck[i], x.c];
      }
      act(st, a, { type: 'cbdraw', from: 'deck' });
      expect(act(st, a, { type: 'cbswap', ids: [x.id, y.id] })).toBeNull();
      expect([x.up, y.up]).toEqual([true, true]);
      // Wieder an a: Bube ziehen, ablegen und die offene Karte gegen eine von b tauschen
      st.turn = pIdx(st, a);
      nextDraw(C, (c) => cbPower(c, undefined) === 'swap');
      act(st, a, { type: 'cbdraw', from: 'deck' });
      act(st, a, { type: 'cbdiscard' });
      const moved = x.c;
      const theirs = C.P[b][0];
      expect(act(st, a, { type: 'cbblind', id: x.id, to: b, oid: theirs.id })).toBeNull();
      expect(theirs.c).toBe(moved);
      if (open) expect(theirs.up).toBe(true);
      else {
        expect(theirs.up).toBeUndefined();
        for (const id of Object.keys(C.P)) expect(C.know[id]?.[theirs.id]?.c).toBe(moved);
      }
      expect(y.up).toBe(true);
      cardsOk(C);
    }
  });

  it('daneben geschnappt liegt auch ohne „offen liegen“ offen', () => {
    const { st, C } = table(12, { open: false, snap: true });
    const b = other(st);
    const top = C.pile.at(-1)!;
    const miss = C.P[b].find((s) => cbVal(s.c) !== cbVal(top))!;
    expect(act(st, b, { type: 'cbsnap', id: miss.id, top })).toBeNull();
    expect(miss.up).toBe(true);
  });
});

describe('Cabo-KI beim Schnappen', () => {
  it('bemerkt eine passende Karte etwa drei von vier Mal und entscheidet je Zug stabil', () => {
    expect(SNAP_SEEN).toBe(0.75);
    const { st, C } = table(13, { snap: true });
    const b = other(st);
    st.players[pIdx(st, b)].bot = true;
    const seen = freshTop(C);
    giveTwin(C, b, seen);
    const slot = C.P[b][0];
    let snaps = 0;
    const N = 400;
    for (let t = 0; t < N; t++) {
      C.t = t;
      // Frisch angesehen, damit Vergessen nicht mitzählt
      (C.know[b] ??= {})[slot.id] = { c: slot.c, t };
      const v = viewFor(st, b, true);
      const a = botCabo(v);
      expect(botCabo(v)).toEqual(a);
      if (a?.type === 'cbsnap') snaps++;
    }
    expect(snaps / N).toBeGreaterThan(0.68);
    expect(snaps / N).toBeLessThan(0.82);
  });
});
