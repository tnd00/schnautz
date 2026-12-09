/*
 * Pasch, Wurf zum Anfassen: Lage der Würfel in der Wurfzone, Wischgeste, Flugbahn und Schüttel-Erkennung
 * (src/ui/pasch/dice3d.ts, src/ui/pasch/shake.ts), alles ohne DOM.
 */
import { describe, expect, it } from 'vitest';
import {
  cubeTurn,
  FACE,
  flightMs,
  flightPath,
  flingOfSwipe,
  IMPACT,
  rollbackDue,
  SPOT_GAP,
  spotsFor,
  TRAY_H,
  TRAY_W,
} from '../../src/ui/pasch/dice3d';
import { SHAKE, shakeInit, shakeStep, type ShakeEv } from '../../src/ui/pasch/shake';

describe('Würfel in der Wurfzone', () => {
  it('liegen für dieselbe Lognummer überall gleich', () => {
    expect(spotsFor(4711)).toEqual(spotsFor(4711));
    expect(spotsFor(4711)).not.toEqual(spotsFor(4712));
  });

  it('überlappen nie, auch gedreht, und bleiben ganz in der Zone', () => {
    for (let seed = 0; seed < 3000; seed++) {
      const sp = spotsFor(seed);
      expect(sp).toHaveLength(5);
      sp.forEach((a, i) => {
        // Halbe Diagonale eines gedrehten Würfels passt in die Zone
        const ext = (Math.abs(Math.cos((a.r * Math.PI) / 180)) + Math.abs(Math.sin((a.r * Math.PI) / 180))) / 2;
        expect(Math.abs(a.x) + ext).toBeLessThanOrEqual(TRAY_W / 2 + 1e-9);
        expect(Math.abs(a.y) + ext).toBeLessThanOrEqual(TRAY_H / 2 + 1e-9);
        expect(Math.abs(a.r)).toBeLessThanOrEqual(28);
        sp.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(SPOT_GAP));
      });
    }
  });

  it('liegen nicht im Raster', () => {
    const ys = new Set(spotsFor(99).map((s) => s.y.toFixed(2)));
    expect(ys.size).toBeGreaterThan(2);
  });
});

describe('Wischen aus dem Becher', () => {
  it('nach vorn wirft, Richtung und Schwung aus Weg und Tempo', () => {
    expect(flingOfSwipe(0, -120, 1)).toEqual({ a: 0, v: 45 });
    expect(flingOfSwipe(60, -60, 3)).toEqual({ a: 45, v: 100 });
    expect(flingOfSwipe(-60, -60, 0.1)?.a).toBe(-45);
    expect(flingOfSwipe(-60, -60, 0.1)?.v).toBe(15);
  });

  it('zu kurz, nach hinten oder flach zur Seite wirft nicht', () => {
    expect(flingOfSwipe(5, -10, 2)).toBeNull();
    expect(flingOfSwipe(0, 120, 2)).toBeNull();
    expect(flingOfSwipe(120, -10, 2)).toBeNull();
  });
});

