/*
 * Mau-Mau: Regeln und Härtefälle. Die Nummern stehen in docs/spiele/mau-mau-faelle.md (O, S, L, K, B, Z, M, E) und
 * docs/pruefung/mau-mau-vorab.md (MM) im Swift-Repo. Zu dritt sitzen h, p1, p2 in dieser Reihenfolge, h ist dran.
 */
import { describe, expect, it, vi } from 'vitest';
import { mmBestSuit, mmBrake, mmHandPts, mmLogic, mmWhyNot } from '../../src/game/maumau';
import type { MmAction } from '../../src/game/maumau-typen';
import type { State, Suit } from '../../src/game/types';
import { rngF } from './helpers';
import { act, alleKarten, arten, dran, eintrag, k, lage, leg, mm, nein, oben, ok, sicht, tisch } from './maumau-tisch';

// GERUEST: weg, sobald evening.ts Mau-Mau kennt
vi.mock('../../src/game/evening', async (o) => ({ ...(await o<object>()), countEvening: () => undefined }));

const zieh: MmAction = { type: 'mmdraw' };
const mau: MmAction = { type: 'mmmau' };
const wunsch = (s: Suit): MmAction => ({ type: 'mmwish', s });
const karte = (card: string): MmAction => ({ type: 'mmplay', card });
const spaet = (st: State, p: string): void => ok(st, { type: 'mmlate', p }, 'h');
const auto = (st: State, pid = dran(st)): void => expect(mmLogic.auto(st, pid, rngF(5))).toBeNull();
const zahl = (st: State, id: string): number => mm(st).P[id].length;

describe('Geben und Startkarte', () => {
  it('L1 bis L3: bis vier Leute 32 Karten, ab fünf 64', () => {
    for (const [n, alle, stapel] of [
      [2, 32, 21],
      [4, 32, 11],
      [5, 64, 38],
      [8, 64, 23],
    ]) {
      const st = tisch(n);
      expect(new Set(alleKarten(st)).size).toBe(alle);
      expect(mm(st).deck).toHaveLength(stapel);
      expect(st.players.every((p) => zahl(st, p.id) === 5)).toBe(true);
    }
  });

  it('R2: keine Karte mit Wirkung zum Start, je nach Schalter auch keine 9 und kein Ass', () => {
    const oben_ = new Set<string>();
    for (let s = 1; s <= 300; s++) {
      const r = mm(tisch(4, {}, s)).pile[0].slice(1);
      expect(['7', '8', 'B']).not.toContain(r);
      oben_.add(r);
      expect(['7', '8', 'B', '9', 'A']).not.toContain(mm(tisch(4, { nine: true, ace: true }, s)).pile[0].slice(1));
    }
    expect(oben_).toContain('9');
    expect(oben_).toContain('A');
  });

  it('O2: Gibt es keine gewöhnliche Karte mehr, liegt die oberste ohne Wirkung und nichts hängt', () => {
    // Zu acht mit beiden Schaltern gäbe es 24 gewöhnliche Karten, zu viert bleiben 12 Karten im Stapel. Viele Tische
    // suchen, bis einer wirklich nur Sonderkarten übrig hat
    let gefunden = 0;
    for (let s = 1; s <= 12_000; s++) {
      const st = tisch(4, { nine: true, ace: true }, s);
      if (!['7', '8', 'B', '9', 'A'].includes(mm(st).pile[0].slice(1))) continue;
      gefunden++;
      expect(mm(st)).toMatchObject({ pen: 0 });
      expect(mm(st).pick ?? mm(st).skip ?? mm(st).wish).toBeUndefined();
      expect(alleKarten(st)).toHaveLength(32);
    }
    expect(gefunden).toBeGreaterThan(0);
  });

  it('Bube als Startkarte ohne Wunsch: seine Farbe passt, ein Bube nicht', () => {
    const st = lage(['HK SB C9', 'C10', 'D10'], { pile: 'HB' });
    expect(nein(st, karte('SB'))).toBe('mm.jackJack');
    expect(nein(st, karte('C9'))).toBe('mm.noMatch');
    leg(st, 'HK');
  });

  it('die nächste Runde fängt die nächste Person an, mit neuem Blatt und alter Summe', () => {
    const st = tisch(3, { rounds: 3 });
    const start = mm(st).start;
    const ids = st.players.map((p) => p.id);
    mm(st).P[dran(st)] = [mm(st).pile[0].slice(0, 1) + '10'];
    mm(st).pile = [mm(st).pile[0].slice(0, 1) + '9'];
    leg(st, mm(st).P[dran(st)][0]);
    expect(st.phase).toBe('end');
    const sum = { ...mm(st).sum };
    mmLogic.nextRound(st, rngF(2));
    expect(st.phase).toBe('play');
    expect(mm(st)).toMatchObject({ r: 2, n: 0, sum, start: ids[(ids.indexOf(start) + 1) % 3] });
    expect(dran(st)).toBe(mm(st).start);
    expect(mm(st).res).toBeUndefined();
    expect(alleKarten(st)).toHaveLength(32);
  });
});

