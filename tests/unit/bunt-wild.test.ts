/* Zieh Vier mit „Wild“: zwei Kartensätze, „Alles weg“ und Stapeln wie im Vertrag vom 30.12.2026 (Punkte 1 bis 6) */
import { describe, expect, it } from 'vitest';
import { botBunt } from '../../src/bots/bunt';
import { buLogic, buRules } from '../../src/game/bunt';
import { buCards, buKind, isBuCard } from '../../src/game/bunt-karten';
import { DEFAULT_RULES } from '../../src/game/constants';
import { asBuRules } from '../../src/game/evening';
import { sanitizeRules } from '../../src/game/state';
import { sanitizeState } from '../../src/net/sanitize-view';
import { rngF } from './helpers';
import type { BuAction } from '../../src/game/bunt-typen';
import {
  act,
  alleKarten,
  arten,
  bu,
  dran,
  eintrag,
  karte,
  lage,
  leg,
  legNein,
  leicht,
  nein,
  ok,
  tisch,
  zahl,
} from './bunt-tisch';

const W = { wild: true };
const ruf: BuAction = { type: 'buruf' };

describe('Karten', () => {
  it('sind 232 verschiedene, zwei Sätze und vier „Alles weg“ je Farbe, jede kennt der Gast', () => {
    const c = buCards(true);
    expect(new Set(c).size).toBe(232);
    expect(c.every(isBuCard)).toBe(true);
    expect(c.filter((x) => buKind(x).art === 'alles')).toHaveLength(16);
    expect(c.filter((x) => buKind(x).art !== 'alles')).toHaveLength(2 * buCards().length);
    expect(buKind('u3a:2')).toEqual({ k: 'u3a', f: 3, art: 'alles', pts: 20, pen: 0 });
  });

  it('jede Person beginnt mit sieben Karten und mindestens einer „Alles weg“, oben liegt eine Zahl', () => {
    for (let n = 2; n <= 8; n++)
      for (let s = 1; s <= 30; s++) {
        const st = tisch(n, W, s);
        for (const h of Object.values(bu(st).P)) {
          expect(h).toHaveLength(7);
          expect(h.some((c) => buKind(c).art === 'alles')).toBe(true);
        }
        expect(buKind(bu(st).pile[0]).art).toBe('zahl');
      }
    // Ohne den Schalter gibt es sie nicht
    expect(
      Object.values(bu(tisch(8)).P)
        .flat()
        .some((c) => buKind(c).art === 'alles'),
    ).toBe(false);
  });
});

describe('„Alles weg“', () => {
  it('nimmt alle Karten ihrer Farbe mit, ohne Wirkung und unter sich, Schwarz und andere Farben bleiben', () => {
    const st = lage(['2a 27 2s 2p 2r 13 w 1a', '14 15', '36 37'], { pile: '25' }, { ...W, swap: true });
    leg(st, '2a');
    expect(bu(st).P.h).toEqual(['u13:0', 'uw:0', 'u1a:0']);
    expect(bu(st).pile.at(-1)).toBe('u2a:0');
    expect(bu(st).pile).toHaveLength(6);
    // Weder Ziehpflicht noch Aussetzen, Richtung oder Tausch
    expect(bu(st)).toMatchObject({ pen: 0 });
    expect(bu(st).rev ?? bu(st).seat ?? bu(st).sat).toBeUndefined();
    expect(dran(st)).toBe('p1');
    expect(eintrag(st, 'buplay')).toMatchObject({ c: 'u2a:0', off: 4 });
  });

  it('passt auf ihre Farbe, auf jede andere „Alles weg“ und auf den Wunsch, sonst nicht', () => {
    leg(lage(['2a 13 14', '36'], { pile: '3a' }, W), '2a');
    expect(legNein(lage(['2a 13 14', '36'], { pile: '35' }, W), '2a')).toBe('bu.noMatch');
    leg(lage(['2a 13 14', '36'], { pile: 'w', wish: 2 }, W), '2a');
    expect(legNein(lage(['2a 13 14', '36'], { pile: 'w', wish: 3 }, W), '2a')).toBe('bu.wish');
  });

  it('hilft nie gegen eine Ziehpflicht', () => {
    expect(legNein(lage(['2a 13 14', '36'], { pile: '2p', pen: 2 }, W), '2a')).toBe('bu.penOnly');
  });

  it('gewinnt die Runde, wenn keine Karte bleibt, auch ohne Ruf', () => {
    const st = lage(['2a 27 2p', '36 w', '14'], { pile: '25' }, W);
    leg(st, '2a');
    expect(bu(st).res).toEqual({ by: 'h', pts: { h: 0, p1: 56, p2: 4 } });
    // Die +2 darunter zieht nicht
    expect(arten(st)).not.toContain('budraw');
  });

  it('zählt auf der Hand 20 Punkte', () => {
    const st = lage(['27', '3a'], { pile: '25' }, W);
    leg(st, '27');
    expect(bu(st).res!.pts.p1).toBe(20);
  });

  it('darf nach dem Ziehen sofort weg und nimmt auch dann die Farbe mit', () => {
    const st = lage(['13 14 27', '36'], { pile: '35 25', deck: '46 2a' }, W);
    ok(st, { type: 'budraw' });
    expect(bu(st).drew).toBe('u2a:0');
    leg(st, '2a');
    expect(zahl(st, 'h')).toBe(2);
  });
});

