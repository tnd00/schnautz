/* Gier: Härtefälle aus docs/spiele/gier-faelle.md im Swift-Repo, soweit sie den Kern betreffen. Nummern wie dort */
import { describe, expect, it, vi } from 'vitest';
import { botGier } from '../../src/bots/gier';
import { GI_BRAKE, giAll } from '../../src/game/gier-karten';
import { giLogic } from '../../src/game/gier';
import type { State, View } from '../../src/game/types';
import { rngF } from './helpers';
import {
  arten,
  dran,
  frisch,
  gi,
  gib,
  kommt,
  lage,
  liegt,
  log,
  nein,
  nimm,
  pruef,
  stopp,
  tisch,
  wuerfel,
  zug,
} from './gier-tisch';

// Der Abend kennt das Spiel erst mit dem Gerüst, dann fällt das hier weg
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: vi.fn() }));

const nimmAlle = (st: State, karten: string): void => karten.split(' ').forEach((k) => nimm(st, k));

describe('Verschachtelter Nachschlag', () => {
  it('N1: B gibt C, C gibt A, danach ist B dran', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'drei');
    gib(st, 'p1');
    nimmAlle(st, 'drei z1 z2');
    gib(st, 'p2');
    nimmAlle(st, 'drei z3 z4');
    gib(st, 'h');
    nimmAlle(st, 'z8 z9 z10');
    expect(dran(st)).toBe('p1');
    expect(gi(st).todo).toEqual([]);
    pruef(st);
  });

  it('N2: B geht mit dem ersten Feierabend selbst, der zweite trifft C ohne Frage', () => {
    const st = tisch(3, 'z5 z6 z7');
    stopp(st);
    nimm(st, 'drei');
    gib(st, 'p1');
    nimmAlle(st, 'heim heim z1');
    gib(st, 'p1');
    expect(lage(st, 'p2')).toBe('done');
    expect(gi(st).res?.pts).toEqual({ h: 5, p1: 7, p2: 7 });
  });

  it('N3: C schickt B heim, B verteilt den eigenen Feierabend trotzdem noch', () => {
    const st = tisch(4, 'z5 z6 z7 z8');
    nimm(st, 'drei');
    gib(st, 'p1');
    nimmAlle(st, 'drei heim z1');
    gib(st, 'p2');
    nimmAlle(st, 'heim z2 z3');
    gib(st, 'p1');
    expect(lage(st, 'p1')).toBe('done');
    expect(dran(st)).toBe('p1');
    expect(gi(st).ask?.to).toEqual(['h', 'p2', 'p3']);
    gib(st, 'p3');
    // Der Zug war der von h, p1 ist fertig
    expect(dran(st)).toBe('p2');
  });

  it('N4 bis N6: das Schwein im Nachschlag, die gerettete Karte zählt als eine von drei', () => {
    const vier = tisch(3, 'z5 z6 z7');
    nimm(vier, 'schwein');
    nimm(vier, 'drei');
    gib(vier, 'h');
    nimm(vier, 'schwein');
    gib(vier, 'p2');
    expect(gi(vier).P.p2.pig).toBeTruthy();
    expect(gi(vier).todo).toMatchObject([{ k: 'take', p: 'h', left: 2 }]);

    const fuenf = tisch(3, 'z5 z6 z7');
    nimm(fuenf, 'drei');
    gib(fuenf, 'p1');
    nimmAlle(fuenf, 'schwein z6 z6');
    expect(lage(fuenf, 'p1')).toBe('bust');
    expect(dran(fuenf)).toBe('p2');

    const sechs = tisch(3, 'z5 z6 z7');
    nimm(sechs, 'drei');
    gib(sechs, 'p1');
    nimmAlle(sechs, 'z1 schwein z6');
    expect(lage(sechs, 'p1')).toBe('in');
    expect(liegt(sechs, 'p1')).toBe('z6 z1');
    expect(dran(sechs)).toBe('p1');
  });

  it('N7: die siebte Zahl im zweiten Nachschlag, der offene Feierabend gilt als gespielt', () => {
    const st = tisch(3, 'z0 z11 z12');
    nimm(st, 'drei');
    gib(st, 'h');
    nimmAlle(st, 'drei heim z1');
    gib(st, 'h');
    nimmAlle(st, 'z2 z3 z4');
    gib(st, 'p2');
    stopp(st);
    nimm(st, 'drei');
    // Allein übrig: trifft von selbst
    nimmAlle(st, 'heim z5 z6');
    expect(gi(st).res).toMatchObject({ all: 'h', pts: { h: 36, p1: 11, p2: 12 } });
    expect(gi(st).used.filter((c) => c.startsWith('heim'))).toHaveLength(2);
    pruef(st);
  });

  it('N8: allein übrig ist Aufhören drei Karten lang weg, dann wieder da', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'z1');
    stopp(st);
    nimm(st, 'drei');
    for (const k of ['z2', 'z3', 'p2']) {
      expect(nein(st, { type: 'gistop' })).toBe('gi.serving');
      nimm(st, k);
    }
    stopp(st);
    expect(gi(st).res?.pts).toEqual({ h: 13, p1: 6 });
  });
});

