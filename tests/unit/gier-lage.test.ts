/* Die gestellten Lagen der Browser-Tests (tests/e2e/gier-lage.ts) muss es im Kern geben können, sonst misst der Browser Unfug */
import { afterEach, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { giTargets, giWhyNot } from '../../src/game/gier';
import { giAll } from '../../src/game/gier-karten';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { ALLES, LAGEN, stelleLage, type Lage } from '../e2e/gier-lage';
import { dran, frisch, gi, pruef } from './gier-tisch';
import './helpers';

afterEach(() => vi.unstubAllGlobals());

function stelle(l: Lage, leute = 8) {
  const st = frisch(leute, 4);
  vi.stubGlobal('window', { __schnautz: { App: { me: 'h' }, H: { st }, hostCommit: () => undefined } });
  stelleLage([l, giAll(false)]);
  pruef(st);
  expect(sanitizeView(viewFor(st, 'p1'))).toBe(true);
  return st;
}

it.each(LAGEN.map(([name, l]) => [name, l] as const))('%s: gibt es im Kern und lässt sich weiterspielen', (_n, l) => {
  const st = stelle({ ...l, hart: true, sum: 188 });
  const S = gi(st);
  if (S.ask) expect(S.ask.to).toEqual(giTargets(st, S, dran(st), S.ask.c));
  if (l.dran !== false) expect(dran(st)).toBe('h');
  const a = S.ask ? ({ type: 'gipick', to: S.ask.to[1] } as const) : ({ type: 'gidraw' } as const);
  expect(giWhyNot(st, dran(st), a)).toBeNull();
  expect(act(st, dran(st), a)).toBeNull();
  pruef(st);
});

it('die Blätter: aufhören beendet die Runde, mit 188 Punkten auch die Partie', () => {
  for (const [sum, phase] of [
    [50, 'end'],
    [188, 'over'],
  ] as const) {
    const st = stelle({ reihe: ALLES, andere: 6, stand: ['done', 'bust'], hart: true, sum });
    expect(act(st, 'h', { type: 'gistop' })).toBeNull();
    expect(st.phase).toBe(phase);
  }
});

it('die Züge mit Gast: Die Karte aus dem Stapel steht fest, der Gast gewinnt am Ende', () => {
  let st = stelle({ ich: 'p1', reihe: ['z5', 'z9'], stapel: ['z9'] }, 3);
  expect(act(st, 'p1', { type: 'gidraw' })).toBeNull();
  expect(gi(st).P.p1.s).toBe('bust');
  st = stelle({ reihe: ['z5'], stapel: ['z0'], stand: ['done'] }, 3);
  gi(st).P.p1.s = 'in';
  expect(act(st, 'h', { type: 'gistop' })).toBeNull();
  expect(act(st, 'p1', { type: 'gidraw' })).toBeNull();
  expect(gi(st).P.p1.c).toContain('z0:1');
  st = stelle({ ich: 'p1', reihe: ['z5', 'z9'], stand: ['bust'], sum: 190 }, 3);
  expect(act(st, 'p1', { type: 'gistop' })).toBeNull();
  expect([st.phase, st.winner]).toEqual(['over', 'p1']);
});
