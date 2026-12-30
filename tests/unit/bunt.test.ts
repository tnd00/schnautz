/*
 * Bunt: Regeln R1 bis R21 (Plan vom 29.12.2026 im Swift-Repo) und die Härtefälle H1 bis H39 aus docs/spiele dort, H40
 * steht in bunt-sim.test.ts. h, p1, p2 sind A, B, C, h ist dran.
 */
import { describe, expect, it } from 'vitest';
import { buBestColor, buHandPts, buLogic, buMoves, buStart } from '../../src/game/bunt';
import { buCards } from '../../src/game/bunt-karten';
import type { BuAction, BuColor } from '../../src/game/bunt-typen';
import { DEFAULT_RULES } from '../../src/game/constants';
import { buDropOf } from '../../src/game/drop/bunt';
import type { State } from '../../src/game/types';
import { rngF } from './helpers';
import {
  act,
  alleKarten,
  arten,
  bu,
  dran,
  eintrag,
  k,
  karte,
  lage,
  leg,
  legNein,
  nein,
  oben,
  ok,
  sicht,
  tisch,
  zahl,
} from './bunt-tisch';

const zieh: BuAction = { type: 'budraw' };
const ruf: BuAction = { type: 'buruf' };
const wunsch = (f: BuColor): BuAction => ({ type: 'buwish', f });
const tausch = (p: string): BuAction => ({ type: 'buswap', p });
const spaet = (st: State, p: string): void => ok(st, { type: 'bulate', p }, 'h');
const auto = (st: State, pid = dran(st)): void => expect(buLogic.auto(st, pid, rngF(5))).toBeNull();
const plaetze = (st: State): number[] => st.players.map((p) => p.place ?? 0);

describe('Geben und Startkarte', () => {
  it('R1: 108 Karten, sieben auf die Hand, oben liegt immer eine Zahl', () => {
    for (let n = 2; n <= 8; n++)
      for (let s = 1; s <= 40; s++) {
        const st = tisch(n, {}, s);
        expect(new Set(alleKarten(st)).size).toBe(108);
        expect(st.players.every((p) => zahl(st, p.id) === 7)).toBe(true);
        expect(bu(st).pile[0]).toMatch(/^u[1-4]\d:/);
      }
  });

  it('H20: Die Startkarte wird gesucht, der Rest behält seine Reihenfolge', () => {
    const deck = k('15 26 13 1s w4');
    expect(buStart(deck)).toBe(karte('13'));
    expect(deck).toEqual(k('15 26 1s w4'));
    expect(bu(tisch(8)).deck).toHaveLength(51);
  });

  it('R2: Eine 0 oder 7 als Startkarte löst mit „Hände tauschen“ nichts aus', () => {
    let gab = 0;
    for (let s = 1; s <= 120; s++) {
      const st = tisch(3, { swap: true }, s);
      if (!/^u.[07]/.test(bu(st).pile[0])) continue;
      gab++;
      expect(bu(st).seat).toBeUndefined();
      expect(arten(st)).not.toContain('bugive');
    }
    expect(gab).toBeGreaterThan(0);
  });

  it('R2: Runde 2 beginnt vorwärts bei der nächsten Person, mit allen Karten und der alten Summe', () => {
    const st = lage(['16', '26 27', '36'], { rev: true, ruf: ['h'], start: 'p2' }, { rounds: 3 });
    leg(st, '16');
    expect(st.phase).toBe('end');
    const sum = { ...bu(st).sum };
    expect(sum).toEqual({ h: 0, p1: 13, p2: 6 });
    buLogic.nextRound(st, rngF(2));
    expect(bu(st)).toMatchObject({ r: 2, n: 0, sum, start: 'h', pen: 0, ruf: [], late: [] });
    expect(bu(st).rev).toBeUndefined();
    expect(bu(st).res).toBeUndefined();
    expect(dran(st)).toBe('h');
    expect(new Set(alleKarten(st)).size).toBe(108);
  });

  it('R17: In der Show gibt es fünf Handkarten, danach wieder sieben', () => {
    const st = tisch(3);
    st.evening = { ...st.evening!, show: { next: 'bunt' } as never };
    expect(buLogic.begin(st, rngF(1), true)).toBeNull();
    expect(st.players.map((p) => zahl(st, p.id))).toEqual([5, 5, 5]);
    delete st.evening.show;
    expect(buLogic.begin(st, rngF(1), true)).toBeNull();
    expect(zahl(st, 'h')).toBe(7);
  });
});

