/*
 * Rommé: die Fälle aus docs/spiele/romme-faelle.md im Swift-Repo (Stand 9c3361e5), mit ihren Nummern. `*` ist ein Joker,
 * Karten stehen in der Reihenfolge, in der sie liegen sollen.
 */
import { describe, expect, it, vi } from 'vitest';
import { isJoker, roFigPts, roFit, roHandPts, roLogic, RO_RULES, roSwapAt, roWays } from '../../src/game/romme';
import type { RoAction, RoFig, RoLog, RoRules } from '../../src/game/romme-typen';
import { rankOf } from '../../src/game/cards';
import type { Card, State } from '../../src/game/types';
import { k, lage, nein, ok, ro, zieh } from './romme-tisch';

// shortcut: playedSeats kennt Rommé erst nach dem Einhängen, dann diesen Block löschen
vi.mock('../../src/game/evening', async (orig) => ({ ...(await orig<object>()), countEvening: () => {} }));

/** Sterne werden der Reihe nach X1, X2 … ab `n` */
const karten = (s: string, n = 1): Card[] => k(s).map((c) => (c === '*' ? `X${n++}` : c));
const zeig = (c: readonly Card[]): string => c.map((x) => (isJoker(x) ? '*' : x)).join(' ');
const regeln = (s = ''): RoRules => ({ ...RO_RULES, ...Object.fromEntries(k(s).map((x) => [x, true])) });
const WERTE = 'A 2 3 4 5 6 7 8 9 10 B D K'.split(' ');
/** Stelle der ersten Karte, so wie die Karten daliegen. Ein Ass an erster Stelle ist die 1 */
function stelle(c: Card[]): number {
  const i = c.findIndex((x) => !isJoker(x));
  const at = WERTE.indexOf(rankOf(c[i])) + 1 - i;
  return at < 1 ? at + 13 : at;
}
const istSatz = (c: Card[]): boolean => new Set(c.filter((x) => !isJoker(x)).map(rankOf)).size === 1;
/** Eine Figur, wie sie schon auf dem Tisch liegt */
const figur = (s: string, by = 'p1', id = 1, n = 1): RoFig => {
  const c = karten(s, n);
  return istSatz(c) ? { id, by, k: 'set', c } : { id, by, k: 'run', c, at: stelle(c) };
};

