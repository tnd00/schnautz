/*
 * Gier (src/game/gier.ts): die Regeln 1 bis 14 aus docs/plans/2026-12-27-gier.md im Swift-Repo, der Reihe nach, dazu
 * die Härtefälle aus dem Entwurf. Die nächsten Karten legt `kommt` fest.
 */
import { describe, expect, it } from 'vitest';
import { GI_BRAKE, giAll } from '../../src/game/gier-karten';
import { giLogic, giPts } from '../../src/game/gier';
import type { State } from '../../src/game/types';
import { rngF } from './helpers';
import {
  arten,
  dran,
  frisch,
  gi,
  gib,
  KARTEN,
  kommt,
  lage,
  liegt,
  log,
  nein,
  nimm,
  pruef,
  stopp,
  tisch,
  zug,
} from './gier-tisch';

const punkte = (c: string, s: 'in' | 'bust' = 'in'): number =>
  giPts({
    c: c
      .split(' ')
      .filter(Boolean)
      .map((k) => `${k}:1`),
    s,
  });
/** Nächste Runde mit festen Karten */
const weiter = (st: State, karten: string): void => {
  giLogic.nextRound(st, kommt(st, karten));
  pruef(st);
};

describe('Karten', () => {
  it('94 Karten, jede Zahl so oft wie ihr Wert, die Null einmal, ohne Sonderkarten 85', () => {
    expect(giAll(false)).toHaveLength(94);
    expect(new Set(giAll(false)).size).toBe(94);
    expect(giAll(true)).toHaveLength(85);
    for (const x of KARTEN) if (x.art === 'zahl') expect(x.n, x.k).toBe(x.v || 1);
    expect(Object.fromEntries(KARTEN.filter((x) => x.art !== 'zahl').map((x) => [x.k, x.n]))).toEqual({
      ...{ p2: 1, p4: 1, p6: 1, p8: 1, p10: 1, mal2: 1, heim: 3, drei: 3, schwein: 3 },
    });
  });
});

describe('Regel 1: Start der Runde', () => {
  it('reihum eine Karte, dann ist dran, wer beginnt. Der Beginn wandert', () => {
    const st = tisch(3, 'z5 z6 p4');
    expect(['h', 'p1', 'p2'].map((id) => liegt(st, id))).toEqual(['z5', 'z6', 'p4']);
    expect(dran(st)).toBe('h');
    stopp(st);
    stopp(st);
    stopp(st);
    expect(st.phase).toBe('end');
    weiter(st, 'z1 z2 z3');
    expect(gi(st).start).toBe('p1');
    expect(dran(st)).toBe('p1');
    expect(liegt(st, 'p1')).toBe('z1');
  });

  it('eine Sonderkarte beim Austeilen trifft auch jemanden ohne Karte, der bekommt dann keine mehr', () => {
    const st = tisch(3, 'heim');
    expect(dran(st)).toBe('h');
    expect(gi(st).ask?.to).toEqual(['h', 'p1', 'p2']);
    gib(st, 'p1', 'z4');
    expect(lage(st, 'p1')).toBe('done');
    expect(liegt(st, 'p1')).toBe('');
    expect(liegt(st, 'p2')).toBe('z4');
    // h hat nur eine Sonderkarte gezogen und liegt leer da: Aufhören geht nicht
    expect(dran(st)).toBe('h');
    expect(nein(st, { type: 'gistop' })).toBe('gi.empty');
  });

  it('Pflichtkarten beim Austeilen, danach geht das Austeilen weiter, auch für die getroffene Person', () => {
    const st = tisch(3, 'drei');
    gib(st, 'p2');
    expect(dran(st)).toBe('p2');
    nimm(st, 'z1');
    nimm(st, 'z2');
    // Mit der dritten geht das Austeilen von selbst weiter: p1 und p2
    nimm(st, 'z3 z4 z5');
    expect(liegt(st, 'p1')).toBe('z4');
    expect(liegt(st, 'p2')).toBe('z1 z2 z3 z5');
    expect(dran(st)).toBe('h');
  });
});

