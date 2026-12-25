/*
 * Angriffe über die Ansicht (Durchsicht 2.31): Was kann ein umgebauter Gastgeber an die anderen am Tisch schicken?
 * Ergänzt boeser-gastgeber.test.ts und sanitize-view.test.ts um Argumente von Ablehnungen, die Brücke zur App, die
 * Übergabe und riesige Zähler. Namen, die wie ein HTML-Zeichen aussehen, prüft tisch-namen.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const scr = vi.hoisted(() => ({ now: 'lobby' }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  setNet: vi.fn(),
  setWait: vi.fn(),
  showScreen: vi.fn(),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/net/peerlib', () => ({ loadPeer: () => new Promise(() => undefined), peerLib: () => null }));

import { act } from '../../src/game/actions';
import { COUNT_MAX } from '../../src/game/constants';
import { cosmFix } from '../../src/game/cosmetics';
import { lobbyFromView } from '../../src/game/flow';
import { awaitReturn } from '../../src/game/seats';
import { addLog, addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { GameKind, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { cabo } from '../../src/native/tisch/cabo';
import { asHandover, type Handover } from '../../src/net/handover';
import { H, hostResume } from '../../src/net/host';
import { asReject, isView } from '../../src/net/protocol';
import { sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { PLAYABLE, playOut, rngF } from './helpers';

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  Object.assign(App, { me: '', role: null, view: null, code: 'ABCDE' });
});

/** Wie über den Draht */
const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** Text des Fehlers, leer ohne. `wo`: dazu die Stellen in src, durch die er lief */
const thrown = (f: () => unknown, wo = false): string => {
  try {
    f();
    return '';
  } catch (e) {
    const at = [...String((e as Error).stack).matchAll(/src\/([\w/.-]+:\d+)/g)].map((m) => m[1]);
    return `${e}${wo && at.length ? ` (${at.slice(0, 4).join(' < ')})` : ''}`;
  }
};

function table(game: GameKind, names = ['Leo a', 'Leo b', 'Leo c']): State {
  const st = newState('h', 'Tina');
  act(st, 'h', { type: 'game', game }, rngF(7));
  ['a', 'b', 'c'].forEach((id, i) => addPlayer(st, id, names[i]));
  return st;
}
const start = (st: State): State => {
  expect(act(st, 'h', { type: 'start' }, rngF(7))).toBeNull();
  return st;
};

/** Dieselben Schritte wie beim Empfang (guest.ts, case 'state') */
function receive(v: View): boolean {
  if (!isView(v) || !sanitizeView(v)) return false;
  v.rules = sanitizeRules(v.rules);
  v.players.forEach(cosmFix);
  return true;
}

it('asReject: Namen aus Object.prototype sind keine erlaubten Argumente', () => {
  const bad = ['{"constructor":{"x":1}}', '{"toString":"x"}', '{"valueOf":"x"}', '{"__proto__":{"p":1}}'];
  const out = bad.map((a) => {
    let r: unknown = 'wirft';
    thrown(() => (r = asReject(JSON.parse(`{"t":"err","e":"any.running","a":${a}}`))));
    return r;
  });
  expect(out).toEqual(bad.map(() => null));
});

it('Die Brücke meldet Plätze und Chat der Lobby nur mit den Typen, die die App liest', async () => {
  const br = await import('../../src/native/bridge');
  const st = table('durak');
  act(st, 'b', { type: 'chat', text: 'na' });
  const show = (f: (v: View) => void) => {
    const v = wire(viewFor(st, 'a'));
    f(v);
    if (!receive(v)) return null;
    Object.assign(App, { me: v.me, role: 'guest', view: v });
    return br.bridgeState().lobby!;
  };
  const real = show(() => 0);
  expect(real?.chat).toHaveLength(1);
  const found: string[] = [];
  for (const x of ['x', 7, null, {}, []]) {
    for (const k of ['online', 'ready'] as const) {
      const l = show((v) => Object.assign(v.players[1], { [k]: x }));
      if (l?.seats.some((s) => typeof s[k] !== 'boolean')) found.push(`${k} ${JSON.stringify(x)}`);
    }
    const l = show((v) => Object.assign(v.log.at(-1)!, { text: x }));
    if (l?.chat.some((c) => typeof c.text !== 'string')) found.push(`text ${JSON.stringify(x)}`);
  }
  expect(found).toEqual([]);
});

it('Spicker: Mehr Karten vor den Leuten, als es gibt, bauen keine riesige Szene', () => {
  const st = start(table('cabo'));
  playOut(st, rngF(3), (s) => s.phase === 'play');
  // Je Reihe bleibt die Grenze von 200 gewahrt, zusammen sind es 400 statt höchstens 104 Karten
  const row = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: i, c: `${'CSHD'[i % 4]}${[2, 3, 4, 5, 6, 7, 8, 9, 10][i % 9]}` }));
  st.cb!.P = { h: row(100), a: row(100), b: row(100), c: row(100) };
  Object.assign(st.cb!, { hold: null, power: { by: 'a', kind: 'swap', c: 'CB' } });
  st.turn = 1;
  const v = wire(viewFor(st, 'a'));
  if (!receive(v)) return;
  App.me = v.me;
  // MAX_BYTES in src/native/tisch/index.ts, darüber fällt die App auf den Web-Tisch zurück
  expect(JSON.stringify(cabo.build(v).szene).length).toBeLessThan(524_288);
});