describe('Legen und Ziehen', () => {
  it('R3: Farbe, Zahl oder Zeichen, sonst nennt der Grund die oberste Karte', () => {
    const st = lage(['17 25 28 2s', '18 28b 3s', '27 38 39']);
    expect(act(st, 'h', { type: 'buplay', card: karte('28') })).toEqual({ e: 'bu.noMatch', a: { top: 'u15:0' } });
    expect(legNein(st, '19')).toBe('any.cardGone');
    expect(legNein(st, '18', 'p1')).toBe('any.notYourTurn');
    leg(st, '25');
    expect(dran(st)).toBe('p1');
    leg(st, '28b');
    const z = lage(['1s 26 27', '3s 28 29', '37 38 39']);
    leg(z, '1s');
    expect(eintrag(z, 'busit')).toMatchObject({ p: 'p1' });
    expect(dran(z)).toBe('p2');
    const gleich = lage(['3s 26 27', '37 38'], { pile: '1s' });
    leg(gleich, '3s');
  });

  it('R3: Freiwillig ziehen geht, passt die Karte, darf nur sie liegen oder man behält sie', () => {
    const st = lage(['17 26 27', '18 28', '19 29']);
    oben(st, '14');
    const { t } = bu(st);
    ok(st, zieh);
    expect(bu(st)).toMatchObject({ drew: 'u14:0', t });
    expect(dran(st)).toBe('h');
    expect(legNein(st, '17')).toBe('bu.drawnOnly');
    expect(nein(st, zieh)).toBe('bu.drawn');
    const zwei = structuredClone(st);
    leg(st, '14');
    expect(dran(st)).toBe('p1');
    ok(zwei, { type: 'bukeep' });
    expect(dran(zwei)).toBe('p1');
    expect(bu(zwei).drew).toBeUndefined();
    expect(bu(zwei).P.h).toContain('u14:0');
  });

  it('R3: Passt die gezogene nicht, ist der Zug vorbei', () => {
    const st = lage(['17 26 27', '18 28', '19 29']);
    oben(st, '24');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
    expect(nein(st, { type: 'bukeep' })).toBe('bu.noKeep');
  });

  it('R5: Die Farbwahl passt auf alles, danach gilt nur der Wunsch, auch die alte Farbe', () => {
    const st = lage(['w 26 27', '18 28 w4', '19 29 39']);
    leg(st, 'w');
    expect(bu(st).pick).toBe(true);
    expect(dran(st)).toBe('h');
    expect(legNein(st, '26')).toBe('bu.pickColor');
    expect(nein(st, zieh)).toBe('bu.pickColor');
    expect(nein(st, { type: 'buwish', f: 5 as BuColor })).toBe('any.unknown');
    ok(st, wunsch(1));
    expect(act(st, 'p1', { type: 'buplay', card: karte('28') })).toEqual({ e: 'bu.wish', a: { f: 1 } });
    expect(nein(st, wunsch(2))).toBe('bu.noWish');
    leg(st, '18');
    expect(bu(st).wish).toBeUndefined();
  });
});