describe('Legen und Ziehen', () => {
  it('R3: Farbe oder Wert, sonst nennt der Grund die oberste Karte', () => {
    const st = lage(['HK S9 C10 CD', 'C9', 'D9']);
    expect(act(st, 'h', karte('C10'))).toEqual({ e: 'mm.noMatch', a: { top: 'H9' } });
    expect(nein(st, karte('SA'))).toBe('any.cardGone');
    expect(nein(st, karte('C9'), 'p1')).toBe('any.notYourTurn');
    leg(st, 'S9');
    expect(dran(st)).toBe('p1');
  });

  it('R3: genau eine ziehen, passt sie, darf nur sie liegen oder man behält sie', () => {
    const st = lage(['HK C10 CD', 'C9 CA', 'D9 DA']);
    oben(st, 'HA');
    const t = mm(st).t;
    ok(st, zieh);
    expect(mm(st)).toMatchObject({ drew: 'HA', t });
    expect(dran(st)).toBe('h');
    expect(nein(st, karte('HK'))).toBe('mm.drawnOnly');
    expect(nein(st, zieh)).toBe('mm.drawn');
    const zwei = structuredClone(st);
    leg(st, 'HA');
    expect(dran(st)).toBe('p1');
    ok(zwei, { type: 'mmkeep' });
    expect(dran(zwei)).toBe('p1');
    expect(mm(zwei).drew).toBeUndefined();
    expect(mm(zwei).P.h).toContain('HA');
  });

  it('R3: Passt die gezogene nicht, ist der Zug vorbei', () => {
    const st = lage(['HK C10 CD', 'C9', 'D9']);
    oben(st, 'SA');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
    expect(nein(st, { type: 'mmkeep' })).toBe('any.unknown');
  });

  it('mm.noplay: Ziehen beendet den Zug, auch wenn die Karte passt', () => {
    const st = lage(['HK C10 CD', 'C9', 'D9'], {}, { noplay: true });
    oben(st, 'HA');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
  });

  it('L4, L5: Zwillinge aus zwei Blättern sind einzeln wählbar', () => {
    const st = lage(['H9 H9:2 CA', 'C10', 'D10', 'S10', 'CK'], { pile: 'HK' });
    leg(st, 'H9:2');
    expect(mm(st).P.h).toEqual(['H9', 'CA']);
    expect(mm(st).pile.at(-1)).toBe('H9:2');
  });
});

