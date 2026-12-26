/*
 * Spicker: Sieht, tauscht oder schnappt jemand meine Karte, sagt es der Vorleser. Bisher sah es nur, wer den Tisch sieht.
 * Gesagt wird derselbe Satz wie in der Meldung, allen anderen nichts.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LogEntry, View } from '../../src/game/types';
import { App } from '../../src/ui/app';
import { say } from '../../src/ui/a11y/say';
import { caboEffect } from '../../src/ui/cabo/effects';
import { beginBatch } from '../../src/ui/feedback';

vi.mock('../../src/ui/a11y/say', async (orig) => ({ ...(await orig<object>()), say: vi.fn() }));

const v = {
  game: 'cabo',
  phase: 'play',
  log: [],
  players: [
    { id: 'me', name: 'Tahna' },
    { id: 'a', name: 'Mia' },
    { id: 'b', name: 'Tom' },
  ],
  cb: { P: { me: [{ id: 1 }, { id: 2 }], a: [{ id: 3 }, { id: 4 }], b: [{ id: 5 }] } },
} as unknown as View;

function gesagt(me: string, x: object): unknown[] {
  Object.assign(App, { me, view: v });
  const e = { t: 0, n: 1, p: 'a', ...x } as unknown as LogEntry;
  vi.mocked(say).mockClear();
  beginBatch([e]);
  caboEffect({ prev: v, v, fresh: [e], me, seqd: false }, e);
  return vi.mocked(say).mock.calls.map((c) => c[0]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('document', {
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { classList: { contains: () => false } },
  });
});
afterEach(() => {
  Object.assign(App, { me: '', view: null });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  [{ k: 'cbspy', to: 'me', id: 2, at: 2 }, 'Mia spioniert bei dir (2. Karte)'],
  [
    { k: 'cbking', to: 'me', id: 3, oid: 1, at: 1, oat: 1 },
    'Mia sieht sich je eine Karte bei sich und dir an (1. und 1.)',
  ],
  [{ k: 'cbblind', to: 'me', id: 4, oid: 1, at: 2, oat: 1 }, 'Mia tauscht blind mit dir (2. gegen 1.)'],
  [{ k: 'cbsnap', to: 'me', c: 'C7', ok: true, id: 9 }, 'Mia schnappt bei dir!'],
])('$k an meiner Karte wird mir gesagt, sonst niemandem', (e, satz) => {
  expect(gesagt('me', e)).toEqual([satz]);
  expect(gesagt('b', e)).toEqual([]);
});

it('tauscht jemand zwei fremde Karten, hören es beide Betroffenen mit beiden Plätzen, sonst niemand', () => {
  const e = { k: 'cbblind', p: 'a', from: 'me', id: 2, to: 'b', oid: 5, at: 2, oat: 1 };
  expect(gesagt('me', e)).toEqual(['Mia vertauscht Karten von dir (2.) und Tom (1.)']);
  expect(gesagt('b', e)).toEqual(['Mia vertauscht Karten von Tahna (2.) und dir (1.)']);
  expect(gesagt('a', e)).toEqual(['Du vertauschst Karten von Tahna (2.) und Tom (1.)']);
  Object.assign(v, { players: [...v.players, { id: 'c', name: 'Lena' }] });
  expect(gesagt('c', e)).toEqual([]);
});