describe('Ziehkarten stapeln und letzte Karte', () => {
  it('H1: +2 auf +2, die dritte Person zieht alles und setzt aus', () => {
    const st = lage(['1p 28 29', '4p 28b 29b', '26 25 24']);
    leg(st, '1p');
    leg(st, '4p');
    expect(bu(st).pen).toBe(4);
    ok(st, zieh);
    expect(zahl(st, 'p2')).toBe(7);
    expect(bu(st)).toMatchObject({ pen: 0 });
    expect(bu(st).pile.at(-1)).toBe('u4p:0');
    expect(dran(st)).toBe('h');
  });

  it('H2: Auf +4 geht nur +4, auch keine +2 in der gewünschten Farbe', () => {
    const st = lage(['26 27', '4p 3p w4b 29', '1p 28'], { pile: 'w4', wish: 3, pen: 4, am: 'p1' });
    for (const c of ['4p', '3p'])
      expect(act(st, 'p1', { type: 'buplay', card: karte(c) })).toEqual({ e: 'bu.penFour' });
    leg(st, 'w4b');
    ok(st, { type: 'buwish', f: 1 });
    expect(bu(st).pen).toBe(8);
    expect(legNein(st, '1p')).toBe('bu.penFour');
  });

  it('H3: Bei Pflicht gehen weder Farbwahl noch Zahl, nur eine Ziehkarte', () => {
    const st = lage(['26 27', 'w 25 w4', '1p 28'], { pile: '2p', pen: 2, am: 'p1' });
    expect(legNein(st, 'w')).toBe('bu.penOnly');
    expect(legNein(st, '25')).toBe('bu.penOnly');
    leg(st, 'w4');
    expect(dran(st)).toBe('p1');
    ok(st, wunsch(3));
    expect(dran(st)).toBe('p2');
    expect(bu(st)).toMatchObject({ pen: 6, wish: 3 });
  });

  it('H4: Ohne Stapeln zieht immer, wer dran ist', () => {
    const st = lage(['26 27', '1p w4', '3p 28'], { pile: '2p', pen: 2, am: 'p1' }, { stack: false });
    expect(legNein(st, '1p')).toBe('bu.penOff');
    expect(legNein(st, 'w4')).toBe('bu.penOff');
    ok(st, zieh);
    expect(zahl(st, 'p1')).toBe(4);
    expect(dran(st)).toBe('p2');
  });

  it('H5: Nach dem Ziehen der Strafe ist der Zug vorbei, die Pflicht beginnt neu bei 2', () => {
    const st = lage(['26 27', '28 29', '2p 36'], { pile: '1p', pen: 4, am: 'p1' });
    oben(st, '3p 11 12 13');
    ok(st, zieh);
    expect(bu(st).P.p1).toContain('u3p:0');
    expect(legNein(st, '3p', 'p1')).toBe('any.notYourTurn');
    leg(st, '2p');
    expect(bu(st).pen).toBe(2);
  });

  it('H6: Zu zweit 2, 4, 8, danach ist man gleich wieder dran', () => {
    const st = lage(['1p w4 28 29', '4p 28b 29b']);
    leg(st, '1p');
    leg(st, '4p');
    leg(st, 'w4');
    ok(st, wunsch(1));
    expect(dran(st)).toBe('p1');
    ok(st, zieh);
    expect(zahl(st, 'p1')).toBe(10);
    expect(dran(st)).toBe('h');
  });

  it('H7: +4 als letzte Karte gewinnt ohne Wunsch, vorher zieht die nächste die ganze Kette', () => {
    const st = lage(['w4', '2p 28 29', '36 37'], { pile: '1p', pen: 6, ruf: ['h'] });
    leg(st, 'w4');
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('h');
    expect(zahl(st, 'p1')).toBe(13);
    expect(bu(st).pick).toBeUndefined();
    expect(arten(st)).toEqual(['buplay', 'budraw', 'buout', 'buscore', 'buend']);
    expect(eintrag(st, 'buplay')).toMatchObject({ last: true, pen: 10 });
    expect(eintrag(st, 'budraw')).toMatchObject({ p: 'p1', cnt: 10, must: true });
    expect(eintrag(st, 'buout')).toMatchObject({ p: 'h', four: true });
    expect(eintrag(st, 'buscore')).toMatchObject({ pts: { h: 0, p1: buHandPts(bu(st).P.p1), p2: 13 } });
  });

  it('H8: Reicht der Stapel nicht, verfällt der Rest', () => {
    const st = lage(['1p', '28 29', '36 37'], { deck: '', ruf: ['h'] });
    leg(st, '1p');
    expect(arten(st)).toEqual(['buplay', 'bumix', 'budraw', 'buout', 'buscore', 'buend']);
    expect(eintrag(st, 'budraw')).toMatchObject({ p: 'p1', cnt: 1 });
    expect(st.winner).toBe('h');
  });

  it('H9: Eine +2 als letzte Karte gibt auch die Kette weiter', () => {
    const st = lage(['28 29', '2p', '36 37'], { pile: '1p', pen: 2, ruf: ['p1'], am: 'p1' });
    leg(st, '2p');
    expect(st.winner).toBe('p1');
    expect(zahl(st, 'p2')).toBe(6);
    expect(zahl(st, 'h')).toBe(2);
  });

  it('H10: Die letzte Karte im letzten Zug vor der Notbremse gewinnt', () => {
    const zuege = (draw: boolean) => [2, 3, 4, 5, 6, 7, 8].map((n) => buMoves(n, { ...DEFAULT_RULES.bu, draw }));
    expect(zuege(false)).toEqual([200, 165, 160, 175, 210, 245, 280]);
    expect(zuege(true)).toEqual([400, 330, 320, 350, 420, 490, 560]);
    const st = lage(['16', '28 29', '36 37'], { n: 164, ruf: ['h'] });
    leg(st, '16');
    expect(st.winner).toBe('h');
    expect(arten(st)).not.toContain('bustop');
  });
});