describe('Regel 2: ein Zug', () => {
  it('eine Karte oder aufhören, dann die nächste Person, die noch drin ist', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'z8');
    expect(dran(st)).toBe('p1');
    stopp(st);
    expect(dran(st)).toBe('p2');
    nimm(st, 'z9');
    expect(dran(st)).toBe('h');
    nimm(st, 'z9');
    expect(dran(st)).toBe('p2');
    expect(nein(st, { type: 'gidraw' }, 'h')).toBe('any.notYourTurn');
    expect(nein(st, { type: 'gidraw' }, 'p1')).toBe('gi.full');
    nimm(st, 'z7');
    expect(nein(st, { type: 'gistop' }, 'p2')).toBe('gi.toast');
  });

  it('allein übrig: mehrere Karten nacheinander, ein Doppeltipp zieht nur eine', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'z8');
    stopp(st);
    const t = gi(st).t;
    expect(zug(st, 'h', { type: 'gidraw', t }, kommt(st, 'z9'))).toBeNull();
    expect(dran(st)).toBe('h');
    expect(nein(st, { type: 'gidraw', t })).toBe('gi.stale');
    expect(gi(st).t).toBe(t + 1);
    expect(liegt(st, 'h')).toBe('z5 z8 z9');
  });
});

describe('Regel 3: doppelte Zahl', () => {
  it('raus mit null Punkten, auch für Bonuskarten, und die doppelte Karte bleibt liegen', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'p10');
    stopp(st);
    nimm(st, 'z5');
    expect(lage(st, 'h')).toBe('bust');
    expect(gi(st).P.h.bad).toMatch(/^z5:/);
    expect(gi(st).res).toEqual({ pts: { h: 0, p1: 6 } });
    expect(st.phase).toBe('end');
    pruef(st);
  });

  it('alle raus: Die Runde endet mit null für alle', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'z5');
    nimm(st, 'z6');
    expect(gi(st).res).toEqual({ pts: { h: 0, p1: 0 } });
    expect(arten(st).slice(-2)).toEqual(['gibust', 'giscore']);
  });
});

describe('Regel 4 und 5: Sonderkarten und Feierabend', () => {
  it('an eine Person, die noch drin ist, oder an sich selbst', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'z1');
    stopp(st);
    nimm(st, 'heim');
    expect(gi(st).ask?.to).toEqual(['h', 'p2']);
    expect(nein(st, { type: 'gipick', to: 'p1' })).toBe('gi.notIn');
    expect(nein(st, { type: 'gipick', to: 'niemand' })).toBe('gi.notIn');
    expect(nein(st, { type: 'gidraw' })).toBe('gi.pickFirst');
    expect(nein(st, { type: 'gistop' })).toBe('gi.pickFirst');
    gib(st, 'p2');
    expect(lage(st, 'p2')).toBe('done');
    expect(dran(st)).toBe('h');
    expect(nein(st, { type: 'gipick', to: 'h' })).toBe('gi.noPick');
    stopp(st);
    expect(gi(st).res?.pts).toEqual({ h: 6, p1: 6, p2: 7 });
  });

  it('allein übrig trifft sie einen selbst, ohne Frage. Schwein gehabt hilft nicht gegen Feierabend', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'schwein');
    stopp(st);
    nimm(st, 'heim');
    expect(log(st).find((e) => e.k === 'gigive')).toMatchObject({ p: 'h', to: 'h', only: true });
    expect(lage(st, 'h')).toBe('done');
    expect(gi(st).res?.pts).toEqual({ h: 5, p1: 6 });
  });
});

