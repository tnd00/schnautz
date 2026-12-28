/*
 * Sprüche von Rommé: Wer einen holt, gibt alles mit, was darin steht. Sonst bleibt eine Lücke („ Punkte auf der Hand“),
 * die nur auffällt, wenn genau dieser Spruch kommt. Geprüft wird jeder Spruch der gefragten Töpfe, deutsch und englisch.
 */
import { afterEach, expect, it, vi } from 'vitest';
import de from '../../src/content/taunts/romme.json' with { type: 'json' };
import en from '../../src/content/taunts/romme.en.json' with { type: 'json' };
import type { LogEntry, View } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { roPlan } from '../../src/ui/romme/ceremony';
import { roSays } from '../../src/ui/romme/say';
import { roSheet } from '../../src/ui/romme/sheet';
import type { TauntData } from '../../src/ui/taunts';
import './helpers';
import { lage, ro, sicht } from './romme-tisch';

const holt = vi.hoisted(() => new Map<string, object | null | undefined>());
vi.mock('../../src/ui/taunts', async (orig) => ({
  ...(await orig<object>()),
  taunt: (topf: string, d?: object | null) => {
    holt.set(topf, d);
    return topf;
  },
}));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: () => () => undefined }));
const gesagt = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  emit: (_c: unknown, m: { taunt?: string }) => void gesagt.push(m.taunt),
}));
afterEach(() => void Object.assign(App, { me: '', view: null, holdUntil: 0 }));

it('kein Platzhalter bleibt leer', () => {
  const st = lage({ h: 'S8', p1: 'CK CD CB C10 DK DD DB' }, { rounds: 3 });
  const seh = (): View => (App.view = sicht(st, (App.me = 'h')));
  const sagt = (e: object): void => {
    const v = seh();
    const x = { n: 7, ...e } as LogEntry;
    roSays({ prev: v, v, fresh: [x], me: 'h', seqd: false }, x);
  };
  st.phase = 'end';
  for (const p of ['h', 'p1']) {
    for (const hand of [true, false]) {
      // Am Rundenende steht der Spruch zu „ausgemacht“ auf dem Blatt
      ro(st).res = { by: p, pts: { h: 0, p1: 70 }, ...(hand ? { hand } : {}) };
      sagt({ k: 'roout', p, ...(hand ? { hand } : {}) });
      roSheet(seh());
    }
    sagt({ k: 'rodrop', p, c: 'S8', swap: ['X1'] });
    sagt({ k: 'rotake', p, c: 'S8' });
    const pts = { h: 0, p1: 0, [p]: 70 };
    delete ro(st).res!.hand;
    sagt({ k: 'roscore', r: 1, by: p === 'h' ? 'p1' : 'h', pts, sum: pts });
  }
  st.phase = 'over';
  for (const [reign, lost, w] of [
    ['h', 1, 'p1'],
    ['p1', 1, 'h'],
    ['p1', 1, null],
    ['p1', 3, null],
    // Hinten liegen mehrere gleichauf
    [null, 1, 'p1'],
  ] as const) {
    st.players[1].stats = { ...st.players[1].stats, romme: { lost } } as (typeof st.players)[1]['stats'];
    ro(st).sum = { h: reign === 'h' ? 90 : 10, p1: reign === 'p1' ? 90 : 10 };
    st.winner = w;
    st.log.push({ n: ++st.n, k: 'roend', ...(reign ? { p: reign } : {}), ...(w ? { w } : {}) } as LogEntry);
    roSheet(seh());
  }
  // Die Zeremonie (ceremony.ts) gibt Namen und Zahl der Male mit
  const { self, other, again } = roPlan.taunts as Record<string, string>;
  for (const [t, d] of [
    [self, null],
    [other, { name: 'P1' }],
    [again, { name: 'P1', n: 3 }],
  ] as const)
    if (!holt.has(t)) holt.set(t, d);

  const leer: string[] = [];
  for (const [topf, d] of holt)
    for (const texte of [de.screen, en.screen] as Record<string, string[]>[]) {
      expect(texte[topf], topf).toBeDefined();
      for (const s of texte[topf])
        for (const [, was] of s.matchAll(/\{(\w+)\}/g))
          if (((d ?? {}) as TauntData as Record<string, unknown>)[was] == null) leer.push(`${topf}: ${s}`);
    }
  expect(leer).toEqual([]);
  // Alle Töpfe kamen vor, sonst prüfte der Test sie nicht
  expect(Object.keys(de.screen).filter((t) => !holt.has(t))).toEqual([]);
});

it('der Joker im letzten Zug der Runde kommt ohne Spruch, sonst läge er auf dem Blatt', () => {
  const st = lage({ h: 'S8', p1: 'CK' }, { rounds: 3 });
  const e = { n: 7, k: 'rodrop', p: 'p1', c: 'S8', swap: ['X1'] } as LogEntry;
  const spruch = (phase: 'play' | 'end'): string | undefined => {
    st.phase = phase;
    const v = (App.view = sicht(st, (App.me = 'h')));
    gesagt.length = 0;
    roSays({ prev: v, v, fresh: [e], me: 'h', seqd: false }, e);
    return gesagt[0];
  };
  expect(spruch('play')).toBe('roJokerOther');
  expect(App.holdUntil).toBe(0);
  expect(spruch('end')).toBe('');
  expect(App.holdUntil).toBeGreaterThan(Date.now());
});
