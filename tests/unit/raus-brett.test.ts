/* Rausschmiss: Das Brett passt für jede Zahl von Leuten in jede Größe, ohne dass sich Felder oder Figuren überdecken */
import { describe, expect, it } from 'vitest';
import { RA_LEN, raWeg } from '../../src/game/raus';
import { brettPlan, type Pt } from '../../src/ui/raus/brett';

const d = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Platz für das Brett, vom kleinsten Handy bis zum PC */
const FLAECHEN: [number, number][] = [
  [308, 260],
  [348, 390],
  [363, 300],
  [380, 330],
  [378, 496],
  [700, 420],
];

describe.each(FLAECHEN)('Fläche %i x %i', (w, h) => {
  for (let n = 2; n <= 8; n++)
    for (let je = 2; je <= 4; je++)
      it(`${n} Leute, ${je} Figuren`, () => {
        const ring = n * RA_LEN[n];
        const ein = Array.from({ length: n }, (_, q) => (q * RA_LEN[n] + raWeg(n) - 1) % ring);
        const b = brettPlan(ring, ein, je, w, h);
        const alle = [...b.ring, ...b.ziele.flat()];
        expect(alle).toHaveLength(ring + n * je);
        expect(b.figur).toBeGreaterThan(19);
        alle.forEach((p, i) => {
          // Ganz auf der Matte, das Zeichen an der Figur ragt noch ein Stück heraus
          expect(Math.min(p.x, p.y, w - p.x, h - p.y)).toBeGreaterThanOrEqual(b.figur / 2 + 3);
          for (const q of alle.slice(0, i)) {
            expect(d(p, q)).toBeGreaterThan(b.feld);
            // Zwei Figuren nebeneinander berühren sich höchstens am Rand
            expect(d(p, q)).toBeGreaterThan(b.figur - 2.5);
          }
        });
        // Becher und Würfel stehen frei
        expect(b.frei.r).toBeGreaterThanOrEqual(28);
        for (const p of alle) expect(d(p, b.frei)).toBeGreaterThanOrEqual(b.frei.r + b.figur / 2 - 0.01);
        // Mein Tor liegt unten in der Mitte, von dort geht es nach links
        expect(b.ring[0].x).toBeCloseTo(w / 2);
        expect(b.ring[0].y).toBeGreaterThan(h / 2);
        expect(b.ring[1].x).toBeLessThan(w / 2);
        // Das erste Zielfeld liegt neben seinem Ringfeld, jedes weitere weiter innen
        b.ziele.forEach((z, q) => {
          expect(d(z[0], b.ring[ein[q]])).toBeLessThan(b.figur * 2);
          for (let k = 1; k < je; k++) expect(d(z[k], b.ring[ein[q]])).toBeGreaterThan(d(z[k - 1], b.ring[ein[q]]));
        });
      });
});