describe('Stapel leer und neu mischen', () => {
  it('S1, S2: Die oberste bleibt, der Rest wird gemischt, beliebig oft', () => {
    const st = lage(['HK C10 CD', 'S10 SD', 'D9 DA'], { pile: 'C7 C8 CK S9 H9', deck: '' });
    ok(st, zieh);
    expect(mm(st).pile).toEqual(['H9']);
    expect(mm(st).deck).toHaveLength(3);
    expect(arten(st).slice(0, 2)).toEqual(['mmmix', 'mmdraw']);
    for (let i = 0; i < 2; i++) {
      const S = mm(st);
      S.pile = [...S.deck, 'H9'];
      S.deck = [];
      ok(st, S.drew ? { type: 'mmkeep' } : zieh);
    }
    expect(st.log.filter((e) => e.k === 'mmmix').length).toBeGreaterThan(1);
  });

  it('S3: Mitten in der Ziehpflicht wird gemischt, ein Zug, ein Eintrag', () => {
    const st = lage(['HK C10', 'S10 SD', 'D9 DA'], { pile: 'CK S9 SA CA HA H7', deck: 'C9', pen: 4 });
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(6);
    expect(mm(st)).toMatchObject({ pen: 0 });
    expect(arten(st)).toEqual(['mmmix', 'mmdraw']);
    expect(eintrag(st, 'mmdraw')).toMatchObject({ cnt: 4, must: true });
    expect(dran(st)).toBe('p1');
  });

  it('S4: Reicht es nicht, verfällt der Rest', () => {
    const st = lage(['HK C10', 'S10 SD', 'D9 DA'], { pile: 'CK S9 H7', deck: 'C9', pen: 4 });
    ok(st, zieh);
    expect(eintrag(st, 'mmdraw')).toMatchObject({ cnt: 3 });
    expect(mm(st).pen).toBe(0);
  });

  it('S5: Gibt es gar nichts, ist die Kette trotzdem gelöscht', () => {
    const st = lage(['HK C10', 'H10 SD', 'D9 DA'], { pile: 'H7', deck: '', pen: 2 });
    ok(st, zieh);
    expect(eintrag(st, 'mmdraw')).toMatchObject({ cnt: 0, must: true });
    expect(dran(st)).toBe('p1');
  });

  it('S6: Der Wunsch überlebt das Mischen', () => {
    const st = lage(['C10 CD', 'S10', 'D9'], { pile: 'CK S9 SA SB', deck: '', wish: 'H' });
    ok(st, zieh);
    expect(mm(st)).toMatchObject({ wish: 'H', pile: ['SB'] });
  });

  it('O6, S8: Ohne Karten zum Ziehen ist der Zug von selbst vorbei, einmal herum wird gezählt', () => {
    const st = lage(['HK C10', 'S10 SD', 'CA DA'], { pile: 'H9', deck: '' });
    expect(nein(st, zieh)).toBe('mm.empty');
    leg(st, 'HK');
    // Jetzt liegen zwei Karten: p1 kann ziehen, danach geht nichts mehr
    expect(dran(st)).toBe('p1');
    const zu = lage(['CK C10', 'S10 SD', 'CA DA'], { pile: 'H9', deck: '', late: ['h'] });
    spaet(zu, 'h');
    expect(arten(zu)).toEqual(['mmforgot', 'mmpass', 'mmpass', 'mmpass', 'mmstop', 'mmscore', 'mmend']);
    expect(eintrag(zu, 'mmstop')).toMatchObject({ how: 'stuck' });
    expect(mm(zu).res!.by).toBeNull();
  });

  it('S9: Kann jemand legen, ist die Zählung wieder bei null', () => {
    const st = lage(['CK C10', 'S10 SD', 'HA DA'], { pile: 'H9', deck: '', late: ['h'] });
    spaet(st, 'h');
    expect(dran(st)).toBe('p2');
    expect(mm(st).stuck).toBe(2);
    leg(st, 'HA');
    expect(mm(st).stuck).toBe(0);
    expect(st.phase).toBe('play');
  });

  it('Eine Strafe nimmt die letzte Karte vom Stapel: Wer am Zug ist, wartet nicht', () => {
    const st = lage(['CK C10', 'S10', 'HA DA'], { pile: 'H9', deck: 'SK', late: ['p1'] });
    expect(mmWhyNot(st, 'h', zieh)).toBeNull();
    spaet(st, 'p1');
    expect(eintrag(st, 'mmforgot')).toMatchObject({ p: 'p1', cnt: 1 });
    expect(arten(st)).toEqual(['mmforgot', 'mmpass', 'mmpass']);
    expect(dran(st)).toBe('p2');
  });

  it('MM9: Die verbotene letzte Sonderkarte zählt als „kann nicht“', () => {
    const st = lage(['H8', 'S10 SD', 'HA DA'], { pile: 'H9', deck: '', late: ['p1'] }, { noend: true });
    spaet(st, 'p1');
    // Erst h (nur die verbotene 8), dann p1, p2 kann das Ass legen
    expect(st.log.filter((e) => e.k === 'mmpass')).toMatchObject([{ p: 'h' }, { p: 'p1' }]);
    expect(dran(st)).toBe('p2');
  });
});

describe('Sieben', () => {
  it('K1, K7: Die Pflicht wächst, wer zieht, löscht sie', () => {
    const st = lage(['H7 CK CA', 'S7 CD C9', 'D10 S10 SA']);
    leg(st, 'H7');
    expect(eintrag(st, 'mmplay')).toMatchObject({ pen: 2 });
    leg(st, 'S7');
    expect(eintrag(st, 'mmplay')).toMatchObject({ pen: 4 });
    ok(st, zieh);
    expect(zahl(st, 'p2')).toBe(7);
    expect(mm(st).pen).toBe(0);
    expect(dran(st)).toBe('h');
    expect(nein(st, karte('CA'))).toBe('mm.noMatch');
  });

  it('K2, K3: Vier Siebenen machen acht, acht machen sechzehn', () => {
    const st = lage(['H7 CK CA', 'S7 CD C9', 'D7 S10 SA', 'C7 D8 D9']);
    for (const c of ['H7', 'S7', 'D7', 'C7']) leg(st, c);
    expect(mm(st).pen).toBe(8);
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(10);
    const acht = lage(['H7 CK H7:2', 'S7 CD S7:2', 'D7 S10 D7:2', 'C7 D8 C7:2', 'SK SD SA']);
    for (const c of ['H7', 'S7', 'D7', 'C7']) leg(acht, c);
    mm(acht).pen = 14;
    ok(acht, zieh);
    expect(zahl(acht, 'p4')).toBe(17);
  });

  it('K4 bis K6: Bei offener Pflicht hilft nur eine 7', () => {
    const st = lage(['SB HK H10', 'C9', 'D9'], { pile: 'H7', pen: 2 });
    expect(nein(st, karte('SB'))).toBe('mm.sevenJack');
    expect(nein(st, karte('HK'))).toBe('mm.sevenOnly');
    oben(st, 'S7');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
    expect(nein(st, karte('S7'), 'h')).toBe('any.notYourTurn');
  });

  it('K8: Zu zweit trifft die Kette einen selbst', () => {
    const st = lage(['H7 D7 CK', 'S7 CD C9']);
    leg(st, 'H7');
    leg(st, 'S7');
    leg(st, 'D7');
    expect(mm(st).pen).toBe(6);
    expect(dran(st)).toBe('p1');
  });

  it('K9: Ohne „Sieben weitergeben“ zieht, wer dran ist, immer zwei', () => {
    const st = lage(['H7 CK CA', 'S7 CD C9', 'D10 S10'], {}, { stack: false });
    leg(st, 'H7');
    expect(nein(st, karte('S7'))).toBe('mm.sevenOff');
    expect(nein(st, karte('CD'))).toBe('mm.sevenOff');
    ok(st, zieh);
    expect(zahl(st, 'p1')).toBe(5);
  });

  it('K11, K12: Eine 7 in der gewünschten Farbe bedient den Wunsch, eine andere nicht', () => {
    const st = lage(['H7 S7 CK', 'C9', 'D9'], { pile: 'CB', wish: 'H' });
    expect(act(st, 'h', karte('S7'))).toEqual({ e: 'mm.wish', a: { s: 'H' } });
    leg(st, 'H7');
    expect(mm(st)).toMatchObject({ pen: 2 });
    expect(mm(st).wish).toBeUndefined();
  });
});