describe('Ruf', () => {
  it('Bleibt genau eine Karte, läuft die Frist, vorher rufen geht auch mit vielen Karten', () => {
    const st = lage(['2a 27 26 13', '36 37'], { pile: '25' }, W);
    leg(st, '2a');
    expect(bu(st).late).toEqual(['h']);
    const zwei = lage(['2a 27 26 13', '36 37'], { pile: '25' }, W);
    ok(zwei, ruf);
    leg(zwei, '2a');
    expect(bu(zwei).late).toEqual([]);
    expect(bu(zwei).ruf).toEqual(['h']);
  });

  it('Vorher rufen geht nur, wenn „Alles weg“ jetzt passt und genau eine Karte übrig ließe', () => {
    expect(nein(lage(['2a 27 26 13 14', '36'], { pile: '25' }, W), ruf)).toBe('bu.early');
    expect(nein(lage(['2a 27 26 13', '36'], { pile: '35' }, W), ruf)).toBe('bu.early');
  });

  it('Wer dafür ruft und dann etwas anderes legt, hat nicht mehr gerufen', () => {
    const st = lage(['2a 27 26 13', '36 37'], { pile: '25' }, W);
    ok(st, ruf);
    leg(st, '27');
    expect(bu(st).ruf).toEqual([]);
  });
});

describe('Stapeln, in jeder Runde', () => {
  it.each([{}, W])('auf +2 geht +2 und +4, auf +4 nur +4 (%o)', (R) => {
    leg(lage(['3p 14', '36'], { pile: '2p', pen: 2 }, R), '3p');
    leg(lage(['w4 14', '36'], { pile: '2p', pen: 2 }, R), 'w4');
    leg(lage(['w4 14', '36'], { pile: 'w4b', pen: 4, wish: 3 }, R), 'w4');
    // Auch nicht in der gewünschten Farbe
    expect(legNein(lage(['3p 14', '36'], { pile: 'w4b', pen: 4, wish: 3 }, R), '3p')).toBe('bu.penFour');
  });

  it('ist mit „Wild“ immer an', () => {
    leg(lage(['3p 14', '36'], { pile: '2p', pen: 2 }, { ...W, stack: false }), '3p');
  });
});

describe('Schalter', () => {
  it('ist zuerst aus, übersteht das Speichern und fällt um Coins weg', () => {
    expect(DEFAULT_RULES.bu.wild).toBe(false);
    expect(asBuRules({ wild: true }).wild).toBe(true);
    expect(asBuRules({ wild: 'ja' }).wild).toBe(false);
    const r = { ...structuredClone(DEFAULT_RULES), bu: { ...DEFAULT_RULES.bu, wild: true, stack: false } };
    expect(sanitizeRules(r).bu).toMatchObject({ wild: true, stack: true });
    expect(sanitizeRules({ ...r, open: true, stake: 100 }).bu).toMatchObject({ wild: false });
  });
});

describe('Um Coins', () => {
  it('gibt es „Wild“ auch dann nicht, wenn ein Gastgeber es in seinen Stand schreibt', () => {
    for (let s = 1; s <= 20; s++) {
      const st = tisch(4, { wild: true, swap: true, draw: true, stack: false, rounds: 3 });
      Object.assign(st.rules, { open: true, stake: 100 });
      expect(buLogic.begin(st, rngF(s), true)).toBeNull();
      expect(st.rules).toMatchObject({ stake: 100, bu: { wild: true } });
      expect(alleKarten(st).sort()).toEqual([...buCards()].sort());
      expect(buRules(st)).toEqual({ rounds: 1, stack: true, swap: false, draw: false, catch: true, wild: false });
      // Beim Gast und nach einer Übergabe steht der Schalter wieder auf aus
      const gast = JSON.parse(JSON.stringify(st)) as typeof st;
      expect(sanitizeState(gast)).toBe(true);
      expect(gast.rules.bu.wild).toBe(false);
    }
  });
});

describe('KI', () => {
  it('nimmt „Alles weg“, wenn viel mitgeht, und ruft vorher, wenn eine Karte bleibt', () => {
    const st = lage(['2a 27 26 23 13', '36 37 38', '14 15 16'], { pile: '25' }, W);
    st.turn = 0;
    const zug = (): BuAction => botBunt(leicht(st, 'h'), undefined, 'strong') as BuAction;
    let a = zug();
    for (let i = 0; i < 2 && a.type === 'buruf'; i++) {
      expect(act(st, 'h', a)).toBeNull();
      a = zug();
    }
    expect(a).toEqual({ type: 'buplay', card: karte('2a') });
    expect(bu(st).ruf).toEqual(['h']);
  });
});
