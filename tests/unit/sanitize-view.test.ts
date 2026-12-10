/*
 * W55: Der Gast bereinigt jede Ansicht vom Gastgeber (sanitizeView in src/net/sanitize-view.ts), der Nachfolger den
 * übergebenen Stand (sanitizeState). HTML in einem Zahlenfeld wird zur Zahl, HTML in Namen verliert seine
 * Spitzklammern, unpassende Karten, Kennungen, Aufzählungen oder Spiele verwerfen. Danach enthält kein Teil des Tischs,
 * kein Ergebnisblatt, keine Bestenliste und kein Verlauf ein eingeschleustes Element, und nichts wirft. Ohne DOM.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, migrate, newState } from '../../src/game/state';
import type { GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { paSheet } from '../../src/ui/pasch/sheet';
import { PEEK, peekHTML } from '../../src/ui/pasch/peek';
import { boardHTML } from '../../src/ui/render/board';
import { cbSheet } from '../../src/ui/render/cabo';
import { dkSheet } from '../../src/ui/render/durak';
import { logLine } from '../../src/ui/render/log';
import { renderSheet, type Sheet } from '../../src/ui/render/result';
import { szSheet } from '../../src/ui/render/schnautz';
import { shSheet } from '../../src/ui/render/shithead';
import { meHTML } from '../../src/ui/table/me';
import { opponentsHTML } from '../../src/ui/table/opponents';
import { centerHTML } from '../../src/ui/table/pile';
import { specOf } from '../../src/ui/table/spec';
import { PLAYABLE, playOut, rngF } from './helpers';

const BAD = '<img src=x onerror=alert(1)>';
const SHEET: Record<GameKind, (v: View) => Sheet | null> = {
  schnautz: szSheet,
  shithead: shSheet,
  durak: dkSheet,
  cabo: cbSheet,
  pasch: paSheet,
};
/** Diese Teile bereinigen andere (sanitizeRules, cosmFix, asEvening) */
const SKIP = new Set(['rules', 'evening', 'cosm']);
const NAMES = new Set(['name', 'fn', 'tn', 'onName']);
const QUOTE = 'Tom" onclick="x';

/** Jede Zahl wird HTML, dazu alle Namen, auch im Verlauf */
function poison(x: unknown, key = '', name = `${BAD}Tom`): unknown {
  if (typeof x === 'number') return BAD;
  if (Array.isArray(x)) return x.map((y) => poison(y, '', name));
  if (!x || typeof x !== 'object' || SKIP.has(key)) return x;
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o)) o[k] = NAMES.has(k) ? name : poison(o[k], k, name);
  if (key === 'names') for (const k of Object.keys(o)) o[k] = name;
  return o;
}

const plain = (v: View): string =>
  JSON.stringify({ ...v, rules: null, evening: null, players: v.players.map((p) => ({ ...p, cosm: null })) });

/** Alles, was aus einer Ansicht HTML wird. Wirft ein Teil, schlägt der Test fehl */
function html(v: View): string[] {
  App.me = v.me;
  const spec = specOf(v.game);
  const sheet = SHEET[v.game](v);
  const center = spec.center(v);
  const me = spec.me(v);
  const out = [
    opponentsHTML(v, spec),
    center ? centerHTML(center) : '',
    me ? meHTML(me, spec.status(v).quick, false) : '',
    sheet ? renderSheet(v, sheet) : '',
    boardHTML(v),
    ...v.log.map((e) => (logLine(v, e) ?? []).join('|')),
  ];
  if (v.game === 'pasch') {
    PEEK.pid = 'b';
    out.push(peekHTML(v) ?? '');
  }
  return out;
}

function table(game: GameKind): State {
  const rng = rngF(7);
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rng);
  addPlayer(st, 'a', 'Lena');
  addPlayer(st, 'b', 'Tom');
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

function check(st: State): void {
  const v = poison(structuredClone(viewFor(st, 'a'))) as View;
  expect(plain(v)).toContain('<img');
  expect(sanitizeView(v)).toBe(true);
  expect(plain(v)).not.toMatch(/[<>]/);
  for (const h of html(v)) expect(h).not.toMatch(/<img|onerror/);
  // Anführungszeichen bleiben im Namen, landen aber nur maskiert im HTML
  const q = poison(structuredClone(viewFor(st, 'a')), '', QUOTE) as View;
  expect(sanitizeView(q)).toBe(true);
  for (const h of html(q)) expect(h).not.toContain('" onclick');
  // Der ganze Stand bei einer Übergabe genauso
  const s = poison(structuredClone(st)) as State;
  s.host = 'a';
  expect(sanitizeState(s)).toBe(true);
  migrate(s);
  for (const h of html(viewFor(s, 'a'))) expect(h).not.toMatch(/<img|onerror/);
}

type Path = (string | number)[];
/** Pfade zu allen Zahlen und Texten */
function leaves(x: unknown, path: Path = [], acc: Path[] = []): Path[] {
  if (Array.isArray(x)) x.forEach((y, i) => leaves(y, [...path, i], acc));
  else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) leaves(y, [...path, k], acc);
  else if (typeof x === 'number' || typeof x === 'string') acc.push(path);
  return acc;
}

/** Je Art Blatt (Listenplätze und Kennungen zusammengefasst) höchstens zweimal ein Blatt vergiften */
function* poisoned<T>(base: T): Generator<T> {
  const seen = new Map<string, number>();
  for (const p of leaves(base)) {
    if (SKIP.has(String(p[0])) || p.includes('cosm')) continue;
    const g = p.map((s) => (typeof s === 'number' || /^[hab]$/.test(s) ? '#' : s)).join('.');
    const n = seen.get(g) ?? 0;
    if (n >= 2) continue;
    seen.set(g, n + 1);
    const c = structuredClone(base) as Record<string | number, unknown>;
    let o = c;
    for (const k of p.slice(0, -1)) o = o[k] as Record<string | number, unknown>;
    o[p[p.length - 1]] = BAD;
    yield c as T;
  }
}

