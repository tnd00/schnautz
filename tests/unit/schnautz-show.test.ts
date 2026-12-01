import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { finishRound } from '../../src/game/schnautz';
import { SZ_SHOW, szShowMs, szShowOrder, szShowPlan } from '../../src/game/schnautz-show';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, SchnautzResult, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF, schnautzResult } from './helpers';

/** Ergebnis mit Werten je Platz in Sitzreihenfolge */
function res(vals: Record<string, number>, o: Partial<SchnautzResult> = {}): SchnautzResult {
  const ids = Object.keys(vals);
  const min = Math.min(...Object.values(vals));
  const losers = ids.filter((id) => vals[id] === min);
  return {
    reason: 'knock',
    by: null,
    knocker: ids[0],
    hands: Object.fromEntries(ids.map((id) => [id, ['H7', 'S8', 'C9']])),
    vals: Object.fromEntries(ids.map((id) => [id, { v: vals[id], kind: 'normal', suit: 'H' }])),
    losers,
    changes: Object.fromEntries(losers.map((id) => [id, { n: 1, to: 'life' }])),
    round: 1,
    ...o,
  };
}
const result: LogEntry = { n: 9, k: 'result', reason: 'knock', by: 'b', changes: {}, tie: false, names: {} };

describe('Schnautz-Rundenende: Fahrplan', () => {
  it('reihum ab dem Klopfer in Sitzreihenfolge, 0,4 s je Platz', () => {
    const r = res({ a: 20, b: 29, c: 19, d: 25 }, { knocker: 'c' });
    expect(szShowOrder(r)).toEqual(['c', 'd', 'a', 'b']);
    const p = szShowPlan(r, false);
    expect(p.hot).toBe(false);
    expect(p.liftAt).toBeNull();
    expect(p.seats.map((s) => s.id)).toEqual(['c', 'd', 'a', 'b']);
    p.seats.forEach((s, i) => expect(s.at).toBe(SZ_SHOW.lead + i * SZ_SHOW.seat));
    // Nach dem letzten Platz blinkt 💔, dann fliegt das Leben, dann steht das Banner
    expect(p.blinkAt).toBe(p.seats[3].at + SZ_SHOW.seat + SZ_SHOW.tail);
    expect(p.flyAt).toBe(p.blinkAt! + SZ_SHOW.blink);
    expect(p.bannerAt).toBe(p.flyAt! + SZ_SHOW.fly);
    expect(p.ms).toBe(p.bannerAt + SZ_SHOW.banner);
    // Rund 6 bis 7 Sekunden zu viert, zu acht unter 9
    expect(p.ms).toBeGreaterThanOrEqual(6000);
    expect(p.ms).toBeLessThanOrEqual(7000);
    const eight = szShowPlan(res({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8 }), false);
    expect(eight.ms).toBeLessThan(9000);
  });

  it('bei 31 und Feuer heben sich die Karten statt reihum, danach drehen alle anderen zugleich', () => {
    for (const reason of ['schnautz', 'feuer'] as const) {
      const r = res({ a: 20, b: 31, c: 19 }, { reason, by: 'b', knocker: 'a' });
      const p = szShowPlan(r, false);
      expect(p.hot).toBe(true);
      expect(p.liftAt).toBe(SZ_SHOW.lead);
      expect(p.seats).toEqual([
        { id: 'b', at: SZ_SHOW.lead },
        { id: 'c', at: SZ_SHOW.lead + SZ_SHOW.lift },
        { id: 'a', at: SZ_SHOW.lead + SZ_SHOW.lift },
      ]);
      expect(p.blinkAt).toBe(SZ_SHOW.lead + SZ_SHOW.lift + SZ_SHOW.rest + SZ_SHOW.tail);
    }
  });

  it('ohne Verlierer kein Blinken und kein Flug, das Banner kommt gleich', () => {
    const p = szShowPlan(res({ a: 20, b: 20 }, { losers: [], changes: {} }), false);
    expect(p.blinkAt).toBeNull();
    expect(p.flyAt).toBeNull();
    expect(p.bannerAt).toBe(SZ_SHOW.lead + 2 * SZ_SHOW.seat + SZ_SHOW.tail);
  });

  it('keine Show beim Vorspulen, beim Gehen oder ohne Rundenende im Schub', () => {
    const r = res({ a: 20, b: 29 });
    expect(szShowPlan(r, true).ms).toBe(0);
    expect(szShowPlan({ ...r, reason: 'quit' }, false).ms).toBe(0);
    expect(szShowMs([result], r, false)).toBe(szShowPlan(r, false).ms);
    expect(szShowMs([result], r, true)).toBe(0);
    expect(szShowMs([{ n: 3, k: 'knock', p: 'a' }], r, false)).toBe(0);
    expect(szShowMs([result], null, false)).toBe(0);
    // Ein Cabo-Ergebnis ist kein Schnautz-Ergebnis
    expect(szShowMs([result], { reason: 'cabo' } as never, false)).toBe(0);
  });

  it('Gastgeber und Gast rechnen nach dem JSON-Rundlauf denselben Fahrplan', () => {
    const rng = rngF(4);
    const st: State = newState('h', 'Host');
    for (const id of ['g1', 'g2', 'g3']) addPlayer(st, id, id.toUpperCase());
    act(st, 'h', { type: 'rules', rules: { turnSecs: 0, dealerChoice: false } }, rng);
    act(st, 'h', { type: 'start' }, rng);
    st.knocker = 'g2';
    st.hands = { h: ['H7', 'S8', 'C9'], g1: ['HA', 'HK', 'H9'], g2: ['DA', 'DK', 'D8'], g3: ['S7', 'C8', 'D9'] };
    const before = st.n;
    finishRound(st, 'knock', 'g2');
    const fresh = st.log.filter((e) => e.n > before);
    const host = szShowPlan(schnautzResult(st), false);
    const v = JSON.parse(JSON.stringify(viewFor(st, 'g3'))) as ReturnType<typeof viewFor>;
    const guest = szShowPlan(v.result as SchnautzResult, false);
    expect(guest).toEqual(host);
    expect(host.seats.map((s) => s.id)).toEqual(['g2', 'g3', 'h', 'g1']);
    expect(szShowMs(fresh, v.result, false)).toBe(host.ms);
  });
});