type F = [nr: string, karten: string, erwartet: number | string, schalter?: string];
const FIGUREN: F[] = [
  ['F1', 'H7 S7 C7', 21],
  ['F2', 'H7 S7 C7 D7', 28],
  ['F3', 'H7 S7', 'ro.tooShort'],
  ['F4', 'H7 H7:2 S7', 'ro.sameSuit'],
  ['F5', 'H7 S7 C7 H7:2', 'ro.sameSuit'],
  ['F6', 'H7 S7 C7 D7 H7:2', 'ro.setFull'],
  ['F7', 'H7 S7 *', 21],
  ['F8', 'H7 S7 C7 *', 28],
  ['F9', 'H7 * *', 'ro.jokers'],
  ['F10', 'H7 S7 * *', 'ro.jokers'],
  ['F11', 'H7 S7 C7 D7 *', 'ro.setFull'],
  ['F12', 'HA SA CA', 33],
  ['F13', 'HA SA *', 33],
  ['F14', 'HB SB CB', 30],
  ['F15', 'H2:2 S2 C2', 6],
  ['F16', 'HB SD CK', 'ro.noMeld'],
  ['F17', 'H7 * H7:2', 'ro.sameSuit'],
  ['F20', 'H5 H6 H7', 18],
  ['F21', 'H5 H6:2 H7', 18],
  ['F22', 'H5 H6', 'ro.tooShort'],
  ['F23', 'H5 H6 S7', 'ro.noMeld'],
  ['F24', 'H5 H6 H8', 'ro.noMeld'],
  ['F25', 'H5 H6 H6:2 H7', 'ro.noMeld'],
  ['F26', 'H9 H10 HB HD HK', 49],
  ['F27', 'HA H2 H3', 6],
  ['F28', 'HD HK HA', 31],
  ['F29', 'HK HA H2', 'ro.aceMid'],
  ['F30', 'HK HA H2', 23, 'around'],
  ['F31', 'HK HA H2 H3', 26, 'around'],
  ['F32', 'HA H2 H3', 6, 'around'],
  ['F33', 'HD HK HA H2 H3', 36, 'around'],
  ['F34', 'HA H2 H3 H4 H5 H6 H7 H8 H9 H10 HB HD HK', 85],
  ['F40', 'H5 * H7', 18],
  ['F41', 'H5 H6 *', 18],
  ['F42', '* H5 H6', 15],
  ['F43', '* H2 H3', 6],
  ['F44', 'HD HK *', 31],
  ['F45', '* HD HK', 30],
  ['F46', 'HA * H3', 6],
  ['F47', 'HD * HA', 31],
  ['F48', 'HK HA *', 'ro.aceMid'],
  ['F49', '* HA H2', 'ro.aceMid'],
  ['F50', 'HK * H2', 'ro.aceMid'],
  ['F51', 'HK * H2', 23, 'around'],
  ['F52', 'H5 * *', 'ro.jokers'],
  ['F53', 'H5 * H7 *', 'ro.jokers'],
  ['F54', '* H5 H6 *', 'ro.jokers'],
  ['F55', 'H5 * H7 * H9', 35],
  ['F56', '* H5 H6 H7 *', 30],
  ['F57', 'H5 * * H8 H9', 'ro.jokerPair'],
  ['F58', '* H5 * H7 * H9 H10', 49],
  ['F59', 'H3 * H5 * H7 *', 'ro.jokers'],
  ['F60', 'H5 * H8', 'ro.noMeld'],
];

describe('1. Figuren', () => {
  it.each(FIGUREN)('%s: %s', (_nr, s, will, schalter) => {
    const c = karten(s);
    const { ways, why } = roWays(c, regeln(schalter), c.length > 2 && !istSatz(c) ? stelle(c) : undefined);
    if (typeof will === 'string') {
      expect(ways).toEqual([]);
      expect(why.e).toBe(will);
      return;
    }
    expect(ways).toHaveLength(1);
    expect(ways[0].v).toBe(will);
    if (ways[0].k === 'run') expect(zeig(ways[0].c)).toBe(s);
    else expect([...ways[0].c].sort()).toEqual([...c].sort());
  });
});

type P = [nr: string, figuren: string, punkte: number, reicht: boolean, schalter?: string];
const ERSTES: P[] = [
  ['P1', 'H10 HB HD', 30, true],
  ['P2', 'H9 H10 HB', 29, false],
  ['P3', 'H8 H9 H10 / SA S2 S3', 33, true],
  ['P4', 'H9 S9 C9 / D2 D3 D4', 36, true],
  ['P5', 'HA H2 H3 H4 H5 H6 H7', 28, false],
  ['P6', 'H10 * HD', 30, true],
  ['P7', 'H2 S2 *', 6, false],
  ['P8', 'HA SA *', 33, true],
  ['P9', 'H10 HB HD', 30, false, 'first40'],
  ['P10', 'H10 HB HD HK', 40, true, 'first40'],
  ['P11', 'HB HD HK / S3 S4 S5', 42, true, 'first40'],
  ['P12', 'H8 S8 C8 / D2 D3 *', 33, true],
  ['P13', 'H8 S8 C8 / * D2 D3', 30, true],
  ['P14', 'H7 S7 C7 D7 / * D2 D3', 34, true],
  ['P15', 'HK HA H2 / S2 S3 S4', 32, true, 'around'],
];