describe('Regel 6: Nachschlag', () => {
  const mitDrei = (n = 3): State => {
    const st = tisch(n, 'z5 z6 z7 z8 z9'.split(' ').slice(0, n).join(' '));
    nimm(st, 'drei');
    return st;
  };

  it('drei Karten nacheinander, dann geht es nach der Person weiter, die ihn gezogen hat', () => {
    const st = mitDrei();
    gib(st, 'p2');
    expect(dran(st)).toBe('p2');
    expect(nein(st, { type: 'gistop' })).toBe('gi.serving');
    nimm(st, 'z1');
    nimm(st, 'p2');
    expect(dran(st)).toBe('p2');
    nimm(st, 'z2');
    expect(dran(st)).toBe('p1');
    expect(liegt(st, 'p2')).toBe('z7 z1 p2 z2');
    expect(log(st).filter((e) => e.k === 'gicard' && e.by === 'h')).toHaveLength(3);
  });

  it('endet sofort bei der doppelten Zahl, der Eintrag nennt, wer es war', () => {
    const st = mitDrei();
    gib(st, 'p1');
    nimm(st, 'heim');
    nimm(st, 'z6');
    expect(log(st).find((e) => e.k === 'gibust')).toMatchObject({ p: 'p1', by: 'h' });
    // Der zurückgelegte Feierabend ist verfallen, weiter geht es bei p2
    expect(gi(st).ask).toBeUndefined();
    expect(gi(st).used.some((c) => c.startsWith('heim'))).toBe(true);
    expect(dran(st)).toBe('p2');
    pruef(st);
  });

  it('Sonderkarten daraus kommen danach dran, in der Reihenfolge, in der sie kamen', () => {
    const st = mitDrei();
    gib(st, 'p1');
    nimm(st, 'heim');
    nimm(st, 'drei');
    nimm(st, 'z1');
    expect(gi(st).ask?.c).toMatch(/^heim/);
    expect(dran(st)).toBe('p1');
    gib(st, 'p1');
    // p1 ist fertig und verteilt seinen Nachschlag trotzdem noch, nur nicht mehr an sich
    expect(gi(st).ask).toMatchObject({ to: ['h', 'p2'] });
    expect(dran(st)).toBe('p1');
    gib(st, 'h');
    nimm(st, 'z4');
    nimm(st, 'z2');
    nimm(st, 'z3');
    expect(dran(st)).toBe('p2');
    pruef(st);
  });

  it('fliegt jemand in der Kette raus, bleibt das Offene der anderen stehen', () => {
    const st = mitDrei();
    gib(st, 'p1');
    nimm(st, 'drei');
    nimm(st, 'heim');
    nimm(st, 'z1');
    gib(st, 'p2');
    nimm(st, 'z7');
    expect(lage(st, 'p2')).toBe('bust');
    expect(dran(st)).toBe('p1');
    expect(gi(st).ask).toMatchObject({ to: ['h', 'p1'] });
  });

  it('GI1: Wer sich mit dem eigenen Nachschlag hinauswirft, verteilt auch den Feierabend von vorher nicht mehr', () => {
    const st = tisch(4, 'z5 z6 z7 z8');
    nimm(st, 'drei');
    gib(st, 'p1');
    nimm(st, 'drei');
    nimm(st, 'heim');
    nimm(st, 'z1');
    gib(st, 'p1');
    nimm(st, 'z6');
    expect(lage(st, 'p1')).toBe('bust');
    expect(gi(st).ask).toBeUndefined();
    expect(gi(st).todo).toEqual([]);
    expect(dran(st)).toBe('p2');
    pruef(st);
  });

  it('GI5: Nach einer Kette geht es nach der Person weiter, deren Zug es war', () => {
    const st = tisch(4, 'z5 z6 z7 z8');
    nimm(st, 'drei');
    gib(st, 'p2');
    nimm(st, 'drei');
    nimm(st, 'z1');
    nimm(st, 'z2');
    gib(st, 'p3');
    nimm(st, 'z3');
    nimm(st, 'z4');
    nimm(st, 'z9');
    expect(dran(st)).toBe('p1');
  });

  it('Feierabend für alle: Bleibt niemand übrig, verfällt der Rest', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'drei');
    gib(st, 'h');
    nimm(st, 'heim');
    nimm(st, 'heim');
    nimm(st, 'drei');
    gib(st, 'p1');
    // Der zweite trifft h von selbst, für den Nachschlag ist niemand mehr da
    expect(arten(st).slice(-3)).toEqual(['gigive', 'gilost', 'giscore']);
    expect(gi(st).res?.pts).toEqual({ h: 5, p1: 6 });
    pruef(st);
  });
});

