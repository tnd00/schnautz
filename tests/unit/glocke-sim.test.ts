/*
 * Glocke: ganze Partien mit KIs über ein nachgebautes Netz (glocke-netz.ts). Mit GLOCKE_ZAHLEN=<Partien> kommen Dauern und
 * Häufigkeiten für a0 heraus (Ausgabe nur mit --silent=false).
 */
import { describe, expect, it } from 'vitest';
import type { BotLevel } from '../../src/bots/config';
import { GL_BOT_MIN, botGlHit } from '../../src/bots/glocke';
import { DEFAULT_RULES } from '../../src/game/constants';
import { GL_BRAKE, glPlaces, glStart } from '../../src/game/glocke';
import { type Bilanz, type Netz, partie, wuerfel } from './glocke-netz';

const NETZ: Netz = { weg: [10, 150], verlust: 0.01 };
const mitte = (z: number[]): number => [...z].sort((a, b) => a - b)[Math.floor(z.length / 2)];
const alle = (
  n: number,
  N: number,
  netz = NETZ,
  lvl: (i: number) => BotLevel = () => 'normal',
  hauls = DEFAULT_RULES.gl.hauls,
): Bilanz[] => Array.from({ length: N }, (_, i) => partie(n, { hauls }, 1000 * n + i, netz, lvl));

describe('Ganze Partien über das Netz', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])(
    '%i Leute: Jede Partie endet, die schnellste Hand gewinnt, niemand zahlt zu Unrecht',
    (n) => {
      const B = alle(n, 25);
      const u = B.reduce((s, b) => s + b.urteile, 0);
      expect(u).toBeGreaterThan(50);
      expect(B.reduce((s, b) => s + b.falsch, 0)).toBe(0);
      expect(B.reduce((s, b) => s + b.unrecht, 0)).toBe(0);
      expect(B.reduce((s, b) => s + b.frist, 0) / u).toBeLessThan(0.02);
      for (const { S } of B) {
        expect(S.over).toBe(true);
        expect(S.cnt).toBeLessThan(GL_BRAKE);
        expect(Object.values(glPlaces(S))).toContain(1);
      }
    },
  );

  it('die schwierigen Lagen kommen dabei wirklich vor', () => {
    const B = [2, 4, 8].flatMap((n) => alle(n, 25));
    const z = (f: (b: Bilanz) => number): number => B.reduce((s, b) => s + f(b), 0);
    expect(z((b) => b.ueberholt)).toBeGreaterThan(20);
    expect(z((b) => b.zugedeckt)).toBeGreaterThan(5);
    for (const k of ['gltie', 'glfalse', 'glout', 'gllast'])
      expect(B.some((b) => b.log.some((e) => e.k === k)) || k, k).toBe(true);
  });

  it('eine sehr schlechte Leitung macht es langsamer, aber nicht falsch', () => {
    const gut = alle(4, 30, { weg: [5, 20], verlust: 0 });
    const arm = alle(4, 30, { weg: [150, 300], verlust: 0.03 });
    const w = (B: Bilanz[]): number => mitte(B.flatMap((b) => b.warten));
    expect(w(arm)).toBeGreaterThan(w(gut));
    expect(arm.reduce((s, b) => s + b.falsch + b.unrecht, 0)).toBe(0);
  });
});

describe('KI', () => {
  const P = (o: Record<string, string>): { P: ReturnType<typeof glStart>['P'] } => ({
    P: Object.fromEntries(Object.entries(o).map(([id, c]) => [id, { n: 5, o: [c] }])),
  });
  it('haut fast nur auf Fünfen, nie schneller als ein Mensch, starke KIs schneller und sicherer', () => {
    const rng = wuerfel(5);
    const probe = (o: Record<string, string>, lvl: BotLevel): (number | null)[] =>
      Array.from({ length: 4000 }, () => botGlHit(P(o), lvl, rng));
    const da = (z: (number | null)[]): number[] => z.filter((x) => x !== null);
    const five = { a: 'a31', b: 'a21' };
    const [w, n, s] = (['weak', 'normal', 'strong'] as const).map((l) => da(probe(five, l)));
    expect(Math.min(...s)).toBeGreaterThanOrEqual(GL_BOT_MIN);
    expect(mitte(s)).toBeLessThan(mitte(n));
    expect(mitte(n)).toBeLessThan(mitte(w));
    expect(s.length).toBeGreaterThan(n.length);
    expect(n.length).toBeGreaterThan(w.length);
    expect(da(probe({ a: 'a31', b: 'a11' }, 'weak')).length).toBeLessThan(250);
    expect(da(probe({ a: 'a11', b: 'b21' }, 'weak'))).toEqual([]);
  });
});

const N = Number(process.env.GLOCKE_ZAHLEN ?? 0);
describe.runIf(N > 0)('Zahlen', () => {
  it('Urteile', { timeout: 100_000 }, () => {
    const netze: [string, Netz][] = [
      ['Grundlage', NETZ],
      ['300 bis 600 ms, 3 % Verlust', { weg: [150, 300], verlust: 0.03 }],
    ];
    for (const [was, netz] of netze) {
      const B = [2, 3, 4, 5, 6, 7, 8].flatMap((n) => alle(n, N, netz));
      const z = (k: 'urteile' | 'falsch' | 'frist' | 'fristFalsch' | 'unrecht' | 'ueberholt' | 'zugedeckt'): string =>
        `${k} ${B.reduce((s, b) => s + b[k], 0)}`;
      console.log(
        `${was}: ${B.length} Partien,`,
        (['urteile', 'falsch', 'frist', 'fristFalsch', 'unrecht', 'ueberholt', 'zugedeckt'] as const).map(z).join(', '),
      );
    }
  });

  it('Dauer und Häufigkeiten', { timeout: 200_000 }, () => {
    const f = (x: number, d = 1): string => x.toFixed(d).replace('.', ',');
    console.log(
      '| Leute | Haufen höchstens | Haufen wirklich | Karten je Haufen | Minuten (Mitte, 95 %) | gleichzeitig | falsch gehauen je Partie | zu früh nur zwei | bis zum Urteil |',
    );
    for (const hauls of [5, 10, 15, 999])
      for (const n of [2, 3, 4, 6, 8]) {
        const B = alle(n, N, NETZ, () => 'normal', hauls);
        const z = (k: string): number => B.reduce((s, b) => s + b.log.filter((e) => e.k === k).length, 0);
        const min = B.map((b) => b.dauer / 60000).sort((a, b) => a - b);
        const won = B.reduce((s, b) => s + b.S.won, 0);
        console.log(
          `| ${n} | ${hauls} | ${f(won / N)} | ${f(B.reduce((s, b) => s + b.S.cnt, 0) / won)} | ${f(mitte(min))}, ${f(min[Math.floor(N * 0.95)])} | ${f((100 * z('gltie')) / (won + z('gltie')))} % | ${f(z('glfalse') / N)} | ${f((100 * B.filter((b) => b.S.won < hauls).length) / N, 0)} % | ${f(mitte(B.flatMap((b) => b.warten)) / 1000, 2)} s |`,
        );
      }
  });
});