describe('Übergabe und Absturz: Der Nachfolger bekommt einen brauchbaren Tisch', () => {
  const given = (st: State, keys: unknown = {}): Handover | null => {
    st.host = 'a';
    return asHandover(JSON.stringify({ code: 'ABCDE', me: 'a', name: 'x', st, keys, ts: 1 }), 'ABCDE', 'a');
  };

  it('Krumme Schlüssel brechen die Übernahme nicht mittendrin ab', () => {
    const h = given(start(table('shithead')), { h: { toString: 1, valueOf: 1 } });
    try {
      if (h) expect(thrown(() => hostResume(h, true))).not.toMatch(/primitive/);
    } finally {
      if (H.hb) clearInterval(H.hb);
      Object.assign(H, { hb: null, st: null, keys: {} });
    }
  });

  it('Fehlen Stapel oder Einblendungen, gilt der Stand nicht, sonst bekäme niemand mehr eine Ansicht', () => {
    const cases: [GameKind, (s: State) => void][] = [
      ['schnautz', (s) => Object.assign(s, { deck: null })],
      ['shithead', (s) => Object.assign(s, { discard: null })],
      ['cabo', (s) => Object.assign(s.cb!, { reveal: null })],
    ];
    const found = cases.filter(([game, f]) => {
      const st = start(table(game));
      f(st);
      const h = given(st);
      return h && thrown(() => (migrate(h.st), h.st.players.forEach((p) => viewFor(h.st, p.id))));
    });
    expect(found.map(([game]) => game)).toEqual([]);
  });

  it('Mit jedem angenommenen Stand geht es über „Zur Lobby“ in eine neue Partie', () => {
    const found = new Set<string>();
    let n = 0;
    for (const game of PLAYABLE) {
      const st = start(table(game));
      playOut(st, rngF(3), (s) => s.n > 30);
      st.host = 'a';
      for (const [k, y] of Object.entries(st)) {
        const sub = y && typeof y === 'object' && !Array.isArray(y) ? Object.keys(y) : [];
        for (const p of [[k], ...sub.map((s) => [k, s])])
          for (const x of [1e9, -3, null, {}, 'constructor']) {
            if (k === 'host') continue;
            const c = structuredClone(st) as unknown as Record<string, Record<string, unknown>>;
            if (p.length > 1) c[k][p[1]] = x;
            else (c as Record<string, unknown>)[k] = x;
            let h: Handover | null = null;
            // Bei Objekten ohne Text- und Zahlenwert wirft die Prüfung, auch dann gilt der Stand nicht
            thrown(() => (h = given(c as unknown as State)));
            if (!h) continue;
            n++;
            const s = (h as Handover).st;
            const e = thrown(() => {
              migrate(s);
              awaitReturn(s, 'a', 1, 2);
              const r = act(s, 'a', { type: 'tolobby' });
              s.players.forEach((q) => (q.online = true));
              const r2 = act(s, 'a', { type: 'start' }, rngF(2));
              if (r || r2) throw new Error(`${r?.e} ${r2?.e}`);
              s.players.forEach((q) => viewFor(s, q.id));
            });
            if (e) found.add(`${game} ${p.join('.')} = ${JSON.stringify(x)}: ${e}`);
          }
      }
    }
    expect(n).toBeGreaterThan(300);
    expect([...found]).toEqual([]);
  });

  it('Ein echter Stand geht in jeder Phase jedes Spiels durch die Übergabe und bleibt, wie er ist', () => {
    for (const game of PLAYABLE) {
      const st = table(game);
      const phases = new Set<string>();
      const check = (s: State): boolean => {
        if (phases.has(s.phase)) return false;
        phases.add(s.phase);
        const h = given(structuredClone(s));
        expect(h, `${game} ${s.phase}`).not.toBeNull();
        expect(h!.st).toEqual({ ...wire(s), host: 'a' });
        return false;
      };
      check(st);
      playOut(start(st), rngF(3), check);
      check(st);
      expect([...phases], game).toEqual(expect.arrayContaining(['lobby', 'play', 'over']));
    }
  });

  it('Ein krummer Zähler aus dem Speicher wird keine NaN', () => {
    for (const n of [undefined, null, Number.NaN, 'x', {}]) {
      const st = table('schnautz');
      const last = st.log.at(-1)!.n;
      Object.assign(st, { n });
      st.log.unshift({ k: 'join' } as never, null as never);
      migrate(st);
      expect(st.n).toBe(last);
    }
  });

  it('Riesige Zähler aus der letzten Ansicht halten den Tisch des Nachfolgers nicht an', () => {
    // COUNT_MAX ist die Grenze selbst, und ein Eintrag kann dem Zähler auch allein vorauseilen
    for (const [n, last] of [
      [1e308, 1],
      [COUNT_MAX, COUNT_MAX],
      [5, 1e308],
    ]) {
      const v = wire(viewFor(table('shithead'), 'a'));
      Object.assign(v, { n, eve: [1765289000000, n, n] });
      Object.assign(v.evening!, { games: n, starts: n });
      v.log.at(-1)!.n = last;
      expect(receive(v)).toBe(true);
      const seen = Math.max(...v.log.map((e) => e.n));
      const st = lobbyFromView(v, 'a');
      addLog(st, { k: 'leave', p: 'h' });
      // Sonst sieht niemand mehr neue Einträge (e.n > seenN), und jede Partie trägt für den Server dieselbe Nummer
      expect(st.log.at(-1)!.n).toBeGreaterThan(seen);
      expect(st.evening!.starts + 1).toBeGreaterThan(st.evening!.starts);
      expect(st.evening!.since).toBe(1765289000000);
    }
  });
});
