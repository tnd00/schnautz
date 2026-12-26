/*
 * Zusatzregeln bei Durak (2.33): Kartenzahl, Nachbarn, erster Angriff, Trumpf zeigen und kleinster Trumpf unter den
 * Stapel. Hier steht, was jede Regel bedeutet. Zufällig gemischt laufen sie in zusatzregeln.test.ts.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { dkLow, dkWaiting } from '../../src/game/durak';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, DkRules, DkState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, rngF } from './helpers';

function table(n: number, dk: Partial<DkRules>): { st: State; D: DkState } {
  const rng = rngF(5);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'durak' });
  act(st, 'h', { type: 'rules', rules: { turnSecs: 20, seats: Math.max(4, n), dk } });
  for (let i = 1; i < n; i++) assert.equal(addPlayer(st, `p${i}`, `P${i}`), null);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  assert.ok(st.dk);
  return { st, D: st.dk };
}

/** Feste Lage: Trumpf Herz, h greift p1 an, schon ein Angriff abgewehrt */
function lay(hands: Record<string, Card[]>, dk: Partial<DkRules>, deck: Card[] = []): { st: State; D: DkState } {
  const { st, D } = table(Object.keys(hands).length, dk);
  Object.assign(D, {
    trump: deck[0] ?? 'H6',
    deck,
    P: hands,
    att: 'h',
    def: 'p1',
    limit: Math.min(6, hands.p1!.length),
  });
  D.discard = 2;
  D.size = 36;
  st.turn = 0;
  return { st, D };
}

const put = (...cards: Card[]): Action => ({ type: 'dkattack', idx: [], cards });
const push = (...cards: Card[]): Action => ({ type: 'dktransfer', idx: [], cards });
const beat = (ac: Card, c: Card): Action => ({ type: 'dkdefend', a: 0, i: 0, ac, c });
const go = (st: State, ...moves: [string, Action][]): void => {
  for (const [pid, a] of moves) assert.equal(act(st, pid, a), null, `${pid}: ${JSON.stringify(a)}`);
};

describe('Kartenzahl', () => {
  it.each([
    [2, 24, 24],
    [4, 24, 24],
    [5, 24, 36],
    [6, 36, 36],
    [7, 36, 52],
    [7, 24, 52],
    [2, 52, 52],
    [6, 0, 36],
    [7, 0, 52],
  ])('%i Leute mit Wahl %i spielen mit %i Karten', (n, deck, size) => {
    const { D } = table(n, { deck });
    const all = [...D.deck, ...Object.values(D.P).flat()];
    expect(D.size).toBe(size);
    expect(new Set(all).size).toBe(size);
    for (const h of Object.values(D.P)) expect(h).toHaveLength(6);
    if (size === 24) expect(all.some((c) => /^[CSHD][2-8]$/.test(c))).toBe(false);
  });
});

describe('Nur Nachbarn legen nach', () => {
  const hands = (): Record<string, Card[]> => ({
    h: ['C7', 'CK', 'SK'],
    p1: ['C8', 'D9', 'S9'],
    p2: ['D7', 'DK', 'DA'],
    p3: ['S7', 'S8', 'SA'],
  });

  it('wer nicht neben dem Verteidiger sitzt, darf nicht nachlegen und wird nicht abgewartet', () => {
    const { st } = lay(hands(), { near: true });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')]);
    expect(dkWaiting(st)).toEqual(['h', 'p2']);
    expect(codeOf(act(st, 'p3', put('S7')))).toBe('dk.notNear');
    expect(codeOf(act(st, 'p3', { type: 'dkpass' }))).toBe('dk.notNear');
    expect(botDecide(viewFor(st, 'p3'), rngF(1), 'normal')).toBeNull();
    // Passen beide Nachbarn, ist der Angriff vorbei, auch wenn p3 noch etwas hätte
    go(st, ['h', { type: 'dkpass' }], ['p2', { type: 'dkpass' }]);
    expect(st.log.some((e) => e.k === 'dkbito')).toBe(true);
  });

  it('nach dem Weiterschieben zählen die neuen Nachbarn', () => {
    const { st, D } = lay({ ...hands(), p1: ['H7', 'D9', 'S9'] }, { near: true, transfer: true });
    go(st, ['h', put('C7')], ['p1', push('H7')]);
    expect(D.def).toBe('p2');
    expect(codeOf(act(st, 'h', put('CK')))).toBe('dk.notNear');
    go(st, ['p3', put('S7')]);
  });

  it('wer fertig ist, zählt nicht als Nachbar', () => {
    const { st, D } = lay({ ...hands(), p2: [] }, { near: true });
    D.finished = ['p2'];
    go(st, ['h', put('C7')], ['p3', put('S7')]);
  });
});