describe('Regel 7: Schwein gehabt', () => {
  it('rettet einmal, Zahl und Schwein sind weg, der Zug ist vorbei', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'schwein');
    expect(gi(st).P.h.pig).toMatch(/^schwein/);
    nimm(st, 'z7');
    nimm(st, 'z5');
    expect(lage(st, 'h')).toBe('in');
    expect(liegt(st, 'h')).toBe('z5');
    expect(gi(st).P.h.pig).toBeUndefined();
    expect(gi(st).used).toHaveLength(2);
    expect(dran(st)).toBe('p1');
  });

  it('ein zweites geht an jemanden ohne, bei nur einem Ziel von selbst', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'schwein');
    nimm(st, 'z1');
    nimm(st, 'z2');
    nimm(st, 'schwein');
    expect(gi(st).ask?.to).toEqual(['p1', 'p2']);
    gib(st, 'p1');
    expect(dran(st)).toBe('p1');
    nimm(st, 'schwein');
    expect(log(st).at(-1)).toMatchObject({ k: 'gigive', p: 'p1', to: 'p2', only: true });
    expect(Object.values(gi(st).P).every((P) => P.pig)).toBe(true);
  });

  it('kann es niemand nehmen, ist es weg', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'schwein');
    stopp(st);
    nimm(st, 'schwein');
    expect(log(st).at(-1)?.k).toBe('gilost');
    expect(dran(st)).toBe('h');
    pruef(st);
  });

  it('mitten im Nachschlag geht der Nachschlag weiter, auch nach einer Wahl', () => {
    const st = tisch(3, 'z5 z6 z7');
    nimm(st, 'drei');
    gib(st, 'p1');
    nimm(st, 'schwein');
    nimm(st, 'z6');
    expect(lage(st, 'p1')).toBe('in');
    expect(dran(st)).toBe('p1');
    expect(nein(st, { type: 'gistop' })).toBe('gi.serving');
    nimm(st, 'z1');
    // Nach der Person, die ihn gezogen hat, kommt hier wieder p1
    expect(dran(st)).toBe('p1');
    expect(nein(st, { type: 'gistop' }, 'h')).toBe('any.notYourTurn');

    const zwei = tisch(3, 'z5 z6 z7');
    nimm(zwei, 'drei');
    gib(zwei, 'p1');
    nimm(zwei, 'schwein');
    nimm(zwei, 'schwein');
    expect(dran(zwei)).toBe('p1');
    expect(nein(zwei, { type: 'gipick', to: 'p1' })).toBe('gi.selfPig');
    gib(zwei, 'p2');
    expect(nein(zwei, { type: 'gistop' })).toBe('gi.serving');
  });

  it('am Rundenende verfällt es', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'schwein');
    stopp(st);
    stopp(st);
    weiter(st, 'z1 z2');
    expect(gi(st).P.h.pig).toBeUndefined();
    expect(gi(st).used.some((c) => c.startsWith('schwein'))).toBe(true);
  });
});

describe('Regel 8 bis 10: sieben verschiedene, Rundenende und Wertung', () => {
  it('beendet die Runde sofort für alle, auch mitten im Nachschlag. Raus bleibt raus', () => {
    const st = tisch(3, 'z0 z6 z7');
    nimm(st, 'z1');
    nimm(st, 'z6');
    nimm(st, 'z9');
    nimm(st, 'z2');
    nimm(st, 'p4');
    nimm(st, 'z3');
    nimm(st, 'p6');
    nimm(st, 'z4');
    nimm(st, 'p8');
    nimm(st, 'drei');
    gib(st, 'h');
    nimm(st, 'z5');
    nimm(st, 'heim');
    // Die Null zählt mit, der zurückgelegte Feierabend verfällt
    nimm(st, 'z6');
    expect(gi(st).res).toEqual({ all: 'h', pts: { h: 36, p1: 0, p2: 34 } });
    expect(arten(st).slice(-2)).toEqual(['giall', 'giscore']);
    pruef(st);
  });

  it('rechnet Zahlen, verdoppeln, Plus, dann 15', () => {
    expect(punkte('z5 z6')).toBe(11);
    expect(punkte('z5 mal2 z6 p4')).toBe(26);
    expect(punkte('mal2')).toBe(0);
    expect(punkte('p4 p10')).toBe(14);
    expect(punkte('z0 z1 z2 z3 z4 z5 z6')).toBe(36);
    expect(punkte('z6 z7 z8 z9 z10 z11 z12 mal2 p2 p4 p6 p8 p10')).toBe(171);
    expect(punkte('z12 p10', 'bust')).toBe(0);
  });
});