const legen = (st: State, s: string): void => {
  let n = 1;
  for (const teil of s.split('/')) {
    const c = karten(teil, n);
    n += c.filter(isJoker).length;
    ok(st, { type: 'rolay', cards: c, ...(istSatz(c) ? {} : { at: stelle(c) }) });
  }
};
const ab = (card: Card): RoAction => ({ type: 'rodrop', card });
const an = (f: number, s: string, lo?: true): RoAction => ({ type: 'roadd', f, cards: k(s), ...(lo ? { lo } : {}) });
const tausch = (f: number, card: Card): RoAction => ({ type: 'roswap', f, card });
const eintrag = (st: State, kind: RoLog['k']): RoLog | undefined =>
  (st.log as unknown as RoLog[]).filter((x) => x.k === kind).at(-1);

describe('2. Zum ersten Mal auslegen', () => {
  it.each(ERSTES)('%s: %s', (_nr, s, punkte, reicht, schalter) => {
    const st = lage({ h: `${karten(s.replaceAll('/', '')).join(' ')} C5 C6`, pile: 'D9' }, regeln(schalter));
    zieh(st, 'CK');
    legen(st, s);
    expect(ro(st).pts).toBe(punkte);
    if (!reicht) expect(nein(st, ab('CK'))).toBe('ro.points');
    else {
      ok(st, ab('CK'));
      expect(ro(st).open).toEqual(['h']);
    }
  });

  it('P20 bis P23: anlegen bei anderen erst mit den eigenen 30', () => {
    const st = lage({ h: 'S9 S10 SB SD H8 D2:2 D3 D4 C5', figs: [figur('H5 H6 H7')] });
    zieh(st, 'CK');
    expect(nein(st, an(1, 'H8'))).toBe('ro.addLate');
    ok(st, { type: 'rolay', cards: k('S9 S10 SB') });
    expect(nein(st, an(1, 'H8'))).toBe('ro.addLate');
    // An die eigene neue Figur geht es, zusammen sind es dann 39
    ok(st, an(2, 'SD'));
    ok(st, an(1, 'H8'));
    ok(st, { type: 'rolay', cards: k('D2:2 D3 D4') });
    ok(st, ab('CK'));
  });

  it('P25 und P26: ohne Joker nur beim ersten Mal', () => {
    const l = { h: 'H10 X1 HD C5' };
    const st = lage(l, { pure: true });
    zieh(st, 'CK');
    expect(nein(st, { type: 'rolay', cards: k(l.h).slice(0, 3) })).toBe('ro.pure');
    const st2 = lage({ ...l, open: ['h'] }, { pure: true });
    zieh(st2, 'CK');
    ok(st2, { type: 'rolay', cards: k(l.h).slice(0, 3) });
  });
});

type A = [nr: string, figur: string, karte: string, wo: string, erwartet: string, schalter?: string];
// „rechts“ heißt ohne `lo`. Passt es nur am anderen Ende, nimmt der Kern dieses, so wie es unter A4 steht
const ANLEGEN: A[] = [
  ['A1', 'H5 H6 H7', 'H8', 'rechts', 'H5 H6 H7 H8'],
  ['A2', 'H5 H6 H7', 'H4:2', 'links', 'H4:2 H5 H6 H7'],
  ['A3', 'H5 H6 H7', 'H9', 'rechts', 'ro.noFit'],
  ['A4', 'H5 H6 H7', 'H8', 'links', 'H5 H6 H7 H8'],
  ['A5', 'H5 H6 *', 'H8', 'rechts', 'H5 H6 * H8'],
  ['A6', 'H5 H6 *', 'H7', 'rechts', 'ro.noFit'],
  ['A7', '* H6 H7', 'H4', 'links', 'H4 * H6 H7'],
  ['A8', 'HD HK *', 'H2', 'rechts', 'ro.noFit'],
  ['A9', 'HD HK *', 'H2', 'rechts', 'HD HK * H2', 'around'],
  ['A10', '* H2 H3', 'HK', 'links', 'ro.noFit'],
  ['A11', '* H2 H3', 'HK', 'links', 'HK * H2 H3', 'around'],
  ['A12', 'H2 H3 H4', 'HA', 'links', 'HA H2 H3 H4'],
  ['A13', 'HB HD HK', 'HA', 'rechts', 'HB HD HK HA'],
  ['A14', 'HB HD HK', 'HA', 'links', 'HB HD HK HA'],
  ['A15', 'H5 H6 H7', '*', 'rechts', 'H5 H6 H7 *'],
  ['A16', 'H4 H5 H6 *', '*', 'rechts', '* H4 H5 H6 *'],
  ['A17', 'H5 H6 *', '*', 'links', 'ro.jokers'],
  ['A18', 'H4 H5 H6 *', '*', 'links', '* H4 H5 H6 *'],
  ['A19', 'HB HD HK', '*', 'rechts', 'HB HD HK *'],
  ['A20', 'HD HK HA', '*', 'rechts', '* HD HK HA'],
  ['A21', 'H7 S7 C7', 'D7', 'satz', 'C7 S7 H7 D7'],
  ['A22', 'H7 S7 C7', 'H7:2', 'satz', 'ro.sameSuit'],
  ['A23', 'H7 S7 C7', '*', 'satz', 'C7 S7 H7 *'],
  ['A24', 'H7 S7 *', '*', 'satz', 'ro.jokers'],
  ['A25', 'H7 S7 *', 'C7', 'satz', 'C7 S7 H7 *'],
  ['A26', 'H7 S7 C7 *', 'D7', 'satz', 'ro.setFull'],
  ['A27', 'H7 S7 C7 D7', '*', 'satz', 'ro.setFull'],
  // Lücken, die nur ein Joker am Ende schlösse, und das andere Paar
  ['A28', 'H2 H3 H4 *', '*', 'rechts', '* H2 H3 H4 *'],
  ['A29', 'HA H2 H3 *', '*', 'rechts', 'ro.jokerPair'],
];