describe('Ruf und Frist', () => {
  it('H11: Bei Farbwahl beginnt die Frist erst nach dem Wunsch, gerufen werden darf schon während der Wahl', () => {
    const st = lage(['w4 13', '28 29', '36 37']);
    leg(st, 'w4');
    expect(bu(st).late).toEqual([]);
    const jetzt = structuredClone(st);
    ok(st, wunsch(2));
    expect(bu(st).late).toEqual(['h']);
    ok(st, ruf, 'h');
    expect(bu(st)).toMatchObject({ late: [], ruf: ['h'] });
    ok(jetzt, ruf);
    ok(jetzt, wunsch(2));
    expect(bu(jetzt)).toMatchObject({ late: [], ruf: ['h'] });
  });

  it('R8: Rufen vorher mit zwei Karten, sonst zu früh, doppelt oder zu spät', () => {
    const st = lage(['16 17', '28 29 18', '36 14']);
    expect(nein(st, ruf, 'p1')).toBe('bu.late');
    expect(nein(st, ruf, 'p2')).toBe('bu.early');
    ok(st, ruf);
    expect(nein(st, ruf)).toBe('bu.done');
    leg(st, '16');
    expect(bu(st).late).toEqual([]);
    expect(nein(st, ruf, 'p1')).toBe('bu.early');
  });

  it('R8: Wer die Frist verstreichen lässt, bekommt zwei Karten. Das beendet nur der Gastgeber und nur einmal', () => {
    const st = lage(['16 17', '28 29 18', '36 14 13']);
    leg(st, '16');
    const { t } = bu(st);
    expect(nein(st, { type: 'bulate', p: 'h' }, 'p1')).toBe('any.hostOnly');
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(3);
    expect(eintrag(st, 'buforgot')).toMatchObject({ p: 'h', cnt: 2 });
    expect(bu(st)).toMatchObject({ late: [], t });
    expect(nein(st, { type: 'bulate', p: 'h' }, 'h')).toBe('any.hostOnly');
  });

  it('H12: Die letzte Karte mit offener Frist kostet zwei Karten, die Runde läuft weiter', () => {
    const st = lage(['1s 16', '28 29'], { pile: '19' });
    leg(st, '1s');
    expect(dran(st)).toBe('h');
    expect(bu(st).late).toEqual(['h']);
    leg(st, '16');
    expect(st.phase).toBe('play');
    expect(zahl(st, 'h')).toBe(2);
    expect(eintrag(st, 'buplay')).not.toHaveProperty('last');
    expect(dran(st)).toBe('p1');
  });

  it('H13: Mit einer +4 erst die Strafe, dann Wunsch und Pflicht wie sonst', () => {
    const st = lage(['1s w4', '2p w4b 29'], { pile: '19' });
    leg(st, '1s');
    leg(st, 'w4');
    expect(arten(st).slice(-2)).toEqual(['buplay', 'buforgot']);
    expect(zahl(st, 'h')).toBe(2);
    expect(bu(st).pick).toBe(true);
    ok(st, wunsch(2));
    expect(bu(st)).toMatchObject({ pen: 4, late: [] });
    leg(st, 'w4b');
    expect(bu(st).pen).toBe(8);
  });

  it('H14: Wächst die Hand, verfällt die Frist ohne Strafe', () => {
    const st = lage(['1p 16', '2p 28 29'], { pile: '19' });
    leg(st, '1p');
    leg(st, '2p');
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(5);
    expect(bu(st).late).toEqual([]);
    expect(arten(st)).not.toContain('buforgot');
  });

  it('H15: Mit der Runde enden alle Fristen', () => {
    const st = lage(['26', '27', '16'], { late: ['h', 'p1'], ruf: ['p2'], am: 'p2' });
    leg(st, '16');
    expect(st.winner).toBe('p2');
    expect(bu(st).late).toEqual([]);
    expect(arten(st)).not.toContain('buforgot');
  });

  it('H16: Eine Strafe stört weder die Farbwahl noch die Uhr der Person am Zug', () => {
    const st = lage(['26', 'w 27 28', '36 37'], { late: ['h'], am: 'p1' });
    leg(st, 'w');
    const { t } = bu(st);
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(3);
    expect(bu(st)).toMatchObject({ pick: true, t });
    expect(dran(st)).toBe('p1');
  });

  it('H17: Ziehen nach dem Ruf löscht ihn, ohne Strafe', () => {
    const st = lage(['16 26', '28 29', '36 37']);
    oben(st, '17');
    ok(st, ruf);
    ok(st, zieh);
    expect(bu(st).ruf).toEqual([]);
    ok(st, { type: 'bukeep' });
    expect(arten(st)).not.toContain('buforgot');
    bu(st).P.h = k('16 26');
    st.turn = 0;
    leg(st, '16');
    expect(bu(st).late).toEqual(['h']);
  });
});

describe('Leute und Richtung', () => {
  it('H18: Zu acht dreht die Richtung, dann setzt die siebte aus', () => {
    const st = lage(['1r 21 22', '23 24', '26 27', '28 29', '31 32', '33 34', '36 37', '1s 38 39']);
    leg(st, '1r');
    expect(bu(st).rev).toBe(true);
    expect(eintrag(st, 'buplay')).toMatchObject({ rev: true });
    expect(dran(st)).toBe('p7');
    leg(st, '1s');
    expect(eintrag(st, 'busit')).toMatchObject({ p: 'p6' });
    expect(dran(st)).toBe('p5');
  });

  it('H19: Auch der Platz der KI zählt für die Richtung', () => {
    const st = lage(['1r 21 22', '23 24', '26 27']);
    st.players[1].bot = true;
    leg(st, '1r');
    expect(dran(st)).toBe('p2');
  });

  it('R4: Zu zweit ist man nach Aussetzen und Richtung gleich noch einmal dran, als neuer Zug', () => {
    for (const c of ['1s', '1r']) {
      const st = lage([`${c} 21 22`, '23 24']);
      const { t } = bu(st);
      leg(st, c);
      expect(dran(st)).toBe('h');
      expect(bu(st).t).toBe(t + 1);
      expect(bu(st).rev).toBeUndefined();
    }
  });
});

