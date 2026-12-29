/*
 * Rausschmiss (src/game/raus.ts): die Regeln aus docs/spiele/laufspiel/plan.md im Swift-Repo der Reihe nach, dann die
 * Zusatzregeln und ihr Zusammenspiel. Die Augen legt `augen` fest, die Figuren stellt `stell` hin.
 */
import { describe, expect, it } from 'vitest';
import { RA_BRAKE } from '../../src/game/constants';
import { raFeld, raLogic, raRules, raRunde, raStand, raWeg } from '../../src/game/raus';
import { augen, dran, darf, frisch, letzter, log, nein, ra, roh, stell, tisch, wirf, zieh, zug } from './raus-tisch';

describe('Regel 2: Brett', () => {
  it.each([
    [2, 16, 32, 32],
    [3, 12, 36, 36],
    [4, 10, 40, 40],
    [5, 8, 40, 24],
    [6, 7, 42, 21],
    [7, 6, 42, 24],
    [8, 6, 48, 24],
  ])('zu %i: %i je Abschnitt, Ring %i, Weg %i', (n, L, ring, weg) => {
    const S = ra(tisch(n));
    expect([S.L, S.ids.length * S.L, S.W]).toEqual([L, ring, weg]);
    expect(raWeg(n)).toBe(weg);
    // Jedes Tor liegt auf seinem eigenen Abschnitt, vom Weg geht es genau einmal herum oder bis gegenüber
    expect(S.ids.map((id) => raFeld(S, id, 0))).toEqual(S.ids.map((_, i) => i * L));
    expect(raFeld(S, 'p1', S.W)).toBe(-1);
    expect(raFeld(S, 'p1', -1)).toBe(-1);
  });
});

describe('Regel 3: Figuren', () => {
  it.each([2, 3, 4])('%i je Person, eine steht schon auf dem Tor', (figs) => {
    const S = ra(tisch(3, { figs }));
    for (const id of S.ids) expect(S.P[id]).toEqual([0, ...Array(figs - 1).fill(-1)]);
  });
});

describe('Regel 4: Anwürfeln', () => {
  it('alle werfen einmal, der höchste Wurf beginnt', () => {
    const st = frisch(3, () => 0);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.open');
    wirf(st, 2);
    wirf(st, 5);
    expect(dran(st)).toBe('p2');
    wirf(st, 3);
    expect(letzter(st, 'raopen')).toMatchObject({ w: { h: 2, p1: 5, p2: 3 }, first: 'p1' });
    expect(dran(st)).toBe('p1');
    expect(ra(st).z).toBe(0);
  });

  it('bei Gleichstand werfen nur die Besten noch einmal, auch mehrmals', () => {
    const st = frisch(4, () => 0);
    [6, 1, 6, 6].forEach((x) => wirf(st, x));
    expect(letzter(st, 'raopen').first).toBeUndefined();
    expect(ra(st).s?.ids).toEqual(['h', 'p2', 'p3']);
    [2, 4, 4].forEach((x) => wirf(st, x));
    expect(ra(st).s?.ids).toEqual(['p2', 'p3']);
    [1, 3].forEach((x) => wirf(st, x));
    expect(dran(st)).toBe('p3');
    expect(log(st).filter((e) => e.k === 'raroll' && !e.o)).toHaveLength(0);
  });
});

describe('Regel 5: ein Zug', () => {
  it('würfeln, genau so weit ziehen, dann die nächste Person', () => {
    const st = tisch(2);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.roll');
    wirf(st, 4);
    expect(nein(st, { type: 'raroll' })).toBe('ra.pick');
    expect(nein(st, { type: 'rashake' })).toBe('ra.pick');
    expect(nein(st, { type: 'ramove', i: 0 }, 'p1')).toBe('any.notYourTurn');
    zieh(st, 0);
    expect(ra(st).P.h).toEqual([4, -1, -1]);
    expect(dran(st)).toBe('p1');
    expect(letzter(st, 'ramove')).toMatchObject({ p: 'h', i: 0, v: 0, z: 4 });
  });

  it('überspringt eigene und fremde Figuren', () => {
    const st = tisch(2);
    stell(st, { h: [3, 5, -1], p1: [20, -1, -1] });
    wirf(st, 5);
    zieh(st, 0);
    expect(ra(st).P).toMatchObject({ h: [8, 5, -1], p1: [20, -1, -1] });
  });

  it('geht nichts, ist sofort die nächste Person dran', () => {
    const st = tisch(2);
    stell(st, { h: [31, 33, 34] });
    wirf(st, 5);
    expect(letzter(st, 'raroll')).toMatchObject({ x: 5, no: true, left: 0, neu: true });
    expect(dran(st)).toBe('p1');
  });

  it('ein Doppeltipp und ein später Tipp treffen nichts mehr', () => {
    const st = tisch(2);
    const { t } = ra(st);
    wirf(st, 6);
    expect(nein(st, { type: 'raroll', t })).toBe('ra.stale');
    const t2 = ra(st).t;
    zieh(st, 0);
    expect(dran(st)).toBe('h');
    expect(nein(st, { type: 'ramove', i: 0, t: t2 })).toBe('ra.stale');
    expect(nein(st, { type: 'raroll', t: t2 })).toBe('ra.stale');
  });

  it('eine Figur, die es nicht gibt, und Unsinn aus dem Netz', () => {
    const st = tisch(2);
    wirf(st, 4);
    for (const i of [-1, 3, 0.5, NaN, '0', null]) expect(nein(st, { type: 'ramove', i } as never)).toBe('ra.fig');
    expect(nein(st, { type: 'rafoo' } as never)).toBe('any.unknown');
  });
});