describe('Start der Runde', () => {
  it('S1: beide ohne Karte, zweimal Feierabend, null für alle', () => {
    const st = tisch(2, 'heim');
    gib(st, 'p1');
    nimm(st, 'heim');
    expect(gi(st).res?.pts).toEqual({ h: 0, p1: 0 });
    giLogic.nextRound(st, kommt(st, 'z1 z2'));
    expect(gi(st).start).toBe('p1');
  });

  it('S2: Wer beginnt, geht beim Austeilen heim, dann ist die nächste Person dran', () => {
    const st = tisch(3, 'heim');
    gib(st, 'h', 'z6 z7');
    expect(dran(st)).toBe('p1');
  });

  it('S3 und S5: fliegt beim Austeilen jemand raus, bekommen die anderen genau eine Karte', () => {
    const st = tisch(4, 'z5 drei');
    gib(st, 'h');
    // Ein neuer Gastgeber hat nur den Stand
    const neu = JSON.parse(JSON.stringify(st)) as State;
    nimm(neu, 'z5 z7 z8');
    expect(lage(neu, 'h')).toBe('bust');
    expect(['p1', 'p2', 'p3'].map((id) => liegt(neu, id))).toEqual(['', 'z7', 'z8']);
    expect(dran(neu)).toBe('p1');
    pruef(neu);
  });

  it('S4: die Wahl beim Austeilen trifft die KI, danach geht es weiter statt von vorn', () => {
    const st = tisch(3, 'z5 heim');
    st.players[1].bot = true;
    const a = botGier({ ...st, me: 'p1' } as unknown as View, rngF(1), 'normal');
    if (a?.type !== 'gipick') throw new Error('keine Wahl');
    // O10: h hat eine Karte, die anderen beiden noch nicht
    expect(a.to).toBe('h');
    gib(st, a.to, 'z7');
    expect(liegt(st, 'h')).toBe('z5');
    expect(liegt(st, 'p2')).toBe('z7');
  });

  it('S6: das zweite Schwein darf an jemanden ohne Karte gehen', () => {
    const st = tisch(4, 'drei');
    gib(st, 'h');
    nimmAlle(st, 'schwein z1');
    nimm(st, 'schwein');
    expect(gi(st).ask?.to).toEqual(['p1', 'p2', 'p3']);
    gib(st, 'p3', 'z6 z7 z8');
    expect(gi(st).P.p3).toMatchObject({ c: [expect.stringMatching(/^z8/)], pig: expect.any(String) });
  });
});

it('O10: die KI schickt niemanden ohne Karte heim, solange es ein anderes Ziel gibt', () => {
  // p3 liegt weit vorn und hat noch nichts, ohne die Regel träfe es p3
  const st = tisch(4, 'z12 z11 heim');
  Object.assign(gi(st).sum, { p3: 150 });
  expect(gi(st).ask?.to).toEqual(['h', 'p1', 'p2', 'p3']);
  const wahl = (lvl: 'weak' | 'normal' | 'strong', seed: number): string => {
    const a = botGier({ ...st, me: 'p2' } as unknown as View, wuerfel(seed), lvl);
    return a?.type === 'gipick' ? a.to : 'keine';
  };
  for (const lvl of ['weak', 'normal', 'strong'] as const)
    for (let seed = 1; seed <= 20; seed++) expect(['h', 'p1']).toContain(wahl(lvl, seed));
  // Hat niemand eine Karte, darf es jeden treffen
  const leer = tisch(3, 'heim');
  expect(botGier({ ...leer, me: 'h' } as unknown as View, wuerfel(1), 'normal')).toMatchObject({ type: 'gipick' });
});

