import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { CB_SHOW, cbMemoMs, cbShowMs, cbShowOrder, cbShowPlan } from '../../src/game/cabo-show';
import { CB_MEMO_MS, SH_WIN_MS } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { CaboResult, Card, LogEntry, LogInput, State } from '../../src/game/types';
import { rngF } from './helpers';

/** Ergebnis mit Summen je Platz, jede Hand mit `cards` Karten */
function res(sums: Record<string, number>, o: Partial<CaboResult> = {}, cards = 4): CaboResult {
  const hands = Object.fromEntries(Object.keys(sums).map((id) => [id, Array<Card>(cards).fill('H5')]));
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
const round: LogEntry = { n: 9, k: 'cbround', scores: {}, caller: null, ok: null, kami: null };

describe('Cabo-Zählshow: Fahrplan', () => {
  it('bis 4 Leute einzeln, rund 7 Sekunden bei vier Händen zu vier Karten samt Stempel', () => {
    const p = cbShowPlan(res({ a: 12, b: 3, c: 20, d: 8 }, { caller: 'b', ok: true }), false);
    expect(p.together).toBe(false);
    expect(p.ms).toBeGreaterThanOrEqual(6500);
    expect(p.ms).toBeLessThanOrEqual(7500);
    expect(p.stampAt).toBe(p.ms - CB_SHOW.stamp);
    // Karten eines Platzes nacheinander, Plätze lückenlos hintereinander
    const s = p.seats[0];
    expect(s.cards).toEqual([s.at, s.at + CB_SHOW.card, s.at + 2 * CB_SHOW.card, s.at + 3 * CB_SHOW.card]);
    p.seats.slice(1).forEach((x, i) => expect(x.at).toBe(p.seats[i].doneAt));
  });

  it('ab 5 Leuten drehen die Karten eines Platzes gleichzeitig, 10 bis 12 Sekunden zu acht', () => {
    const eight = cbShowPlan(res({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 }, { caller: 'a', ok: true }), false);
    expect(eight.together).toBe(true);
    expect(eight.ms).toBeGreaterThanOrEqual(10_000);
    expect(eight.ms).toBeLessThanOrEqual(12_000);
    eight.seats.forEach((s) => expect(new Set(s.cards)).toEqual(new Set([s.at])));
    expect(cbShowPlan(res({ a: 1, b: 2, c: 3, d: 4, e: 5 }), false).together).toBe(true);
  });

  it('mehr Karten dauern bis 4 Leute länger, ab 5 nicht', () => {
    const r4 = (n: number) => cbShowPlan(res({ a: 1, b: 2, c: 3, d: 4 }, {}, n), false).ms;
    expect(r4(6) - r4(4)).toBe(4 * 2 * CB_SHOW.card);
    const r5 = (n: number) => cbShowPlan(res({ a: 1, b: 2, c: 3, d: 4, e: 5 }, {}, n), false).ms;
    expect(r5(6)).toBe(r5(4));
  });

  it('Reihenfolge: mit Ruf aufsteigend und der Rufer zuletzt, ohne Ruf absteigend, Kamikaze ganz am Ende', () => {
    expect(cbShowOrder(res({ a: 12, b: 3, c: 20, d: 8 }, { caller: 'b' }))).toEqual(['d', 'a', 'c', 'b']);
    expect(cbShowOrder(res({ a: 12, b: 3, c: 20, d: 8 }))).toEqual(['c', 'a', 'd', 'b']);
    expect(cbShowOrder(res({ a: 12, b: 26, c: 20, d: 8 }, { caller: 'd', kami: 'b' }))).toEqual(['a', 'c', 'd', 'b']);
    // Gleichstand bleibt in Sitzreihenfolge
    expect(cbShowOrder(res({ a: 5, b: 5, c: 5 }, { caller: 'c' }))).toEqual(['a', 'b', 'c']);
  });

  it('ohne Rufer und ohne Kamikaze kein Stempel', () => {
    const p = cbShowPlan(res({ a: 1, b: 2 }), false);
    expect(p.stampAt).toBeNull();
    expect(p.ms).toBe(p.seats[1].doneAt + CB_SHOW.end);
  });

  it('beim Vorspulen, ohne cbround im Schub oder ohne Cabo-Ergebnis keine Show', () => {
    const r = res({ a: 1, b: 2 }, { caller: 'a', ok: true });
    expect(cbShowPlan(r, true).ms).toBe(0);
    expect(cbShowMs([round], r, true)).toBe(0);
    expect(cbShowMs([], r, false)).toBe(0);
    expect(cbShowMs([round], null, false)).toBe(0);
    expect(cbShowMs([round], r, false)).toBe(cbShowPlan(r, false).ms);
  });

  it('Gast rechnet nach JSON dieselbe Dauer wie der Gastgeber', () => {
    const r = res({ 'g-1': 9, h: 4, 'g-2': 9, 'g-3': 1, 'g-4': 30 }, { caller: 'h', ok: false });
    expect(cbShowPlan(JSON.parse(JSON.stringify(r)) as CaboResult, false)).toEqual(cbShowPlan(r, false));
  });
});

describe('Cabo-Merkpause', () => {
  function cabo(): State {
    const rng = rngF(5);
    const st = newState('h', 'Host');
    act(st, 'h', { type: 'game', game: 'cabo' }, rng);
    addPlayer(st, 'p1', 'Elfi');
    act(st, 'h', { type: 'start' }, rng);
    st.players[1].bot = true;
    st.phase = 'play';
    return st;
  }
  const L = (e: LogInput): LogEntry => ({ n: 1, ...e }) as LogEntry;

  it('nach Ansehen und Spionieren eines Menschen', () => {
    const st = cabo();
    expect(cbMemoMs(st, [L({ k: 'cbpeek', p: 'h', id: 0 })])).toBe(CB_MEMO_MS);
    expect(cbMemoMs(st, [L({ k: 'cbspy', p: 'h', to: 'p1', id: 0 })])).toBe(CB_MEMO_MS);
    expect(CB_MEMO_MS).toBe(2000);
  });

  it('nach dem letzten Ansehen zum Rundenbeginn nur, wenn ein Mensch als Letzter sah', () => {
    const st = cabo();
    const looks = [L({ k: 'cblook', p: 'p1', ids: [0, 1] }), L({ k: 'cblook', p: 'h', ids: [0, 1] })];
    expect(cbMemoMs(st, looks)).toBe(CB_MEMO_MS);
    expect(cbMemoMs(st, looks.slice().reverse())).toBe(0);
    st.phase = 'peek';
    expect(cbMemoMs(st, looks)).toBe(0);
  });

  it('nicht für die KI, nicht nach Ablauf der Uhr, nicht für Abwesende', () => {
    const st = cabo();
    expect(cbMemoMs(st, [L({ k: 'cbpeek', p: 'p1', id: 0 })])).toBe(0);
    expect(cbMemoMs(st, [L({ k: 'timeout', p: 'h' }), L({ k: 'cbpeek', p: 'h', id: 0 })])).toBe(0);
    st.players[0].away = true;
    expect(cbMemoMs(st, [L({ k: 'cbpeek', p: 'h', id: 0 })])).toBe(0);
  });

  it('lässt Shithead und die 4er-Sperre unberührt', () => {
    const st = cabo();
    st.game = 'shithead';
    expect(cbMemoMs(st, [L({ k: 'cbpeek', p: 'h', id: 0 })])).toBe(0);
    expect(cbMemoMs(st, [L({ k: 'shburn', p: 'h', four: true, cut: false, cnt: 4 })])).toBe(0);
    expect(SH_WIN_MS).toBe(2000);
  });
});
