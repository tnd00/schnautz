/* Rausschmiss am Web-Tisch ohne Browser: Was das Zeichnen schreibt und was zwischen zwei Ständen läuft */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { raMoves, raOf, raRules } from '../../src/game/raus';
import { RA_SHOW } from '../../src/game/constants';
import { raShowMs } from '../../src/game/clock';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import '../../src/ui/raus/index';
import { App, watch } from '../../src/ui/app';
import { raPlan } from '../../src/ui/raus/ceremony';
import { raReset, raSync } from '../../src/ui/raus/fx';
import { ablauf, RF } from '../../src/ui/raus/logic';
import type { MeModel } from '../../src/ui/table/types';
import { note, raSpecBase, raStatus } from '../../src/ui/raus/table';
import { dran, ra, stell, tisch, wirf, zieh } from './raus-tisch';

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

  it('nach der zweiten Partie ist nur deren Letzter der Stubenhocker, nicht auch der aus der ersten', () => {
    const st = tisch(3);
    st.log.push({ k: 'raend', p: 'p1', last: 'h', n: ++st.n } as never, { k: 'game', g: 2, n: ++st.n } as never);
    st.log.push({ k: 'raend', p: 'h', last: 'p2', n: ++st.n } as never);
    st.phase = 'over';
    const schild = (ich: string): (string | undefined)[] => {
      const v = sicht(st, ich);
      return v.players.map((p) => raSpecBase.seat(v, p)?.tag?.kind);
    };
    expect(schild('p1')).toEqual([undefined, undefined, 'loser']);
    const hoert = (ich: string): boolean => raPlan.nach!.wer(sicht(st, ich));
    expect(['h', 'p1', 'p2'].map(hoert)).toEqual([false, false, true]);
  });

  it('wen mein Zug träfe, trägt ein Kreuz, und nur bei mir', () => {
    const st = tisch(2);
    stell(st, { h: [ra(st).L - 2, 8, -1], p1: [0, 5, -1] });
    expect(mitte(sicht(st))).not.toContain('opfer');
    wirf(st, 2);
    expect([...mitte(sicht(st)).matchAll(/ opfer [^>]*data-fig="([^"]+)"/g)].map((x) => x[1])).toEqual(['p1:f0']);
    // Das Kreuz liegt als eigenes Zeichen auf demselben Feld
    const feld = / opfer (ral\S+)"/.exec(mitte(sicht(st)))?.[1];
    expect([...mitte(sicht(st)).matchAll(/"rakreuz (\S+)"/g)].map((x) => x[1])).toEqual([feld]);
    expect(mitte(sicht(st, 'p1'))).not.toContain('opfer');
    expect(mitte(sicht(st, 'p1'))).not.toContain('rakreuz');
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
    // Mein nächster Wurf trifft p1: Bis der Würfel liegt, leuchtet nichts und niemand trägt ein Kreuz
    raReset();
    stell(st, { h: [ra(st).L - 2, 8, -1], p1: [0, -1, -1] });
    const p2 = sicht(st);
    wirf(st, 2);
    const v2 = sicht(st);
    raSync(p2, v2, neu(p2, v2));
    expect(mitte(v2)).not.toMatch(/ (hin|kann)"|opfer|rakreuz/);
    vi.advanceTimersByTime(RA_SHOW.roll + 1);
    expect(mitte(v2)).toMatch(/ hin"/);
    expect(mitte(v2)).toContain('rakreuz');
  });

  const ich = (v: View) => raSpecBase.me(v) as MeModel;
  const platz = (v: View, id: string) =>
    raSpecBase.seat(
      v,
      v.players.find((p) => p.id === id)!,
    )!;

  it('Wurf ohne Zug: Bis der Würfel liegt, nennt nichts die nächste Person', () => {
    const st = tisch(2);
    // Alle warten und es ist der letzte Wurf: Mit einer 3 geht nichts
    stell(st, { h: [-1, -1, -1] });
    ra(st).left = 1;
    const prev = sicht(st, 'p1');
    const vorher = raStatus(prev).main;
    wirf(st, 3);
    expect(dran(st)).toBe('p1');
    const v = sicht(st, 'p1');
    raSync(prev, v, neu(prev, v));
    const zu = raSpecBase.held!(v)!;
    expect(zu.clock).toBeNull();
    expect(raStatus(zu)).toMatchObject({ main: vorher, sub: '' });
    expect(platz(zu, 'h')).toMatchObject({ st: ['turn'], tag: { kind: 'turn' } });
    expect(note(v)).toBe('');
    expect(ich(v).st).toEqual([]);
    expect(mitte(v)).not.toContain('<button');
    vi.advanceTimersByTime(RF.bis - Date.now() + 1);
    expect(raSpecBase.held!(v)).toBeNull();
    expect(raStatus(v).main).not.toBe(vorher);
    expect(note(v)).not.toBe('');
    expect(platz(v, 'h').st).toEqual([]);
    expect(ich(v).st).toEqual(['turn']);
  });

  it('Vorleser hören das neue Feld erst, wenn die Figur dort steht', () => {
    const { prev, v } = rauswurf();
    const sagt = (x: View): string[] => [ich(x).say, platz(x, 'p1').say];
    const vorher = sagt(prev);
    raSync(prev, v, neu(prev, v));
    expect([ich(v).say, platz(raSpecBase.held!(v)!, 'p1').say]).toEqual(vorher);
    vi.advanceTimersByTime(RF.bis - Date.now() + 1);
    const nachher = sagt(v);
    expect(nachher[0]).not.toBe(vorher[0]);
    expect(nachher[1]).not.toBe(vorher[1]);
  });

  it('zeichnet die App, hält das Web nichts zurück', () => {
    const { prev, v } = rauswurf();
    watch.scene = () => true;
    raSync(prev, v, neu(prev, v));
    delete watch.scene;
    expect(RF.bis).toBe(0);
    expect(raSpecBase.held!(v)).toBeNull();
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
