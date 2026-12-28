/*
 * Große Meldungen setzen Titel und Zeile als HTML ein. Namen laufen durch cleanName, bevor sie auf ein Gerät kommen, die
 * Meldung maskiert trotzdem selbst: Jede Partie läuft hier mit rohen Namen durch alle Effekte bis zur Zeremonie.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

// Gezeigt wird nichts, gelesen werden die Meldungen bei `onCue` und der Text der Zeremonie bei `message`
vi.mock('../../src/ui/feedback', async (orig) => ({
  ...(await orig<object>()),
  toast: vi.fn(),
  announce: vi.fn(),
  holdOverlay: vi.fn(),
}));
vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), sfxCalm: vi.fn() }));
vi.mock('../../src/ui/screens', async (orig) => ({ ...(await orig<object>()), updateTitle: vi.fn() }));
vi.mock('../../src/ui/render/index', () => ({ render: vi.fn() }));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: vi.fn() }));
vi.mock('../../src/ui/animations', async (orig) => ({ ...(await orig<object>()), confetti: vi.fn() }));

import { loadTaunts } from '../../src/content/taunt-pots';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { message } from '../../src/ui/ceremony';
import { planOf } from '../../src/ui/ceremony-plan';
import { effects } from '../../src/ui/effects';
import { onCue } from '../../src/ui/feedback';
import { BAD, PLAYABLE, playOut, rawNames, rngF } from './helpers';

beforeAll(() => loadTaunts());
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('CSS', { escape: (x: string) => x });
  vi.stubGlobal('document', {
    hidden: false,
    body: { classList: { contains: () => false, toggle: () => false } },
    documentElement: { dataset: {}, classList: { contains: () => false } },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});
afterEach(() => {
  Object.assign(App, { me: '', role: null, view: null, seenN: 0 });
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Eine Partie, gesehen von `me`: Titel und Zeile jeder großen Meldung bis zur Zeremonie */
function titles(game: GameKind, me: string): string[] {
  const rng = rngF(9);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  const seen = (): View => rawNames(structuredClone(viewFor(st, me)), `${BAD}Tom`) as View;
  const out: string[] = [];
  const stop = onCue((_, m) => out.push(m.title ?? '', m.sub ?? ''));
  Object.assign(App, { me, role: 'guest', view: seen(), seenN: 0, fxQuietUntil: 0 });
  const step = (): void => {
    const [prev, v] = [App.view!, seen()];
    App.view = v;
    effects(prev, v);
    App.seenN = v.log.at(-1)!.n;
    vi.advanceTimersByTime(4000);
  };
  playOut(st, rng, () => (step(), false));
  step();
  stop();
  const plan = planOf(game);
  if (plan.kind !== 'none') {
    const end = App.view!.log.filter((e) => e.k === plan.endKind).at(-1);
    expect(end).toBeDefined();
    const m = message(App.view!, end as Parameters<typeof message>[1], plan);
    out.push(m.title, m.sub);
  }
  return out;
}

it.each(PLAYABLE)('%s: Namen stehen in Titel und Zeile jeder großen Meldung nur maskiert', async (game) => {
  // Zwei Blickwinkel, denn wer selbst gewinnt, heißt „du“
  const out = [...titles(game, 'a'), ...titles(game, 'b')];
  expect(out.filter((t) => t.includes('<img src=x'))).toEqual([]);
  expect(out.join('')).toContain('&lt;img src=x');
  // Einige Effekte laden Stücke nach, die sonst erst nach dem Ende der Datei ankämen
  await vi.dynamicImportSettled();
});