describe('Acht, Neun und Ass', () => {
  it('R5: Die nächste Person setzt aus, bis zur Tat danach steht es am Platz', () => {
    const st = lage(['H8 CK CA', 'S7 CD', 'D10 H10 SA']);
    leg(st, 'H8');
    expect(dran(st)).toBe('p2');
    expect(mm(st).sat).toBe('p1');
    expect(arten(st)).toEqual(['mmplay', 'mmsit']);
    leg(st, 'H10');
    expect(mm(st).sat).toBeUndefined();
  });

  it('L7: Zu zweit ist man gleich wieder dran, mit neuer Uhr', () => {
    const st = lage(['H8 CK CA', 'S7 CD']);
    const t = mm(st).t;
    leg(st, 'H8');
    expect(dran(st)).toBe('h');
    expect(mm(st).t).toBe(t + 1);
  });

  it('MM3: Mit „Acht weitergeben“ wird immer gefragt, nur eine 8 oder aussetzen', () => {
    const st = lage(['H8 CK CA', 'S8 SB H10', 'D10 S10 SA'], {}, { eight: true });
    leg(st, 'H8');
    expect(dran(st)).toBe('p1');
    expect(nein(st, karte('SB'))).toBe('mm.eightOnly');
    expect(nein(st, karte('H10'))).toBe('mm.eightOnly');
    expect(nein(st, zieh)).toBe('mm.eightOnly');
    leg(st, 'S8');
    expect(dran(st)).toBe('p2');
    ok(st, { type: 'mmsit' });
    expect(mm(st)).toMatchObject({ sat: 'p2' });
    expect(mm(st).skip).toBeUndefined();
    expect(dran(st)).toBe('h');
  });

  it('MM3 zu zweit: 8 auf 8, dann setzt die erste Person aus', () => {
    const st = lage(['H8 CK CA', 'S8 SD H10'], {}, { eight: true });
    leg(st, 'H8');
    leg(st, 'S8');
    ok(st, { type: 'mmsit' });
    expect(dran(st)).toBe('p1');
  });

  it('L8 bis L10: Die 9 dreht, zu zweit nicht, zweimal ist wie am Anfang', () => {
    const zwei = lage(['H9 CK', 'S7 CD'], { pile: 'HK' }, { nine: true });
    leg(zwei, 'H9');
    expect(dran(zwei)).toBe('p1');
    expect(mm(zwei).rev).toBeUndefined();
    const st = lage(['H9 CK CA', 'C9 CD', 'D9 S10 SA'], { pile: 'HK' }, { nine: true });
    leg(st, 'H9');
    expect(eintrag(st, 'mmplay')).toMatchObject({ rev: true });
    expect(dran(st)).toBe('p2');
    leg(st, 'D9');
    expect(mm(st).rev).toBeUndefined();
    expect(dran(st)).toBe('h');
  });

  it('Eine 8 nach der Drehung überspringt in der neuen Richtung', () => {
    const st = lage(['H8 CK CA', 'C9 CD', 'D9 S10', 'SA SK'], { rev: true }, { nine: true });
    leg(st, 'H8');
    expect(mm(st).sat).toBe('p3');
    expect(dran(st)).toBe('p2');
  });

  it('Ass: noch eine Karte, sonst ziehen, mit neuer Uhr', () => {
    const st = lage(['HA H10 CK CD', 'C9', 'D9'], {}, { ace: true });
    const t = mm(st).t;
    leg(st, 'HA');
    expect(mm(st)).toMatchObject({ more: true, t: t + 1 });
    expect(dran(st)).toBe('h');
    leg(st, 'H10');
    expect(dran(st)).toBe('p1');
    expect(mm(st).more).toBeUndefined();
  });

  it('O8: „Ziehen beendet den Zug“ geht vor', () => {
    const st = lage(['HA S10 CK CD', 'C9', 'D9'], {}, { ace: true, noplay: true });
    leg(st, 'HA');
    oben(st, 'H10');
    ok(st, zieh);
    expect(dran(st)).toBe('p1');
  });

  it('MM1: Ass als letzte Karte zieht eine nach, passt sie, gewinnt sie ohne neuen Ruf', () => {
    const st = lage(['HA', 'C9 CK', 'D9'], { mau: ['h'] }, { ace: true });
    oben(st, 'H10');
    leg(st, 'HA');
    expect(arten(st)).toEqual(['mmplay', 'mmdraw']);
    expect(eintrag(st, 'mmplay')).not.toHaveProperty('last');
    expect(mm(st)).toMatchObject({ drew: 'H10', mau: [], late: [] });
    leg(st, 'H10');
    expect(mm(st).res!.by).toBe('h');
  });

  it('Ass als letzte Karte mit „Keine Sonderkarte zum Schluss“: Die nachgezogene 7 bleibt', () => {
    const st = lage(['HA', 'C9 CK', 'D9'], { mau: ['h'] }, { ace: true, noend: true });
    oben(st, 'H7');
    leg(st, 'HA');
    expect(dran(st)).toBe('p1');
    expect(mm(st).P.h).toEqual(['H7']);
  });

  it('O10, MM6: Ass als vorletzte braucht den Ruf davor oder dazwischen', () => {
    const vorher = lage(['HA H10', 'C9 CK', 'D9'], {}, { ace: true });
    ok(vorher, mau);
    leg(vorher, 'HA');
    leg(vorher, 'H10');
    expect(mm(vorher).res!.by).toBe('h');
    const ohne = lage(['HA H10', 'C9 CK', 'D9'], {}, { ace: true });
    leg(ohne, 'HA');
    expect(mm(ohne).late).toEqual(['h']);
    leg(ohne, 'H10');
    expect(eintrag(ohne, 'mmforgot')).toMatchObject({ p: 'h', cnt: 2 });
    expect(ohne.phase).toBe('play');
  });
});

