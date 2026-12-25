/*
 * Shithead-Ablauf (src/ui/shithead/sequence.ts): Im ruhigen Modus plant shPlan dieselben Schritte wie sonst, damit
 * Zwischenstände wie die blinde Karte nicht verloren gehen (Großes Kino Punkt 5). Nur im verdeckten Tab gibt es keinen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { LogEntry, View } from '../../src/game/types';
import { setPref } from '../../src/ui/prefs';
import { shPlan, totalMs } from '../../src/ui/shithead/sequence';

const doc = (calm: boolean, hidden = false) => {
  (globalThis as { document?: unknown }).document = {
    hidden,
    documentElement: { classList: { contains: (c: string) => calm && c === 'calm' } },
  };
};

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

const view = (pile: string[], burned: number): View =>
  ({ game: 'shithead', games: 1, sh: { pile, burned } }) as unknown as View;

const fresh: LogEntry[] = [
  { n: 11, k: 'shplay', p: 'b', cards: ['C10'], src: 'hand' },
  { n: 12, k: 'shburn', p: 'b', four: false, cut: false, cnt: 2 },
  { n: 13, k: 'shblindfail', p: 'a', card: 'S3', cnt: 1 },
] as LogEntry[];

describe('shPlan', () => {
  it('plant im ruhigen Modus dieselben Schritte', () => {
    doc(false);
    const loud = shPlan(view(['D8'], 0), view([], 2), fresh).map((s) => s.k);
    doc(true);
    const calm = shPlan(view(['D8'], 0), view([], 2), fresh).map((s) => s.k);
    expect(loud).toEqual(['play', 'burn', 'blind', 'pickup']);
    expect(calm).toEqual(loud);
  });

  it('wartet ruhig nicht auf die Zeitlupe der letzten Karte, am nativen Tisch ohne „Ruhig“ schon', () => {
    const ende = [
      { n: 11, k: 'shplay', p: 'b', cards: ['C10'], src: 'hand' },
      { n: 12, k: 'shdone', p: 'b' },
      { n: 13, k: 'shend', p: 'a' },
    ] as LogEntry[];
    const dauer = (): number => totalMs(shPlan(view([], 0), view(['C10'], 0), ende));
    doc(false);
    expect(dauer()).toBe(760 + 1500);
    // Die App zeigt den Tisch: Die Klasse steht, die Vorliebe nicht
    doc(true);
    expect(dauer()).toBe(760 + 1500);
    setPref('calm', 'on');
    try {
      expect(dauer()).toBe(760);
    } finally {
      setPref('calm', 'auto');
    }
  });

  it('plant im verdeckten Tab nichts', () => {
    doc(false, true);
    expect(shPlan(view(['D8'], 0), view([], 2), fresh)).toEqual([]);
  });
});
