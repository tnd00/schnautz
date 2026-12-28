import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES } from '../../src/game/constants';
import { GL_ALL, glCheck, glFalse, glFive, glFlip, glJudge, glKind, glPlaces, glStart } from '../../src/game/glocke';
import type { GlLog, GlState } from '../../src/game/glocke-typen';
import { pruef, wuerfel } from './glocke-netz';

const R = DEFAULT_RULES.gl;
const arten = (l: GlLog[] | string): string[] => (typeof l === 'string' ? [l] : l.map((e) => e.k));

/** Ein Tisch mit festen offenen Karten, der Rest liegt verdeckt bei allen */
function tisch(o: Record<string, string[]>, n?: Record<string, number>): GlState {
  const ids = Object.keys(o);
  const S = glStart(ids, ids[0]);
  const offen = Object.values(o).flat().length;
  let rest = GL_ALL.length - offen - Object.values(n ?? {}).reduce((a, b) => a + b, 0);
  for (const id of ids) {
    S.P[id].o = [...o[id]];
    S.P[id].n = n?.[id] ?? 0;
  }
  const frei = ids.filter((id) => n?.[id] === undefined);
  for (let i = 0; rest > 0; i++, rest--) S.P[frei[i % frei.length]].n++;
  S.t = 10;
  S.ab = 5;
  if (glFive(S)) S.five = 10;
  pruef(S);
  return S;
}

describe('Karten', () => {
  it('sind 56, je Motiv 14, keine doppelt', () => {
    expect(GL_ALL).toHaveLength(56);
    expect(new Set(GL_ALL).size).toBe(56);
    expect(GL_ALL.filter((c) => glKind(c).s === 'a').map((c) => glKind(c).n)).toEqual([
      1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 5,
    ]);
  });

  it('werden möglichst gleich verteilt', () => {
    for (let n = 2; n <= 8; n++) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const S = glStart(ids, 'p1');
      pruef(S);
      const z = ids.map((id) => S.P[id].n);
      expect(Math.max(...z) - Math.min(...z)).toBeLessThanOrEqual(1);
      expect(S.turn).toBe('p1');
    }
  });
});

describe('Umdrehen', () => {
  it('geht reihum und deckt die eigene Karte zu', () => {
    const S = glStart(['a', 'b'], 'a');
    const rng = wuerfel(1);
    glFlip(S, 'a', rng);
    glFlip(S, 'b', rng);
    glFlip(S, 'a', rng);
    expect(S.P.a.o).toHaveLength(2);
    expect(S.P.a.n).toBe(26);
    expect(S.turn).toBe('b');
    expect(S.t).toBe(4);
  });

  it('überspringt, wer keine verdeckte Karte mehr hat', () => {
    const S = tisch({ a: ['a11'], b: ['b11'], c: ['c11'] }, { b: 0 });
    glFlip(S, 'a', wuerfel(2));
    expect(S.turn).toBe('c');
  });

  it('hat niemand mehr verdeckte Karten, ist nur dran, wer offene hat: Nach dem Umdrehen liegt immer eine Karte da', () => {
    // Nach einem Gleichstand kann jemand ganz ohne Karten dasitzen und ist trotzdem noch dabei
    const S = tisch({ a: ['a11'], b: [], c: GL_ALL.slice(1, -1) }, { a: 1, b: 0, c: 0 });
    glFlip(S, 'a', wuerfel(2));
    expect(S.turn).toBe('c');
    expect(arten(glFlip(S, 'c', wuerfel(3)))).toEqual(['glre', 'glcard']);
    pruef(S);
  });

  it('dreht alle offenen Stapel um, wenn niemand mehr verdeckte Karten hat', () => {
    const halb = GL_ALL.length / 2;
    const S = tisch({ a: GL_ALL.slice(0, halb), b: GL_ALL.slice(halb) });
    const l = glFlip(S, 'a', wuerfel(3));
    pruef(S);
    expect(arten(l)).toEqual(['glre', 'glcard']);
    expect([S.P.a.n, S.P.b.n]).toEqual([halb - 1, halb]);
  });

  it('verteilt die Mitte neu, wenn dort alles liegt', () => {
    const S = tisch({ a: [], b: [], c: [] });
    S.pot = [...GL_ALL];
    for (const P of Object.values(S.P)) P.n = 0;
    glFlip(S, 'a', wuerfel(4));
    pruef(S);
    expect(S.pot).toEqual([]);
    expect([S.P.a.n, S.P.b.n, S.P.c.n]).toEqual([18, 19, 18]);
  });
});