describe('3. Anlegen', () => {
  it.each(ANLEGEN)('%s: %s und %s, %s', (_nr, f, karte, wo, will, schalter) => {
    const to = roFit(figur(f), karten(karte, 5), regeln(schalter), wo === 'links');
    expect('e' in to ? to.e : zeig(to.c)).toBe(will);
    // Nachgerechnet: So, wie sie jetzt liegt, ist sie auch frisch ausgelegt gültig und gleich viel wert
    if (!('e' in to)) expect(roWays(to.c, regeln(schalter), to.at).ways[0]).toEqual({ ...to, v: roFigPts(to) });
  });
});

type J = [nr: string, figur: string, karte: Card, erwartet: string];
const TAUSCH: J[] = [
  ['J1', 'H5 H6 *', 'H7', 'H5 H6 H7'],
  ['J2', 'H5 * H7', 'H6:2', 'H5 H6:2 H7'],
  ['J3', 'H5 * H7', 'S6', 'ro.jokerCard'],
  ['J4', 'H5 * H7', 'H8', 'ro.jokerCard'],
  ['J5', 'H7 S7 C7 *', 'D7', 'H7 S7 C7 D7'],
  ['J6', 'H7 S7 C7 *', 'H7:2', 'ro.jokerCard'],
  ['J7', 'H7 S7 *', 'C7', 'ro.jokerSet'],
  ['J8', '* H2 H3', 'HA', 'HA H2 H3'],
  ['J9', 'HD HK *', 'HA', 'HD HK HA'],
  ['J10', 'H5 * H7 * H9', 'H8', 'H5 * H7 H8 H9'],
];

