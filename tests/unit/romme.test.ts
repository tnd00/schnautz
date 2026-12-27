/*
 * Rommé (src/game/romme.ts): Figuren und Joker, der Zug mit Zurücknehmen, Ablage, Klopfen, Stapelende, Wertung.
 * Die Simulation mit den KIs steht in romme-sim.test.ts.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { abortRanking } from '../../src/game/abort';
import { roLogic, roHandPts, roWays } from '../../src/game/romme';
import { DEFAULT_RULES } from '../../src/game/constants';
import type { RoAction, RoLog, RoRules } from '../../src/game/romme-typen';
import { CB_CLOCK } from '../../src/game/cabo';
import { reignOf } from '../../src/game/games';
import type { Card, State, View } from '../../src/game/types';
import { sanitizeView } from '../../src/net/sanitize-view';
import { act, alleKarten, dran, k, lage, nein, ok, ro, sicht, tisch, zieh } from './romme-tisch';

// Ohne Uhr gibt es kein „im selben Moment“ beim Klopfen
beforeEach(() => void (CB_CLOCK.now = null));

const leg = (s: string, at?: number): RoAction => ({ type: 'rolay', cards: k(s), ...(at ? { at } : {}) });
const an = (f: number, s: string, lo?: true): RoAction => ({ type: 'roadd', f, cards: k(s), ...(lo ? { lo } : {}) });
const ab = (card: Card): RoAction => ({ type: 'rodrop', card });
const zurueck: RoAction = { type: 'roback' };
const log = (st: State): RoLog[] => st.log as unknown as RoLog[];
const letzter = <K extends RoLog['k']>(st: State, kind: K) =>
  log(st)
    .filter((x): x is Extract<RoLog, { k: K }> => x.k === kind)
    .at(-1);
const lagen = (s: string, R: Partial<RoRules> = {}) => {
  const { ways, why } = roWays(k(s), { ...DEFAULT_RULES.ro, ...R });
  return ways.length ? ways.map((w) => `${w.c.join(' ')} = ${w.v}`) : why.e;
};
const reihe = (s: string, at: number, by = 'p1') => ({ by, k: 'run' as const, c: k(s), at });
const satz = (s: string, by = 'p1') => ({ by, k: 'set' as const, c: k(s) });

describe('Figuren', () => {
  it('Satz: drei oder vier gleiche Werte in verschiedenen Farben', () => {
    expect(lagen('H7 C7 S7')).toEqual(['C7 S7 H7 = 21']);
    expect(lagen('H7 C7 S7 D7')).toEqual(['C7 S7 H7 D7 = 28']);
    expect(lagen('HA CA SA')).toEqual(['CA SA HA = 33']);
    expect(lagen('H7 H7:2 S7')).toBe('ro.sameSuit');
    expect(lagen('H7 C7 S7 D7 X1')).toBe('ro.setFull');
    expect(lagen('H7 C7')).toBe('ro.tooShort');
  });

  it('Reihe: eine Farbe, Ass vor der 2 oder nach dem König, nicht dazwischen', () => {
    expect(lagen('H7 H5 H6')).toEqual(['H5 H6 H7 = 18']);
    expect(lagen('H3 HA H2')).toEqual(['HA H2 H3 = 6']);
    expect(lagen('HK HA HD')).toEqual(['HD HK HA = 31']);
    expect(lagen('HK HA H2')).toBe('ro.aceMid');
    expect(lagen('HK HA H2', { around: true })).toEqual(['HK HA H2 = 23']);
    expect(lagen('H5 H6 S7')).toBe('ro.noMeld');
    expect(lagen('H5 H6 H8')).toBe('ro.noMeld');
    expect(lagen('H5 H5:2 H6')).toBe('ro.noMeld');
    // Höchstens 13 Karten, jeder Wert nur einmal
    expect(lagen('HA H2 H3 H4 H5 H6 H7 H8 H9 H10 HB HD HK HA:2')).toBe('ro.noMeld');
    expect(lagen('HA H2 H3 H4 H5 H6 H7 H8 H9 H10 HB HD HK HA:2', { around: true })).toBe('ro.noMeld');
  });

  it('Joker: Unterzahl, nie nebeneinander, zählt wie die ersetzte Karte', () => {
    expect(lagen('H7 X1 S7')).toEqual(['S7 H7 X1 = 21']);
    expect(lagen('H5 H6 X1')).toEqual(['H5 H6 X1 = 18', 'X1 H5 H6 = 15']);
    expect(lagen('H5 X1 H7')).toEqual(['H5 X1 H7 = 18']);
    expect(lagen('HA X1 H3')).toEqual(['HA X1 H3 = 6']);
    expect(lagen('HD HK X1')).toEqual(['HD HK X1 = 31', 'X1 HD HK = 30']);
    expect(lagen('H7 X1 X2')).toBe('ro.jokers');
    expect(lagen('H7 S7 X1 X2')).toBe('ro.jokers');
    expect(lagen('H5 X1 H7 X2 H9')).toEqual(['H5 X1 H7 X2 H9 = 35']);
    expect(lagen('H5 H6 X1 X2 H9')).toBe('ro.jokerPair');
    expect(lagen('X1 H5 H6 H7 X2')).toEqual(['X1 H5 H6 H7 X2 = 30']);
  });

  it('Handpunkte: Ass 11, Joker 20, Bilder und 10 zehn', () => {
    expect(roHandPts(k('HA H2 H10 SB SD SK X1'))).toBe(11 + 2 + 40 + 20);
  });
});

describe('Der Zug', () => {
  it('erst ziehen, dann auslegen, dann ablegen', () => {
    const st = lage({ h: 'H5 H6 H7 S2', pile: 'D9' });
    expect(nein(st, leg('H5 H6 H7'))).toBe('ro.drawFirst');
    expect(nein(st, ab('S2'))).toBe('ro.drawFirst');
    expect(nein(st, zurueck)).toBe('ro.drawFirst');
    expect(nein(st, { type: 'rodraw', from: 'deck' }, 'p1')).toBe('any.notYourTurn');
    zieh(st, 'C9');
    expect(nein(st, { type: 'rodraw', from: 'pile' })).toBe('ro.drawn');
    ok(st, ab('C9'));
    expect(dran(st)).toBe('p1');
    expect(ro(st).pile).toEqual(['D9', 'C9']);
  });

  it('30 Punkte zum ersten Auslegen, auch aus mehreren Figuren, mit 40 mehr', () => {
    const karten = { h: 'H5 H6 H7 S4 C4 D4 S2 S9' };
    const st = lage(karten);
    zieh(st, 'C9');
    ok(st, leg('H5 H6 H7'));
    expect(ro(st).pts).toBe(18);
    const why = roLogic.move(st, 'h', 0, ab('C9') as never);
    expect(why).toMatchObject({ e: 'ro.points', a: { n: 12 } });
    ok(st, leg('S4 C4 D4'));
    ok(st, ab('C9'));
    expect(ro(st).open).toEqual(['h']);
    expect(letzter(st, 'rodrop')).toMatchObject({ first: 30, lay: [{ k: 'run' }, { k: 'set' }] });
    const st2 = lage(karten, { first40: true });
    zieh(st2, 'C9');
    ok(st2, leg('H5 H6 H7'));
    ok(st2, leg('S4 C4 D4'));
    expect(nein(st2, ab('C9'))).toBe('ro.points');
  });

  it('A-2-3 zählt beim Auslegen nur 6', () => {
    const st = lage({ h: 'HA H2 H3 D8 S8 C8 S2 S9' });
    zieh(st, 'C9');
    ok(st, leg('HA H2 H3'));
    ok(st, leg('D8 S8 C8'));
    expect(ro(st).pts).toBe(30);
  });

  it('eine Karte bleibt zum Ablegen', () => {
    const st = lage({ h: 'HD HK HA' });
    zieh(st, 'S9');
    ok(st, leg('HD HK HA'));
    ok(st, ab('S9'));
    expect(st.phase).toBe('over');
    const st2 = lage({ h: 'H10 HD HK' });
    zieh(st2, 'HB');
    expect(nein(st2, leg('H10 HB HD HK'))).toBe('ro.keepOne');
    const st3 = lage({ h: 'H10 HD HK', figs: [reihe('S5 S6 S7', 5)], open: ['h'] });
    zieh(st3, 'S8');
    ok(st3, an(1, 'S8'));
    expect(nein(st3, an(1, 'S8'))).toBe('any.cardGone');
  });

  it('anlegen erst nach dem eigenen Auslegen, auch im selben Zug', () => {
    const figs = [reihe('S5 S6 S7', 5), satz('C2:2 S2 H2')];
    const st = lage({ h: 'HD HK HA S8 S4 D2:2 C9 C10 S9 X1', figs });
    zieh(st, 'D3');
    expect(nein(st, an(1, 'S8'))).toBe('ro.addLate');
    ok(st, leg('HD HK HA'));
    expect(nein(st, an(1, 'C9'))).toBe('ro.noFit');
    expect(nein(st, an(9, 'S8'))).toBe('any.noDrop');
    ok(st, an(1, 'S9 S8'));
    ok(st, an(1, 'S4'));
    ok(st, an(2, 'D2:2'));
    expect(nein(st, an(2, 'X1'))).toBe('ro.setFull');
    ok(st, an(1, 'X1', true));
    expect(ro(st).figs[0]).toMatchObject({ c: k('X1 S4 S5 S6 S7 S8 S9'), at: 3, by: 'p1' });
    // Nur Eigenes zählt zum ersten Auslegen
    expect(ro(st).pts).toBe(31);
    ok(st, ab('D3'));
    expect(letzter(st, 'rodrop')).toMatchObject({ first: 31, o: 5, add: k('S9 S8 S4 X1 D2:2') });
  });

  it('Joker am Ende: oben ist die Voreinstellung, `at` und `lo` wählen unten', () => {
    const st = lage({ h: 'H5 H6 X1 X2 S9', open: ['h'] });
    zieh(st, 'D3');
    ok(st, leg('H5 H6 X1', 4));
    expect(ro(st).figs[0]).toMatchObject({ c: k('X1 H5 H6'), at: 4 });
    expect(nein(st, an(1, 'X2'))).toBe('ro.jokers');
    expect(nein(st, leg('H5 H6 X2', 9))).toBe('any.cardGone');
    const st2 = lage({ h: 'H5 H6 X1 S9', open: ['h'] });
    zieh(st2, 'D3');
    expect(nein(st2, leg('H5 H6 X1', 9))).toBe('ro.noMeld');
  });
});

describe('Zurücknehmen', () => {
  it('alles, eine Figur oder eine Karte, und was darauf baut, fällt mit weg', () => {
    const st = lage({ h: 'HD HK HA S8 S9 C4', figs: [reihe('S5 S6 S7', 5)] });
    zieh(st, 'D3');
    const vorher = JSON.stringify([ro(st).figs, ro(st).P]);
    expect(nein(st, zurueck)).toBe('ro.fixed');
    ok(st, leg('HD HK HA'));
    ok(st, an(1, 'S8'));
    ok(st, an(1, 'S9'));
    expect(nein(st, { type: 'roback', card: 'S7' })).toBe('ro.fixed');
    ok(st, { type: 'roback', card: 'S9' });
    expect(ro(st).figs[0].c).toEqual(k('S5 S6 S7 S8'));
    // Ohne die eigenen 30 Punkte darf auch die angelegte 8 nicht bleiben
    ok(st, { type: 'roback', f: 2 });
    expect(JSON.stringify([ro(st).figs, ro(st).P])).toBe(vorher);
    ok(st, leg('HD HK HA'));
    ok(st, zurueck);
    expect(JSON.stringify([ro(st).figs, ro(st).P])).toBe(vorher);
    ok(st, ab('D3'));
    expect(letzter(st, 'rodrop')).not.toHaveProperty('lay');
  });

  it('nach dem Ablegen ist alles fest', () => {
    const st = lage({ h: 'HD HK HA S8 S9' });
    zieh(st, 'D3');
    ok(st, leg('HD HK HA'));
    ok(st, ab('D3'));
    ok(st, { type: 'rodraw', from: 'deck' });
    expect(nein(st, { type: 'roback', f: 1 })).toBe('ro.fixed');
    expect(ro(st).figs[0]).not.toHaveProperty('neu');
  });
});

describe('Joker tauschen', () => {
  const figs = [reihe('S5 X1 S7', 5), satz('H9 C9 X2'), satz('HB CB SB X3')];
  it('aus der Reihe, und er muss im selben Zug wieder liegen', () => {
    const st = lage({ h: 'S6 D9 DB H2 C10', figs, open: ['h'] });
    zieh(st, 'D3');
    expect(nein(st, { type: 'roswap', f: 1, card: 'H2' })).toBe('ro.jokerCard');
    ok(st, { type: 'roswap', f: 1, card: 'S6' });
    expect(ro(st)).toMatchObject({ owe: 1 });
    expect(nein(st, ab('D3'))).toBe('ro.jokerBack');
    ok(st, an(1, 'X1'));
    ok(st, ab('D3'));
    expect(ro(st).figs[0].c).toEqual(k('S5 S6 S7 X1'));
    expect(letzter(st, 'rodrop')).toMatchObject({ swap: ['S6'], add: ['X1'], o: 1 });
  });

  it('aus dem Satz nur, wenn danach vier Farben liegen', () => {
    const st = lage({ h: 'S6 D9 DB H2 C10', figs, open: ['h'] });
    zieh(st, 'D3');
    expect(nein(st, { type: 'roswap', f: 2, card: 'D9' })).toBe('ro.jokerSet');
    ok(st, { type: 'roswap', f: 3, card: 'DB' });
    expect(ro(st).figs[2].c).toEqual(k('CB SB HB DB'));
  });

  it('erst nach dem eigenen Auslegen, und zurückgenommen zählt er nicht', () => {
    const st = lage({ h: 'S6 D9 DB H2 C10', figs });
    zieh(st, 'D3');
    expect(nein(st, { type: 'roswap', f: 1, card: 'S6' })).toBe('ro.addLate');
    const st2 = lage({ h: 'S6 D9 DB H2 C10', figs, open: ['h'] });
    zieh(st2, 'D3');
    ok(st2, { type: 'roswap', f: 1, card: 'S6' });
    ok(st2, an(1, 'X1'));
    ok(st2, { type: 'roback', card: 'S6' });
    expect(ro(st2).figs).toEqual(figs.map((f, i) => ({ ...f, id: i + 1 })));
    expect(ro(st2).owe).toBe(0);
    ok(st2, ab('D3'));
    expect(letzter(st2, 'rodrop')).not.toHaveProperty('swap');
  });
});

describe('Ablegen', () => {
  it('Joker nur als letzte Karte oder wenn sonst nichts da ist', () => {
    const st = lage({ h: 'X1 C4', open: ['h'] });
    zieh(st, 'D3');
    expect(nein(st, ab('X1'))).toBe('ro.jokerDrop');
    const st2 = lage({ h: 'X1', open: ['h'] });
    zieh(st2, 'X2');
    ok(st2, ab('X1'));
    expect(st2.phase).toBe('play');
    // Ein Joker und die eben genommene Karte: Der Joker darf, die Karte nicht
    const st4 = lage({ h: 'X1', pile: 'D9', open: ['h'] });
    ok(st4, { type: 'rodraw', from: 'pile' });
    expect(nein(st4, ab('D9'))).toBe('ro.sameCard');
    ok(st4, ab('X1'));
    const st3 = lage({ h: 'X1', figs: [reihe('S5 S6 S7', 5)], open: ['h'] });
    zieh(st3, 'S8');
    ok(st3, an(1, 'S8'));
    ok(st3, ab('X1'));
    expect(st3.phase).toBe('over');
  });

  it('die eben genommene Karte geht nicht zurück, außer als letzte', () => {
    const st = lage({ h: 'C4 C5', pile: 'D9' });
    ok(st, { type: 'rodraw', from: 'pile' });
    expect(nein(st, ab('D9'))).toBe('ro.sameCard');
    ok(st, ab('C4'));
    // Der Zwilling aus dem anderen Deck darf weg
    const st3 = lage({ h: 'D9:2 C5', pile: 'D9' });
    ok(st3, { type: 'rodraw', from: 'pile' });
    ok(st3, ab('D9:2'));
    const st2 = lage({ h: 'S8', pile: 'D9', figs: [reihe('S5 S6 S7', 5)], open: ['h'] });
    ok(st2, { type: 'rodraw', from: 'pile' });
    ok(st2, an(1, 'S8'));
    ok(st2, ab('D9'));
    expect(st2.phase).toBe('over');
  });
});

describe('Schalter', () => {
  it('Ablage erst nach dem Auslegen', () => {
    const st = lage({ h: 'C4 C5', pile: 'D9' }, { late: true });
    expect(nein(st, { type: 'rodraw', from: 'pile' })).toBe('ro.pileLocked');
    ro(st).open.push('h');
    ok(st, { type: 'rodraw', from: 'pile' });
    expect(nein(lage({ h: 'C4 C5', pile: '' }), { type: 'rodraw', from: 'pile' })).toBe('ro.pileEmpty');
  });

  it('ohne Joker auslegen: erst die Punkte, dann darf er mit', () => {
    const st = lage({ h: 'HD HK HA S4 S5 X1 C9' }, { pure: true });
    zieh(st, 'D3');
    expect(nein(st, leg('S4 S5 X1'))).toBe('ro.pure');
    ok(st, leg('HD HK HA'));
    ok(st, leg('S4 S5 X1'));
    ok(st, { type: 'roback', f: 1 });
    expect(ro(st).figs).toEqual([]);
  });

  it('Klopfen: Karte plus Strafkarte, nur solange sie frei ist', () => {
    const l = { h: 'C4 C5', p1: 'S2 S3', p2: 'S4 S5', pile: 'D9' };
    const klopf: RoAction = { type: 'roknock', card: 'D9' };
    const zahl = (st: State): number[] => Object.values(ro(st).P).map((h) => h.length);
    const aus = lage(l);
    expect(nein(aus, klopf, 'p2')).toBe('ro.knockOff');
    const st = lage(l, { klopfen: true });
    expect(nein(st, klopf)).toBe('ro.knockTurn');
    expect(nein(st, { type: 'roknock', card: 'C9' }, 'p2')).toBe('ro.knockLate');
    ok(st, klopf, 'p2');
    expect(sicht(st, 'h')).toHaveProperty('ro.knock', 'p2');
    expect(nein(st, klopf, 'p1')).toBe('ro.knockLate');
    expect(zahl(st)).toEqual([2, 2, 2]);
    // Zieht vom Stapel: Karte und Strafkarte gehen an p2, der Zug geht weiter
    zieh(st, 'D3');
    expect(zahl(st)).toEqual([3, 2, 4]);
    expect(ro(st).P.h).toContain('D3');
    expect(ro(st).P.p2).toContain('D9');
    expect(letzter(st, 'rotake')).toEqual(expect.objectContaining({ p: 'p2', c: 'D9', pen: true }));
    expect(nein(st, klopf, 'p1')).toBe('ro.knockLate');
    ok(st, ab('D3'));
    expect(dran(st)).toBe('p1');
    // Die eigene eben abgelegte Karte nicht
    expect(nein(st, { type: 'roknock', card: 'D3' }, 'h')).toBe('ro.knockOwn');
    // Vorrang: Nimmt die Person am Zug sie selbst, gibt es auch keine Strafkarte
    const st2 = lage(l, { klopfen: true });
    ok(st2, klopf, 'p2');
    ok(st2, { type: 'rodraw', from: 'pile' });
    expect(zahl(st2)).toEqual([3, 2, 2]);
    ok(st2, ab('C4'));
    expect(ro(st2)).not.toHaveProperty('knock');
    expect(nein(lage(l, { klopfen: true, late: true }), klopf, 'p2')).toBe('ro.pileLocked');
  });

  it('Klopfen im selben Moment: Wer früher dran wäre, geht vor, sonst wer zuerst klopft', () => {
    const l = { h: 'C4 C5', p1: 'S2 S3', p2: 'S4 S5', pile: 'D9' };
    const klopf: RoAction = { type: 'roknock', card: 'D9' };
    let t = 1000;
    CB_CLOCK.now = () => t;
    try {
      const st = lage(l, { klopfen: true });
      ok(st, klopf, 'p2');
      t += 100;
      ok(st, klopf, 'p1');
      expect(ro(st).knock).toBe('p1');
      expect(act(st, 'p2', klopf)).toMatchObject({ e: 'ro.knockLate' });
      const st2 = lage(l, { klopfen: true });
      ok(st2, klopf, 'p2');
      t += 1000;
      expect(nein(st2, klopf, 'p1')).toBe('ro.knockLate');
      expect(ro(st2).knock).toBe('p2');
    } finally {
      CB_CLOCK.now = null;
    }
  });

  it('Klopfen mit der letzten Karte im Stapel: ohne Strafkarte, wenn es keine mehr gibt', () => {
    const st = lage({ h: 'C4 C5', p1: 'S2 S3', pile: 'D9', deck: 'H2' }, { klopfen: true });
    ok(st, { type: 'roknock', card: 'D9' }, 'p1');
    ok(st, { type: 'rodraw', from: 'deck' });
    expect(ro(st).P.p1).toEqual(k('S2 S3 D9'));
    expect(letzter(st, 'rotake')).not.toHaveProperty('pen');
    ok(st, ab('C4'));
    expect(st.phase).toBe('over');
  });
});

describe('Stapel leer', () => {
  it('gemischt wird beim Ziehen, einmal, die oberste bleibt liegen, dann endet die Runde', () => {
    const st = lage({ h: 'C4 C5', p1: 'S4 S5', pile: 'D9 D10', deck: 'H2' });
    ok(st, { type: 'rodraw', from: 'deck' });
    ok(st, ab('C4'));
    expect(ro(st)).toMatchObject({ pile: k('D9 D10 C4'), deck: [] });
    expect(ro(st)).not.toHaveProperty('mixed');
    ok(st, { type: 'rodraw', from: 'deck' });
    expect(ro(st)).toMatchObject({ pile: ['C4'], mixed: true });
    expect(ro(st).deck).toHaveLength(1);
    expect(letzter(st, 'romix')).toMatchObject({ cnt: 2 });
    ok(st, ab('S4'));
    ok(st, { type: 'rodraw', from: 'deck' });
    ok(st, ab('C5'));
    expect(st.phase).toBe('over');
    expect(ro(st).res).toMatchObject({ by: null });
    expect(letzter(st, 'roout')).toBeUndefined();
  });

  it('gibt es außer der obersten keine Karte, endet die Runde auch ohne Mischen', () => {
    const st = lage({ h: 'C4 C5', p1: 'S4 S5', pile: '', deck: 'H2' });
    ok(st, { type: 'rodraw', from: 'deck' });
    ok(st, ab('C4'));
    expect(st.phase).toBe('over');
  });
});

describe('Wertung', () => {
  const aus = (l: Partial<Parameters<typeof lage>[0]> = {}, R: Partial<RoRules> = {}): State => {
    const st = lage({ h: 'HD HK HA', p1: 'HA:2 X1', p2: 'S5', ...l }, R);
    zieh(st, 'S9');
    ok(st, leg('HD HK HA'));
    ok(st, ab('S9'));
    return st;
  };
  const platz = (st: State): number[] => st.players.map((p) => p.place ?? 0);

  it('Hand-Rommé, Plätze, Krone und Titel', () => {
    const st = aus();
    expect(letzter(st, 'roout')).toMatchObject({ p: 'h', hand: true });
    expect(ro(st).sum).toEqual({ h: 0, p1: 31, p2: 5 });
    expect(platz(st)).toEqual([1, 3, 2]);
    expect(st.winner).toBe('h');
    expect(reignOf(st)).toMatchObject({ win: 'h', lose: 'p1' });
    expect(letzter(st, 'roend')).toMatchObject({ p: 'p1', w: 'h' });
    expect(sicht(st, 'h')).toHaveProperty('ro.P.p1', ['HA:2', 'X1']);
  });

  it('gleiche Punkte teilen den Platz, dann trägt niemand den Titel', () => {
    const st = aus({ p1: 'D5', p2: 'S5' });
    expect(platz(st)).toEqual([1, 2, 2]);
    expect(reignOf(st)).toMatchObject({ win: 'h', lose: null });
  });

  it('mehrere Runden: die Summe zählt, der Beginn wandert, alles Alte ist weg', () => {
    const st = aus({}, { rounds: 3 });
    expect(st.phase).toBe('end');
    const start = ro(st).start;
    roLogic.nextRound(st);
    expect(st.phase).toBe('play');
    expect(ro(st)).toMatchObject({ r: 2, figs: [], open: [], sum: { h: 0, p1: 31, p2: 5 } });
    expect(ro(st).start).not.toBe(start);
    expect(dran(st)).toBe(ro(st).start);
    expect(new Set(alleKarten(st)).size).toBe(110);
  });

  it('Abbruch: weniger Punkte, dann weniger Karten, auch auf einer Ansicht', () => {
    const st = lage({ h: 'C4 C5', p1: 'S4', p2: 'S5 S6 S7' });
    const ordnung = (t: Parameters<typeof roLogic.pts>[0]): string[] =>
      ['h', 'p1', 'p2'].sort((a, b) => roLogic.pts(t, b) - roLogic.pts(t, a));
    expect(ordnung(st)).toEqual(['p1', 'h', 'p2']);
    expect(ordnung(sicht(st, 'p2'))).toEqual(['p1', 'h', 'p2']);
    ro(st).sum.p1 = 5;
    expect(ordnung(st)).toEqual(['h', 'p2', 'p1']);
  });

  it('Abbruch: Was nur vorläufig liegt, zählt als Handkarte, beim Gastgeber und beim Nachfolger', () => {
    const platz = (st: State): Record<string, number>[] =>
      [st, sicht(st, 'p2')].map((t) => Object.fromEntries(abortRanking(t, 'p1').map(([id, p]) => [id, p])));
    const beide = (h: number, p2: number): Record<string, number>[] => Array(2).fill({ h, p2, p1: 3 });
    // Der Nachfolger rechnet mit der geprüften Ansicht, auch bei negativer Jokerbilanz auf die Karte genau
    const genau = (st: State, karten: number): void => {
      const v = JSON.parse(JSON.stringify(sicht(st, 'p2'))) as View;
      expect(sanitizeView(v)).toBe(true);
      expect([st, v].map((t) => -roLogic.pts(t, 'h'))).toEqual([karten, karten]);
    };
    const st = lage({ h: 'H5 H6 H7 X1 S9 C4', p1: 'S4', p2: 'S5 S6 S7 S8', figs: [reihe('D5 X2 D7', 5)], open: ['h'] });
    zieh(st, 'D6');
    expect(platz(st)).toEqual(beide(2, 1));
    ok(st, leg('H5 H6 H7 X1'));
    // Drei auf der Hand, aber noch nichts davon ist fest
    expect(ro(st).P.h).toHaveLength(3);
    expect(platz(st)).toEqual(beide(2, 1));
    expect(ro(st).owe).toBe(-1);
    genau(st, 7);
    ok(st, { type: 'roswap', f: 1, card: 'D6' });
    expect(platz(st)).toEqual(beide(2, 1));
    genau(st, 7);
    ok(st, zurueck);
    ok(st, leg('H5 H6 H7 X1'));
    // Nach dem Ablegen liegen sie fest
    ok(st, ab('S9'));
    genau(st, 2);
    expect(platz(st)).toEqual(beide(1, 2));
  });
});

describe('Geben und Uhr', () => {
  it('13 Karten, nie ein Joker als erste offene, höchstens 6 Leute', () => {
    let joker = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const st = tisch(6, {}, seed);
      expect(Object.values(ro(st).P).map((h) => h.length)).toEqual([13, 13, 13, 13, 13, 13]);
      expect(ro(st).pile[0][0]).not.toBe('X');
      if (ro(st).deck.at(-1)![0] === 'X') joker++;
    }
    // Gegenprobe: Joker lagen wirklich oben, die Regel hatte etwas zu tun
    expect(joker).toBeGreaterThan(0);
    expect(tisch(7).players).toHaveLength(6);
  });

  it('Ersatzzug: Unfertiges zurück, ziehen, teuerste Karte ablegen', () => {
    const st = lage({ h: 'H5 H6 H7 X1 CK' });
    zieh(st, 'D3');
    ok(st, leg('H5 H6 H7'));
    expect(roLogic.auto(st, 'h')).toBeNull();
    expect(ro(st)).toMatchObject({ figs: [], pile: ['D2', 'CK'] });
    expect(ro(st).P.h).toEqual(expect.arrayContaining(k('H5 H6 H7 X1 D3')));
    expect(dran(st)).toBe('p1');
    expect(roLogic.auto(st, 'p1')).toBeNull();
    expect(ro(st).P.p1).toHaveLength(2);
    expect(dran(st)).toBe('h');
  });

  it('Ersatzzug: Gültiges bleibt liegen, nur der Tausch ohne Platz geht zurück', () => {
    const st = lage({ h: 'S6 S8 C2:2 C4 CK', figs: [reihe('S5 X1 S7', 5)], open: ['h'] });
    zieh(st, 'D3');
    ok(st, an(1, 'S8'));
    ok(st, { type: 'roswap', f: 1, card: 'S6' });
    expect(roLogic.auto(st, 'h')).toBeNull();
    expect(ro(st)).toMatchObject({ owe: 0, figs: [{ c: k('S5 X1 S7 S8') }] });
    expect(ro(st).pile.at(-1)).toBe('CK');
    expect(ro(st).P.h).toContain('S6');
    // Von zwei Tauschen geht der zurück, dessen Joker noch keinen Platz hat
    const st3 = lage({ h: 'S6 H7 D9 D10 CK C4', figs: [reihe('S5 X1 S7', 5), reihe('H5 H6 X2', 5)], open: ['h'] });
    zieh(st3, 'D3');
    ok(st3, { type: 'roswap', f: 1, card: 'S6' });
    ok(st3, { type: 'roswap', f: 2, card: 'H7' });
    ok(st3, leg('D9 D10 X2'));
    expect(roLogic.auto(st3, 'h')).toBeNull();
    expect(ro(st3).figs.map((f) => f.c.join(' '))).toEqual(['S5 X1 S7', 'H5 H6 H7', 'D9 D10 X2']);
    // Erstes Auslegen mit genug Punkten bleibt auch
    const st2 = lage({ h: 'HD HK HA S2 S3' });
    zieh(st2, 'D3');
    ok(st2, leg('HD HK HA'));
    expect(roLogic.auto(st2, 'h')).toBeNull();
    expect(ro(st2)).toMatchObject({ open: ['h'], figs: [{ by: 'h' }] });
  });

  it('die Zugnummer bleibt im Zug gleich und steigt danach', () => {
    const st = lage({ h: 'HD HK HA S8 S9' });
    const t = ro(st).t;
    zieh(st, 'D3');
    ok(st, leg('HD HK HA'));
    expect(ro(st).t).toBe(t);
    ok(st, ab('D3'));
    expect(ro(st).t).toBe(t + 1);
  });

  it('Hin- und Herlegen verdrängt den Verlauf nicht', () => {
    const st = lage({ h: 'HD HK HA S8 S9' });
    zieh(st, 'D3');
    for (let i = 0; i < 60; i++) {
      ok(st, leg('HD HK HA'));
      ok(st, zurueck);
    }
    expect(log(st).filter((e) => e.k === 'rolay' || e.k === 'roback').length).toBeLessThanOrEqual(12);
    expect(letzter(st, 'rodeal')).toBeDefined();
  });
});

describe('Unsinn aus dem Netz', () => {
  it('wird abgelehnt und ändert nichts', () => {
    const st = lage({ h: 'HD HK HA S8 S9' });
    zieh(st, 'D3');
    const kaputt = [
      { type: 'rolay' },
      { type: 'rolay', cards: 'HD' },
      { type: 'rolay', cards: [1, 2, 3] },
      { type: 'rolay', cards: ['HD', 'HD', 'HD'] },
      { type: 'rolay', cards: ['C7', 'S7', 'D7'] },
      { type: 'roadd', f: 'x', cards: ['S8'] },
      { type: 'roswap', f: 1 },
      { type: 'rodrop' },
      { type: 'rodrop', card: 'CK' },
      { type: 'roback', f: null, card: {} },
      { type: 'roknock' },
      { type: 'rodraw', from: 'hand' },
      { type: 'scthrow' },
    ];
    for (const a of kaputt) expect(nein(st, a as RoAction), JSON.stringify(a)).toBeTruthy();
    expect(ro(st)!.P.h).toHaveLength(6);
  });
});
