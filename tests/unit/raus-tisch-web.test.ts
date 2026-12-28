/* Rausschmiss am Web-Tisch ohne Browser: Was das Zeichnen schreibt und was zwischen zwei Ständen läuft */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { raMoves, raOf, raRules } from '../../src/game/raus';
import { RA_SHOW } from '../../src/game/constants';
import { raShowMs } from '../../src/game/clock';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import '../../src/ui/raus/index';
import { App } from '../../src/ui/app';
import { raReset, raSync } from '../../src/ui/raus/fx';
import { ablauf, RF } from '../../src/ui/raus/logic';
import { raSpecBase } from '../../src/ui/raus/table';
import { ra, stell, tisch, wirf, zieh } from './raus-tisch';

const sicht = (st: State, me = 'h'): View => {
  const v = viewFor(st, me);
  Object.assign(App, { me, view: v });
  return v;
};
const zaehl = (html: string, re: RegExp): number => html.match(re)?.length ?? 0;
const mitte = (v: View): string => raSpecBase.center(v)!.stacks[0].body;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  raReset();
  vi.useRealTimers();
});

describe('Zeichnen', () => {
  for (let n = 2; n <= 8; n++)
    it(`${n} Leute: jedes Feld, jede Figur und jeder Warteplatz steht genau einmal da`, () => {
      const st = tisch(n);
      const S = ra(st);
      stell(st, { h: [3, S.W + 1, -1] });
      const v = sicht(st);
      const alle = mitte(v) + v.players.map((p) => (p.id === 'h' ? '' : raSpecBase.seat(v, p)!.body)).join('');
      const m = raSpecBase.me(v)!;
      const html = alle + ('rows' in m ? m.rows : '');
      const orte = [...html.matchAll(/data-o="([^"]+)"/g)].map((x) => x[1]);
      expect(new Set(orte).size).toBe(orte.length);
      expect(orte).toHaveLength(n * S.L + n * 3 * 2);
      const figs = [...html.matchAll(/data-fig="([^"]+)"/g)].map((x) => x[1]);
      expect(new Set(figs).size).toBe(n * 3);
      expect(figs).toHaveLength(n * 3);
      expect(zaehl(mitte(v), / tor /g)).toBe(n);
    });

  it('wen mein Zug träfe, trägt ein Kreuz, und nur bei mir', () => {
    const st = tisch(2);
    stell(st, { h: [ra(st).L - 2, 8, -1], p1: [0, 5, -1] });
    expect(mitte(sicht(st))).not.toContain('opfer');
    wirf(st, 2);
    expect([...mitte(sicht(st)).matchAll(/ opfer [^>]*data-fig="([^"]+)"/g)].map((x) => x[1])).toEqual(['p1:f0']);
    expect(mitte(sicht(st, 'p1'))).not.toContain('opfer');
  });

  it('leuchtet genau dort, wohin ich ziehen kann, und nur solange ich muss', () => {
    const st = tisch(4);
    stell(st, { h: [3, 8, -1] });
    expect(zaehl(mitte(sicht(st)), / hin"/g)).toBe(0);
    expect(mitte(sicht(st))).toContain('rabecher pacup dran');
    wirf(st, 2);
    const v = sicht(st);
    const n = raMoves(raOf(v)!, raRules(v), 'h', 2).length;
    expect(n).toBe(2);
    expect(zaehl(mitte(v), / hin"/g)).toBe(n);
    expect(zaehl(mitte(v), / kann"/g)).toBe(n);
    expect(mitte(v)).not.toContain('pacup dran');
    // Die anderen sehen meine Wahl, können aber nichts antippen
    expect(mitte(sicht(st, 'p1'))).not.toContain('data-act');
  });
});

describe('Ablauf', () => {
  /** Ich werfe p1 raus, der vor meiner Figur steht */
  function rauswurf(): { st: State; prev: View; v: View } {
    const st = tisch(2);
    stell(st, { h: [ra(st).L - 2, -1, -1], p1: [0, -1, -1] });
    const prev = sicht(st);
    wirf(st, 2);
    zieh(st, 0);
    return { st, prev, v: sicht(st) };
  }
  const neu = (prev: View, v: View) => v.log.filter((e) => e.n > prev.log.at(-1)!.n);

  it('läuft Feld für Feld und wirft erst raus, wenn die Figur ankommt', () => {
    const { prev, v } = rauswurf();
    const a = ablauf(raOf(prev)!, neu(prev, v));
    expect(a.ms).toBe(raShowMs(neu(prev, v)));
    expect(a.wuerfe).toEqual([{ t: 0, x: 2 }]);
    const L = raOf(v)!.L;
    expect(a.wege.get('h:f0')).toEqual([
      { t: RA_SHOW.roll, ort: `ring:${L - 2}` },
      { t: RA_SHOW.roll + RA_SHOW.step, ort: `ring:${L - 1}` },
      { t: RA_SHOW.roll + 2 * RA_SHOW.step, ort: `ring:${L}` },
    ]);
    expect(a.wege.get('p1:f0')).toEqual([
      { t: RA_SHOW.roll + 2 * RA_SHOW.step, ort: `ring:${L}` },
      { t: a.ms, ort: 'p1:warte:0', flug: true },
    ]);
  });

  it('verrät Wurf und Züge erst, wenn alles steht', () => {
    const { prev, v, st } = rauswurf();
    raSync(prev, v, neu(prev, v));
    expect(mitte(v)).toMatch(/luft[^>]*data-fig="h:f0"/);
    expect(mitte(v)).toContain(`data-n="${raOf(prev)!.d}"`);
    vi.advanceTimersByTime(RF.bis - Date.now() + 1);
    expect(mitte(v)).toContain('data-n="2"');
    // Mein nächster Wurf: Bis der Würfel liegt, leuchtet nichts
    raReset();
    stell(st, { h: [3, 8, -1], p1: [5, -1, -1] });
    const p2 = sicht(st);
    wirf(st, 2);
    const v2 = sicht(st);
    raSync(p2, v2, neu(p2, v2));
    expect(mitte(v2)).not.toMatch(/ (hin|kann)"/);
    vi.advanceTimersByTime(RA_SHOW.roll + 1);
    expect(mitte(v2)).toMatch(/ hin"/);
  });

  it('eine Ansicht ohne Zug, etwa ein Chat, hält den laufenden Ablauf nicht an', () => {
    const { prev, v } = rauswurf();
    raSync(prev, v, neu(prev, v));
    const { bis } = RF;
    raSync(v, v, []);
    expect(RF.bis).toBe(bis);
    expect(RF.luft.size).toBe(2);
  });
});
