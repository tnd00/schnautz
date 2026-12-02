import { describe, expect, it } from 'vitest';
import { nextSwitch, where } from '../../src/ui/playlist';

const A = 3 * 73.138435;
const C = 3 * 73.145079;
const XF = (2 * 240) / 105;

describe('Musik-Playlist', () => {
  it('findet Abschnitt und Stelle, auch genau auf der Grenze', () => {
    expect(where([A, C], 0)).toEqual({ i: 0, off: 0 });
    expect(where([A, C], A)).toEqual({ i: 1, off: 0 });
    expect(where([A, C], A + C + 5).i).toBe(0);
  });

  it('jedes Stück spielt ab seinem Einsatz genau seinen Abschnitt, auch wenn kurz vor dem Wechsel geplant wird', () => {
    // So wie music.ts: Start bei 0, jeder Wechsel wird 1 s vor `when` geplant und setzt den Anker auf `when`
    let at = 0;
    let from = 0;
    let now = 0;
    let start = 0;
    const ends: number[] = [];
    for (let k = 0; k < 6; k++) {
      const s = nextSwitch([A, C], now, at, from, XF);
      ends.push(s.end);
      // Volle Durchgänge ab dem Einsatz, also endet es auf seiner Schleifengrenze
      expect(s.end - start).toBeCloseTo(k % 2 === 0 ? A : C, 6);
      start = s.when;
      now = s.when - 1;
      at = s.when;
      // Der neue Abschnitt beginnt zur Zeit `when` an seinem Anfang
      from = s.next;
      const back = where([A, C], from);
      expect(back.i).toBe(s.ni);
      expect(back.off).toBeCloseTo(0, 6);
      // Nach dem Wechsel liegt die Playlist-Stelle `xf` im neuen Abschnitt, wenn das alte Stück endet
      expect(where([A, C], from + (s.end - at)).off).toBeCloseTo(XF, 6);
    }
    expect(ends).toHaveLength(6);
  });
});