describe('Stapel leer und Zeit um', () => {
  it('H21: Mitten in der Pflicht wird gemischt, die oberste und der Wunsch bleiben', () => {
    const st = lage(['26 27', '28 29', '36 37'], {
      pile: '11 12 13 14 16 w4',
      deck: '19',
      wish: 3,
      pen: 4,
    });
    ok(st, zieh);
    expect(arten(st)).toEqual(['bumix', 'budraw']);
    expect(eintrag(st, 'bumix')).toMatchObject({ cnt: 5 });
    expect(eintrag(st, 'budraw')).toMatchObject({ cnt: 4 });
    expect(zahl(st, 'h')).toBe(6);
    expect(bu(st)).toMatchObject({ pile: ['uw4:0'], wish: 3, pen: 0 });
    expect(bu(st).deck).toHaveLength(2);
  });

  it('H22: Ist nichts zu ziehen, nennt es den Grund. Zeit um beendet den Zug ohne Karte', () => {
    const st = lage(['17 26', '18 22', '19 23'], { deck: '' });
    expect(nein(st, zieh)).toBe('bu.empty');
    auto(st);
    expect(zahl(st, 'h')).toBe(2);
    expect(arten(st)).toEqual(['bupass']);
    expect(dran(st)).toBe('p1');
  });

  it('H23: Kann eine ganze Runde lang niemand etwas tun, wird gezählt', () => {
    const st = lage(['26', '27 28', '36 37'], { deck: '', late: ['h'] });
    spaet(st, 'h');
    expect(arten(st)).toEqual(['buforgot', 'bupass', 'bupass', 'bupass', 'bustop', 'buscore', 'buend']);
    expect(eintrag(st, 'bustop')).toMatchObject({ how: 'stuck' });
    expect(bu(st).res!.by).toBeNull();
    // Niemand ist fertig, die wenigsten Punkte gewinnen
    expect(st.winner).toBe('h');
  });

  it('H24: Nimmt eine Strafe die letzte Karte, ist der Zug von selbst vorbei', () => {
    const st = lage(['17', '28 29', '36 37'], { deck: '21', late: ['h'], am: 'p2' });
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(2);
    expect(eintrag(st, 'bupass')).toMatchObject({ p: 'p2' });
    expect(dran(st)).toBe('h');
  });

  it('H24: Offene Wahl, Pflicht und gezogene Karte bleiben dabei stehen', () => {
    for (const l of [{ pick: true }, { seat: true }, { pen: 2 }, { drew: 'u36:0' }] as const) {
      const st = lage(['17', '28 29', '36 37'], { deck: '21', late: ['h'], am: 'p2', ...l });
      spaet(st, 'h');
      expect(dran(st)).toBe('p2');
    }
  });

  it('H25: Wer schon gezogen hat, zieht bei Zeit um keine zweite', () => {
    const st = lage(['17 26 27', '28 29', '36 37']);
    oben(st, '14');
    ok(st, zieh);
    auto(st);
    expect(zahl(st, 'h')).toBe(4);
    expect(dran(st)).toBe('p1');
    // Und wer noch nicht gezogen hat, behält die passende Karte
    const st2 = lage(['17 26 27', '28 29', '36 37']);
    oben(st2, '14');
    auto(st2);
    expect(bu(st2).P.h).toContain('u14:0');
    expect(dran(st2)).toBe('p1');
  });

  it('H26: Zeit um bei Pflicht zieht alles, gelegt wird nichts', () => {
    const st = lage(['26 27', 'w4 29', '36 37'], { pile: '1p', pen: 6, am: 'p1' });
    auto(st);
    expect(zahl(st, 'p1')).toBe(8);
    expect(dran(st)).toBe('p2');
    expect(arten(st)).toEqual(['budraw']);
  });

  it('H27: Zeit um beim Wunsch nimmt die häufigste Farbe, sonst die erste', () => {
    const st = lage(['w wb w4', '28 29']);
    leg(st, 'w');
    auto(st);
    expect(bu(st).wish).toBe(1);
    expect(eintrag(st, 'buwish')).toMatchObject({ f: 1, auto: true });
    expect(buBestColor(k('w w4 21 22 31'))).toBe(2);
    expect(buBestColor(k('41 31 w wb wc'))).toBe(3);
  });
});