describe('4. Joker tauschen', () => {
  it.each(TAUSCH)('%s: %s gegen %s', (_nr, f, karte, will) => {
    const at = roSwapAt(figur(f), karte);
    expect(
      typeof at === 'number'
        ? karten(f)
            .map((c, i) => (i === at ? karte : isJoker(c) ? '*' : c))
            .join(' ')
        : at.e,
    ).toBe(will);
  });

  it('J23, J27, J28: irgendein Joker reicht, für jeden Tausch einer, als letzte Karte ist er auch weg', () => {
    const figs = [figur('H5 H6 *', 'p1', 1, 1), figur('S5 S6 *', 'p1', 2, 2)];
    const st = lage({ h: 'H7 X6 C5', figs, open: ['h'] });
    zieh(st, 'CK');
    ok(st, tausch(1, 'H7'));
    expect(nein(st, ab('CK'))).toBe('ro.jokerBack');
    ok(st, an(1, 'X6'));
    ok(st, ab('CK'));
    expect(ro(st).P.h).toContain('X1');

    const st2 = lage({ h: 'H7 S7 C5', figs, open: ['h'] });
    zieh(st2, 'CK');
    ok(st2, tausch(1, 'H7'));
    ok(st2, tausch(2, 'S7'));
    ok(st2, an(1, 'X2'));
    expect(nein(st2, ab('CK'))).toBe('ro.jokerBack');
    ok(st2, an(2, 'X1'));
    ok(st2, ab('CK'));

    const st3 = lage({ h: 'H7', figs: [...figs, figur('C5 C6 C7', 'p1', 3)], open: ['h'] });
    zieh(st3, 'C8');
    ok(st3, an(3, 'C8'));
    ok(st3, tausch(1, 'H7'));
    ok(st3, ab('X1'));
    expect(eintrag(st3, 'roout')).toMatchObject({ p: 'h' });
  });

  it('J25: erst anlegen, dann gegen die vierte Farbe tauschen', () => {
    const st = lage({ h: 'C7 D7 C5', figs: [figur('H7 S7 *')], open: ['h'] });
    zieh(st, 'CK');
    expect(nein(st, tausch(1, 'D7'))).toBe('ro.jokerSet');
    ok(st, an(1, 'C7'));
    ok(st, tausch(1, 'D7'));
    expect([...ro(st).figs[0].c].sort()).toEqual(k('C7 D7 H7 S7'));
  });
});

describe('5. Zurücknehmen', () => {
  it('Z1 und Z2: Es bleibt nie eine Lücke und nie zu viel Joker liegen', () => {
    const st = lage({ h: 'H8 H9 C5', figs: [figur('H5 H6 H7')], open: ['h'] });
    zieh(st, 'CK');
    ok(st, an(1, 'H8'));
    ok(st, an(1, 'H9'));
    ok(st, { type: 'roback', card: 'H8' });
    expect(ro(st).figs[0].c).toEqual(k('H5 H6 H7'));
    const st2 = lage({ h: 'H7 X6 C5', figs: [figur('H4 H5 *')], open: ['h'] });
    zieh(st2, 'CK');
    ok(st2, an(1, 'H7'));
    ok(st2, an(1, 'X6', true));
    expect(zeig(ro(st2).figs[0].c)).toBe('* H4 H5 * H7');
    ok(st2, { type: 'roback', card: 'H7' });
    expect(zeig(ro(st2).figs[0].c)).toBe('H4 H5 *');
  });

  it('Z4 und Z5: Die Figur mit dem getauschten Joker zurück, dann alles', () => {
    const st = lage({ h: 'H7 S9 S10 C5', figs: [figur('H5 H6 *')], open: ['h'] });
    zieh(st, 'CK');
    const vorher = JSON.stringify([ro(st).figs, ro(st).P]);
    ok(st, tausch(1, 'H7'));
    ok(st, { type: 'rolay', cards: k('S9 S10 X1') });
    ok(st, { type: 'roback', f: 2 });
    expect(nein(st, ab('CK'))).toBe('ro.jokerBack');
    ok(st, { type: 'roback' });
    expect(JSON.stringify([ro(st).figs, ro(st).P])).toBe(vorher);
  });
});