describe('KI kurz vor dem Ziel', () => {
  const lage3 = (sum: Record<string, number>): State => {
    const st = tisch(3, 'z9 z10 z11');
    Object.assign(gi(st).sum, sum);
    return st;
  };
  const ki = (st: State, seed: number) => botGier({ ...st, me: dran(st) } as unknown as View, wuerfel(seed), 'strong');

  it('GK1: Feierabend schenkt niemandem den Sieg, sich selbst schon', () => {
    const st = lage3({ h: 20, p1: 195, p2: 90 });
    nimm(st, 'heim');
    for (let seed = 1; seed <= 20; seed++) expect(ki(st, seed)).not.toMatchObject({ to: 'p1' });
    const ich = lage3({ h: 195, p1: 20, p2: 90 });
    nimm(ich, 'heim');
    for (let seed = 1; seed <= 20; seed++) expect(ki(ich, seed)).toMatchObject({ to: 'h' });
    // Zu zweit bleibt nur man selbst
    const zwei = tisch(2, 'z9 z10');
    Object.assign(gi(zwei).sum, { p1: 195 });
    nimm(zwei, 'heim');
    for (let seed = 1; seed <= 20; seed++) expect(ki(zwei, seed)).toMatchObject({ to: 'h' });
  });

  it('GK2: gleichauf über dem Ziel hört die KI bei hohem Risiko auf, dahinter nie', () => {
    const st = tisch(2, 'z9 z10');
    nimmAlle(st, 'z12');
    stopp(st);
    nimmAlle(st, 'z11 z8 z7');
    // h hat 47 vor sich, p1 ist fertig
    Object.assign(gi(st).sum, { h: 163, p1: 200 });
    expect(ki(st, 1)).toMatchObject({ type: 'gistop' });
    Object.assign(gi(st).sum, { h: 162 });
    expect(ki(st, 1)).toMatchObject({ type: 'gidraw' });
  });
});

describe('Ende und Geheimes', () => {
  it('E1: Wer über dem Ziel gleichauf liegt, kann in der Zusatzrunde noch überholt werden', () => {
    const st = tisch(3, 'z5 z5 z1');
    Object.assign(gi(st).sum, { h: 205, p1: 205, p2: 189 });
    for (let i = 0; i < 3; i++) stopp(st);
    expect(st.phase).toBe('end');
    expect(gi(st).sum).toEqual({ h: 210, p1: 210, p2: 190 });
    giLogic.nextRound(st, kommt(st, 'z12 z11 z10'));
    // p1 beginnt: p1 und h fliegen raus, p2 sammelt 41
    nimm(st, 'z12');
    nimm(st, 'z12');
    nimm(st, 'z10');
    nimm(st, 'p10');
    nimm(st, 'z8');
    stopp(st);
    expect(gi(st).sum).toEqual({ h: 210, p1: 210, p2: 231 });
    expect(st.winner).toBe('p2');
    // h und p1 teilen sich den letzten Platz, den Titel bekommt also niemand
    expect(log(st).at(-1)).toMatchObject({ k: 'giend', w: 'p2' });
    expect(log(st).at(-1)).not.toHaveProperty('p');
  });

  it('O12: nach 25 Runden gewinnt die höchste Summe, auch wenn niemand das Ziel hat', () => {
    const st = tisch(3, 'z5 z6 z7', { goal: 300 });
    gi(st).r = GI_BRAKE;
    for (let i = 0; i < 3; i++) stopp(st);
    expect(st.phase).toBe('over');
    expect(log(st).at(-1)).toMatchObject({ k: 'giend', p: 'h', w: 'p2' });
  });

  it('die nächste Karte steht nirgends: Derselbe Stand gibt mit anderem Zufall eine andere Karte', () => {
    const st = frisch(4, 5);
    const zieh = (zahl: number): string => {
      const kopie = JSON.parse(JSON.stringify(st)) as State;
      zug(kopie, dran(kopie), { type: 'gidraw' }, () => zahl);
      return log(kopie, st.n).find((e) => e.k === 'gicard')!.c;
    };
    expect(new Set([0.05, 0.2, 0.4, 0.6, 0.8, 0.95].map(zieh)).size).toBeGreaterThan(3);
    expect(Object.keys(gi(st)).sort()).toEqual(['P', 'after', 'deal', 'r', 'start', 'sum', 't', 'todo', 'used']);
  });

  it('jede Karte im Stapel kommt gleich oft', () => {
    const st = tisch(2, 'z5 z6');
    const rest = giAll(false).filter((c) => !['h', 'p1'].some((id) => gi(st).P[id].c.includes(c)));
    const da = rest.map((_, i) => {
      const kopie = JSON.parse(JSON.stringify(st)) as State;
      zug(kopie, 'h', { type: 'gidraw' }, () => (i + 0.5) / rest.length);
      return log(kopie, st.n)[0];
    });
    expect(new Set(da.map((e) => e.k === 'gicard' && e.c)).size).toBe(92);
    expect(arten(st)).toContain('giround');
  });
});