describe('Eine Fünf', () => {
  it('zählt über mehrere Karten und nur obenauf, genau fünf', () => {
    expect(glFive(tisch({ a: ['a31'], b: ['a21'] }))).toBe(true);
    expect(glFive(tisch({ a: ['a31'], b: ['a21', 'b11'] }))).toBe(false);
    expect(glFive(tisch({ a: ['a31'], b: ['a31'.replace('1', '2')] }))).toBe(false);
    expect(glFive(tisch({ a: ['a51'], b: ['b11'] }))).toBe(true);
  });

  it('behält ihr erstes Bild, solange sie liegen bleibt, und gilt zugedeckt noch für späte Schläge', () => {
    const S = tisch({ a: ['a31'], b: ['a21'], c: ['b11'] });
    S.turn = 'c';
    // c deckt nur die eigene Karte zu: Mal bleibt die Fünf liegen, mal ist sie weg
    const nach = (five: boolean): GlState => {
      for (let seed = 1; ; seed++) {
        const T = structuredClone(S);
        glFlip(T, 'c', wuerfel(seed));
        if (!!T.five === five) return T;
      }
    };
    expect(nach(true).five).toBe(10);
    const T = nach(false);
    expect(T.was).toBe(10);
    expect(glCheck(T, 'a', { bild: 10 })).toBe('five');
    expect(glCheck(T, 'a', { bild: 11 })).toBe('false');
    expect(glCheck(T, 'a', { bild: 4 })).toBe('late');
  });
});

describe('Urteil', () => {
  it('gibt alle offenen Stapel samt Mitte, wer leer ist, scheidet aus', () => {
    const S = tisch({ a: ['a31', 'b11'], b: ['b41'], c: ['c11', 'c21'], d: ['d11'] }, { c: 0, a: 3 });
    S.pot = [];
    S.five = 10;
    const l = glJudge(S, R, { win: 'a', ms: 700, lead: 40 });
    pruef(S);
    expect(l).toEqual([
      { k: 'glwin', p: 'a', cnt: 6, ms: 700, lead: 40 },
      { k: 'glout', p: 'c' },
    ]);
    expect(S.P.a.n).toBe(9);
    expect(S.turn).toBe('a');
    expect(glCheck(S, 'b', { bild: 10 })).toBe('late');
  });

  it('gleichzeitig: Der Haufen bleibt liegen, niemand scheidet aus, der nächste holt alles', () => {
    const S = tisch({ a: ['a31'], b: ['a21'], c: ['c11'] }, { a: 0 });
    const l = glJudge(S, R, { tie: ['a', 'b'], ms: 800 });
    pruef(S);
    expect(l).toEqual([{ k: 'gltie', ps: ['a', 'b'], cnt: 3, ms: 800 }]);
    expect(S.P.a.out).toBeUndefined();
    expect(S.turn).not.toBe('a');
    glFlip(S, S.turn, wuerfel(5));
    const w = glJudge(S, R, { win: 'a', ms: 600 });
    expect(w[0]).toEqual({ k: 'glwin', p: 'a', cnt: 4, ms: 600, pot: 3, bare: true });
    expect(S.pot).toEqual([]);
  });

  it('nach dem letzten Haufen ist Schluss, vorher wird er angesagt', () => {
    const S = tisch({ a: ['a51'], b: ['b11'] });
    S.won = R.hauls - 2;
    expect(arten(glJudge(S, R, { win: 'a', ms: 700 }))).toEqual(['glwin', 'gllast']);
    expect(S.over).toBeUndefined();
    glFlip(S, 'a', wuerfel(6));
    glJudge(S, R, { win: 'b', ms: 700 });
    expect(S.over).toBe(true);
  });

  it('sind von mehreren nur noch zwei dabei, kommt ein letzter Haufen', () => {
    const S = tisch({ a: ['a51'], b: ['b11'], c: ['c11'] }, { c: 0 });
    expect(arten(glJudge(S, R, { win: 'a', ms: 700 }))).toEqual(['glwin', 'glout', 'gllast']);
    glFlip(S, 'a', wuerfel(7));
    glJudge(S, R, { win: 'a', ms: 700 });
    expect(S.over).toBe(true);
    expect(glPlaces(S)).toEqual({ a: 1, b: 2, c: 3 });
  });
});

