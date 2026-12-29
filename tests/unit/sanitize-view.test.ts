/*
 * W55: Der Gast bereinigt jede Ansicht vom Gastgeber (sanitizeView in src/net/sanitize-view.ts), der Nachfolger den
 * übergebenen Stand (sanitizeState). HTML in einem Zahlenfeld wird zur Zahl, aus Namen fallen alle Zeichen (cleanName),
 * unpassende Karten, Kennungen, Aufzählungen oder Spiele verwerfen. Danach enthält kein Teil des Tischs,
 * kein Ergebnisblatt, keine Bestenliste und kein Verlauf ein eingeschleustes Element, und nichts wirft. Ohne DOM.
 * Die Anzeige verlässt sich nicht auf die Namensregel: Rohe Namen, die an ihr vorbeikämen, stehen maskiert da.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { CHAT_MAX, EMOTES_ALL, SOUNDS_ALL, TOSS_ALL } from '../../src/game/constants';
import { cosmFix } from '../../src/game/cosmetics';
import { addPlayer, migrate, newState } from '../../src/game/state';
import type { GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { paSheet } from '../../src/ui/pasch/sheet';
import { scSheet } from '../../src/ui/schocken/sheet';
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
import { loadSignPics } from '../../src/ui/sign';
import { mmSheet } from '../../src/ui/maumau/sheet';
import { giSheet } from '../../src/ui/gier/sheet';
import { glSheet } from '../../src/ui/glocke/sheet';
import { raSheet } from '../../src/ui/raus/sheet';
import { roSheet } from '../../src/ui/romme/sheet';
import { specOf } from '../../src/ui/table/spec';
import { BAD, NAMES, PLAYABLE, playOut, rawNames, rngF } from './helpers';

// Die bunten Zeichen (sign.ts) sind echte <img>, deshalb sucht der Test nur das eingeschleuste Tag. Fest geladen,
// sonst hängt es vom Zufall ab, ob das Stück vor dem Zeichnen da ist (lokal nie, in CI schon)
beforeAll(() => loadSignPics());
const SHEET: Record<GameKind, (v: View) => Sheet | null> = {
  schnautz: szSheet,
  shithead: shSheet,
  durak: dkSheet,
  cabo: cbSheet,
  pasch: paSheet,
  schocken: scSheet,
  romme: roSheet,
  maumau: mmSheet,
  gier: giSheet,
  glocke: glSheet,
  raus: raSheet,
  // Mit dem Tisch kommt buSheet dazu
  bunt: () => null,
};
/** Diese Teile bereinigen andere (sanitizeRules, cosmFix, asEvening) */
const SKIP = new Set(['rules', 'evening', 'cosm']);
const QUOTE = 'Tom" onclick="x';

/** Jede Zahl wird HTML, dazu alle Namen, auch im Verlauf */
function poison(x: unknown, key = '', name = `${BAD}Tom`): unknown {
  if (typeof x === 'number') return BAD;
  if (Array.isArray(x)) return x.map((y) => poison(y, '', name));
  if (!x || typeof x !== 'object' || SKIP.has(key)) return x;
  const o = x as Record<string, unknown>;
  // Bunt: Eine falsche Farbe verwirft die Ansicht ganz (`im`), das prüft der Fall mit je einem Feld
  const farbe = (k: string): boolean => k === 'wish' || (k === 'f' && o.k === 'buwish');
  for (const k of Object.keys(o)) if (!farbe(k)) o[k] = NAMES.has(k) ? name : poison(o[k], k, name);
  if (key === 'names') for (const k of Object.keys(o)) o[k] = name;
  return o;
}

/** Aus der Regel kommt höchstens noch das Wort „onerror“, ohne Klammer und ohne Gleichheitszeichen */
const EVIL = /<img src=x|onerror=/;

/** Die Anzeige maskiert selbst: weder ein Element noch ein Attribut, der Name steht trotzdem da */
function masked(v: View): void {
  const tag = html(rawNames(structuredClone(v), `${BAD}Tom`) as View);
  for (const h of tag) expect(h).not.toContain('<img src=x');
  expect(tag.join('')).toContain('&lt;img src=x');
  const quote = html(rawNames(structuredClone(v), QUOTE) as View);
  for (const h of quote) expect(h).not.toContain('" onclick');
}