describe('Bube und Wunsch', () => {
  it('B1, B4: wünschen, bedienen, danach zählt wieder Farbe oder Wert', () => {
    const st = lage(['CB SK SD', 'HK CD D9', 'D10 H10 SA']);
    const t = mm(st).t;
    leg(st, 'CB');
    expect(mm(st)).toMatchObject({ pick: true, t });
    expect(dran(st)).toBe('h');
    expect(nein(st, karte('SK'))).toBe('mm.pickSuit');
    expect(nein(st, zieh)).toBe('mm.pickSuit');
    ok(st, wunsch('H'));
    expect(mm(st)).toMatchObject({ wish: 'H', t: t + 1 });
    expect(nein(st, karte('D9'))).toBe('mm.wish');
    leg(st, 'HK');
    expect(mm(st).wish).toBeUndefined();
    leg(st, 'H10');
  });

  it('B2: Bube auf Bube nur mit Schalter, dann wünscht er neu', () => {
    const st = lage(['DB SK SD', 'HK', 'D10'], { pile: 'CB', wish: 'D' });
    expect(nein(st, karte('DB'))).toBe('mm.jackJack');
    const mit = lage(['DB SK SD', 'HK', 'D10'], { pile: 'CB', wish: 'D' }, { jack: true });
    leg(mit, 'DB');
    expect(mm(mit).wish).toBeUndefined();
    ok(mit, wunsch('S'));
    expect(mm(mit).wish).toBe('S');
  });

  it('B3: Der Wunsch gilt weiter, wenn jemand zieht', () => {
    const st = lage(['CK SD', 'HK CD', 'D10'], { pile: 'CB', wish: 'H' });
    oben(st, 'S10');
    ok(st, zieh);
    expect(mm(st).wish).toBe('H');
    leg(st, 'HK');
  });

  it('B5, B11: Während der Wahl zieht niemand anderes, der zweite Tipp trifft nichts', () => {
    const st = lage(['CB SK SD', 'HK CD', 'D10']);
    leg(st, 'CB');
    expect(nein(st, karte('HK'), 'p1')).toBe('any.notYourTurn');
    ok(st, wunsch('H'));
    expect(nein(st, wunsch('S'), 'h')).toBe('any.notYourTurn');
    expect(nein(st, wunsch('S'))).toBe('mm.noWish');
    expect(mm(st).wish).toBe('H');
  });

  it('Eine erfundene Farbe geht nicht', () => {
    const st = lage(['CB SK SD', 'HK', 'D10']);
    leg(st, 'CB');
    expect(nein(st, wunsch('X' as Suit))).toBe('any.unknown');
  });
});