describe('R20: Um Coins muss legen, wer legen kann', () => {
  const coins = (...a: Parameters<typeof lage>): State => {
    const st = lage(...a);
    // Einsatz gibt es nur an offenen Tischen, sonst nimmt ihn der nächste Zug wieder weg
    Object.assign(st.rules, { open: true, stake: 100 });
    return st;
  };

  it('Ziehen ist gesperrt und nennt den Grund, auch wenn nur eine schwarze Karte passt. Die Wahl bleibt frei', () => {
    const st = coins(['17 25 38', '28 29', '36 37']);
    expect(nein(st, zieh)).toBe('bu.mustPlay');
    leg(structuredClone(st), '25');
    leg(st, '17');
    for (const c of ['w', 'w4']) expect(nein(coins([`${c} 26 38`, '28 29', '36 37']), zieh)).toBe('bu.mustPlay');
    // Ohne Coins bleibt Ziehen frei
    ok(lage(['17 25 38', '28 29', '36 37']), zieh);
  });

  it('Eine offene Ziehpflicht darf man nehmen, auch mit einer Ziehkarte auf der Hand', () => {
    const st = coins(['2p 26', '28 29', '36 37'], { pile: '1p', pen: 2 });
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(4);
    expect(dran(st)).toBe('p1');
  });

  it('Die gezogene +4 liegt sofort, ohne „Behalten“. Wünschen darf man noch selbst', () => {
    const st = coins(['26 27', '28 29', '36 37']);
    oben(st, 'w4');
    ok(st, zieh);
    expect(arten(st)).toEqual(['budraw', 'buplay']);
    expect(eintrag(st, 'buplay')).toMatchObject({ c: 'uw4:0', pen: 4 });
    expect(eintrag(st, 'buplay')).not.toHaveProperty('auto');
    expect(bu(st)).toMatchObject({ pick: true, P: { h: k('26 27') } });
    expect(bu(st).drew).toBeUndefined();
    expect(nein(st, { type: 'bukeep' })).toBe('bu.noKeep');
    ok(st, wunsch(4));
    expect(dran(st)).toBe('p1');
    expect(bu(st)).toMatchObject({ pen: 4, wish: 4 });
  });

  it('Passt die gezogene nicht, ist der Zug vorbei. Passt sie als vorletzte, beginnt die Frist', () => {
    const st = coins(['26 27', '18 29', '36 37']);
    oben(st, '38');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
    const eine = coins(['26', '18 29', '36 37'], { ruf: ['h'] });
    oben(eine, '14');
    ok(eine, zieh);
    expect(bu(eine)).toMatchObject({ late: ['h'], ruf: [], P: { h: k('26') } });
  });

  it('Die Uhr legt eine passende Karte wie die KI, sonst zieht sie und legt die gezogene, wenn sie passt', () => {
    const st = coins(['12 19 w 26', '28 29 22', '36 37 38']);
    auto(st);
    expect(arten(st)).toEqual(['buplay']);
    expect(eintrag(st, 'buplay')).toMatchObject({ c: 'u19:0', auto: true });
    expect(dran(st)).toBe('p1');
    // Nur die Farbwahl passt: Sie liegt, und der Wunsch ist die häufigste Farbe
    const nur = coins(['w 26 27 38', '28 29', '36 37']);
    auto(nur);
    expect(arten(nur)).toEqual(['buplay', 'buwish']);
    expect(eintrag(nur, 'buwish')).toMatchObject({ f: 2, auto: true });
    expect(dran(nur)).toBe('p1');
    const plus = coins(['26 27', '28 29', '36 37']);
    oben(plus, 'w4');
    auto(plus);
    expect(arten(plus)).toEqual(['budraw', 'buplay', 'buwish']);
    expect(bu(plus)).toMatchObject({ pen: 4, wish: 2 });
    expect(dran(plus)).toBe('p1');
    const daneben = coins(['26 27', '28 29', '36 37']);
    oben(daneben, '38');
    auto(daneben);
    expect(arten(daneben)).toEqual(['budraw']);
    expect(dran(daneben)).toBe('p1');
  });

  it('Die Uhr nimmt eine Ziehpflicht, statt zu stapeln, und zu zweit endet ihr Zug auch nach Aussetzen', () => {
    const st = coins(['2p 26', '28 29', '36 37'], { pile: '1p', pen: 2 });
    auto(st);
    expect(arten(st)).toEqual(['budraw']);
    const zwei = coins(['1s 26 27', '28 29']);
    const { t } = bu(zwei);
    auto(zwei);
    expect(bu(zwei).t).toBe(t + 1);
    expect(dran(zwei)).toBe('h');
  });
});