describe('Falsch gehauen', () => {
  it('kostet je eine Karte an alle anderen, pro Bild nur einmal', () => {
    const S = tisch({ a: ['a11'], b: ['b11'], c: ['c11'] });
    const vor = [S.P.a.n, S.P.b.n, S.P.c.n];
    expect(glCheck(S, 'b', { bild: 10 })).toBe('false');
    expect(glFalse(S, R, 'b')).toEqual([{ k: 'glfalse', p: 'b', who: ['c', 'a'] }]);
    pruef(S);
    expect([S.P.a.n, S.P.b.n, S.P.c.n]).toEqual([vor[0] + 1, vor[1] - 2, vor[2] + 1]);
    expect(glCheck(S, 'b', { bild: 10 })).toBe('late');
  });

  it('kostet nichts, solange nichts offen liegt: Der Haufen ist gerade weg', () => {
    const S = tisch({ a: ['a11'], b: [], c: [] });
    expect(glCheck(S, 'b', { bild: 10 })).toBe('false');
    // Der leere Tisch nach dem Urteil ist Bild `ab`. Er zählt auch dann nicht, wenn dort gerade die nächste Karte liegt
    expect(glCheck(S, 'b', { bild: S.ab })).toBe('late');
  });

  it('mit zu wenigen Karten bekommen nur die Nächsten eine', () => {
    const S = tisch({ a: ['a11'], b: ['b11'], c: ['c11'] }, { b: 1 });
    expect(glFalse(S, R, 'b')[0]).toEqual({ k: 'glfalse', p: 'b', who: ['c'] });
    expect(S.P.b.out).toBeUndefined();
  });

  it('ohne verdeckte Karte ist man raus, der offene Stapel bleibt liegen', () => {
    const S = tisch({ a: ['a11'], b: ['b11'], c: ['c11'], d: ['d11'] }, { b: 0 });
    S.turn = 'b';
    expect(arten(glFalse(S, R, 'b'))).toEqual(['glfalse', 'glout']);
    pruef(S);
    expect(S.P.b.o).toEqual(['b11']);
    expect(S.turn).toBe('c');
    expect(glCheck(S, 'b', { bild: 10 })).toBe('late');
  });

  it('im letzten Duell bekommt das Gegenüber den ganzen Haufen', () => {
    const S = tisch({ a: ['a11', 'a21'], b: ['b11'] });
    S.won = R.hauls - 1;
    expect(glFalse(S, R, 'a')).toEqual([{ k: 'glfalse', p: 'a', who: ['b'], cnt: 3 }]);
    pruef(S);
    expect(S.over).toBe(true);
    expect(glPlaces(S)).toEqual({ a: 2, b: 1 });
  });
});

it('gleich viele Karten teilen sich den Platz, wer später ausscheidet, steht davor', () => {
  const S = tisch({ a: [], b: [], c: [], d: [] }, { a: 28, b: 28, c: 0, d: 0 });
  S.P.c.out = 2;
  S.P.d.out = 1;
  expect(glPlaces(S)).toEqual({ a: 1, b: 1, c: 3, d: 4 });
});
