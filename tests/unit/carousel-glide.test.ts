/*
 * Karussell (src/ui/carousel.ts, glideStart): Dreht es ein zweites Mal, solange das erste Gleiten läuft, starten alle
 * Kacheln im selben Abstand zu ihrem neuen Ziel, auch die, die über den Rand auf die andere Seite springen. Vorher
 * sprang eine Randkachel an die Stelle ihres alten Ziels, während die Nachbarn noch unterwegs waren, und überlappte.
 */
import { describe, expect, it } from 'vitest';
import { glideStart } from '../../src/ui/carousel';

const circ = (d: number, n: number): number => {
  const w = ((d % n) + n) % n;
  return w >= n / 2 ? w - n : w;
};

/** Ein Gleiten: Ziel je Kachel bei Versatz `off`, Start aus `from` (gleitend oder um den Kreis versetzt von außen) */
function glide(n: number, off: number, from: number[], useNow = true, target: number[] = []) {
  return from.map((f, i) => {
    const s = circ(i - off, n);
    const start = glideStart(s, useNow ? f : (target[i] ?? f), n);
    return { s, start: start ?? f };
  });
}

/** Lage zum Anteil t eines Gleitens (gleiche Kurve für alle, also reicht linear) */
const at = (g: { s: number; start: number }[], t: number): number[] => g.map((x) => x.start + t * (x.s - x.start));

describe('Karussell dreht mitten im Gleiten neu', () => {
  for (const n of [5, 6, 7, 8])
    it(`zu ${n}: alle Kacheln starten im selben Abstand zum neuen Ziel`, () => {
      const rest = Array.from({ length: n }, (_, i) => circ(i, n));
      const first = glide(n, 2, rest);
      for (const t of [0.25, 0.5, 0.75]) {
        const now = at(first, t);
        const second = glide(n, 4, now);
        const d = second.map((x) => x.start - x.s);
        for (const x of d) expect(x).toBeCloseTo(d[0], 6);
      }
    });

  it('mit dem alten Ziel statt der Lage gerade eben wären die Abstände ungleich (der Fehler)', () => {
    const n = 8;
    const rest = Array.from({ length: n }, (_, i) => circ(i, n));
    const first = glide(n, 2, rest);
    const now = at(first, 0.5);
    const old = glide(
      n,
      4,
      now,
      false,
      first.map((x) => x.s),
    );
    const d = old.map((x) => x.start - x.s);
    expect(d.some((x) => Math.abs(x - d[0]) > 0.5)).toBe(true);
  });

  it('ohne laufendes Gleiten wie bisher: nur wer über die Hälfte springt, startet versetzt', () => {
    expect(glideStart(-3, 2, 8)).toBe(-6);
    expect(glideStart(-1, 1, 8)).toBeNull();
    expect(glideStart(2, NaN, 8)).toBeNull();
  });
});
