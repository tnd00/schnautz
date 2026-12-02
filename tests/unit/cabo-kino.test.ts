/*
 * Cabo-Kino (src/ui/cabo/kino.ts): Zeitpunkte der Zählshow ohne DOM, dazu Wertzeile, letzte Runde und „noch 8“ am
 * Tisch (src/ui/render/cabo.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { CB_SHOW, cbShowPlan } from '../../src/game/cabo-show';
import { addPlayer, newState } from '../../src/game/state';
import type { CaboResult, Card, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { landAt, sumAt } from '../../src/ui/cabo/kino';
import { climbAt } from '../../src/ui/ceremony-kino';
import { cbSpec } from '../../src/ui/render/cabo';
import { rngF } from './helpers';

function res(hands: Record<string, Card[]>, o: Partial<CaboResult> = {}): CaboResult {
  const v = (c: Card) => (c.endsWith('5') ? 5 : 1);
  const sums = Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.reduce((a, c) => a + v(c), 0)]));
  return {
    reason: 'cabo',
    sums,
    scores: { ...sums },
    totals: { ...sums },
    caller: null,
    ok: null,
    kami: null,
    resets: [],
    hands,
    names: {},
    ...o,
  };
}

afterEach(() => {
  App.me = '';
});

describe('Zählshow: Summe und Punkte nach Fahrplan', () => {
  const four = res({ a: ['H5', 'HA', 'H5'], b: ['HA', 'HA', 'HA'], c: ['H5', 'H5', 'H5'], d: ['HA', 'H5', 'HA'] });

  it('bis 4 Leute zählt die Summe Karte für Karte, vor der ersten Karte gibt es keine', () => {
    const p = cbShowPlan(four, false);
    const s = p.seats.find((x) => x.id === 'a')!;
    expect(sumAt(p, four, 'a', s.at - 1)).toBeNull();
    expect(sumAt(p, four, 'a', s.at)).toBe(5);
    expect(sumAt(p, four, 'a', s.at + CB_SHOW.card)).toBe(6);
    expect(sumAt(p, four, 'a', s.sumAt)).toBe(11);
  });

  it('ab 5 Leuten erst nach der Drehung und dann hoch bis zur vollen Summe', () => {
    const five = res({ ...four.hands, e: ['H5', 'H5', 'HA'] });
    const p = cbShowPlan(five, false);
    const s = p.seats.find((x) => x.id === 'e')!;
    expect(sumAt(p, five, 'e', s.at + CB_SHOW.flip - 1)).toBeNull();
    expect(sumAt(p, five, 'e', s.at + CB_SHOW.flip)).toBe(0);
    expect(sumAt(p, five, 'e', s.sumAt)).toBe(11);
  });

  it('Punkte landen nach der Summe, beim Rufer mit dem Stempel, bei Kamikaze alle erst mit der Pointe', () => {
    const called = { ...four, caller: 'b', ok: true };
    const p = cbShowPlan(called, false);
    const a = p.seats.find((x) => x.id === 'a')!;
    expect(landAt(p, called, 'a')).toBeGreaterThan(a.sumAt);
    expect(landAt(p, called, 'a')).toBeLessThan(a.doneAt);
    expect(landAt(p, called, 'b')).toBeGreaterThan(p.stampAt!);
    expect(landAt(p, called, 'b')).toBeLessThanOrEqual(p.ms);
    const kami = { ...four, kami: 'c' };
    const k = cbShowPlan(kami, false);
    for (const id of ['a', 'b', 'd']) expect(landAt(k, kami, id)).toBeGreaterThan(k.stampAt!);
  });

  it('mit der Hausregel −1 zählt der rote König beim Aufdecken −1', () => {
    const r = res({ a: ['HK', 'H5'], b: ['HA', 'HA'] });
    const p = cbShowPlan(r, false);
    const s = p.seats.find((x) => x.id === 'a')!;
    const { rules } = newState('h', 'H');
    const minus = { rules: { ...rules, cb: { ...rules.cb, minus: true } } };
    expect(sumAt(p, r, 'a', s.sumAt)).toBe(5);
    expect(sumAt(p, r, 'a', s.sumAt, minus)).toBe(4);
  });
});

/** Cabo zu dritt, alle haben angesehen */
function play(seed = 3): State {
  const rng = rngF(seed);
  const st = newState('h', 'H');
  addPlayer(st, 'a', 'Anna');
  addPlayer(st, 'b', 'Bert');
  act(st, 'h', { type: 'game', game: 'cabo' }, rng);
  act(st, 'h', { type: 'start' }, rng);
  for (const p of st.players) act(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id].slice(0, 2).map((s) => s.id) });
  return st;
}

describe('Tisch: letzte Runde und noch 8', () => {
  it('nach dem Ruf trägt, wer noch darf, „letzter Zug“, wer schon war, ist abgehakt', () => {
    const st = play();
    const C = st.cb!;
    const ids = st.players.map((p) => p.id);
    C.cabo = ids[0];
    C.left = [ids[2]];
    st.turn = 1;
    App.me = ids[0];
    const v = viewFor(st, ids[0]);
    const tag = (id: string) =>
      cbSpec.seat(
        v,
        v.players.find((p) => p.id === id)!,
      )?.tag;
    expect(tag(ids[2])?.text).toBe('letzter Zug');
    st.turn = 2;
    C.left = [ids[2]];
    const w = viewFor(st, ids[0]);
    expect(
      cbSpec.seat(
        w,
        w.players.find((p) => p.id === ids[1])!,
      )?.tag?.text,
    ).toBe('✓ letzter Zug');
  });

  it('ab 15 Punkten vor dem Ziel ein Sticker „noch n“ an der Kachel, sonst nicht', () => {
    const st = play();
    st.players[1].cbp = 92;
    st.players[2].cbp = 40;
    App.me = 'h';
    const v = viewFor(st, 'h');
    const val = (id: string) =>
      cbSpec.seat(
        v,
        v.players.find((p) => p.id === id)!,
      )?.value ?? '';
    expect(val('a')).toContain('noch 8');
    expect(val('b')).not.toContain('noch');
  });

  it('Anlauf der Krönung: wer auf 100 landet und auf 50 fällt, zeigt unterwegs die 100', () => {
    expect(climbAt(90, null, 112, 0.5)).toBe(101);
    expect(climbAt(90, 100, 50, 0)).toBe(90);
    expect(climbAt(90, 100, 50, 0.5)).toBe(100);
    expect(climbAt(90, 100, 50, 1)).toBe(50);
  });
});
