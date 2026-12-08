import { describe, expect, it } from 'vitest';
import type { OpenRow } from '../../src/net/directory';
import { visibleTables } from '../../src/open/visible';

const row = (code: string, o: Partial<OpenRow> = {}): OpenRow => ({
  code,
  spiel: 'shithead',
  frei: 1,
  plaetze: 4,
  laeuft: false,
  gastgeber: 'Anna',
  kennung: `dh-${code}`,
  ...o,
});
const ALL = ['schnautz', 'shithead', 'durak', 'cabo'] as const;
const none = (): boolean => false;

describe('visibleTables', () => {
  it('lässt Spiele weg, die das Gerät nicht anbietet', () => {
    const rows = [row('AAAAA', { spiel: 'cabo' }), row('BBBBB')];
    expect(visibleTables(rows, ['schnautz', 'shithead', 'durak'], none).map((r) => r.code)).toEqual(['BBBBB']);
  });

  it('lässt blockierte Gastgeber weg', () => {
    const rows = [row('AAAAA'), row('BBBBB')];
    expect(visibleTables(rows, ALL, (dh) => dh === 'dh-AAAAA').map((r) => r.code)).toEqual(['BBBBB']);
  });

  it('zeigt Lobby vor laufend und behält sonst die Reihenfolge der Datenbank', () => {
    const rows = [
      row('AAAAA', { laeuft: true, frei: 5 }),
      row('BBBBB', { frei: 1 }),
      row('CCCCC', { frei: 3 }),
      row('DDDDD', { frei: 3 }),
    ];
    expect(visibleTables(rows, ALL, none).map((r) => r.code)).toEqual(['BBBBB', 'CCCCC', 'DDDDD', 'AAAAA']);
  });

  it('lässt eine leere Liste leer', () => {
    expect(visibleTables([], ALL, none)).toEqual([]);
  });
});