describe('Regel 11: Stapel', () => {
  /** Alles bis auf `rest` ist gespielt */
  const leer = (st: State, rest: string[] = []): void => {
    const S = gi(st);
    const da = new Set(Object.values(S.P).flatMap((P) => P.c));
    S.used = giAll(false).filter((c) => !da.has(c) && !rest.includes(c));
  };

  it('läuft über die Runden weiter, leer werden die gespielten Karten gemischt, ohne was liegt', () => {
    const st = tisch(2, 'z5 z6');
    leer(st, ['z9:1']);
    nimm(st, 'z9');
    expect(gi(st).used).toHaveLength(91);
    nimm(st, 'z8');
    expect(log(st).at(-2)).toEqual(expect.objectContaining({ k: 'gimix', cnt: 91 }));
    expect(gi(st).used).toEqual([]);
    pruef(st);
  });

  it('ist gar nichts mehr da, hören alle auf, auch mitten im Nachschlag', () => {
    const st = tisch(2, 'z5 z6');
    nimm(st, 'drei');
    gib(st, 'p1');
    // Nur zum Prüfen: Alle übrigen Karten liegen als zurückgelegt bei p1
    const S = gi(st);
    const T = S.todo[0];
    if (T.k !== 'take') throw new Error('kein Nachschlag');
    const da = new Set(Object.values(S.P).flatMap((P) => P.c));
    T.held = giAll(false).filter((c) => !da.has(c));
    S.used = [];
    expect(zug(st, 'p1', { type: 'gidraw' }, rngF(1))).toBeNull();
    expect(arten(st).slice(-2)).toEqual(['gidry', 'giscore']);
    expect(gi(st).res?.pts).toEqual({ h: 5, p1: 6 });
    pruef(st);
  });
});

describe('Regel 12: Ende der Partie', () => {
  /** Runde ausspielen, in der nur die Startkarten zählen */
  const kurz = (st: State): void => {
    while (st.phase === 'play') stopp(st);
  };

  it('die höchste Summe gewinnt, sobald jemand das Ziel hat. Feste Reihenfolge am Ende', () => {
    const st = tisch(3, 'z5 z6 z7', { goal: 100 });
    Object.assign(gi(st).sum, { h: 97, p1: 95, p2: 10 });
    kurz(st);
    expect(st.phase).toBe('over');
    expect(st.players.map((p) => p.place)).toEqual([1, 2, 3]);
    expect(st.winner).toBe('h');
    expect(log(st).at(-1)).toMatchObject({ k: 'giend', p: 'p2', w: 'h' });
    expect(arten(st).slice(-2)).toEqual(['giscore', 'giend']);
    expect(st.players[0].stats).toMatchObject({ gier: { games: 1, wins: 1, places: 1 } });
    expect(st.rematch?.can).toEqual(['p2']);
  });

  it('teilen sich mehrere den letzten Platz, bekommt niemand den Titel', () => {
    const st = tisch(3, 'z5 z6 z7', { goal: 100 });
    Object.assign(gi(st).sum, { h: 97, p1: 11, p2: 10 });
    kurz(st);
    expect(log(st).at(-1)).toMatchObject({ k: 'giend', w: 'h' });
    expect(log(st).at(-1)).not.toHaveProperty('p');
    expect(st.reigns).toMatchObject({ gier: { win: 'h', lose: null } });
  });

  it('gleichauf vorn: noch eine Runde für alle, bis jemand vorn liegt', () => {
    const st = tisch(3, 'z5 z6 z7', { goal: 100 });
    Object.assign(gi(st).sum, { h: 100, p1: 99, p2: 10 });
    kurz(st);
    expect(st.phase).toBe('end');
    weiter(st, 'z9 z8 z1');
    expect(gi(st).deal).toEqual([]);
    kurz(st);
    expect(st.winner).toBe('p1');
  });

  it('gleichauf unter dem Ziel ist kein Ende, und die Notbremse teilt den Platz', () => {
    const st = tisch(2, 'z5 z6', { goal: 300 });
    Object.assign(gi(st).sum, { h: 1, p1: 0 });
    kurz(st);
    expect(st.phase).toBe('end');
    gi(st).r = GI_BRAKE - 1;
    Object.assign(gi(st).sum, { h: 21, p1: 20 });
    weiter(st, 'z4 z3');
    kurz(st);
    expect(st.phase).toBe('over');
    expect(st.winner).toBeNull();
    expect(st.players.map((p) => p.place)).toEqual([1, 1]);
    expect(log(st).at(-1)).toMatchObject({ k: 'giend' });
    expect(log(st).at(-1)).not.toHaveProperty('p');
    expect(log(st).at(-1)).not.toHaveProperty('w');
  });
});