describe('Flugbahn', () => {
  const from = { x: 200, y: 700 };
  const to = { x: 200, y: 300 };
  const up = { x: 0, y: -1 };

  it('beginnt am Becher, endet am Platz und liegt am Ende still', () => {
    const p = flightPath(from, to, up, { a: 0, v: 50 }, 0.6);
    expect(p[0]).toMatchObject({ o: 0, x: 200, y: 700, s: 0.6 });
    expect(p.at(-1)).toMatchObject({ o: 1, s: 1 });
    expect(p.at(-1)?.x).toBeCloseTo(200);
    expect(p.at(-1)?.y).toBeCloseTo(300);
    expect(p.find((q) => q.o === IMPACT)?.s).toBeCloseTo(1);
    expect(Math.max(...p.map((q) => q.s))).toBeGreaterThan(1);
  });

  it('biegt in Wurfrichtung aus, rechts heißt vom Werfer aus rechts', () => {
    const right = flightPath(from, to, up, { a: 40, v: 60 });
    const left = flightPath(from, to, up, { a: -40, v: 60 });
    expect(right[2].x).toBeGreaterThan(200);
    expect(left[2].x).toBeLessThan(200);
    // Werfer oben am Tisch, er wirft nach unten: sein Rechts ist am Bildschirm links
    const down = flightPath({ x: 200, y: 0 }, { x: 200, y: 400 }, { x: 0, y: 1 }, { a: 40, v: 60 });
    expect(down[2].x).toBeLessThan(200);
  });

  it('mehr Schwung fliegt höher und länger, passt aber ins Vorspulen (900 ms)', () => {
    const hi = (v: number) => Math.max(...flightPath(from, to, up, { a: 0, v }, 1).map((q) => q.s));
    expect(hi(100)).toBeGreaterThan(hi(10));
    expect(flightMs(100, 0)).toBeGreaterThan(flightMs(10, 0));
    expect(flightMs(100, 4)).toBeLessThan(900);
  });

  it('dreht jede Augenzahl nach oben', () => {
    expect(Object.keys(FACE)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(cubeTurn(3, 12)).toBe('rotateZ(12deg) rotateX(0deg) rotateY(-90deg)');
  });
});

describe('Handy schütteln', () => {
  const feed = (s = shakeInit(), samples: [number, number][]): ShakeEv[] =>
    samples.map(([m, t]) => shakeStep(s, m, t)).filter(Boolean);

  it('startet erst nach mehreren kräftigen Schüttlern und wirft, wenn das Handy ruhig wird', () => {
    const s = shakeInit();
    const evs = feed(s, [
      [20, 0],
      [2, 50],
      [22, 120],
      [3, 170],
      [25, 240],
      [3, 300],
      [1, 400],
      [1, 600],
      [1, 700],
    ]);
    expect(evs).toEqual([{ ev: 'start' }, { ev: 'throw', v: 70 }]);
  });

  it('ein einzelner Ruck oder leichtes Wackeln wirft nie', () => {
    expect(
      feed(undefined, [
        [30, 0],
        [1, 100],
        [1, 900],
        [1, 2000],
      ]),
    ).toEqual([]);
    expect(
      feed(
        undefined,
        Array.from({ length: 40 }, (_, i) => [10, i * 50] as [number, number]),
      ),
    ).toEqual([]);
  });

  it('Schüttler, die zu weit auseinander liegen, zählen nicht zusammen', () => {
    expect(
      feed(undefined, [
        [20, 0],
        [20, 1300],
        [20, 2600],
      ]),
    ).toEqual([]);
  });

  it('sperrt nach dem Wurf', () => {
    const s = shakeInit();
    feed(s, [
      [20, 0],
      [20, 100],
      [20, 200],
      [1, 300],
      [1, 600],
    ]);
    expect(s.lock).toBe(600 + SHAKE.lock);
    expect(
      feed(s, [
        [20, 700],
        [20, 800],
        [20, 900],
      ]),
    ).toEqual([]);
  });

  it('Schwung bleibt zwischen 30 und 100', () => {
    const throwV = (m: number): number | undefined => {
      const e = feed(undefined, [
        [m, 0],
        [m, 100],
        [m, 200],
        [1, 300],
        [1, 700],
      ]).find((x) => x?.ev === 'throw');
      return e?.ev === 'throw' ? e.v : undefined;
    };
    expect(throwV(15)).toBe(30);
    expect(throwV(60)).toBe(100);
  });
});

describe('Mein Wurf wartet auf die Antwort', () => {
  const base = { age: 400, busy: true, moved: false, blocked: false };
  it('fliegt weiter, wenn vorher eine andere Ansicht kommt (Halten, Schütteln), sonst flöge er doppelt', () => {
    expect(rollbackDue({ ...base, busy: false, moved: true })).toBe(false);
    expect(rollbackDue({ ...base, moved: true })).toBe(false);
  });
  it('rollt zurück bei Ablehnung, wenn der Wurf nicht mehr geht oder nach der Frist', () => {
    expect(rollbackDue({ ...base, busy: false })).toBe(true);
    expect(rollbackDue({ ...base, busy: false, age: 100 })).toBe(false);
    expect(rollbackDue({ ...base, moved: true, blocked: true })).toBe(true);
    expect(rollbackDue({ ...base, age: 3600 })).toBe(true);
    expect(rollbackDue(base)).toBe(false);
  });
});