describe('Erster Angriff höchstens 5', () => {
  it('gilt, bis ein Angriff abgewehrt ist, auch nach dem Aufnehmen', () => {
    const { st, D } = table(3, { five: true });
    expect(D.limit).toBe(5);
    go(st, [D.att, { type: 'dkattack', idx: [0] }], [D.def, { type: 'dktake' }]);
    for (const id of dkWaiting(st)) go(st, [id, { type: 'dkpass' }]);
    expect(D.discard).toBe(0);
    expect(D.bout).toBe(2);
    expect(D.limit).toBe(5);
    D.discard = 2;
    go(st, [D.att, { type: 'dkattack', idx: [0] }], [D.def, { type: 'dktake' }]);
    for (const id of dkWaiting(st)) go(st, [id, { type: 'dkpass' }]);
    expect(D.limit).toBe(6);
  });

  it('gilt auch beim Weiterschieben', () => {
    const six: Card[] = ['C8', 'C9', 'C10', 'CB', 'CD', 'CK'];
    const { st, D } = lay({ h: ['C7', 'S7'], p1: ['D7', 'S8'], p2: six }, { five: true, transfer: true });
    D.discard = 0;
    go(st, ['h', put('C7')], ['p1', push('D7')]);
    expect(D.limit).toBe(5);
  });
});

describe('Trumpf zeigen', () => {
  const hands = (): Record<string, Card[]> => ({ h: ['C7', 'CK'], p1: ['H7', 'D9'], p2: ['C8'] });

  it('gibt den Angriff weiter, die Karte bleibt auf der Hand', () => {
    const { st, D } = lay(hands(), { transfer: true, show: true });
    go(st, ['h', put('C7')]);
    // Legen ginge nicht, p2 hat nur eine Karte. Zeigen geht, denn auf dem Tisch kommt nichts dazu
    expect(codeOf(act(structuredClone(st), 'p1', push('H7')))).toBe('dk.nextShort');
    go(st, ['p1', { type: 'dkshow' }]);
    expect(D.def).toBe('p2');
    expect(D.limit).toBe(1);
    expect(D.P.p1).toEqual(['H7', 'D9']);
    expect(D.table).toHaveLength(1);
    expect(st.log.at(-1)).toMatchObject({ k: 'dktransfer', p: 'p1', cards: [], show: 'H7', to: 'p2' });
  });

  it('geht je Angriff nur einmal, im nächsten wieder', () => {
    const { st, D } = lay({ h: ['C7', 'S7', 'CK'], p1: ['H7', 'D9', 'S9'] }, { transfer: true, show: true });
    go(st, ['h', put('C7')], ['p1', { type: 'dkshow' }], ['h', push('S7')]);
    expect(D.def).toBe('p1');
    expect(codeOf(act(st, 'p1', { type: 'dkshow' }))).toBe('dk.shown');
    go(st, ['p1', { type: 'dktake' }]);
    if (dkWaiting(st).includes('h') && D.table.length) go(st, ['h', { type: 'dkpass' }]);
    expect(D.shown).toBeUndefined();
  });

  it('nennt sonst den Grund', () => {
    const off = lay(hands(), { transfer: true }).st;
    go(off, ['h', put('C7')]);
    expect(codeOf(act(off, 'p1', { type: 'dkshow' }))).toBe('dk.showOff');
    const { st } = lay({ ...hands(), p1: ['S7', 'C9'] }, { transfer: true, show: true });
    expect(codeOf(act(st, 'p1', { type: 'dkshow' }))).toBe('dk.tableEmpty');
    go(st, ['h', put('C7')]);
    expect(codeOf(act(st, 'h', { type: 'dkshow' }))).toBe('dk.notDefender');
    expect(codeOf(act(st, 'p1', { type: 'dkshow' }))).toBe('dk.showNone');
    const late = lay({ ...hands(), p1: ['H7', 'C9'] }, { transfer: true, show: true }).st;
    go(late, ['h', put('C7')]);
    late.dk!.table[0]!.d = 'C8';
    expect(codeOf(act(late, 'p1', { type: 'dkshow' }))).toBe('dk.transferLate');
  });

  it('die KI zeigt lieber, als den Trumpf herzugeben, außer sie wird damit fertig', () => {
    const { st } = lay({ ...hands(), p2: ['C8', 'S8', 'D8'] }, { transfer: true, show: true }, ['HA', 'S6']);
    go(st, ['h', put('C7')]);
    for (let s = 1; s < 20; s++) expect(botDecide(viewFor(st, 'p1'), rngF(s), 'normal')).toEqual({ type: 'dkshow' });
    const end = lay({ h: ['C7', 'CK'], p1: ['H7'], p2: ['C8', 'S8'] }, { transfer: true, show: true }).st;
    go(end, ['h', put('C7')]);
    expect(botDecide(viewFor(end, 'p1'), rngF(1), 'normal')).toEqual({ type: 'dktransfer', idx: [0] });
  });
});