const plain = (v: View): string =>
  JSON.stringify({ ...v, rules: null, evening: null, players: v.players.map((p) => ({ ...p, cosm: null })) });

/** Alles, was aus einer Ansicht HTML wird. Wirft ein Teil, schlägt der Test fehl */
function html(v: View): string[] {
  // Mit Ansicht tragen Platz und Ergebniszeile auch das Ziel für Würfe (aimAttrs)
  Object.assign(App, { me: v.me, view: v });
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

/** Rausschmiss verwirft eine Ansicht mit falschen Feldern ganz (raus-einhaengen.test.ts), hier bleibt der Rest falsch */
function poisonAll<T extends View | State>(x: T, name?: string): T {
  const ra = structuredClone(x.ra);
  const out = poison(structuredClone(x), '', name) as T;
  return ra ? Object.assign(out, { ra }) : out;
}

function check(st: State): void {
  const v = poisonAll(viewFor(st, 'a'));
  expect(plain(v)).toContain('<img');
  expect(sanitizeView(v)).toBe(true);
  expect(plain(v)).not.toMatch(/[<>]/);
  expect(v.players.map((p) => p.name)).toEqual(v.players.map(() => 'img srcx onerror'));
  for (const h of html(v)) expect(h).not.toMatch(EVIL);
  masked(v);
  // Der ganze Stand bei einer Übergabe genauso
  const s = poisonAll(st);
  s.host = 'a';
  expect(sanitizeState(s)).toBe(true);
  migrate(s);
  for (const h of html(viewFor(s, 'a'))) expect(h).not.toMatch(EVIL);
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
  Object.assign(App, { me: '', view: null });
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
          for (const h of html(v)) expect(h).not.toMatch(EVIL);
        }
        for (const s of poisoned(snap)) {
          s.host = 'a';
          if (!sanitizeState(s)) continue;
          drawn++;
          migrate(s);
          for (const h of html(viewFor(s, 'a'))) expect(h).not.toMatch(EVIL);
        }
      }
      expect(drawn).toBeGreaterThan(100);
    });
  }

  it('Namen in jeder Zeile des Verlaufs, die in keiner Partie von selbst vorkommt, stehen maskiert da', () => {
    const v = viewFor(table('schnautz'), 'a');
    const line = { p: 'b', name: 'Tom' };
    v.log = [
      { ...line, n: 1, k: 'join' },
      { ...line, n: 2, k: 'leave' },
      { ...line, n: 3, k: 'takeover', from: 'Eva' },
      { ...line, n: 4, k: 'kick', to: 'a', out: 'Eva' },
      { ...line, n: 5, k: 'host', from: 'h', fn: 'Eva', why: 'leave' },
      { ...line, n: 6, k: 'away' },
      { ...line, n: 7, k: 'here' },
      { ...line, n: 8, k: 'rematch', to: 'a', tn: 'Eva', c: 1 },
    ];
    masked(v);
    // Jede der Zeilen zeigt den rohen Namen auch wirklich, sonst prüfte der Fall nichts
    const raw = rawNames(structuredClone(v), `${BAD}Tom`) as View;
    for (const e of raw.log) expect((logLine(raw, e) ?? []).join('|'), e.k).toContain('&lt;img src=x');
  });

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

  it('Emote, Klang und Wurf nur aus der festen Liste, Chat höchstens so lang wie beim Gastgeber', () => {
    const mit = (e: Record<string, unknown>): View => {
      const v = structuredClone(viewFor(table('shithead'), 'a'));
      v.log.push({ n: 999, p: 'b', ...e } as never);
      return v;
    };
    /** Steht der Eintrag nach dem Prüfen noch im Verlauf? Die Ansicht selbst gilt in jedem Fall */
    const bleibt = (e: Record<string, unknown>): boolean => {
      const v = mit(e);
      expect(sanitizeView(v)).toBe(true);
      return v.log.some((x) => x.n === 999);
    };
    expect(bleibt({ k: 'emote', e: EMOTES_ALL[0] })).toBe(true);
    expect(bleibt({ k: 'sound', s: SOUNDS_ALL[0] })).toBe(true);
    expect(bleibt({ k: 'toss', to: 'a', item: TOSS_ALL[0] })).toBe(true);
    // Die App zeigte Unbekanntes in der Lobby groß als Text und las es vor. Ein neuerer Gastgeber kennt mehr davon,
    // deshalb fällt nur der Eintrag weg
    for (const x of ['Ruf 0900 an', '', null, undefined, 7, ['😂']]) {
      expect(bleibt({ k: 'emote', e: x })).toBe(false);
      expect(bleibt({ k: 'sound', s: x })).toBe(false);
      expect(bleibt({ k: 'toss', to: 'a', item: x })).toBe(false);
    }
    const chat = mit({ k: 'chat', text: 'x'.repeat(5000) });
    expect(sanitizeView(chat)).toBe(true);
    expect(chat.log.at(-1)).toMatchObject({ text: 'x'.repeat(CHAT_MAX) });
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

/*
 * Felder seit 2.19, die der Vergiftungstest oben nicht erreicht, weil table() sie nicht setzt: Konto (acc, W37),
 * Gerätekennung (dh, W34), Stimmen (votes), Abend (eve, W33), Uhr und Countdown (clock, next), Abbruch-Wertung (abort
 * mit rk und m, W37 Fall 12) und Kosmetik (cosm, W38, cosmFix im Gast nach sanitizeView).
 */
describe('sanitizeView: Felder seit 2.19 mit bösen Werten', () => {
  const ACC = '3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2c';
  const DH = '0123456789abcdef';
  /** Ansicht von Lena mitten in einer Shithead-Partie, dazu alle neuen Felder mit echten Werten */
  const fresh = (): View => {
    const v = structuredClone(viewFor(table('shithead'), 'a'));
    v.players.forEach((p) => Object.assign(p, { acc: ACC, dh: DH }));
    Object.assign(v, {
      votes: { a: 'durak' },
      eve: [1765289000000, 2, 3],
      clock: { ids: ['a'], left: 12, total: 20 },
      next: 7,
    });
    v.log.push({
      n: 999,
      k: 'abort',
      game: 'shithead',
      m: 3,
      rk: [
        ['a', 1, 0, ACC],
        ['h', 2, 1],
      ],
    } as never);
    return v;
  };

  it('lässt echte Werte stehen', () => {
    const v = fresh();
    const before = structuredClone(v);
    expect(sanitizeView(v)).toBe(true);
    expect(v).toEqual(before);
  });

  it('streicht falsches Konto und falsche Gerätekennung, statt die Ansicht zu verwerfen', () => {
    const v = fresh();
    Object.assign(v.players[0], { acc: BAD, dh: BAD });
    Object.assign(v.players[1], { acc: ACC.toUpperCase(), dh: 42 });
    expect(sanitizeView(v)).toBe(true);
    for (const p of v.players.slice(0, 2)) expect(p).not.toHaveProperty('acc');
    for (const p of v.players.slice(0, 2)) expect(p).not.toHaveProperty('dh');
  });

  it('lässt nur Kosmetik aus dem Katalog am Platz, ein falscher Avatar fällt weg (W58)', () => {
    const v = fresh();
    Object.assign(v.players[0], { cosm: { avatar: '🦊', design: 'gold', vis: true } });
    Object.assign(v.players[1], { cosm: { avatar: BAD, wurf: 'zz!', design: '<b>' } });
    expect(sanitizeView(v)).toBe(true);
    expect(v.players[0].cosm).toEqual({ avatar: '🦊', design: 'gold', vis: true });
    // W75: Eine Liste aus lauter Unsinn bleibt als leere Liste stehen
    expect(v.players[1].cosm).toEqual({ wurf: '' });
    // Variantenzeichen zählt: 🌶️ ist bekannt, 🌶 ohne nicht
    Object.assign(v.players[0], { cosm: { avatar: '🌶' } });
    expect(sanitizeView(v)).toBe(true);
    expect(v.players[0]).not.toHaveProperty('cosm');
  });

  it('verwirft Stimmen mit fremdem Spiel oder falscher Kennung', () => {
    const v = fresh();
    v.votes = { a: BAD as never };
    expect(sanitizeView(v)).toBe(false);
    const w = fresh();
    w.votes = { [BAD]: 'durak' };
    expect(sanitizeView(w)).toBe(false);
  });

  it('macht Abend, Uhr und Countdown zu Zahlen und verwirft falsche Kennungen der Uhr', () => {
    const v = fresh();
    Object.assign(v, {
      eve: [BAD, BAD, BAD, BAD, BAD],
      clock: { ids: ['a'], left: BAD, total: BAD },
      next: BAD,
      show: BAD,
    });
    expect(sanitizeView(v)).toBe(true);
    expect(v.eve).toHaveLength(4);
    for (const x of [...v.eve!, v.clock!.left, v.clock!.total, v.next, v.show]) expect(typeof x).toBe('number');
    const w = fresh();
    w.clock = { ids: [BAD], left: 1, total: 1 };
    expect(sanitizeView(w)).toBe(false);
    const e = fresh();
    (e as { eve: unknown }).eve = BAD;
    expect(sanitizeView(e)).toBe(false);
  });

  it('2.30: `hold` und der Grund am Rauswurf haben nur bekannte Werte', () => {
    const kick = (slow: unknown) => ({ n: 1, k: 'kick', p: 'h', to: 'b', out: 'Ben', slow }) as never;
    for (const [hold, slow] of [
      ['wait', 'table'],
      ['long', true],
      ['<b>', 'tabl'],
      [true, 1],
    ]) {
      const v = viewFor(newState('h', 'Host'), 'h');
      Object.assign(v, { hold });
      v.log.push(kick(slow));
      expect(sanitizeView(v)).toBe(true);
      const ok = hold === 'wait' || hold === 'long';
      expect([v.hold, (v.log.at(-1) as { slow?: unknown }).slow]).toEqual(ok ? [hold, slow] : [undefined, undefined]);
    }
  });

  it('W100: Die Uhr um den Einsatz behält nur Restzeit und Plätze, `slow` ist nur wahr oder fehlt', () => {
    const v = viewFor(newState('h', 'Host'), 'h');
    Object.assign(v, { call: { ms: 9e9, wait: ['h'], who: '<img src=x>' } });
    v.log.push({ n: 1, k: 'kick', p: 'h', to: 'b', out: 'Ben', slow: '<b>' } as never, {
      n: 2,
      k: 'kick',
      p: 'h',
      to: 'b',
      out: 'Ben',
      slow: true,
    });
    expect(sanitizeView(v)).toBe(true);
    expect(v.call).toEqual({ ms: 600_000, wait: ['h'] });
    expect(v.log.slice(-2).map((e) => 'slow' in e && e.slow)).toEqual([false, true]);
    Object.assign(v, { call: { ms: 5, wait: [BAD] } });
    expect(sanitizeView(v)).toBe(false);
  });

  it('Abbruch-Wertung: Zahlen werden Zahlen, fremdes Konto fällt weg, falsche Kennung verwirft', () => {
    const v = fresh();
    const last = () => v.log[v.log.length - 1] as unknown as { m: unknown; rk: unknown[][] };
    Object.assign(last(), {
      m: BAD,
      rk: [
        ['a', BAD, BAD, BAD],
        ['h', 2, 1, ACC],
      ],
    });
    expect(sanitizeView(v)).toBe(true);
    expect(last().m).toEqual(expect.any(Number));
    expect(last().rk[0]).toHaveLength(3);
    expect(last().rk[0].every((x, i) => (i ? typeof x === 'number' : x === 'a'))).toBe(true);
    expect(last().rk[1]).toEqual(['h', 2, 1, ACC]);
    const w = fresh();
    (w.log[w.log.length - 1] as unknown as { rk: unknown }).rk = [[BAD, 1]];
    expect(sanitizeView(w)).toBe(false);
    const x = fresh();
    (x.log[x.log.length - 1] as unknown as { rk: unknown }).rk = BAD;
    expect(sanitizeView(x)).toBe(false);
  });

  it('Kosmetik: cosmFix lässt nach sanitizeView nur Bekanntes stehen', () => {
    const v = fresh();
    v.players[0].cosm = { design: BAD, karten: 'holo', wuerfel: 'eis', wurf: `0${BAD}`, vis: true } as never;
    v.players[1].cosm = BAD as never;
    expect(sanitizeView(v)).toBe(true);
    v.players.forEach(cosmFix);
    expect(JSON.stringify(v.players[0].cosm)).not.toMatch(/[<>]/);
    expect(v.players[0].cosm).toMatchObject({ karten: 'holo', wuerfel: 'eis' });
    expect(v.players[0].cosm).not.toHaveProperty('design');
    expect(v.players[1]).not.toHaveProperty('cosm');
  });
});
