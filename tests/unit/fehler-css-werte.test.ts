/*
 * Speicher in WebKit (5354b61, Lehre aus ad81cb5): Zu jedem Wert einer vererbten CSS-Variable merkt sich WebKit den
 * ganzen Stil. Laufende Anzeigen dürfen deshalb nur wenige verschiedene Werte schreiben, nie jede Millisekunde einen.
 */
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../src/ui/sound', async (orig) => ({ ...(await orig<object>()), sfx: vi.fn(), musicDuck: vi.fn() }));

import { act } from '../../src/game/actions';
import { CB_REVEAL_MS, SH_WIN_MS } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App, watch } from '../../src/ui/app';
import { CLK, resetClockUI, syncClock } from '../../src/ui/clock';
import { INK, INK_MS, inkOf } from '../../src/ui/pasch/logic';
import { resetWin, syncWin } from '../../src/ui/shithead/window';
import { meHTML } from '../../src/ui/table/me';
import { specOf } from '../../src/ui/table/spec';
import { rngF } from './helpers';

afterEach(() => {
  INK.at = -Infinity;
  App.cbShow = { rid: 0, g: -1, round: 0, until: 0, items: [] };
  Object.assign(App, { me: '', view: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('Zuguhr und 4er-Fenster schreiben ihren Rest nur in ganzen Prozent', () => {
  vi.useFakeTimers();
  const werte: string[] = [];
  const style = { setProperty: (name: string, wert: string) => void (name === '--p' && werte.push(wert)) };
  const el = { style, classList: { toggle: vi.fn() }, querySelector: () => null, remove: vi.fn() };
  // Nur der Bogen bekommt den Wert: An der Uhr selbst gesetzt (kein style) erbten ihn ihre Kinder (WebKit, 25.12.2026)
  const uhrEl = { ...el, style: undefined, querySelector: (q: string) => (q === 'i' ? { style } : null) };
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: (q: string) => (q === '#wincd' ? el : null),
    querySelectorAll: (q: string) => (q === '.clk' ? [uhrEl] : []),
  });
  // 20 Sekunden plus ein krummer Rest, damit kein Schritt von selbst glatt ist
  syncClock({ clock: { ids: ['a'], total: 20_000, left: 19_987 } } as unknown as View);
  vi.advanceTimersByTime(19_000);
  const uhr = werte.splice(0);
  expect(CLK.ids).toEqual(['a']);
  // Zeigt die App den Tisch, ruht die Anzeige, danach läuft sie weiter
  App.view = { game: 'pasch' } as View;
  watch.scene = () => true;
  vi.advanceTimersByTime(500);
  expect(werte).toEqual([]);
  watch.scene = undefined;
  vi.advanceTimersByTime(250);
  expect(werte.splice(0)).toHaveLength(1);
  App.view = null;
  resetClockUI();
  syncWin({
    game: 'shithead',
    phase: 'play',
    players: [],
    turn: -1,
    rules: {},
    sh: { win: { id: 1, lock: true, left: SH_WIN_MS - 13 } },
  } as unknown as View);
  vi.advanceTimersByTime(SH_WIN_MS - 100);
  const fenster = werte.splice(0);
  resetWin();
  for (const w of [uhr, fenster]) {
    expect(new Set(w).size).toBeGreaterThan(10);
    expect(w.filter((x) => !/^[01]\.\d\d$/.test(x))).toEqual([]);
  }
});

it('Eingetragene Felder bei Pasch und Einblendungen bei Spicker schreiben ihre Zeit in Stufen von 50 ms', () => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  Object.assign(INK, { p: 'h', f: 'full', at: 1000 });
  const ink = Array.from(
    { length: INK_MS },
    (_, ms) => /--ink:-?(\d+)ms/.exec(inkOf('h', 'full', 1000 + ms).style)?.[1],
  );
  const st = newState('h', 'Mia');
  addPlayer(st, 'a', 'Ben');
  expect(act(st, 'h', { type: 'game', game: 'cabo' }, rngF(1))).toBeNull();
  expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
  const v = viewFor(st, 'h');
  Object.assign(App, { me: 'h', view: v });
  const { id: slot, c } = st.cb!.P.h[0];
  const until = Date.now() + CB_REVEAL_MS;
  App.cbShow = { rid: 1, g: v.games, round: v.round, until, items: [{ owner: 'h', slot, c }] };
  const gone: (string | undefined)[] = [];
  for (let ms = 0; ms < CB_REVEAL_MS; ms += 7) {
    gone.push(/--cbgone:(\d+)ms/.exec(meHTML(specOf('cabo').me(v)!))?.[1]);
    vi.advanceTimersByTime(7);
  }
  for (const w of [ink, gone]) {
    expect(new Set(w).size).toBeGreaterThan(10);
    expect(w.filter((x) => x === undefined || Number(x) % 50 !== 0)).toEqual([]);
  }
});
