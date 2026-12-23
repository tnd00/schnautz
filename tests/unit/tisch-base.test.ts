/*
 * Gemeinsame Teile der Szenen (src/native/tisch/base.ts) und der Weg einer Eingabe bis zum Spiel (./index.ts), soweit
 * sie für jedes Spiel gelten: Bild ohne Decknummer, Zähler bis zur Enthüllung, zwei Beschriftungen, Knöpfe außer der
 * Reihe samt Rückfrage und Wurf per Wischen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { Card, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { barOf, card, type Geste, type J, newBuilt, seatOf } from '../../src/native/tisch/base';
import { command, start, TISCH_STATE } from '../../src/native/tisch/index';
import { App } from '../../src/ui/app';
import { botsOnlyHTML } from '../../src/ui/render/result';
import { twoLabel } from '../../src/ui/table/bar';
import { rngF } from './helpers';

const doAct = vi.hoisted(() => vi.fn());
vi.mock('../../src/net/dispatch', () => ({ doAct }));

let st: State;
const view = (): View => viewFor(st, 'h');

beforeEach(() => {
  const rng = rngF(7);
  st = newState('h', 'Mia');
  act(st, 'h', { type: 'game', game: 'durak' }, rng);
  addPlayer(st, 'a', 'Ben');
  addPlayer(st, 'b', 'Lena');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  Object.assign(App, { me: 'h', role: 'host', zerHide: '', busy: false });
  doAct.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  command({ t: 'tisch', an: false });
  TISCH_STATE.gesten.clear();
  Object.assign(App, { me: '', role: null, zerHide: '', view: null });
});

const tools = (wahl?: string) => ({ fail: vi.fn(), mine: vi.fn(), wahl });

describe('Gemeinsame Teile der Szenen', () => {
  it('nennt das Bild einer Karte aus dem zweiten Deck ohne Decknummer, die Kennung behält sie', () => {
    const c = card('up:H9:2', 'H9:2' as Card, false);
    expect(c).toMatchObject({ id: 'up:H9:2', bild: 'H9' });
    expect(card('hand:S10', 'S10', false).bild).toBe('S10');
  });

  it('zieht bis zur Enthüllung nur das neue Mal ab, statt den Zähler ganz wegzulassen', () => {
    const p = st.players[1];
    const marken = (dkc: number, hide: boolean): unknown => {
      p.dkc = dkc;
      App.zerHide = hide ? p.id : '';
      return seatOf(view(), p, null, { zonen: [], sag: '', lose: 'clown', wieOft: (n) => `${n}-mal` }).marken;
    };
    expect(marken(3, false)).toEqual([{ symbol: 'clown', zahl: 3, text: '3-mal' }]);
    expect(marken(3, true)).toEqual([{ symbol: 'clown', zahl: 2, text: '2-mal' }]);
    expect(marken(1, true)).toBeUndefined();
  });

  it('trennt lange und kurze Beschriftung', () => {
    const b = newBuilt();
    const btn = { act: 'x', label: twoLabel('Alle 3 wählen', 'Alle 3'), intent: 'alt', ok: true, cls: '' } as const;
    const l = barOf(view(), b, [btn], () => () => {});
    expect((l?.knoepfe as J[])[0]).toMatchObject({ id: 'x', text: 'Alle 3 wählen', kurz: 'Alle 3' });
  });

  it('bringt „Für X spielen“ in die Leiste, auch ohne eigene Knöpfe, gesperrt mit Grund', () => {
    const b = newBuilt();
    const quick = (lock: string): string =>
      `<button class="btn ghost small" data-act="skip"${lock}><span class="qlbl">Für Ben &amp; Co spielen</span></button>`;
    const l = barOf(view(), b, [], () => () => {}, { quick: quick('') });
    expect(l?.knoepfe).toEqual([
      { id: 'skip', text: 'Für Ben & Co spielen', art: 'neben', ok: true, ausserReihe: true },
    ]);
    b.hits.get('skip')?.(view(), tools());
    expect(doAct).toHaveBeenCalledWith({ type: 'skip' });
    const zu = barOf(view(), b, [], () => () => {}, {
      quick: quick(' aria-disabled="true" aria-description="Gleich."'),
    });
    expect((zu?.knoepfe as J[])[0]).toMatchObject({ ok: false, grund: 'Gleich.' });
    expect(barOf(view(), b, [], () => () => {})).toBeUndefined();
  });

  it('bietet dem Gastgeber Vorspulen, Neue Partie und Zur Lobby, wenn nur noch KIs spielen, die letzten zwei mit Rückfrage', () => {
    for (const p of st.players.slice(1)) p.bot = true;
    st.dk!.finished = ['h'];
    const v = view();
    const b = newBuilt();
    const l = barOf(v, b, [], () => () => {}, { quick: botsOnlyHTML(v, true) });
    expect((l?.knoepfe as J[]).map((k) => k.id)).toEqual(['ffwd', 'restart', 'lobbynow']);
    const zurLobby = (l?.knoepfe as { auswahl?: { titel: string; optionen: { id: string }[] } }[])[2];
    expect(zurLobby.auswahl?.titel).toBeTruthy();
    const ja = zurLobby.auswahl?.optionen[0].id;
    // Ohne bestätigte Option passiert nichts, auch nicht mit einer erfundenen
    b.hits.get('lobbynow')?.(v, tools());
    b.hits.get('lobbynow')?.(v, tools('nein'));
    expect(doAct).not.toHaveBeenCalled();
    b.hits.get('lobbynow')?.(v, tools(ja));
    expect(doAct).toHaveBeenCalledWith({ type: 'tolobby' });
  });
});

describe('Eingaben aus der App', () => {
  it('klemmt Winkel und Schwung eines Wurfs und lässt Krummes still weg', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    const post = vi.fn();
    start({ post, mine: vi.fn(), v: 1 });
    command({ t: 'tisch', an: true, v: 1 });
    App.view = view();
    const go = vi.fn<Geste>();
    TISCH_STATE.gesten.set('schale', go);
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 400, v: -3 });
    expect(go.mock.calls[0].slice(2)).toEqual([180, 0]);
    command({ t: 'geste', art: 'wurf', id: 'schale', a: '9', v: 3 });
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 9, v: Number.NaN });
    command({ t: 'geste', art: 'wurf', id: 'anders', a: 9, v: 3 });
    command({ t: 'geste', art: 'drehen', id: 'schale', a: 9, v: 3 });
    expect(go).toHaveBeenCalledTimes(1);
    App.busy = true;
    command({ t: 'geste', art: 'wurf', id: 'schale', a: 9, v: 3 });
    expect(go).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ e: 'error', op: 'tisch', code: 'tisch.busy' }));
  });
});