describe('Kleinster Trumpf unter den Stapel', () => {
  const hands = (): Record<string, Card[]> => ({ h: ['C7', 'CK'], p1: ['D9', 'S9'], p2: ['C8', 'H6'] });

  it('tauscht jederzeit gegen die offene Karte und ändert weder Zug noch Uhr', () => {
    const { st, D } = lay(hands(), { six: true }, ['HK', 'S6']);
    go(st, ['h', put('C7')]);
    const vorher = { turn: st.turn, uhr: clockTurn(st).key, tisch: structuredClone(D.table) };
    go(st, ['p2', { type: 'dksix' }]);
    expect(D.P.p2).toEqual(['C8', 'HK']);
    expect(D.deck).toEqual(['H6', 'S6']);
    expect(D.trump).toBe('H6');
    expect({ turn: st.turn, uhr: clockTurn(st).key, tisch: D.table }).toEqual(vorher);
    expect(st.log.at(-1)).toMatchObject({ k: 'dksix', p: 'p2', give: 'H6', got: 'HK' });
    expect(codeOf(act(st, 'p2', { type: 'dksix' }))).toBe('dk.sixNone');
  });

  it('meint den kleinsten Trumpf des Decks', () => {
    const D = { trump: 'HK' as Card };
    expect([24, 36, 52].map((size) => dkLow({ ...D, size }))).toEqual(['H9', 'H6', 'H2']);
  });

  it('nennt sonst den Grund', () => {
    expect(codeOf(act(lay(hands(), {}, ['HK']).st, 'p2', { type: 'dksix' }))).toBe('dk.sixOff');
    expect(codeOf(act(lay(hands(), { six: true }, ['HK']).st, 'h', { type: 'dksix' }))).toBe('dk.sixNone');
    expect(codeOf(act(lay(hands(), { six: true }).st, 'p2', { type: 'dksix' }))).toBe('dk.sixGone');
  });

  it('die KI tauscht, sobald sie dran ist', () => {
    const { st } = lay({ ...hands(), h: ['C7', 'H6'], p2: ['C8', 'CK'] }, { six: true }, ['HK', 'S6']);
    expect(botDecide(viewFor(st, 'h'), rngF(3), 'normal')).toEqual({ type: 'dksix' });
  });
});