describe('Zeit um', () => {
  it('Z1, Z2: eine Karte gezogen, nie gelegt, nie eine zweite', () => {
    const st = lage(['HK C10', 'C9', 'D9']);
    oben(st, 'HA');
    auto(st);
    expect(zahl(st, 'h')).toBe(3);
    expect(dran(st)).toBe('p1');
    const zwei = lage(['HK C10', 'C9', 'D9']);
    oben(zwei, 'HA');
    ok(zwei, zieh);
    auto(zwei);
    expect(zahl(zwei, 'h')).toBe(3);
    expect(dran(zwei)).toBe('p1');
  });

  it('K10: Die Ziehpflicht wird gezogen, auch mit einer 7 auf der Hand', () => {
    const st = lage(['S7 C10', 'C9', 'D9'], { pile: 'H7', pen: 4 });
    auto(st);
    expect(zahl(st, 'h')).toBe(6);
    expect(dran(st)).toBe('p1');
  });

  it('MM3: Mit offener 8 heißt es aussetzen, ohne zu ziehen', () => {
    const st = lage(['S8 C10', 'C9', 'D9'], { pile: 'H8', skip: true }, { eight: true });
    auto(st);
    expect(zahl(st, 'h')).toBe(2);
    expect(mm(st).sat).toBe('h');
  });

  it('B9, B10: die häufigste Farbe, bei Gleichstand Kreuz, Pik, Herz, Karo', () => {
    expect(mmBestSuit(k('DK D9 SA'))).toBe('D');
    expect(mmBestSuit(k('DK SA'))).toBe('S');
    expect(mmBestSuit(k('DB'))).toBe('D');
    const st = lage(['CB DB', 'C9 CK', 'D9']);
    leg(st, 'CB');
    auto(st);
    expect(eintrag(st, 'mmwish')).toMatchObject({ s: 'D', auto: true });
    expect(dran(st)).toBe('p1');
  });

  it('Z5: Nach dem Ass eine Karte, dann ist die nächste Person dran', () => {
    const st = lage(['HA H10 CK CD', 'C9', 'D9'], {}, { ace: true });
    leg(st, 'HA');
    auto(st);
    expect(zahl(st, 'h')).toBe(4);
    expect(dran(st)).toBe('p1');
  });

  it('Gibt es nichts zu ziehen, verfällt der Zug, obwohl eine Karte passt', () => {
    const st = lage(['HK C10', 'HD SD', 'HA DA'], { pile: 'H9', deck: '' });
    const t = mm(st).t;
    auto(st);
    expect(eintrag(st, 'mmpass')).toMatchObject({ p: 'h' });
    expect(dran(st)).toBe('p1');
    expect(mm(st).t).toBeGreaterThan(t);
    auto(st);
    auto(st);
    expect(st.phase).toBe('over');
  });
});