describe('Regel 6: Rauswerfen', () => {
  it('wer getroffen wird, wartet wieder', () => {
    const st = tisch(2);
    // Feld 20 im Ring: h nach 20 Schritten, p1 (Tor 16) nach 4
    stell(st, { h: [17, -1, -1], p1: [4, 9, -1] });
    wirf(st, 3);
    zieh(st, 0);
    expect(ra(st).P).toMatchObject({ h: [20, -1, -1], p1: [-1, 9, -1] });
    expect(letzter(st, 'ramove')).toMatchObject({ to: 'p1', j: 0, at: 4, rest: 28, cnt: 1 });
    expect(letzter(st, 'ramove')).not.toHaveProperty('tor');
  });

  it('niemand muss, und auf eine eigene darf niemand', () => {
    const st = tisch(2);
    stell(st, { h: [17, 14, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0]);
    expect(nein(st, { type: 'ramove', i: 1 })).toBe('ra.own');
    stell(st, { h: [17, 10, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0, 1]);
  });

  it('Rache: nur bis zum Ende des eigenen nächsten Zugs', () => {
    const st = tisch(2);
    stell(st, { h: [17, -1, -1], p1: [4, 0, -1] });
    wirf(st, 3);
    zieh(st, 0);
    expect(ra(st).by).toEqual({ p1: 'h' });
    // p1 steht noch auf dem Tor (Ringfeld 16) und trifft h auf 20
    wirf(st, 4);
    zieh(st, 1);
    expect(letzter(st, 'ramove')).toMatchObject({ p: 'p1', to: 'h', rache: true });
    expect(ra(st).by).toEqual({ h: 'p1' });
    // h trifft nichts, damit ist die Gelegenheit vorbei
    [1, 1, 1].forEach((x) => wirf(st, x));
    expect(dran(st)).toBe('p1');
    expect(ra(st).by).toEqual({});
  });

  it('zwei in einem Zug zählen mit, der nächste Zug beginnt bei eins', () => {
    const st = tisch(2);
    stell(st, { h: [14, 1, 32], p1: [4, 6, -1] });
    // 14 + 6 = 20 trifft p1 auf 4, dann 20 + 2 = 22 trifft p1 auf 6
    wirf(st, 6);
    zieh(st, 0);
    expect(letzter(st, 'ramove')).toMatchObject({ cnt: 1 });
    wirf(st, 2);
    zieh(st, 0);
    expect(letzter(st, 'ramove')).toMatchObject({ cnt: 2 });
    expect(ra(st).hit).toBe(0);
  });
});

describe('Regel 7: Sechs', () => {
  it('eine wartende muss aufs Tor, danach noch ein Wurf', () => {
    const st = tisch(2);
    stell(st, { h: [5, -1, -1] });
    wirf(st, 6);
    // Von den wartenden ist jede recht
    expect(darf(st)).toEqual([1, 2]);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.enter');
    zieh(st, 2);
    expect(ra(st).P.h).toEqual([5, 0, -1]);
    expect(dran(st)).toBe('h');
    expect(ra(st).left).toBe(1);
  });

  it('auf dem Tor steht eine fremde: Sie fliegt', () => {
    const st = tisch(2);
    stell(st, { h: [5, -1, -1], p1: [16, -1, -1] });
    wirf(st, 6);
    zieh(st, 1);
    expect(ra(st).P).toMatchObject({ h: [5, 0, -1], p1: [-1, -1, -1] });
  });

  it('auf dem Tor steht eine eigene: Sie muss mit der Sechs weiter', () => {
    const st = tisch(2);
    stell(st, { h: [0, 9, -1] });
    wirf(st, 6);
    expect(darf(st)).toEqual([0]);
    expect(nein(st, { type: 'ramove', i: 1 })).toBe('ra.clear');
    expect(nein(st, { type: 'ramove', i: 2 })).toBe('ra.gate');
  });

  it('kann die auf dem Tor nicht, geht jede andere', () => {
    const st = tisch(2);
    stell(st, { h: [0, 6, -1] });
    wirf(st, 6);
    expect(darf(st)).toEqual([1]);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.own');
  });

  it('geht mit der Sechs nichts, wird trotzdem noch einmal gewürfelt', () => {
    const st = tisch(2);
    stell(st, { h: [30, 33, 34] });
    wirf(st, 6);
    expect(letzter(st, 'raroll')).toMatchObject({ no: true, left: 1 });
    expect(dran(st)).toBe('h');
    wirf(st, 5);
    expect(letzter(st, 'raroll').neu).toBeUndefined();
    expect(dran(st)).toBe('p1');
  });

  it('beliebig oft hintereinander', () => {
    const st = tisch(2);
    stell(st, { h: [5, 32, 33] });
    for (let i = 0; i < 4; i++) {
      wirf(st, 6);
      zieh(st, 0);
      expect(dran(st)).toBe('h');
    }
    expect(ra(st).P.h[0]).toBe(29);
  });
});

describe('Regel 8: Tor räumen', () => {
  it('solange noch welche warten, muss die eigene vom Tor', () => {
    const st = tisch(2);
    stell(st, { h: [9, 0, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([1]);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.clear');
    expect(nein(st, { type: 'ramove', i: 2 })).toBe('ra.six');
  });

  it('kann sie nicht, ist die Wahl frei', () => {
    const st = tisch(2);
    stell(st, { h: [3, 0, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0]);
  });

  it('wartet niemand mehr, darf sie stehen bleiben', () => {
    const st = tisch(2);
    stell(st, { h: [9, 0, 20] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0, 1, 2]);
  });
});

describe('Regel 9: drei Versuche', () => {
  it('läuft keine Figur, hat man drei Würfe', () => {
    const st = tisch(2);
    stell(st, { h: [-1, -1, -1] });
    expect(ra(st).left).toBe(3);
    wirf(st, 1);
    expect(letzter(st, 'raroll')).toMatchObject({ neu: true, no: true, left: 2 });
    wirf(st, 2);
    expect(dran(st)).toBe('h');
    wirf(st, 3);
    expect(dran(st)).toBe('p1');
  });

  it('nach der Sechs ist es nur noch einer', () => {
    const st = tisch(2);
    stell(st, { h: [-1, -1, -1] });
    wirf(st, 6);
    zieh(st, 0);
    expect(ra(st).left).toBe(1);
    wirf(st, 2);
    zieh(st, 0);
    expect(dran(st)).toBe('p1');
  });

  it('kann im Ziel noch eine nachrücken, gibt es nur einen Wurf, auch wenn er nicht passt', () => {
    const st = tisch(2);
    stell(st, { h: [32, -1, -1] });
    expect(ra(st).left).toBe(1);
    stell(st, { h: [34, -1, -1] });
    expect(ra(st).left).toBe(3);
    stell(st, { h: [33, 34, -1] });
    expect(ra(st).left).toBe(3);
    // Von 32 über 33 auf 34
    stell(st, { h: [32, 33, -1] });
    expect(ra(st).left).toBe(1);
  });
});

describe('Regel 10 und 11: Ziel und Ende', () => {
  it('nur mit genauer Zahl, überholen darf man, und dort fliegt niemand', () => {
    const st = tisch(5);
    stell(st, { h: [22, 24, -1] });
    wirf(st, 5);
    expect(nein(st, { type: 'ramove', i: 0 }, 'h')).toBe('any.notYourTurn');
    // Weg 24: 25 ist mein zweites Zielfeld. p1 steht auf Ringfeld 25 und bleibt dort
    stell(st, { h: [22, 24, -1], p1: [17, -1, -1] });
    wirf(st, 3);
    zieh(st, 0);
    expect(ra(st).P).toMatchObject({ h: [25, 24, -1], p1: [17, -1, -1] });
    expect(letzter(st, 'ramove')).toMatchObject({ home: 2 });
    expect(letzter(st, 'ramove')).not.toHaveProperty('to');
    stell(st, { h: [21, 24, -1] });
    wirf(st, 5);
    expect(darf(st)).toEqual([0]);
  });

  it('zu weit nennt den Grund', () => {
    const st = tisch(2);
    stell(st, { h: [31, 10, -1] });
    wirf(st, 4);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.far');
    expect(darf(st)).toEqual([1]);
  });

  it('wer zuerst alle im Ziel hat, gewinnt sofort, auch mit einer Sechs', () => {
    const st = tisch(3);
    stell(st, { h: [36, 37, 32], p1: [21, -1, -1], p2: [2, -1, -1] });
    wirf(st, 6);
    zieh(st, 2);
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('h');
    expect(st.players.map((p) => p.place)).toEqual([1, 2, 3]);
    expect(letzter(st, 'raend')).toMatchObject({ p: 'h', last: 'p2' });
    expect(nein(st, { type: 'raroll' }, 'h')).toBe('any.over');
    expect(raLogic.waiting(st)).toEqual([]);
  });
});

describe('Regel 12: Plätze', () => {
  it('zuerst die Figuren im Ziel, auch mit weniger Feldern', () => {
    const st = tisch(4);
    // p1 114 Felder ohne eine im Ziel, p2 117 mit einer, p3 81 mit zweien
    stell(st, { h: [40, 41, 36], p1: [39, 38, 37], p2: [40, 39, 38], p3: [40, 41, -1] });
    wirf(st, 6);
    zieh(st, 2);
    expect(st.players.map((p) => p.place)).toEqual([1, 4, 3, 2]);
    expect(letzter(st, 'raend')).toMatchObject({ p: 'h', last: 'p1' });
  });

  it('gleich viele im Ziel: alle Felder zusammen, wartende zählen null', () => {
    const st = tisch(4);
    // Je eine im Ziel, p1 45 Felder, p2 52, p3 40
    stell(st, { h: [40, 41, 36], p1: [40, 5, -1], p2: [40, 3, 9], p3: [40, -1, -1] });
    expect(raStand(ra(st), 'p2')).toBeGreaterThan(raStand(ra(st), 'p1'));
    expect(raStand(ra(st), 'p1')).toBeGreaterThan(raStand(ra(st), 'p3'));
    wirf(st, 6);
    zieh(st, 2);
    expect(st.players.map((p) => p.place)).toEqual([1, 3, 2, 4]);
  });

  it('ganz gleich: Platz geteilt, einen Stubenhocker gibt es dann nicht', () => {
    const st = tisch(3);
    stell(st, { h: [36, 37, 32], p1: [36, 5, 9], p2: [36, 9, 5] });
    wirf(st, 6);
    zieh(st, 2);
    expect(st.players.map((p) => p.place)).toEqual([1, 2, 2]);
    expect(letzter(st, 'raend')).not.toHaveProperty('last');
  });
});

describe('Regel 13 und 14: Zeit um und der einzige Zug', () => {
  it('auto macht genau einen Wurf, dann genau einen Zug', () => {
    const st = tisch(2);
    expect(raLogic.auto(st, 'h', augen(6))).toBeNull();
    expect(ra(st).pick).toBe(true);
    expect(raLogic.auto(st, 'h', augen())).toBeNull();
    expect(ra(st).P.h).toEqual([6, -1, -1]);
    expect(dran(st)).toBe('h');
    expect(raLogic.auto(st, 'p1', augen(1))).toMatchObject({ e: 'any.notYourTurn' });
  });

  it('rago zieht nur den einzigen Zug, nur vom Gastgeber und nur zu diesem Stand', () => {
    const st = tisch(2);
    stell(st, { p1: [4, -1, -1] }, 'p1');
    wirf(st, 3);
    const { t } = ra(st);
    expect(nein(st, { type: 'rago', t }, 'p1')).toBe('any.hostOnly');
    expect(nein(st, { type: 'rago', t: t - 1 }, 'h')).toBe('ra.stale');
    expect(zug(st, 'h', { type: 'rago', t })).toBeNull();
    expect(letzter(st, 'ramove')).toMatchObject({ p: 'p1', z: 7, auto: true });
    expect(nein(st, { type: 'rago', t }, 'h')).toBe('ra.stale');
  });

  it('bei einer echten Wahl läuft nichts von allein', () => {
    const st = tisch(2);
    stell(st, { h: [4, 9, -1] });
    wirf(st, 3);
    expect(nein(st, { type: 'rago', t: ra(st).t }, 'h')).toBe('ra.stale');
  });
});

describe('Regel 15: Notbremse', () => {
  it('nach 200 Runden wird gezählt', () => {
    const st = tisch(2);
    stell(st, { h: [9, -1, -1], p1: [3, -1, -1] }, 'p1');
    ra(st).z = RA_BRAKE * 2 - 1;
    expect(raRunde(ra(st))).toBe(RA_BRAKE);
    wirf(st, 1);
    zieh(st, 0);
    expect(st.phase).toBe('over');
    expect(
      log(st)
        .map((e) => e.k)
        .slice(-2),
    ).toEqual(['rastop', 'raend']);
    expect(letzter(st, 'raend')).toMatchObject({ p: 'h', last: 'p1' });
  });

  it('auch der Sieg geht dann zuerst nach den Figuren im Ziel', () => {
    const st = tisch(2);
    // h 90 Felder und keine im Ziel, p1 nach dem Zug 36 und eine
    stell(st, { h: [31, 30, 29], p1: [32, 3, -1] }, 'p1');
    ra(st).z = RA_BRAKE * 2 - 1;
    wirf(st, 1);
    zieh(st, 1);
    expect(st.winner).toBe('p1');
    expect(st.players.map((p) => p.place)).toEqual([2, 1]);
    expect(letzter(st, 'raend')).toMatchObject({ p: 'p1', last: 'h' });
  });

  it('liegen dabei alle gleich, gewinnt niemand und niemand ist hinten', () => {
    const st = tisch(2);
    stell(st, { h: [4, -1, -1], p1: [3, -1, -1] }, 'p1');
    ra(st).z = RA_BRAKE * 2 - 1;
    wirf(st, 1);
    zieh(st, 0);
    expect(st.winner).toBeNull();
    expect(st.players.map((p) => p.place)).toEqual([1, 1]);
    const e = letzter(st, 'raend');
    expect(e.p ?? e.last ?? null).toBeNull();
  });
});

describe('Rauswerfen ist Pflicht (ra.zwang)', () => {
  it('wer kann, muss, und erfährt wen', () => {
    const st = tisch(2, { zwang: true });
    stell(st, { h: [17, 10, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0]);
    expect(zug(st, 'h', { type: 'ramove', i: 1 })).toEqual({ e: 'ra.zwang', a: { p: 'p1' } });
  });

  it('gilt nur unter dem, was Sechs und Tor übrig lassen', () => {
    const st = tisch(2, { zwang: true });
    // Mit der 3 träfe die auf 17, das Tor geht vor
    stell(st, { h: [17, 0, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([1]);
    // Mit der 6 träfe die auf 14, die wartende geht vor
    stell(st, { h: [14, -1, -1], p1: [4, -1, -1] });
    wirf(st, 6);
    expect(darf(st)).toEqual([1, 2]);
  });

  it('um Coins immer an, auch wenn die Regel aus ist', () => {
    const st = tisch(2);
    expect(raRules(st).zwang).toBe(false);
    st.rules.stake = 100;
    expect(raRules(st).zwang).toBe(true);
    stell(st, { h: [17, 10, -1], p1: [4, -1, -1] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0]);
  });
});

describe('Im Ziel nicht drängeln (ra.haus)', () => {
  it('niemand überholt im Ziel, auf der Bahn schon', () => {
    const st = tisch(2, { haus: true });
    stell(st, { h: [31, 32, 10] });
    wirf(st, 2);
    expect(nein(st, { type: 'ramove', i: 0 })).toBe('ra.jump');
    expect(darf(st)).toEqual([1, 2]);
    stell(st, { h: [10, 12, 32] });
    wirf(st, 3);
    expect(darf(st)).toEqual([0, 1]);
  });

  it('kann im Ziel nur jemand durch Überholen, sind es drei Versuche', () => {
    const st = tisch(2, { haus: true });
    stell(st, { h: [32, 33, -1] });
    // 33 kann noch auf 34
    expect(ra(st).left).toBe(1);
    const vier = tisch(2, { haus: true, figs: 4 });
    stell(vier, { h: [32, 33, 35, -1] });
    expect(ra(vier).left).toBe(1);
    stell(vier, { h: [33, 34, 35, -1] });
    expect(ra(vier).left).toBe(3);
  });
});

describe('Nur bis zum letzten Tor (ra.tor)', () => {
  /** Zu viert, Tore alle 10. h trifft p1 (Tor 10) auf p1-Schritt `at` */
  const triff = (at: number, mehr: Record<string, number[]> = {}) => {
    const st = tisch(4, { tor: true });
    const z = (10 + at) % 40;
    stell(st, { h: [z - 1, -1, -1], p1: [at, -1, -1], p2: [-1, -1, -1], p3: [-1, -1, -1], ...mehr });
    wirf(st, 1);
    zieh(st, 0);
    return { P: ra(st).P, e: letzter(st, 'ramove') };
  };

  it('zurück aufs letzte Tor, vor dem ersten ganz nach Hause', () => {
    expect(triff(14)).toMatchObject({ P: { p1: [10, -1, -1] }, e: { at: 14, tor: 10 } });
    expect(triff(25).P.p1[0]).toBe(20);
    expect(triff(7).P.p1[0]).toBe(-1);
    expect(triff(7).e).not.toHaveProperty('tor');
  });

  it('steht sie schon auf einem Tor, geht es zu dem davor', () => {
    expect(triff(20).P.p1[0]).toBe(10);
    expect(triff(10).P.p1[0]).toBe(-1);
  });

  it('ist das Tor besetzt, geht es eins weiter zurück', () => {
    // p1-Schritt 20 ist Ringfeld 30, das Tor von p3
    expect(triff(24, { p3: [0, -1, -1] }).P.p1[0]).toBe(10);
    // Auch das Tor davor (Ringfeld 20, Tor von p2) ist besetzt
    expect(triff(24, { p3: [0, -1, -1], p2: [0, -1, -1] }).P.p1[0]).toBe(-1);
    // Eine eigene Figur zählt genauso
    expect(triff(14, { p1: [14, 10, -1] }).P.p1).toEqual([-1, 10, -1]);
  });

  it('das Tor, von dem die werfende Figur kommt, ist frei', () => {
    const st = tisch(4, { tor: true });
    // h steht auf Ringfeld 20, p1 auf 24 (Schritt 14, letztes Tor Schritt 10 ist Ringfeld 20)
    stell(st, { h: [20, -1, -1], p1: [14, -1, -1], p2: [-1, -1, -1], p3: [-1, -1, -1] });
    wirf(st, 4);
    zieh(st, 0);
    expect(ra(st).P.p1).toEqual([10, -1, -1]);
  });
});

describe('Erst mit einer Sechs (ra.sechs)', () => {
  it('am Anfang steht niemand draußen, wer beginnt, hat drei Versuche', () => {
    const st = tisch(2, { sechs: true });
    expect(ra(st).P).toEqual({ h: [-1, -1, -1], p1: [-1, -1, -1] });
    expect(ra(st).left).toBe(3);
  });
});

describe('Becher und Geste', () => {
  it('Schütteln steht einmal je Wurf im Verlauf', () => {
    const st = tisch(2);
    zug(st, 'h', { type: 'rashake' });
    zug(st, 'h', { type: 'rashake' });
    expect(log(st).filter((e) => e.k === 'rashake')).toHaveLength(1);
    wirf(st, 6);
    zieh(st, 0);
    zug(st, 'h', { type: 'rashake' });
    expect(log(st).filter((e) => e.k === 'rashake')).toHaveLength(2);
  });

  it('die Geste kommt gerundet und begrenzt in den Verlauf, Unsinn fällt weg', () => {
    const st = tisch(2);
    zug(st, 'h', { type: 'raroll', fl: { a: 999, v: 12.6 } }, augen(6));
    expect(letzter(st, 'raroll').fl).toEqual({ a: 180, v: 13 });
    zieh(st, 0);
    zug(st, 'h', { type: 'raroll', fl: 'x' as never }, augen(5));
    expect(letzter(st, 'raroll')).not.toHaveProperty('fl');
  });
});

describe('Anschluss', () => {
  it('zu wenige Leute, dann mitspielen und Wertung', () => {
    const st = roh(2);
    st.players.pop();
    expect(raLogic.begin(st, () => 0, true)).toMatchObject({ e: 'seat.tooFew' });
    const ok = tisch(3);
    expect(raLogic.live(ok).map((p) => p.id)).toEqual(['h', 'p1', 'p2']);
    expect(raLogic.waiting(ok)).toEqual(['h']);
    stell(ok, { h: [36, 4, -1] });
    expect(raLogic.pts(ok, 'h')).toBe(1040);
    expect(raLogic.pts(ok, 'fremd')).toBe(0);
  });
});
