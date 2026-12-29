/*
 * Was hält ein Gast von einem manipulierten Gastgeber aus? In jede Stelle einer Ansicht (Werte, Listen und ganze Teile)
 * kommt etwas Falsches, so wie es als JSON aus dem Netz käme. Was sanitizeView durchlässt, wird für Web und App gebaut:
 * 1. Die Prüfung selbst wirft nie, sie verwirft oder bereinigt.
 * 2. Nie landet ein eingeschleustes Element im HTML (rot wird das erst, wenn Prüfung und esc zugleich fehlen).
 * 3. Keine Zahl und keine Liste bläht den Tisch auf. Verdeckte Karten zeichnet der Tisch einzeln, eine Milliarde
 *    davon ließ den Tab abstürzen.
 * Dass ein kaputter Teil beim Zeichnen wirft, ist erlaubt: Dann steht der Tisch, bis die nächste gültige Ansicht kommt.
 */
import { afterEach, beforeAll, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { AUTO_NEXT_MS } from '../../src/game/constants';
import { cosmFix } from '../../src/game/cosmetics';
import { addPlayer, MAX_SEATS_ALL, newState, sanitizeRules } from '../../src/game/state';
import type { GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { cabo } from '../../src/native/tisch/cabo';
import { durak } from '../../src/native/tisch/durak';
import { pasch } from '../../src/native/tisch/pasch';
import { romme } from '../../src/native/tisch/romme';
import { schocken } from '../../src/native/tisch/schocken';
import type { TischGame } from '../../src/native/tisch/base';
import { schnautz } from '../../src/native/tisch/schnautz';
import { shithead } from '../../src/native/tisch/shithead';
import { isView } from '../../src/net/protocol';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { paSheet } from '../../src/ui/pasch/sheet';
import { scSheet } from '../../src/ui/schocken/sheet';
import { boardHTML } from '../../src/ui/render/board';
import { cbSheet } from '../../src/ui/render/cabo';
import { dkSheet } from '../../src/ui/render/durak';
import { logLine } from '../../src/ui/render/log';
import { renderSheet, type Sheet } from '../../src/ui/render/result';
import { szSheet } from '../../src/ui/render/schnautz';
import { shSheet } from '../../src/ui/render/shithead';
import { loadSignPics } from '../../src/ui/sign';
import { meHTML } from '../../src/ui/table/me';
import { opponentsHTML } from '../../src/ui/table/opponents';
import { centerHTML } from '../../src/ui/table/pile';
import { mmSheet } from '../../src/ui/maumau/sheet';
import { giSheet } from '../../src/ui/gier/sheet';
import { glSheet } from '../../src/ui/glocke/sheet';
import { raSheet } from '../../src/ui/raus/sheet';
import { roSheet } from '../../src/ui/romme/sheet';
import { specOf } from '../../src/ui/table/spec';
import { PLAYABLE, playOut, rngF } from './helpers';

const SCENE: Partial<Record<GameKind, TischGame>> = { cabo, durak, pasch, romme, schnautz, schocken, shithead };
const SHEET: Record<GameKind, (v: View) => Sheet | null> = {
  schnautz: szSheet,
  shithead: shSheet,
  durak: dkSheet,
  cabo: cbSheet,
  pasch: paSheet,
  schocken: scSheet,
  romme: roSheet,
  maumau: mmSheet,
  // Mit dem Tisch kommt giSheet dazu (web-romme)
  gier: giSheet,
  glocke: glSheet,
  raus: raSheet,
  // Mit dem Tisch kommt buSheet dazu
  bunt: () => null,
};
const HTML = '<img src=x onerror=alert(1)>';
/** Groß genug, um aufzufallen, klein genug, dass der Test ohne Schutz rot wird statt abzustürzen */
const BIG = 20_000;
const VALUES: unknown[] = [HTML, BIG, -1.5, null, [], {}, [HTML], { [HTML]: HTML }, { a: HTML }];
/** Acht echte Leute brauchen je Teil höchstens rund 9 000 Zeichen */
const HUGE = 100_000;

type Path = (string | number)[];
/** Pfade zu allen Werten, Listen und Teilen */
function nodes(x: unknown, p: Path = [], acc: Path[] = []): Path[] {
  if (p.length) acc.push(p);
  if (x && typeof x === 'object')
    for (const [k, y] of Object.entries(x)) nodes(y, [...p, Array.isArray(x) ? Number(k) : k], acc);
  return acc;
}
const group = (p: Path): string => p.map((s) => (typeof s === 'number' || /^[habc]$/.test(s) ? '#' : s)).join('.');

function put(v: View, p: Path, x: unknown): View {
  const c = structuredClone(v);
  let o = c as unknown as Record<string | number, unknown>;
  for (const k of p.slice(0, -1)) o = o[k] as Record<string | number, unknown>;
  o[p[p.length - 1]] = structuredClone(x);
  return c;
}

function table(game: GameKind): State {
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rngF(7));
  for (const id of ['a', 'b', 'c']) addPlayer(st, id, `Leo ${id}`);
  act(st, 'a', { type: 'vote', game });
  return st;
}
const start = (st: State): State => {
  expect(act(st, 'h', { type: 'start' }, rngF(7))).toBeNull();
  return st;
};
/** Ansicht von `a`, wie sie aus dem Netz käme */
const wire = (st: State): View => JSON.parse(JSON.stringify(viewFor(st, 'a'))) as View;

/** Lobby, Start, zweimal mittendrin, Ende */
function views(game: GameKind): View[] {
  const st = table(game);
  const out = [wire(st), wire(start(st))];
  for (const n of [15, 45]) {
    playOut(st, rngF(3), (s) => s.n > n);
    act(st, 'a', { type: 'chat', text: 'na' });
    out.push(wire(st));
  }
  playOut(st, rngF(3));
  return [...out, wire(st)];
}

/** Dieselben Schritte wie beim Empfang (guest.ts, case 'state') */
function receive(v: View): boolean {
  if (!isView(v) || !sanitizeView(v)) return false;
  v.rules = sanitizeRules(v.rules);
  v.players.forEach(cosmFix);
  return true;
}

/** Teile des Web-Tischs als HTML, am Ende die Szene für die App als JSON */
const PARTS: ((v: View) => string)[] = [
  (v) => v.log.map((e) => (logLine(v, e) ?? []).join('|')).join(''),
  boardHTML,
  (v) => opponentsHTML(v, specOf(v.game)),
  (v) => {
    const c = specOf(v.game).center(v);
    return c ? centerHTML(c) : '';
  },
  (v) => {
    const s = specOf(v.game);
    const m = s.me(v);
    return m ? meHTML(m, s.status(v).quick, false) : '';
  },
  (v) => {
    const s = SHEET[v.game](v);
    return s ? renderSheet(v, s) : '';
  },
  (v) => JSON.stringify(SCENE[v.game]?.build(v).szene ?? null),
];
const SCENE_AT = PARTS.length - 1;

beforeAll(() => loadSignPics());
afterEach(() => {
  App.me = '';
});

for (const game of PLAYABLE)
  it(`${game}: falsche Werte an jeder Stelle bringen weder HTML noch einen riesigen Tisch`, () => {
    const seen = new Set<string>();
    const found = new Set<string>();
    let drawn = 0;
    let threw = 0;
    for (const base of views(game))
      for (const p of nodes(base)) {
        const g = `${base.phase} ${group(p)}`;
        if (seen.has(g)) continue;
        seen.add(g);
        for (const x of VALUES) {
          const v = put(base, p, x);
          if (!receive(v)) continue;
          App.me = v.me;
          PARTS.forEach((part, i) => {
            if (v.phase === 'lobby' && i > 1) return;
            let out: string;
            try {
              out = part(v);
              drawn++;
            } catch {
              threw++;
              return;
            }
            const what = `${g} = ${JSON.stringify(x)}`;
            if (i !== SCENE_AT && out.includes('<img src=x')) found.add(`HTML ${what}`);
            if (out.length > HUGE) found.add(`riesig ${what}`);
          });
        }
      }
    expect([...found]).toEqual([]);
    // Der Test darf nicht leer laufen: Das meiste wird gezeichnet, Würfe bleiben die Ausnahme
    expect(drawn).toBeGreaterThan(2000);
    expect(threw).toBeLessThan(drawn / 20);
  });

it('Kartenzahlen, Listen und Countdown haben eine Grenze', () => {
  const sz = wire(start(table('schnautz')));
  sz.hands.b = 1e9;
  sz.next = 1e12;
  expect(receive(sz)).toBe(true);
  expect(sz.hands.b).toBeLessThanOrEqual(200);
  expect(sz.next).toBeLessThanOrEqual(600_000);
  const sh = wire(start(table('shithead')));
  Object.assign(sh.sh!.P.b, { down: 1e9, hand: -3 });
  expect(receive(sh)).toBe(true);
  expect(sh.sh!.P.b.down).toBeLessThanOrEqual(200);
  expect(sh.sh!.P.b.hand).toBe(0);
  // Echte Countdowns bleiben, wie sie sind
  sz.next = AUTO_NEXT_MS;
  expect(receive(sz)).toBe(true);
  expect(sz.next).toBe(AUTO_NEXT_MS);

  const long = wire(start(table('shithead')));
  long.sh!.P.b.up = Array<string>(BIG).fill('HA');
  expect(receive(long)).toBe(false);
  const many = wire(table('durak'));
  while (many.players.length <= MAX_SEATS_ALL) many.players.push({ ...many.players[1], id: `p${many.players.length}` });
  expect(receive(many)).toBe(false);
});

it('ein voller echter Tisch mit acht Leuten bleibt unter jeder Grenze, als Ansicht und als Stand', () => {
  for (const game of PLAYABLE) {
    const st = table(game);
    for (const id of ['d', 'e', 'f', 'g']) addPlayer(st, id, `Leo ${id}`);
    start(st);
    for (let n = 0; n < 400 && st.phase !== 'over'; n += 20) {
      playOut(st, rngF(5), (s) => s.n > n);
      const v = wire(st);
      const before = structuredClone(v);
      expect(sanitizeView(v)).toBe(true);
      expect(v).toEqual(before);
      const s = structuredClone(st);
      expect(sanitizeState(s)).toBe(true);
      expect(s).toEqual(st);
    }
  }
});