describe('Mau', () => {
  it('M1, M2: vorher oder in der Frist rufen kostet nichts', () => {
    const st = lage(['HK C10', 'C9 CA', 'D9 DA']);
    ok(st, mau);
    leg(st, 'HK');
    expect(mm(st)).toMatchObject({ late: [], mau: ['h'] });
    const nach = lage(['HK C10', 'C9 CA', 'D9 DA']);
    leg(nach, 'HK');
    expect(mm(nach).late).toEqual(['h']);
    ok(nach, mau, 'h');
    expect(mm(nach)).toMatchObject({ late: [], mau: ['h'] });
    expect(nein(nach, mau, 'h')).toBe('mm.mauDone');
  });

  it('M3: Die Strafe kommt, während jemand anderes dran ist, und stört dessen Zug nicht', () => {
    const st = lage(['HK C10', 'HA CA C8', 'D9 DA']);
    leg(st, 'HK');
    const t = mm(st).t;
    oben(st, 'S9');
    ok(st, zieh, 'p1');
    const vorher = { t: mm(st).t, wer: dran(st) };
    spaet(st, 'h');
    expect(zahl(st, 'h')).toBe(3);
    expect(eintrag(st, 'mmforgot')).toMatchObject({ p: 'h', cnt: 2 });
    expect({ t: mm(st).t, wer: dran(st) }).toEqual(vorher);
    expect(vorher.t).toBe(t + 1);
    expect(nein(st, mau, 'h')).toBe('mm.mauLate');
  });

  it('Nur der Gastgeber meldet eine abgelaufene Frist und nur eine offene', () => {
    const st = lage(['HK C10', 'C9 CA', 'D9 DA']);
    leg(st, 'HK');
    expect(nein(st, { type: 'mmlate', p: 'h' }, 'p1')).toBe('any.hostOnly');
    expect(nein(st, { type: 'mmlate', p: 'p2' }, 'h')).toBe('any.hostOnly');
    expect(zahl(st, 'h')).toBe(1);
  });

  it('M5: mit zu vielen Karten oder außer der Reihe', () => {
    const st = lage(['HK C10 CD', 'C9 CA', 'D9 DA SA']);
    expect(nein(st, mau)).toBe('mm.mauEarly');
    expect(nein(st, mau, 'p1')).toBe('mm.mauEarly');
  });

  it('O3, O4, M6: Wächst die Hand, sind Ruf und Frist weg', () => {
    const st = lage(['HK C10', 'C9 CA', 'D9 DA']);
    oben(st, 'SA');
    ok(st, mau);
    ok(st, zieh);
    expect(mm(st).mau).toEqual([]);
    const frist = lage(['H7 C10', 'S7 CA C9']);
    leg(frist, 'H7');
    leg(frist, 'S7');
    expect(mm(frist).late).toEqual(['h']);
    ok(frist, zieh);
    expect(mm(frist).late).toEqual([]);
    expect(eintrag(frist, 'mmforgot')).toBeUndefined();
  });

  it('O5: Beim Buben beginnt die Frist nach dem Wunsch, rufen geht schon davor', () => {
    const st = lage(['CB SK', 'HK CD', 'D10']);
    leg(st, 'CB');
    expect(mm(st).late).toEqual([]);
    const gerufen = structuredClone(st);
    ok(st, wunsch('S'));
    expect(mm(st).late).toEqual(['h']);
    ok(gerufen, mau);
    ok(gerufen, wunsch('S'));
    expect(mm(gerufen).late).toEqual([]);
  });

  it('M7, M8, O1: Letzte Karte in der offenen Frist, erst die Strafe, dann wirkt sie', () => {
    const acht = lage(['H8 HK', 'S7 CD']);
    leg(acht, 'H8');
    leg(acht, 'HK');
    expect(arten(acht)).toEqual(['mmplay', 'mmsit', 'mmplay', 'mmforgot']);
    expect(zahl(acht, 'h')).toBe(2);
    expect(dran(acht)).toBe('p1');

    const bube = lage(['CB', 'S7 CD'], { late: ['h'] });
    leg(bube, 'CB');
    expect(eintrag(bube, 'mmplay')).not.toHaveProperty('last');
    expect(mm(bube).pick).toBe(true);
    ok(bube, wunsch('S'));
    expect(mm(bube).late).toEqual([]);

    const sieben = lage(['H7', 'S7 CD'], { late: ['h'] });
    leg(sieben, 'H7');
    expect(mm(sieben).pen).toBe(2);
    expect(zahl(sieben, 'h')).toBe(2);
  });

  it('MM2, S7: Ist die Frist vorbei, ist die letzte Karte nicht noch einmal vergessen', () => {
    const st = lage(['HK', 'HA CA', 'D9 DA'], { pile: 'H9', deck: '', late: ['h'] });
    spaet(st, 'h');
    expect(eintrag(st, 'mmforgot')).toMatchObject({ cnt: 0 });
    leg(st, 'HK');
    expect(mm(st).res!.by).toBe('h');
  });

  it('M9, MM7: Endet die Runde, verfallen offene Fristen', () => {
    const st = lage(['HK C10', 'HA', 'D9 DA'], { mau: ['p1'] }, { rounds: 3 });
    leg(st, 'HK');
    leg(st, 'HA');
    expect(st.phase).toBe('end');
    expect(mm(st)).toMatchObject({ late: [], mau: [], pen: 0 });
    expect(nein(st, { type: 'mmlate', p: 'h' }, 'h')).toBe('any.roundOver');
    expect(mm(st).sum.h).toBe(10);
  });

  it('M10: Zwei Fristen nebeneinander', () => {
    const st = lage(['HK C10', 'HA CA', 'D9 DA S9']);
    leg(st, 'HK');
    leg(st, 'HA');
    expect(mm(st).late).toEqual(['h', 'p1']);
    spaet(st, 'h');
    expect(mm(st).late).toEqual(['p1']);
    expect(zahl(st, 'p1')).toBe(1);
  });
});