describe('Regel 13 und 14: Zeit um, wer geht, Abbruch', () => {
  it('ein Schwein allein ist keine Karte: Aufhören geht nicht, auto nimmt, bis eine Zahl daliegt', () => {
    const st = tisch(2, 'schwein z6');
    expect(nein(st, { type: 'gistop' })).toBe('gi.onlyPig');
    expect(giLogic.auto(st, 'h', kommt(st, 'mal2'))).toBeNull();
    stopp(st);
    // Nur eine Bonuskarte: Aufhören ginge, auto nimmt trotzdem
    expect(giLogic.auto(st, 'h', kommt(st, 'z4'))).toBeNull();
    expect(giLogic.auto(st, 'h')).toBeNull();
    expect(gi(st).res?.pts).toEqual({ h: 8, p1: 6 });
  });

  it('auto hört auf, ohne Karte und bei Pflichtkarten nimmt es, bei einer Wahl trifft es jemand Erlaubten', () => {
    const st = tisch(3, 'heim');
    expect(giLogic.auto(st, 'p1')).toMatchObject({ e: 'any.notYourTurn' });
    expect(giLogic.auto(st, 'h', () => 0)).toBeNull();
    expect(lage(st, 'p1')).toBe('done');
    expect(dran(st)).toBe('h');
    expect(giLogic.auto(st, 'h', kommt(st, 'z3'))).toBeNull();
    expect(liegt(st, 'h')).toBe('z3');
  });

  it.each(['heim', 'drei'])('auto lost bei %s nur unter den anderen, nie gegen die langsame Person', (karte) => {
    const wen = [0, 0.3, 0.5, 0.7, 0.999].map((x) => {
      const st = tisch(3, karte);
      const to = gi(st).ask!.to;
      expect(to).toContain('h');
      expect(giLogic.auto(st, 'h', () => x)).toBeNull();
      const e = st.log.filter((l) => l.k === 'gigive').at(-1) as unknown as { to: string };
      return e.to;
    });
    expect(new Set(wen)).toEqual(new Set(['p1', 'p2']));
  });

  it('auto nimmt die langsame Person nur, wenn sonst niemand zur Wahl steht', () => {
    const st = tisch(3, 'heim');
    gi(st).ask!.to = ['h'];
    expect(giLogic.auto(st, 'h', () => 0.5)).toBeNull();
    expect(lage(st, 'h')).toBe('done');
  });

  it('die Punkte für den Abbruch zählen die laufende Runde mit, nach der Runde nicht doppelt', () => {
    const st = tisch(2, 'z5 z6');
    gi(st).sum.h = 40;
    expect(giLogic.pts(st, 'h')).toBe(45);
    stopp(st);
    stopp(st);
    expect(giLogic.pts(st, 'h')).toBe(45);
    expect(giLogic.pts(st, 'fremd')).toBe(0);
  });

  it('auto spielt jede Partie zu Ende', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const st = frisch(2 + (seed % 7), seed, { goal: 100 });
      const rng = rngF(seed);
      for (let i = 0; st.phase !== 'over'; i++) {
        if (i > 5000) throw new Error(`endet nicht, Seed ${seed}`);
        if (st.phase === 'end') giLogic.nextRound(st, rng);
        else expect(giLogic.auto(st, dran(st), rng)).toBeNull();
        pruef(st);
      }
      expect(gi(st).r).toBeLessThanOrEqual(GI_BRAKE);
    }
  });
});

describe('Ohne Sonderkarten', () => {
  it('kommt nie eine', () => {
    const st = frisch(4, 3, { plain: true, goal: 100 });
    const rng = rngF(9);
    while (st.phase !== 'over') {
      if (st.phase === 'end') giLogic.nextRound(st, rng);
      else expect(zug(st, dran(st), { type: rng() < 0.6 ? 'gidraw' : 'gistop' }, rng)).toBeNull();
      pruef(st);
    }
    expect(arten(st)).not.toContain('gigive');
  });
});
