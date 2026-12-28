/* Rausschmiss: die Härtefälle zu Regel 7, 8 und 9 mit jeder Zusatzregel (raus-faelle.ts), dazu die Folgen im Ganzen */
import { describe, expect, it, vi } from 'vitest';
import { raFeld } from '../../src/game/raus';
import type { RaRules } from '../../src/game/raus-typen';
import { FAELLE } from './raus-faelle';
import { darf, dran, letzter, ra, stell, tisch, wirf, zieh } from './raus-tisch';

// Der Abend kennt das Spiel erst mit dem Gerüst, dann fällt das hier weg
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: vi.fn() }));

const regeln = (s: string): Partial<RaRules> => {
  const w = s.split(' ').filter(Boolean);
  const i = w.indexOf('figs');
  return {
    ...(i >= 0 ? { figs: Number(w[i + 1]) } : {}),
    ...Object.fromEntries(w.filter((x) => ['zwang', 'haus', 'tor', 'sechs'].includes(x)).map((x) => [x, true])),
  };
};

describe('Härtefälle', () => {
  it('die Liste ist vollständig angekommen', () => expect(FAELLE).toHaveLength(83));

  it.each(FAELLE)('%s: zu %i, %s | %s | %s', (_nr, n, r, meine, fremde, wuerfe, wurf, kann, danach, fliegt) => {
    const R = regeln(r);
    const st = tisch(n, R);
    const S = ra(st);
    const figs = R.figs ?? 3;
    const ring = S.ids.length * S.L;
    const stelle = (x: string): number => (x === 'w' ? -1 : x[0] === 'Z' ? S.W + Number(x.slice(1)) - 1 : Number(x));
    const wer = (b: string): string => `p${b.charCodeAt(0) - 64}`;
    const P: Record<string, number[]> = Object.fromEntries(S.ids.map((id) => [id, Array(figs).fill(-1)]));
    P.h = meine.split(' ').map(stelle);
    for (const f of fremde.split(' ').filter(Boolean)) {
      const id = wer(f[0]);
      const x = (Number(f.slice(1)) - S.ids.indexOf(id) * S.L + ring) % ring;
      expect(x, `${f} liegt auf dem Weg dieser Person`).toBeLessThan(S.W);
      P[id][P[id].indexOf(-1)] = x;
    }
    stell(st, P);
    expect(S.left, 'Würfe').toBe(wuerfe);
    wirf(st, wurf);

    const soll = kann === 'nichts' ? [] : kann.split(' ');
    if (soll.length) {
      const da = S.P.h.slice();
      expect(
        [...new Set(darf(st).map((i) => da[i]))].sort((a, b) => a - b),
        'darf',
      ).toEqual(soll.map(stelle).sort((a, b) => a - b));
      zieh(st, da.indexOf(stelle(soll[0])));
      const e = letzter(st, 'ramove');
      const [b, ...wohin] = fliegt.split(' ');
      expect(e.to, 'fliegt').toBe(b ? wer(b) : undefined);
      if (e.to) {
        const x = S.P[e.to][e.j!];
        expect(x < 0 ? 'heim' : `auf ${raFeld(S, e.to, x)}`).toBe(wohin.join(' '));
      }
    } else expect(letzter(st, 'raroll').no, 'nichts').toBe(true);
    expect(st.phase === 'over' ? 'Ende' : dran(st) === 'h' ? `ich ${S.left}` : 'weiter', 'danach').toBe(danach);
  });
});

describe('Regel 7, 8 und 9 nacheinander', () => {
  /** Würfelt der Reihe nach und zieht, was gehen muss */
  const folge = (n: number, wuerfe: number[]): { P: number[]; am: string } => {
    const st = tisch(n);
    stell(st, { h: [-1, -1, -1] });
    for (const x of wuerfe) {
      expect(dran(st)).toBe('h');
      wirf(st, x);
      const [i] = ra(st).pick ? darf(st) : [];
      if (i !== undefined) zieh(st, i);
    }
    return {
      P: ra(st)
        .P.h.slice()
        .sort((a, b) => b - a),
      am: dran(st),
    };
  };
  it.each([
    ['R1', 2, [2, 5, 6, 6, 6, 3], [6, 3, -1]],
    ['R2', 2, [1, 2, 3], [-1, -1, -1]],
    ['R3', 2, [6, 4], [4, -1, -1]],
    ['R4', 8, [6, 6, 6, 6, 1], [12, 1, -1]],
  ] as const)('%s', (_nr, n, wuerfe, P) => expect(folge(n, [...wuerfe])).toEqual({ P: [...P], am: 'p1' }));
});