describe('Ende und Wertung', () => {
  it('E1 bis E3: Die letzte Karte wirkt nicht mehr, mmout steht direkt hinter mmplay', () => {
    for (const [c, l] of [
      ['H7', {}],
      ['S7', { pile: 'H7', pen: 4 }],
      ['CB', {}],
      ['H8', {}],
    ] as const) {
      const st = lage([c, 'C9 CA', 'D9 DA'], { ...l, mau: ['h'] });
      leg(st, c);
      expect(arten(st).slice(0, 3)).toEqual(['mmplay', 'mmout', 'mmscore']);
      expect(eintrag(st, 'mmplay')).toMatchObject({ last: true });
      expect(eintrag(st, 'mmplay')).not.toHaveProperty('pen');
      expect(eintrag(st, 'mmout')).toEqual(expect.objectContaining(c === 'CB' ? { p: 'h', jack: true } : { p: 'h' }));
      expect(st.phase).toBe('over');
      expect(st.winner).toBe('h');
      expect(zahl(st, 'p1')).toBe(2);
      expect(mm(st)).toMatchObject({ pen: 0 });
      expect(mm(st).pick).toBeUndefined();
    }
  });

  it('E4, O7: Mit „Keine Sonderkarte zum Schluss“ bleibt sie liegen', () => {
    const st = lage(['H7', 'C9', 'D9'], { pile: 'S7', pen: 2 }, { noend: true });
    expect(nein(st, karte('H7'))).toBe('mm.lastSpecial');
    ok(st, zieh);
    expect(zahl(st, 'h')).toBe(3);
    const bube = lage(['CB', 'C9', 'D9'], {}, { noend: true });
    expect(nein(bube, karte('CB'))).toBe('mm.lastSpecial');
    // Die Gründe davor gehen vor: Eine 8, die gar nicht passt, passt nicht
    const acht = lage(['S8', 'C9', 'D9'], {}, { noend: true });
    expect(nein(acht, karte('S8'))).toBe('mm.noMatch');
  });

  it('R9: Punkte der Karten', () => {
    expect(mmHandPts(k('C7 C8 C9 C10 CD CK CA CB'))).toBe(7 + 8 + 9 + 10 + 10 + 10 + 11 + 20);
    expect(mmHandPts(k('CB:2 S10:2'))).toBe(30);
  });

  it('E5 bis E7: Punkte, dann Karten, dann geteilter Platz', () => {
    const platz = (b: string, c: string): number[] => {
      const st = lage(['HK', b, c], { mau: ['h'] });
      leg(st, 'HK');
      return st.players.map((p) => p.place!);
    };
    expect(platz('H9:2 C10', 'SB')).toEqual([1, 2, 3]);
    expect(platz('DK', 'C10')).toEqual([1, 2, 2]);
    expect(platz('DK S10', 'SB')).toEqual([1, 3, 2]);
  });

  it('E8, E9: Bei drei Runden zählt nur die Summe, gleiche Summe teilt den Platz', () => {
    const st = lage(['HK', 'C10', 'DK S10'], { mau: ['h'], r: 3, sum: { h: 30, p1: 5, p2: 0 } }, { rounds: 3 });
    leg(st, 'HK');
    expect(st.phase).toBe('over');
    expect(mm(st).sum).toEqual({ h: 30, p1: 15, p2: 20 });
    expect(st.players.map((p) => p.place)).toEqual([3, 1, 2]);
    expect(eintrag(st, 'mmend')).toMatchObject({ w: 'p1', p: 'h' });
    const gleich = lage(['HK', 'C10', 'DK S10'], { mau: ['h'], r: 3, sum: { h: 30, p1: 10, p2: 0 } }, { rounds: 3 });
    leg(gleich, 'HK');
    expect(gleich.players.map((p) => p.place)).toEqual([3, 1, 1]);
    expect(gleich.winner).toBeNull();
    expect(eintrag(gleich, 'mmend')).not.toHaveProperty('w');
  });

  it('R11, E10: Die Notbremse zählt, niemand ist „raus“', () => {
    expect([mmBrake(2), mmBrake(3), mmBrake(8)]).toEqual([45, 30, 30]);
    const st = lage(['HK C10', 'C9 CA', 'D9 DA'], { n: 88 });
    leg(st, 'HK');
    expect(st.phase).toBe('play');
    oben(st, 'S10');
    ok(st, zieh, 'p1');
    expect(eintrag(st, 'mmstop')).toMatchObject({ how: 'brake' });
    expect(eintrag(st, 'mmout')).toBeUndefined();
    expect(mm(st).res!.by).toBeNull();
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('h');
  });

  it('MM4: Abbruch rechnet auf Stand und Ansicht gleich', () => {
    const st = lage(['HK C10', 'CB', 'D9 DA S9'], { sum: { h: 0, p1: 12, p2: 0 } }, { rounds: 3 });
    const stand = st.players.map((p) => mmLogic.pts(st, p.id));
    expect(stand).toEqual([-2, -12001, -3]);
    for (const p of st.players) expect(st.players.map((q) => mmLogic.pts(sicht(st, p.id), q.id))).toEqual(stand);
  });
});

describe('Ansicht', () => {
  it('zeigt die gezogene Karte nur am eigenen Platz und nie im Verlauf', () => {
    const st = lage(['CK C10', 'C9 CA', 'D9 DA']);
    oben(st, 'HA');
    ok(st, zieh);
    expect(sicht(st, 'h').mm!.drew).toBe('HA');
    expect(sicht(st, 'p1').mm!.drew).toBe(true);
    expect(JSON.stringify(sicht(st, 'p1'))).not.toContain('HA');
    expect(JSON.stringify(st.log)).not.toContain('HA');
  });

  it('B12: Während der Wahl steht nirgends, was jemand auf der Hand hat', () => {
    const st = lage(['CB SK SD', 'HK CD', 'D10']);
    leg(st, 'CB');
    const v = sicht(st, 'p1').mm!;
    expect(v).toMatchObject({ pick: true, P: { h: 2, p2: 1 }, pile: ['H9', 'CB'], piles: 2 });
    expect(JSON.stringify(v)).not.toMatch(/SK|SD|D10/);
  });
});