describe('Hände tauschen', () => {
  const an = { swap: true };

  it('H28: Nach der 7 tauscht man mit einer Person nach Wahl, die anderen sehen nur Zahlen', () => {
    const st = lage(['17 21 22 23 24 26', '31 32 33 34', '41 42'], {}, an);
    leg(st, '17');
    expect(bu(st).seat).toBe(true);
    expect(dran(st)).toBe('h');
    expect(nein(st, zieh)).toBe('bu.pickSeat');
    expect(legNein(st, '21')).toBe('bu.pickSeat');
    for (const p of ['h', 'gibtsnicht', 'constructor']) expect(nein(st, tausch(p))).toBe('any.unknown');
    ok(st, tausch('p2'));
    expect(bu(st).P.h).toEqual(k('41 42'));
    expect(bu(st).P.p2).toHaveLength(5);
    expect(dran(st)).toBe('p1');
    expect(nein(st, tausch('h'))).toBe('bu.noSwap');
    expect(eintrag(st, 'buswap')).toEqual({ n: expect.any(Number), name: 'Mia', k: 'buswap', p: 'h', to: 'p2' });
    const v = sicht(st, 'p1');
    expect(v.bu!.P).toEqual({ h: 2, p1: k('31 32 33 34'), p2: 5 });
    expect(JSON.stringify(v)).not.toMatch(/u[24]\d:/);
  });

  it('H29: Nach der 0 geben alle in Spielrichtung weiter', () => {
    const st = lage(['10 21 22 23 24', '31 32 33 34 36 37', '41 42'], { rev: true }, an);
    leg(st, '10');
    expect(bu(st).P).toEqual({ h: k('31 32 33 34 36 37'), p1: k('41 42'), p2: k('21 22 23 24') });
    expect(dran(st)).toBe('p2');
    expect(eintrag(st, 'bugive')).toEqual({ n: expect.any(Number), name: 'Mia', k: 'bugive', p: 'h' });
  });

  it('H30: Nach einer 7 beginnt nie eine Frist, und wer durch den Tausch eine Karte hält, muss nicht rufen', () => {
    const st = lage(['17 18', '31 32 33 34 36', '41 42'], {}, an);
    leg(st, '17');
    expect(bu(st).late).toEqual([]);
    ok(st, tausch('p1'));
    expect(zahl(st, 'h')).toBe(5);
    expect(bu(st).late).toEqual([]);
    leg(st, '18');
    expect(st.winner).toBe('p1');
    expect(arten(st)).not.toContain('buforgot');
  });

  it('R15: Eine 0 öffnet ebenso keine Frist und löscht alle offenen', () => {
    const st = lage(['10 18', '31', '41 42'], { late: ['p1'], ruf: ['p2'] }, an);
    leg(st, '10');
    expect(bu(st)).toMatchObject({ late: [], ruf: [] });
  });

  it('H31: Die Frist von jemandem, der nicht tauscht, läuft weiter', () => {
    const st = lage(['21 22', '31 32', '41', '17 23 24'], { late: ['p2'], am: 'p3' }, an);
    leg(st, '17');
    ok(st, tausch('h'));
    expect(bu(st).late).toEqual(['p2']);
    // Bei den beiden, die tauschen, verfällt sie
    const zwei = lage(['21', '31 32', '41', '17 23 24'], { late: ['h', 'p2'], am: 'p3' }, an);
    leg(zwei, '17');
    ok(zwei, tausch('h'));
    expect(bu(zwei).late).toEqual(['p2']);
  });

  it('H32: Als letzte Karte gewinnen 7 und 0 ohne Tausch', () => {
    for (const c of ['17', '10']) {
      const st = lage([c, '31 32', '41 42'], { ruf: ['h'] }, an);
      leg(st, c);
      expect(st.winner).toBe('h');
      expect(arten(st)).toEqual(['buplay', 'buout', 'buscore', 'buend']);
    }
  });

  it('H33: Zu zweit mit offener Frist erst die Strafe, dann der Tausch ohne Frage', () => {
    const st = lage(['1s 17', '31 32 33'], {}, an);
    leg(st, '1s');
    expect(bu(st).late).toEqual(['h']);
    leg(st, '17');
    expect(arten(st).slice(-3)).toEqual(['buplay', 'buforgot', 'buswap']);
    expect(bu(st).P.h).toEqual(k('31 32 33'));
    expect(zahl(st, 'p1')).toBe(2);
    expect(bu(st).late).toEqual([]);
    expect(dran(st)).toBe('p1');
  });

  it('H34: Zeit um tauscht mit den wenigsten Karten, bei Gleichstand der ersten in Spielrichtung', () => {
    const st = lage(['17 21 22', '31 32 33', '41 42 43', '23 24 26 27 28'], { rev: true }, an);
    leg(st, '17');
    auto(st);
    expect(eintrag(st, 'buswap')).toMatchObject({ to: 'p2', auto: true });
    expect(dran(st)).toBe('p3');
  });

  it('H35: Eine vorgezogene Karte geht mit der alten Hand, das Ablegen nennt den Grund', () => {
    const st = lage(['17 21 22', '18 32 33', '41 42 43'], {}, an);
    leg(st, '17');
    ok(st, tausch('p1'));
    expect(dran(st)).toBe('p1');
    const v = sicht(st, 'p1');
    const src = { g: 'bunt', from: 'hand', card: karte('18') } as const;
    expect(buDropOf(v, 'p1', src, { z: 'pile' })).toEqual({ ok: false, r: { e: 'any.cardGone' } });
  });

  it('Ohne den Schalter sind 7 und 0 gewöhnliche Zahlen', () => {
    for (const c of ['17', '10']) {
      const st = lage([`${c} 21`, '31 32', '41 42']);
      leg(st, c);
      expect(arten(st)).toEqual(['buplay']);
      expect(bu(st).late).toEqual(['h']);
    }
  });
});

