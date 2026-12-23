/*
 * Lädt das Stück der Zeremonie nicht (src/ui/ceremony-kino.ts), bleibt am nativen Tisch trotzdem bis zur üblichen Zeit
 * verborgen, wer verloren oder gewonnen hat. Sonst käme die Enthüllung mitten in Zählshow, Aufdecken oder Stechen.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameKind, LogEntry, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App, watch } from '../../src/ui/app';
import { hideShithead, shitheadCeremony, ZER } from '../../src/ui/ceremony';
import { revealDelayOf } from '../../src/ui/ceremony-plan';
import { playOut, rngF } from './helpers';
import { addPlayer, newState } from '../../src/game/state';
import { act } from '../../src/game/actions';

vi.mock('../../src/ui/ceremony-kino', () => {
  throw new Error('offline');
});
vi.mock('../../src/ui/render/index', () => ({ render: () => undefined }));
vi.mock('../../src/ui/render/log', async (orig) => ({ ...(await orig<object>()), renderLog: () => undefined }));

const END = { schnautz: 'szend', shithead: 'shend', durak: 'dkend', cabo: 'cbend' } as const;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  watch.scene = undefined;
  Object.assign(App, { view: null, zerHide: '', seenN: 0 });
  ZER.logN = 0;
});

/** Eine Partie bis zum Ende, die Ansicht des Gasts. Auch gemischt wird mit festem Zufall, Durak endet sonst oft unentschieden */
function over(game: GameKind): View {
  const rng = rngF(7);
  const st = newState('a', 'Ada');
  addPlayer(st, 'b', 'Bo');
  act(st, 'a', { type: 'game', game });
  act(st, 'a', { type: 'start' }, rng);
  playOut(st, rng, (s) => s.phase === 'over');
  return viewFor(st, 'b');
}

for (const game of Object.keys(END) as (keyof typeof END)[])
  it(`${game}: ohne Zeremonie kommt das Ergebnis erst nach der üblichen Zeit`, async () => {
    const v = over(game);
    expect(v.phase).toBe('over');
    const e = v.log.find((x) => x.k === END[game]) as LogEntry & { p: string };
    expect(e.p, 'Partie mit Verlierer oder Gewinner').toBeTruthy();
    watch.scene = () => true;
    Object.assign(App, { view: v, me: 'b', role: 'guest', seenN: e.n - 1, zerHide: e.p });
    ZER.logN = e.n;
    shitheadCeremony(v, e as never);
    const lead = revealDelayOf(
      v.game,
      v.log.filter((x) => x.n >= e.n),
      0,
      { result: v.result },
    );
    expect(lead).toBeGreaterThan(300);
    await vi.advanceTimersByTimeAsync(lead - 50);
    expect(App.zerHide).toBe(e.p);
    await vi.advanceTimersByTimeAsync(100);
    expect(App.zerHide).toBe('');
    expect(ZER.logN).toBe(0);
  });

it('verbirgt nichts, wenn der Browser schon am Partieende stand und eine ganze Partie verpasst hat', () => {
  // Dann läuft keine Zeremonie (alle Spiele starten sie nur aus der Partie heraus) und niemand würde enthüllen
  const v = over('shithead');
  App.view = { ...v, games: v.games - 1 };
  hideShithead(v, v.log);
  expect(App.zerHide).toBe('');
});

it('nimmt das letzte Ende, wenn seit dem Abriss zwei Partien zu Ende gingen', () => {
  const v = over('shithead');
  const e = v.log.find((x) => x.k === 'shend') as LogEntry & { p: string };
  const other = v.players.find((p) => p.id !== e.p)!.id;
  App.view = { ...v, phase: 'play', games: v.games - 1 };
  hideShithead(v, [{ ...e, p: other, n: e.n - 50 }, e]);
  expect(App.zerHide).toBe(e.p);
});

it('zeigt nach zwei verpassten Enden nur das letzte, nicht erst den alten Verlierer', () => {
  const v = over('shithead');
  const e = v.log.find((x) => x.k === 'shend') as LogEntry & { p: string };
  const old = { ...e, p: v.players.find((p) => p.id !== e.p)!.id, n: 0 };
  v.log = [old as never, ...v.log];
  watch.scene = () => true;
  Object.assign(App, { view: v, me: 'b', role: 'guest', seenN: -1, zerHide: e.p });
  const gen = ZER.gen;
  shitheadCeremony(v, old as never);
  expect(ZER.gen).toBe(gen);
  expect(App.zerHide).toBe(e.p);
  shitheadCeremony(v, e as never);
  expect(ZER.gen).toBe(gen + 1);
});
