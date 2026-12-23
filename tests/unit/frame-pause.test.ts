/*
 * Paket 2, Agent L: W10 Meldungen an den Rahmen (`onCue` mit Stufe und Logart aus `cueOf`) und W11 Rahmen offen
 * (`setFrameOpen`): Hinweise am Tisch schweigen und werden beim Schließen nicht nachgeholt.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogEntry, View } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { dkNudge } from '../../src/ui/durak/nudge';
import { beginBatch, emit, onCue, type CueEvent } from '../../src/ui/feedback';
import { frameOpen, onFrame, setFrameOpen } from '../../src/ui/frame-pause';
import { cueOf } from '../../src/ui/levels';

const view = (): View =>
  ({
    game: 'durak',
    phase: 'play',
    games: 1,
    turn: 0,
    dealer: 0,
    log: [],
    players: [
      { id: 'me', name: 'Tahna' },
      { id: 'a', name: 'Lena' },
    ],
  }) as unknown as View;

afterEach(() => {
  setFrameOpen(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('setFrameOpen (W11)', () => {
  it('meldet nur Wechsel, Abmelden wirkt', () => {
    const seen: boolean[] = [];
    const off = onFrame((o) => seen.push(o));
    setFrameOpen(true);
    setFrameOpen(true);
    expect(frameOpen()).toBe(true);
    setFrameOpen(false);
    off();
    setFrameOpen(true);
    expect(seen).toEqual([true, false]);
  });
});

describe('Passen-Erinnerung bei offenem Rahmen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { querySelector: () => null });
    dkNudge(false, () => false);
  });

  it('kommt nicht, solange der Rahmen offen ist, und nicht nachgeholt', () => {
    const seen: CueEvent[] = [];
    const off = onCue((c) => seen.push(c));
    setFrameOpen(true);
    dkNudge(true, () => true);
    vi.advanceTimersByTime(10_000);
    setFrameOpen(false);
    dkNudge(true, () => true);
    vi.advanceTimersByTime(10_000);
    off();
    expect(seen).toEqual([]);
  });
});

describe('onCue (W10)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    App.me = 'me';
  });
  afterEach(() => {
    App.me = '';
  });

  it('cueOf trägt die Logart, Hinweise ohne Eintrag heißen hint', () => {
    const e = { n: 1, k: 'back', p: 'a' } as LogEntry;
    const v = view();
    const cue = cueOf(e, { prev: v, v, fresh: [e], me: 'me', seqd: false });
    expect(cue).toEqual({ level: 'small', kind: 'back' });
    const seen: CueEvent[] = [];
    const off = onCue((c) => seen.push(c));
    beginBatch();
    emit(cue, { pid: 'a', text: 'ist wieder da' });
    emit({ level: 'small' }, { text: 'Hinweis' });
    emit(null, { text: 'nichts' });
    off();
    emit({ level: 'small' }, { text: 'nach dem Abmelden' });
    expect(seen).toEqual([
      { level: 'small', kind: 'back' },
      { level: 'small', kind: 'hint' },
    ]);
  });

  it('gibt den Spruch nur weiter, wenn die Stufe ihn zeigt', () => {
    const seen: (string | undefined)[] = [];
    const off = onCue((_c, m) => seen.push(m.taunt));
    emit({ level: 'small' }, { text: 'nimmt 1 Karte', taunt: 'Unsere 1 Karten' });
    emit({ level: 'mid', taunt: true }, { text: 'nimmt 7 Karten', taunt: 'Unsere 7 Karten' });
    off();
    expect(seen).toEqual(['', 'Unsere 7 Karten']);
  });

  it('ein werfender Hörer hält die Meldung nicht auf', () => {
    const seen: CueEvent[] = [];
    const a = onCue(() => {
      throw new Error('kaputt');
    });
    const b = onCue((c) => seen.push(c));
    expect(() => emit({ level: 'small' }, { text: 'x' })).not.toThrow();
    a();
    b();
    expect(seen).toHaveLength(1);
  });
});
