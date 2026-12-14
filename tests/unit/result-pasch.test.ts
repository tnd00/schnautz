/*
 * Pasch-Ergebnisblatt (paSheet, Hub Stufe 3): Endstand mit Punkten, Bonus und Zusatzbonus, Krone beim Sieger, wer das
 * Stechen verliert, steht auf Platz 2. Ohne DOM.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { PA_BONUS, PA_FIELDS } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic, paTotal } from '../../src/game/pasch';
import { addLog, addPlayer, newState } from '../../src/game/state';
import type { LogInput, PaCard, PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { paSheet, paStiche } from '../../src/ui/pasch/sheet';
import { rngF, paSkipOpen } from './helpers';
import { ink } from '../../src/ui/ink';

registerLogic('pasch', paLogic);

const strip = (s: string): string => s.replace(/<[^>]+>/g, '');

afterEach(() => {
  App.me = '';
});

/** Drei Leute, alle Blöcke bis auf die Chance der letzten Person voll mit 0 */
function nearEnd(): State {
  const rng = rngF(1);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'pasch' }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 4, fill: false } }, rng);
  addPlayer(st, 'a', 'Anna');
  addPlayer(st, 'b', 'Bert');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  paSkipOpen(st, rng);
  const pa = st.pa as PaState;
  const full = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
  st.players.forEach((p) => (pa.P[p.id] = { ...full }));
  delete pa.P.b.chance;
  st.turn = st.players.findIndex((p) => p.id === 'b');
  pa.dice = [1, 1, 1, 1, 2];
  pa.roll = 1;
  return st;
}

/** Stechen bis zum Ende: Jede Person aus pa.s würfelt selbst */
function stichOut(st: State): void {
  const rng = rngF(9);
  for (let i = 0; i < 60 && st.phase === 'play' && st.pa?.s; i++)
    expect(act(st, st.players[st.turn].id, { type: 'paroll' }, rng)).toBeNull();
  expect(st.phase).toBe('over');
}

describe('Pasch-Blatt', () => {
  it('nur am Partieende, jede Platz-ID genau einmal, Sieger mit Krone als Schlüssel', () => {
    const st = nearEnd();
    const pa = st.pa as PaState;
    // h holt den Bonus oben, a einen weiteren Pasch
    Object.assign(pa.P.h, { n4: 16, n5: 20, n6: 30 });
    pa.P.a.chance = 30;
    pa.x.a = 50;
    App.me = 'b';
    expect(paSheet(viewFor(st, 'b'))).toBeNull();
    expect(act(st, 'b', { type: 'pascore', f: 'chance' }, rngF(2))).toBeNull();
    const s = paSheet(viewFor(st, 'b'))!;
    expect(s.rows.map((r) => r.id).sort()).toEqual(['a', 'b', 'h']);
    expect(s.key).toBe('h');
    expect(s.next).toBe('game');
    const h = s.rows.find((r) => r.id === 'h')!;
    expect(h).toMatchObject({ place: 1, hat: ink('crown'), tone: 'win', val: String(66 + PA_BONUS) });
    expect(strip(h.core)).toContain(`Bonus +${PA_BONUS}`);
    const a = s.rows.find((r) => r.id === 'a')!;
    expect(a).toMatchObject({ place: 2, val: '80' });
    expect(strip(a.core)).toContain('Pasche +50');
    const b = s.rows.find((r) => r.id === 'b')!;
    expect(b.place).toBe(3);
    expect(b.name).toBe('Du');
    expect(strip(b.core)).toBe('oben 0 von 63');
    expect(s.title).toContain('Host');
    expect(s.keyNote).toBeUndefined();
    // Platzfolge im Blatt wie im Endstand
    expect(s.rows.map((r) => r.place)).toEqual([1, 2, 3]);
  });

  it('Gleichstand vorn: Stechen im Urteil, wer verliert, steht auf Platz 2', () => {
    const st = nearEnd();
    const pa = st.pa as PaState;
    pa.P.h.chance = 20;
    pa.P.a.chance = 20;
    App.me = 'a';
    expect(act(st, 'b', { type: 'pascore', f: 'chance' }, rngF(7))).toBeNull();
    expect(st.phase).toBe('play');
    stichOut(st);
    const v = viewFor(st, 'a');
    const s = paSheet(v)!;
    const w = st.winner!;
    const lost = w === 'h' ? 'a' : 'h';
    expect(s.key).toBe(w);
    expect(s.rows.find((r) => r.id === lost)).toMatchObject({ place: 2 });
    expect(strip(s.rows.find((r) => r.id === lost)!.core)).toContain('Stechen verloren');
    expect(s.rows.find((r) => r.id === 'b')).toMatchObject({ place: 3 });
    expect(strip(s.keyNote ?? '')).toMatch(
      /^Gleichstand bei 20 Punkten\. (Das Stechen|Nach \d+ Runden Stechen) gewinn/,
    );
    expect(paTotal(pa.P[w], 0)).toBe(20);
  });

  it('langer Name im Titel wird zu „Partie entschieden!“, ich selbst gewinne mit „Du“', () => {
    const st = nearEnd();
    const pa = st.pa as PaState;
    st.players.find((p) => p.id === 'a')!.name = 'WWWWWWWWWWWWWWWW';
    pa.P.a.chance = 30;
    App.me = 'h';
    expect(act(st, 'b', { type: 'pascore', f: 'chance' }, rngF(3))).toBeNull();
    expect(strip(paSheet(viewFor(st, 'h'))!.title)).toBe('Partie entschieden!');
    App.me = 'a';
    const mine = paSheet(viewFor(st, 'a'))!;
    expect(strip(mine.title)).toBe('Du gewinnst!');
    expect(mine.taunt?.good).toBe(true);
  });

  it('mehrere Runden Stechen zählen, auch mit Würfen und Chat dazwischen', () => {
    const st = nearEnd();
    for (const e of [
      { k: 'paroll', p: 'h', d: [1, 2, 3, 4, 5], r: 1, s: true },
      { k: 'paroll', p: 'a', d: [5, 4, 3, 2, 1], r: 1, s: true },
      { k: 'pastich', d: { h: [1, 2, 3, 4, 5], a: [5, 4, 3, 2, 1] } },
      { k: 'paroll', p: 'h', d: [6, 6, 6, 6, 6], r: 1, s: true },
      { k: 'pastich', d: { h: [6, 6, 6, 6, 6], a: [1, 1, 1, 1, 1] } },
      { k: 'paend', p: 'h' },
    ] satisfies LogInput[])
      addLog(st, e);
    expect(paStiche(viewFor(st, 'h')).map((e) => Object.keys(e.d).length)).toEqual([2, 2]);
  });
});
