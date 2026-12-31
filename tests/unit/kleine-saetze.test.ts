/*
 * Kleine Sätze, die zehn Personen am Tisch fehlten (0.32.0): noch mal dran nach der 10, um Coins gleich gelegt, und
 * der Rufknopf nur, wenn auch eine Karte passt
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));

import type { State, View } from '../../src/game/types';
import { ordinal } from '../../src/content/texts/list.en';
import { App } from '../../src/ui/app';
import '../../src/ui/bunt/index';
import '../../src/ui/maumau/index';
import { buSays } from '../../src/ui/bunt/say';
import { buBtns } from '../../src/ui/bunt/table';
import { mmBtns } from '../../src/ui/maumau/table';
import { burnAnn, burnMsg } from '../../src/ui/shithead/sequence';
import * as B from './bunt-tisch';
import * as M from './maumau-tisch';

beforeEach(() => {
  emit.mockClear();
  Object.assign(App, { me: 'h', role: 'guest', code: 'SATZ', zerHide: '' });
});

describe('Shithead: noch mal du nach der 10', () => {
  const sicht = (turn: number, phase = 'play'): View =>
    ({
      phase,
      turn,
      players: [
        { id: 'h', name: 'Mia' },
        { id: 'p1', name: 'Kofi' },
      ],
      log: [],
    }) as unknown as View;
  const zehn = (p: string) => ({ k: 'shburn', p, n: 1, four: false, cut: false, cnt: 5 }) as const;

  it('steht in der kleinen und in der großen Meldung, nur bei mir', () => {
    expect(burnMsg(sicht(0), zehn('h')).mine).toBe('verbrennst 5 Karten. Noch mal du!');
    expect(burnAnn(sicht(0), zehn('h')).sub).toMatch(/verbrennst 5 Karten\. Noch mal du!$/);
    expect(burnAnn(sicht(1), zehn('p1')).sub).not.toContain('Noch mal');
    expect(burnMsg(sicht(1), zehn('p1')).text).toBe('verbrennt 5 Karten');
  });

  it('nicht, wenn die 10 meine letzte Karte war oder die Partie damit endet', () => {
    for (const v of [sicht(1), sicht(-1, 'over')]) {
      expect(burnMsg(v, zehn('h')).mine).toBe('verbrennst 5 Karten');
      expect(burnAnn(v, zehn('h')).sub).not.toContain('Noch mal');
    }
  });
});

describe('Zieh Vier um Coins: Die gezogene Karte liegt gleich', () => {
  const zieh = (oben: string, stake: number, wer = 'h', auto = false, selbst = false): string[] => {
    const st = B.lage(['28 29 37', '13 14 24', '18 19 35']);
    if (stake) Object.assign(st.rules, { open: true, stake });
    B.oben(st, oben);
    const prev = B.sicht(st, wer);
    const n = st.log.at(-1)?.n ?? 0;
    B.ok(st, { type: 'budraw' }, 'h');
    if (selbst) B.ok(st, { type: 'buplay', card: st.bu!.P.h.at(-1)! }, 'h');
    if (auto) for (const e of st.log) if (e.k === 'buplay') Object.assign(e, { auto: true });
    App.me = wer;
    const v = B.sicht(st, wer);
    App.view = v;
    const fresh = v.log.filter((e) => e.n > n);
    for (const e of fresh) buSays({ prev, v, fresh, me: wer, seqd: false }, e);
    return emit.mock.calls.map(([, m]) => (m as { text: string }).text);
  };

  it('wird gesagt, nur mir und nur, wenn sie wirklich liegt', () => {
    expect(zieh('12', 100)).toContain('Passt, also gleich gelegt.');
    emit.mockClear();
    expect(zieh('12', 100, 'p1'), 'andere sehen nur die Karte').not.toContain('Passt, also gleich gelegt.');
    emit.mockClear();
    expect(zieh('46', 100), 'passt nicht').not.toContain('Passt, also gleich gelegt.');
    emit.mockClear();
    expect(zieh('12', 0), 'ohne Coins darf man wählen').not.toContain('Passt, also gleich gelegt.');
    // Nach kurzer Pause kommen Ziehen und eigenes Legen in einem Schub
    emit.mockClear();
    expect(zieh('12', 0, 'h', false, true), 'ohne Coins selbst gelegt').not.toContain('Passt, also gleich gelegt.');
    emit.mockClear();
    expect(zieh('12', 100, 'h', true), 'nach der Uhr war ich es nicht').not.toContain('Passt, also gleich gelegt.');
  });
});

describe('Rufknopf mit zwei Karten', () => {
  const SPIELE = [
    {
      name: 'Zieh Vier',
      act: 'buruf',
      mit: () => B.lage(['11 28', '13 14 24', '18 19 35']),
      ohne: () => B.lage(['28 29', '13 14 24', '18 19 35']),
      frist: (st: State): void => void Object.assign(st.bu!, { late: ['h'], P: { ...st.bu!.P, h: ['u28:0'] } }),
      btns: buBtns,
      sicht: B.sicht,
    },
    {
      name: 'Mau-Mau',
      act: 'mmmau',
      mit: () => M.lage(['H10 S10', 'HD D9 C10', 'HA D10 SK'], { pile: 'H9' }),
      ohne: () => M.lage(['S10 CK', 'HD D9 C10', 'HA D10 SK'], { pile: 'H9' }),
      frist: (st: State): void => void Object.assign(st.mm!, { late: ['h'], P: { ...st.mm!.P, h: ['S10'] } }),
      btns: mmBtns,
      sicht: M.sicht,
    },
  ];
  it.each(SPIELE)('$name: nur, wenn eine Karte passt, mit laufender Frist immer', (S) => {
    const da = (st: State): boolean => S.btns(S.sicht(st, 'h')).some((b) => b.act === S.act);
    expect(da(S.mit())).toBe(true);
    const st = S.ohne();
    expect(da(st)).toBe(false);
    S.frist(st);
    expect(da(st)).toBe(true);
  });
});

it('englische Plätze als Ordnungszahl', () => {
  expect([1, 2, 3, 4, 8, 11, 21].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '8th', '11th', '21st']);
});
