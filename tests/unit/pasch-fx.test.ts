/*
 * Pasch, Würfel fällt vom Tisch (Hausregel rules.pa.drop): paDropOf in src/ui/pasch/dice3d.ts, ohne DOM. Die
 * Entscheidung kommt allein aus der Lognummer, damit alle am Tisch denselben Würfel fallen sehen.
 */
import { describe, expect, it } from 'vitest';
import { DROP_EVERY, paDropOf } from '../../src/ui/pasch/dice3d';
import { DEFAULT_RULES } from '../../src/game/constants';
import type { LogEntry } from '../../src/game/types';

type Roll = { n: number; h?: number[]; o?: true };
const roll = (x: Roll): LogEntry => ({ k: 'paroll', p: 'a', d: [1, 2, 3, 4, 5], r: 1, ...x }) as LogEntry;

const ON = { drop: true };
const N = 6000;

describe('Würfel fällt vom Tisch', () => {
  it('ist Standard und auf allen Geräten gleich', () => {
    expect(DEFAULT_RULES.pa.drop).toBe(true);
    for (let n = 0; n < 300; n++) expect(paDropOf(roll({ n }), ON)).toBe(paDropOf(roll({ n }), { drop: true }));
  });

  it('kommt selten, etwa bei jedem DROP_EVERY-ten Wurf', () => {
    let hits = 0;
    for (let n = 1; n <= N; n++) if (paDropOf(roll({ n }), ON) !== null) hits++;
    expect(hits / N).toBeGreaterThan(1 / (DROP_EVERY * 1.5));
    expect(hits / N).toBeLessThan(1.5 / DROP_EVERY);
  });

  it('trifft nie einen gehaltenen Würfel, beim Anwürfeln und Stechen jeden', () => {
    const seen = new Set<number>();
    for (let n = 1; n <= N; n++) {
      const d = paDropOf(roll({ n, h: [0, 2] }), ON);
      if (d !== null) {
        expect([1, 3, 4]).toContain(d);
        seen.add(d);
      }
      // Anwürfeln (o) und Stechen (s) werfen alle fünf, ein mitgeschicktes h zählt dort nicht
      const o = paDropOf(roll({ n, h: [0, 1, 2, 3], o: true }), ON);
      if (o !== null) seen.add(o);
      expect(paDropOf(roll({ n, h: [0, 1, 2, 3, 4] }), ON)).toBeNull();
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('bleibt aus ohne Hausregel und beim Vorspulen', () => {
    for (let n = 1; n <= N; n++) {
      expect(paDropOf(roll({ n }), { drop: false })).toBeNull();
      expect(paDropOf(roll({ n }), undefined)).toBeNull();
      expect(paDropOf(roll({ n }), ON, true)).toBeNull();
    }
  });
});