describe('Ziehen, bis es passt', () => {
  const an = { draw: true };

  it('H36: Ein Tipp zieht alles auf einmal, legen darf man nur die letzte', () => {
    const st = lage(['16 21', '31 32', '41 42'], {}, an);
    oben(st, '14 22 23 24');
    const zeit = structuredClone(st);
    ok(st, zieh);
    expect(bu(st).P.h).toEqual(k('16 21 24 23 22 14'));
    expect(bu(st).drew).toBe('u14:0');
    expect(arten(st)).toEqual(['budraw']);
    expect(eintrag(st, 'budraw')).toEqual({ n: expect.any(Number), name: 'Mia', k: 'budraw', p: 'h', cnt: 4 });
    expect(legNein(st, '16')).toBe('bu.drawnOnly');
    expect(sicht(st, 'p1').bu).toMatchObject({ drew: true, P: { h: 6 } });
    auto(zeit);
    expect(bu(zeit).P.h).toEqual(bu(st).P.h);
    expect(dran(zeit)).toBe('p1');
  });

  it('H37: Passt gar nichts, bleibt alles auf der Hand und der Zug ist vorbei', () => {
    const st = lage(['21', '18 32', '41 42'], { pile: '28 29 15', deck: '26 27' }, an);
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(5);
    expect(bu(st)).toMatchObject({ pile: ['u15:0'], deck: [] });
    expect(bu(st).drew).toBeUndefined();
    expect(eintrag(st, 'budraw')).toMatchObject({ cnt: 4 });
    expect(dran(st)).toBe('p1');
  });

  it('R16: Bei der Pflicht bleibt es bei der festen Zahl', () => {
    const st = lage(['21 22', '31 32', '41 42'], { pile: '1p', pen: 2 }, an);
    oben(st, '23 24 26');
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(4);
    expect(dran(st)).toBe('p1');
  });
});

describe('Wertung und Ende', () => {
  it('R10: Zahlen wie aufgedruckt, Zeichen und +2 je 20, Farbwahl und +4 je 50', () => {
    expect(buHandPts(k('10 19 1s 2r 3p w w4'))).toBe(169);
    expect(buHandPts(buCards())).toBe(1240);
  });

  it('H38: Bei einer Runde trennt die Zahl der Karten, bei dreien nicht', () => {
    const st = lage(['16', '10', '20 40'], { ruf: ['h'] });
    leg(st, '16');
    expect(bu(st).res!.pts).toEqual({ h: 0, p1: 0, p2: 0 });
    expect(plaetze(st)).toEqual([1, 2, 3]);
    expect(st.winner).toBe('h');
    const drei = lage(['16', '10', '20 40'], { ruf: ['h'], r: 3, sum: { h: 50, p1: 20, p2: 20 } }, { rounds: 3 });
    leg(drei, '16');
    expect(drei.phase).toBe('over');
    expect(plaetze(drei)).toEqual([3, 1, 1]);
    expect(drei.winner).toBeNull();
  });

  it('R13: Mit „Ziehen, bis es passt“ greift die Notbremse erst nach doppelt so vielen Zügen, auch mit Händetausch', () => {
    for (const [n, regeln, ende] of [
      [164, {}, true],
      [164, { draw: true }, false],
      [328, { draw: true, swap: true }, false],
      [329, { draw: true, swap: true }, true],
    ] as const) {
      const st = lage(['16 21 22', '31 32', '41 42 43'], { pile: '18', n }, regeln);
      leg(st, '16');
      expect(arten(st).includes('bustop'), `${n} ${JSON.stringify(regeln)}`).toBe(ende);
    }
  });

  it('H39: Bei der Notbremse verfällt eine offene Pflicht, gezählt wird die Hand', () => {
    const st = lage(['2p 21 22', '31 32', '41 42 43'], { pile: '1p', pen: 8, n: 164 });
    leg(st, '2p');
    expect(arten(st)).toEqual(['buplay', 'bustop', 'buscore', 'buend']);
    expect(eintrag(st, 'bustop')).toMatchObject({ how: 'brake' });
    expect(st.players.map((p) => zahl(st, p.id))).toEqual([2, 2, 3]);
    expect(bu(st)).toMatchObject({ pen: 0, sum: { h: 3, p1: 3, p2: 6 } });
    // h und p1 haben gleich viele Punkte und Karten: geteilter erster Platz, niemand gewinnt allein
    expect(plaetze(st)).toEqual([1, 1, 3]);
    expect(st.reigns?.bunt).toMatchObject({ lose: 'p2' });
  });

  it('R20: Beim Abbruch zählen erst die fertigen Runden, dann die Karten, auch in einer Ansicht', () => {
    const st = lage(['16', '26 27', '36 37 38'], { sum: { h: 9, p1: 5, p2: 5 } }, { rounds: 3 });
    const wert = (t: Parameters<typeof buLogic.pts>[0]): number[] => ['h', 'p1', 'p2'].map((p) => buLogic.pts(t, p));
    expect(wert(st)).toEqual([-9001, -5002, -5003]);
    expect(wert(sicht(st, 'p2'))).toEqual([-9001, -5002, -5003]);
  });
});