afterEach(() => {
  App.me = '';
  PEEK.pid = null;
});

describe('sanitizeView (W55)', () => {
  for (const game of PLAYABLE) {
    it(`${game}: Zahlen und Namen mit HTML werden harmlos, im Spiel und am Ende`, () => {
      const st = table(game);
      check(st);
      playOut(st, rngF(11), (s) => s.n > 40);
      check(st);
      playOut(st, rngF(11));
      expect(st.phase).toBe('over');
      check(st);
    });
  }

  for (const game of PLAYABLE) {
    it(`${game}: je ein vergiftetes Feld in Ansicht oder Stand wirft beim Zeichnen nicht`, () => {
      const st = table(game);
      const snaps = [structuredClone(st)];
      playOut(st, rngF(3), (s) => s.n > 40);
      snaps.push(structuredClone(st));
      playOut(st, rngF(3));
      snaps.push(structuredClone(st));
      let drawn = 0;
      for (const snap of snaps) {
        for (const v of poisoned(viewFor(snap, 'a'))) {
          if (!sanitizeView(v)) continue;
          drawn++;
          for (const h of html(v)) expect(h).not.toMatch(/<img|onerror/);
        }
        for (const s of poisoned(snap)) {
          s.host = 'a';
          if (!sanitizeState(s)) continue;
          drawn++;
          migrate(s);
          for (const h of html(viewFor(s, 'a'))) expect(h).not.toMatch(/<img|onerror/);
        }
      }
      expect(drawn).toBeGreaterThan(100);
    });
  }

  it('verwirft falsche Aufzählungen und Karten im Verlauf', () => {
    const fresh = (game: GameKind, n = 40) => {
      const st = table(game);
      playOut(st, rngF(5), (s) => s.n > n);
      return structuredClone(viewFor(st, 'a'));
    };
    const cb = fresh('cabo');
    cb.cb!.power = { by: 'a', kind: BAD as never, c: 'HA' };
    expect(sanitizeView(cb)).toBe(false);
    const cb2 = fresh('cabo');
    cb2.cb!.hold = { by: 'a', from: BAD as never };
    expect(sanitizeView(cb2)).toBe(false);
    const sz = fresh('schnautz');
    sz.last = { k: BAD, n: 1 };
    expect(sanitizeView(sz)).toBe(false);
    const sz2 = fresh('schnautz');
    sz2.log.push({ n: 999, k: 'swap', take: BAD, give: 'HA' } as never);
    expect(sanitizeView(sz2)).toBe(false);
    const sz3 = fresh('schnautz');
    sz3.result = { reason: BAD } as never;
    expect(sanitizeView(sz3)).toBe(false);
    const sz4 = fresh('schnautz');
    sz4.result = {
      reason: 'knock',
      by: null,
      knocker: null,
      hands: {},
      vals: { a: { v: 1, kind: BAD as never, suit: null } },
      losers: [],
      changes: {},
      round: 1,
    };
    expect(sanitizeView(sz4)).toBe(false);
    sz4.result.vals = {};
    sz4.result.changes = { a: { n: 1, to: BAD as never } };
    expect(sanitizeView(sz4)).toBe(false);
    const pa = fresh('pasch', 0);
    pa.pa!.s = { top: [], ids: [], d: {}, k: BAD as never };
    expect(sanitizeView(pa)).toBe(false);
    const sh = table('shithead');
    sh.deck.push(BAD);
    expect(sanitizeState(sh)).toBe(false);
  });

  it('lässt einen echten Stand unverändert', () => {
    for (const game of PLAYABLE) {
      const st = table(game);
      for (const stop of [(s: State) => s.n > 30, undefined]) {
        playOut(st, rngF(5), stop);
        const s = structuredClone(st);
        expect(sanitizeState(s)).toBe(true);
        expect(s).toEqual(st);
      }
    }
  });

  it('verwirft Ansichten mit falscher Karte, Kennung oder unbekanntem Spiel', () => {
    const fresh = (game: GameKind) => structuredClone(viewFor(table(game), 'a'));
    const sh = fresh('shithead');
    (sh.hands as Record<string, unknown>).a = [BAD];
    sh.sh!.P.a.up = [BAD];
    expect(sanitizeView(sh)).toBe(false);
    const dk = fresh('durak');
    dk.dk!.table = [{ a: `HA"${BAD}`, by: 'a' }];
    expect(sanitizeView(dk)).toBe(false);
    const cb = fresh('cabo');
    cb.cb!.P[BAD] = [];
    expect(sanitizeView(cb)).toBe(false);
    const sz = fresh('schnautz');
    sz.players[1].id = `a"]${BAD}`;
    expect(sanitizeView(sz)).toBe(false);
    const pa = fresh('pasch');
    (pa as { game: string }).game = `pasch ${BAD}`;
    expect(sanitizeView(pa)).toBe(false);
  });

  it('lässt eine echte Ansicht unverändert', () => {
    for (const game of PLAYABLE) {
      const st = table(game);
      for (const stop of [(s: State) => s.n > 30, undefined]) {
        playOut(st, rngF(5), stop);
        for (const id of ['h', 'a']) {
          const v = viewFor(st, id);
          const before = structuredClone(v);
          expect(sanitizeView(v)).toBe(true);
          expect(v).toEqual(before);
        }
      }
    }
  });
});