describe('6. Hand-Rommé', () => {
  const hand = (figuren: string, letzte: Card): State => {
    const st = lage({ h: figuren.replaceAll('/', '') });
    zieh(st, letzte);
    legen(st, figuren);
    return st;
  };
  it.each([
    ['L9', 'H2 H3 H4 / S2 S3 S4 / C2:2 C3:2 C4 / D2:2 D3 D4 D5', 41],
    ['L10', 'H2 H3 H4 H5 H6 H7 / S2 S3 S4 S5 S6 S7 S8', 62],
    // Unter der Grenze, bei Hand-Rommé gilt sie nicht
    ['L11', 'HA H2 H3 / SA S2 S3 / CA C2:2 C3:2 / DA D2:2 D3 D4', 28],
  ])('%s', (_nr, figuren, punkte) => {
    const st = hand(figuren, 'HK');
    expect(ro(st).pts).toBe(punkte);
    ok(st, ab('HK'));
    expect(eintrag(st, 'roout')).toMatchObject({ p: 'h', hand: true });
  });

  it('L12 und L14: mit einer Karte mehr gilt die Grenze, und nach früherem Auslegen ist es keins', () => {
    const st = lage({ h: 'HA H2 H3 SA S2 S3 CA C2:2 C3:2 DA D2:2 D3 D4' });
    zieh(st, 'HK');
    legen(st, 'HA H2 H3 / SA S2 S3 / CA C2:2 C3:2 / DA D2:2 D3');
    expect(ro(st).pts).toBe(24);
    expect(nein(st, ab('HK'))).toBe('ro.points');
    const st2 = lage({ h: 'H5 H6 H7', open: ['h'] });
    zieh(st2, 'HK');
    legen(st2, 'H5 H6 H7');
    ok(st2, ab('HK'));
    expect(eintrag(st2, 'roout')).not.toHaveProperty('hand');
  });

  it('L13: Nach dem Ausmachen kommt nichts mehr an', () => {
    const st = lage({ h: 'H5 H6 H7', open: ['h'] }, { klopfen: true });
    zieh(st, 'HK');
    legen(st, 'H5 H6 H7');
    ok(st, ab('HK'));
    expect(nein(st, { type: 'rodraw', from: 'deck' }, 'p1')).toBeTruthy();
    expect(nein(st, { type: 'roknock', card: 'HK' }, 'p1')).toBeTruthy();
  });
});

describe('8. bis 10. Zeit um, Klopfen, Zählen', () => {
  it('T5 und T6: nie die eben genommene Karte, nie den Joker, solange es etwas anderes gibt', () => {
    const st = lage({ h: 'C4 X1', pile: 'H9' });
    ok(st, { type: 'rodraw', from: 'pile' });
    expect(roLogic.auto(st, 'h')).toBeNull();
    expect(ro(st).pile.at(-1)).toBe('C4');
  });

  it('T9: Zeit um bei leerem Stapel hängt nicht', () => {
    const st = lage({ h: 'C4 C5', pile: 'D9 D10', deck: '' });
    expect(roLogic.auto(st, 'h')).toBeNull();
    expect(ro(st).P.h).toHaveLength(2);
  });

  it('K8 und K9: Klopfen gilt beim Ersatzzug, aber nie für die nächste Karte', () => {
    const st = lage({ h: 'C4 C5', p1: 'S2 S3', p2: 'S4 S5', pile: 'D9' }, { klopfen: true });
    ok(st, { type: 'roknock', card: 'D9' }, 'p2');
    expect(roLogic.auto(st, 'h')).toBeNull();
    expect(ro(st).P.p2).toHaveLength(4);
    expect(ro(st)).not.toHaveProperty('knock');
  });

  it.each([
    ['W1', 'HA', 11],
    ['W2', 'HA H2 H3', 16],
    ['W3', '*', 20],
    ['W4', 'H10 HB HD HK', 40],
    ['W5', '* * HA S2', 53],
    ['W6', 'H2 S3 C4 D5 H6 S7 C8 D9', 44],
  ])('%s: %s', (_nr, s, punkte) => expect(roHandPts(karten(s))).toBe(punkte));

  it('W11: Zwei teilen sich Platz 1, danach kommt Platz 3', () => {
    const st = lage({ h: 'C10 C2', p1: 'S10 S2', p2: 'HD HK H10', pile: '', deck: 'H9' });
    ok(st, { type: 'rodraw', from: 'deck' });
    ok(st, ab('H9'));
    expect(ro(st).sum).toEqual({ h: 12, p1: 12, p2: 30 });
    expect(st.players.map((p) => p.place)).toEqual([1, 1, 3]);
    expect(st.winner).toBeNull();
  });
});
