/*
 * Notbremse in Klingelstreich (900 Karten) und Rausschmiss (200 Runden): Bisher endete beides still. Sie wird vorher
 * angesagt, der Hinweis in der App zählt mit, und am Ergebnis steht, warum Schluss war
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/feedback', async (o) => ({ ...(await o<object>()), emit }));
vi.mock('../../src/ui/sound', async (o) => ({ ...(await o<object>()), sfx: vi.fn() }));

import { act } from '../../src/game/actions';
import { RA_BRAKE } from '../../src/game/constants';
import { GL_BRAKE } from '../../src/game/glocke';
import { addLog, addPlayer, newState, sanitizeRules } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import type { J } from '../../src/native/tisch/base';
import { glocke } from '../../src/native/tisch/glocke';
import { raus } from '../../src/native/tisch/raus';
import { App } from '../../src/ui/app';
import { revealDelayOf } from '../../src/ui/ceremony-plan';
import '../../src/ui/glocke/index';
import '../../src/ui/raus/index';
import { glSays } from '../../src/ui/glocke/say';
import { glSheet } from '../../src/ui/glocke/sheet';
import { raSays } from '../../src/ui/raus/say';
import { raSheet } from '../../src/ui/raus/sheet';
import { rngF } from './helpers';
import * as R from './raus-tisch';

const SPIELE = [
  {
    name: 'Klingelstreich',
    game: 'glocke' as const,
    lage: (): State => {
      const st = newState('h', 'Mia');
      st.game = 'glocke';
      st.rules = sanitizeRules({ turnSecs: 0 }, st.rules);
      addPlayer(st, 'p1', 'P1');
      addPlayer(st, 'p2', 'P2');
      expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
      Object.values(st.gl!.P).forEach((P, i) => (P.n += 3 * i));
      return st;
    },
    /** Es fehlen noch so viele Karten oder Züge */
    fehlt: (st: State, n: number): void => void (st.gl!.cnt = GL_BRAKE - n),
    zug: (st: State): void => expect(act(st, st.players[st.turn].id, { type: 'glflip' }, rngF(2))).toBeNull(),
    says: glSays,
    szene: (v: View): J => glocke.build(v).szene as unknown as J,
    blatt: glSheet,
    was: ['Karten', 'eine Karte'],
    sub: '900 umgedrehte Karten, das reicht.',
    grund: 'Schluss nach 900 umgedrehten Karten.',
  },
  {
    name: 'Rausschmiss',
    game: 'raus' as const,
    lage: (): State => {
      const st = R.tisch(3);
      R.stell(st, { h: [9, -1, -1], p1: [5, -1, -1], p2: [2, -1, -1] }, 'h');
      return st;
    },
    fehlt: (st: State, n: number): void => void (R.ra(st).z = RA_BRAKE * 3 - n),
    zug: (st: State): void => {
      R.wirf(st, 1);
      R.zieh(st, 0);
    },
    says: raSays,
    szene: (v: View): J => raus.build(v).szene as unknown as J,
    blatt: raSheet,
    was: ['Züge', '1 Zug'],
    sub: 'Zuerst die Figuren im Ziel, dann die Felder.',
    grund: 'Schluss nach 200 Runden.',
  },
];

let code = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, querySelector: () => null, querySelectorAll: () => [] });
  emit.mockClear();
  Object.assign(App, { me: 'h', role: 'guest', code: `NZ${++code}`, zerHide: '' });
});

describe.each(SPIELE)('$name', (S) => {
  const sicht = (st: State): View => {
    const v = viewFor(st, 'h');
    App.view = v;
    return v;
  };
  /** Ein Zug, alle neuen Einträge laufen durch die Meldungen. Gibt die großen zurück */
  const zug = (st: State): J[] => {
    const prev = viewFor(st, 'h');
    const ab = st.log.at(-1)?.n ?? 0;
    S.zug(st);
    const v = sicht(st);
    const fresh = v.log.filter((e) => e.n > ab);
    emit.mockClear();
    for (const e of fresh) S.says({ prev, v, fresh, me: 'h', seqd: false }, e);
    vi.advanceTimersByTime(10_000);
    return emit.mock.calls.filter(([c]) => (c as J).level === 'big').map(([, m]) => m as J);
  };
  const hinweis = (st: State): string => String((S.szene(sicht(st)).hinweis as J | undefined)?.text ?? '');

  it('zwei Züge je Person vorher kommt die Ansage, genau einmal', () => {
    const st = S.lage();
    S.fehlt(st, 8);
    expect(zug(st), 'noch sieben').toEqual([]);
    const neu = S.lage();
    S.fehlt(neu, 7);
    expect(zug(neu)).toMatchObject([
      {
        title: 'Gleich wird gezählt!',
        sub: `Noch 6 ${S.was[0]} für alle zusammen.`,
        text: `Noch 6 ${S.was[0]}, dann wird gezählt.`,
      },
    ]);
    expect(JSON.stringify(zug(neu))).not.toContain('Gleich wird gezählt');
  });

  it('danach zählt der Hinweis in der App mit bis eins', () => {
    const st = S.lage();
    S.fehlt(st, 7);
    expect(hinweis(st)).not.toContain('gezählt');
    S.fehlt(st, 6);
    expect(hinweis(st)).toBe(`Noch 6 ${S.was[0]}, dann wird gezählt.`);
    S.fehlt(st, 1);
    expect(hinweis(st)).toBe(`Noch ${S.was[1]}, dann wird gezählt.`);
  });

  it('am Ende stehen Meldung und Grund da, die Krone wartet darauf', () => {
    const st = S.lage();
    S.fehlt(st, 1);
    const n = st.log.at(-1)!.n;
    const gross = zug(st);
    expect(st.phase).toBe('over');
    expect(gross).toMatchObject([{ title: 'Schluss, jetzt wird gezählt!', sub: S.sub, ms: 2000 }]);
    expect(S.blatt(App.view!)!.lead).toMatch(new RegExp(`^${S.grund} .+`));
    expect((S.szene(App.view!).ergebnis as J).text).toBe(S.blatt(App.view!)!.lead);
    const fresh = st.log.filter((e) => e.n > n);
    expect(revealDelayOf(S.game, fresh, 0)).toBeGreaterThanOrEqual(2000);
  });

  it('zweite Partie am selben Tisch: Der Grund der ersten steht nicht mehr am Ergebnis', () => {
    const st = S.lage();
    S.fehlt(st, 1);
    zug(st);
    const alt = st.log.filter((e) => e.k === 'glstop' || e.k === 'rastop');
    expect(alt).toHaveLength(1);
    addLog(st, { k: 'game', g: 2, game: st.game });
    S.fehlt(st, 500);
    expect(S.blatt(sicht(st))!.lead).not.toContain('Schluss nach');
  });

  it('beim Vorspulen bleibt die Ansage aus', () => {
    const st = S.lage();
    addLog(st, { k: 'ffwd', p: 'h' });
    S.fehlt(st, 7);
    expect(JSON.stringify(zug(st))).not.toContain('Gleich wird gezählt');
  });
});
