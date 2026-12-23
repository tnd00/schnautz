import { describe, expect, it } from 'vitest';
import { BUBBLE_RELEASE_GAP, releaseAt, sideSpot, underTop, type Held } from '../../src/ui/bubble-spot';

const VW = { left: 0, right: 360 };
/** Blase mit Mitte x, Oberkante y, Breite w, Höhe 28 */
const held = (x: number, y: number, w: number, end = 1000): Held => ({
  left: x - w / 2,
  top: y,
  right: x + w / 2,
  bottom: y + 28,
  end,
});

describe('sideSpot', () => {
  it('bleibt an der Wunschstelle, wenn nichts im Weg ist', () => {
    expect(sideSpot(100, 100, 80, 174, 28, [held(250, 174, 80)], VW)).toEqual({ x: 100 });
    // Andere Höhe: kein Ausweichen nötig
    expect(sideSpot(100, 100, 80, 174, 28, [held(100, 300, 80)], VW)).toEqual({ x: 100 });
  });

  it('weicht seitlich aus, der Zipfel bleibt in der Blase', () => {
    // Breite Blase unter einem Platz bei 180, Nachbarin rechts reicht bis 230
    const r = sideSpot(180, 180, 160, 174, 28, [held(270, 174, 80)], VW);
    // nach links bis an die Nachbarin (230), Abstand 4, der Zipfel 34 px rechts der Mitte
    expect('x' in r && r.x).toBeCloseTo(230 - 4 - 80, 1);
  });

  it('wählt die nähere Seite', () => {
    const r = sideSpot(180, 180, 200, 174, 28, [held(60, 174, 40)], VW);
    // links liegt die Nachbarin bis 80, nach rechts reichen 4 px über 84 hinaus
    expect('x' in r && r.x).toBeCloseTo(80 + 4 + 100, 1);
  });

  it('weicht nur dorthin aus, wo auch die Höhe noch passt, sonst wartet sie', () => {
    const args = [180, 180, 160, 174, 28, [held(270, 174, 80, 900)], VW] as const;
    // Links daneben hängt ein Schild in dieser Höhe
    expect(sideSpot(...args, (x) => x > 150)).toEqual({ until: 900 });
    expect(sideSpot(...args, (x) => x < 150)).toHaveProperty('x');
    // An der Wunschstelle wurde die Höhe schon geprüft
    expect(sideSpot(100, 100, 80, 174, 28, [], VW, () => false)).toEqual({ x: 100 });
  });

  it('wartet, wenn der Zipfel sonst aus der Blase ragt', () => {
    // Schmale Blase (Oha!), direkt daneben eine andere: seitlich nur 10 px Spiel
    const r = sideSpot(100, 100, 48, 174, 28, [held(130, 176, 60, 2500)], VW);
    expect(r).toEqual({ until: 2500 });
  });

  it('wartet auf die letzte Blase im Weg', () => {
    const r = sideSpot(180, 180, 60, 174, 28, [held(150, 174, 60, 900), held(210, 174, 60, 1700)], VW);
    expect(r).toEqual({ until: 1700 });
  });

  it('geht nie über den Bildrand', () => {
    // Rechts kein Platz bis zum Rand, links liegt eine Blase: warten statt hinausragen
    expect(sideSpot(320, 320, 64, 174, 28, [held(280, 174, 40, 800)], VW)).toEqual({ until: 800 });
  });

  it('findet die Lücke auch mit Kommastellen', () => {
    const q: Held = { left: 189.667, top: 174, right: 250.333, bottom: 202, end: 900 };
    const r = sideSpot(300.1, 300.1, 121, 174, 28, [q], { left: 0, right: 400 });
    if (!('x' in r)) throw new Error('kein Platz');
    expect(r.x - 121 / 2).toBeGreaterThanOrEqual(250.333 + 4);
  });

  it('bleibt in der Spielfläche, auch wenn rechts daneben noch Fenster ist', () => {
    // Spielfläche endet bei 945 (Seitenleiste am PC), rechts neben der Nachbarin wäre nur im Fenster Platz
    const r = sideSpot(880, 900, 120, 300, 28, [held(820, 300, 80, 700)], { left: 0, right: 945 });
    expect(r).toEqual({ until: 700 });
  });

  it('weicht nie nach oben oder unten aus: die Höhe ist kein Ergebnis', () => {
    const r = sideSpot(180, 180, 120, 174, 28, [held(180, 174, 300, 1200)], VW);
    expect(r).toEqual({ until: 1200 });
  });
});

describe('underTop', () => {
  it('hängt 12 px unter der tiefsten Kante, wenn Platz ist', () => {
    expect(underTop(100, 31, 200)).toBe(112);
  });

  it('rückt an die Grenze heran, solange 3 px Luft bleiben', () => {
    expect(underTop(100, 31, 140)).toBe(109);
    expect(underTop(100, 31, 134)).toBe(103);
  });

  it('meldet zu wenig Platz statt auf die Pille zu rutschen', () => {
    expect(underTop(100, 31, 133)).toBeNull();
    expect(underTop(100, 31, 95)).toBeNull();
  });
});

describe('releaseAt', () => {
  it('kommt nach, wenn die Blase im Weg weg ist', () => {
    expect(releaseAt(1000, -Infinity, 3100)).toBe(1000);
  });

  it('lässt Wartende einzeln nachkommen', () => {
    expect(releaseAt(1000, 1000, 3100)).toBe(1000 + BUBBLE_RELEASE_GAP);
  });

  it('zwei Wartende an derselben Blase kommen beide nach, im Abstand', () => {
    const a = releaseAt(3100, -Infinity, 3100);
    expect(a).toBe(3100);
    expect(releaseAt(3100, a ?? 0, 3100)).toBe(3100 + BUBBLE_RELEASE_GAP);
  });

  it('verfällt nach der Frist', () => {
    expect(releaseAt(3200, -Infinity, 3100)).toBeNull();
    // vor ihr warten schon drei
    expect(releaseAt(3000, 3000 + 3 * BUBBLE_RELEASE_GAP, 3100)).toBeNull();
  });
});
