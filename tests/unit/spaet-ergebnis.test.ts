/*
 * W97 (2.28): Ergebnis einer verpassten Partie. Der Stand hält die Wertung im Moment des Endes fest (`prev`), jedes
 * Gerät merkt sich die Partie, die es mitspielt, und die Brücke reicht das Ergebnis genau einmal nach (`late`).
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameKind, State, View } from '../../src/game/types';

const scr = vi.hoisted(() => ({ now: 'game' as string }));
vi.mock('../../src/net/device', () => ({ deviceHash: () => new Promise(() => {}) }));
vi.mock('../../src/ui/screens', async (orig) => ({
  ...(await orig<object>()),
  get screenNow() {
    return scr.now;
  },
}));
vi.mock('../../src/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  $: () => ({ value: '', style: {}, classList: { add() {}, remove() {}, toggle() {} } }),
}));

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

const load = (f: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../fixtures/bridge/${f}`, import.meta.url), 'utf8'));
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
};
const ACC = (i: number): string => `3f2b8c1e-6a4d-4e2b-9c1a-7d5e8f0a1b2${i}`;

let posted: Record<string, unknown>[] = [];
const results = () => posted.filter((m) => m.e === 'result');

beforeEach(() => {
  posted = [];
  scr.now = 'game';
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('location', { search: '', hash: '', pathname: '/', hostname: 'localhost' });
  vi.stubGlobal('history', { replaceState: () => undefined });
  vi.stubGlobal('sessionStorage', memStore());
  vi.stubGlobal('localStorage', memStore());
  vi.stubGlobal('webkit', { messageHandlers: { schnautz: { postMessage: (m: never) => posted.push(m) } } });
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

/** Spiellogik frisch nach resetModules, Tisch mit Gastgeber h und den Gästen g und k, mit `coins()` samt Konten */
async function tableOf(game: GameKind, seed = 5) {
  const { newState, addPlayer, migrate } = await import('../../src/game/state');
  const { act } = await import('../../src/game/actions');
  const { viewFor } = await import('../../src/game/view');
  const { lobbyFromView, quitPlayer } = await import('../../src/game/flow');
  const { reclaimSeat, takeSeat } = await import('../../src/game/seats');
  const { resultOf } = await import('../../src/game/result');
  const { sanitizeView } = await import('../../src/net/sanitize-view');
  const { begin, playOut, rngF } = await import('./helpers');
  const rng = rngF(seed);
  const st: State = newState('h', 'Tina');
  addPlayer(st, 'g', 'Ben');
  addPlayer(st, 'k', 'Kim');
  const coins = (stake = 400) => {
    Object.assign(st.rules, { open: true, stake });
    st.players.forEach((p, i) => (p.acc = ACC(i)));
  };
  st.evening!.since = 1765289000000;
  if (game !== 'schnautz') expect(act(st, 'h', { type: 'game', game }, rng)).toBeNull();
  const start = () => expect(begin(st, rng)).toBeNull();
  /** Bis zum Partieende, `g` und `k` spielen als Menschen mit */
  const end = () => {
    playOut(st, rng);
    expect(st.phase).toBe('over');
  };
  const next = () => {
    for (const p of st.players) if (!p.bot) act(st, p.id, { type: 'ready' }, rng);
    expect(st.phase).not.toBe('over');
  };
  return {
    st,
    rng,
    act,
    coins,
    start,
    end,
    next,
    viewFor,
    lobbyFromView,
    quitPlayer,
    reclaimSeat,
    takeSeat,
    resultOf,
    sanitizeView,
    migrate,
  };
}

describe('W97 Wertung im Stand (prev)', () => {
  it('ist in allen Spielen um Coins die Wertung des Partieendes, mit Gegangenen und Gleichstand', async () => {
    const { PLAYABLE } = await import('./helpers');
    const { forCoins } = await import('../../src/game/games');
    let ties = 0;
    for (const game of PLAYABLE.filter(forCoins))
      for (let seed = 1; seed <= 12; seed++) {
        const t = await tableOf(game, seed);
        t.start();
        t.coins();
        // In jeder zweiten Partie geht Kim mittendrin, die KI spielt den Platz zu Ende
        if (seed % 2) t.quitPlayer(t.st, 'k', t.rng);
        t.end();
        const v = t.viewFor(t.st, 'g');
        const name = `${game} ${seed}`;
        expect(v.prev, name).toMatchObject({ g: game, m: 1, s: 1765289000000 });
        // Ohne prev rechnet resultOf aus der Ansicht am Partieende wie bis 2.27
        expect({ ...t.resultOf(v, 'ABCDE'), momente: undefined }, name).toEqual(
          t.resultOf({ ...v, prev: undefined }, 'ABCDE'),
        );
        const r = t.resultOf(v, 'ABCDE')!;
        expect(r.ranking.map((x) => x.id).sort(), name).toEqual(['g', 'h', 'k']);
        expect(r.ranking.find((x) => x.id === 'k')!.left, name).toBe(seed % 2 ? true : undefined);
        expect(
          r.ranking.map((x) => x.acc),
          name,
          // Konten stehen nur an Tischen mit Einsatz, Gier geht nie um Coins
        ).toEqual(r.ranking.map((x) => (v.rules.stake ? ACC(['h', 'g', 'k'].indexOf(x.id)) : undefined)));
        expect(!!v.rules.stake, name).toBe(game !== 'gier');
        if (new Set(r.ranking.map((x) => x.place)).size < 3) ties++;
      }
    expect(ties).toBeGreaterThan(0);
  });

  it('wer erst nach dem Ende geht, steht bei niemandem als Gegangener in der Wertung', async () => {
    const t = await tableOf('durak');
    t.start();
    t.coins();
    t.end();
    const before = t.resultOf(t.viewFor(t.st, 'g'), 'ABCDE')!;
    t.quitPlayer(t.st, 'k', t.rng);
    expect(t.st.phase).toBe('over');
    const late = t.viewFor(t.st, 'g');
    expect(t.resultOf(late, 'ABCDE')).toEqual(before);
    // Gegenprobe: aus der Ansicht allein käme Kim als gegangen heraus
    expect(t.resultOf({ ...late, prev: undefined }, 'ABCDE')).not.toEqual(before);
  });

  it('kommt in die nächste Partie und in die Lobby mit, aber nur zu Leuten, die in ihr saßen', async () => {
    const t = await tableOf('shithead');
    t.start();
    t.coins();
    t.quitPlayer(t.st, 'k', t.rng);
    t.end();
    const rk = structuredClone(t.st.prev!.rk);
    expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
    expect(t.viewFor(t.st, 'g').prev?.rk).toEqual(rk);
    // Ein neuer Mensch auf dem Platz der KI, die für Kim spielte, sieht keine fremden Konten
    t.takeSeat(t.st, 'k', 'Neu');
    expect(t.viewFor(t.st, 'k').prev).toBeUndefined();
    expect(JSON.stringify(t.viewFor(t.st, 'k'))).not.toContain(ACC(1));
    expect(t.viewFor(t.st, 'g').prev?.rk.map((x) => x.slice(0, 2))).toEqual(rk.map((x) => x.slice(0, 2)));
    const { addPlayer } = await import('../../src/game/state');
    addPlayer(t.st, 'n', 'Nora');
    expect(t.viewFor(t.st, 'n').prev).toBeUndefined();
    t.start();
    expect(t.viewFor(t.st, 'g').prev?.m).toBe(1);
    expect(t.viewFor(t.st, 'n').prev).toBeUndefined();
  });

  it('überlebt Speichern, Nachfolger und Prüfung beim Gast, Kaputtes fliegt raus', async () => {
    const t = await tableOf('pasch');
    t.start();
    t.end();
    t.next();
    const v = t.viewFor(t.st, 'g');
    const clean = structuredClone(v);
    expect(t.sanitizeView(clean)).toBe(true);
    expect(clean.prev).toEqual(v.prev);
    // W123: Wer nach einem Absturz übernimmt, kennt nur die eigenen Momente, die der anderen sind dann weg
    const neu = t.lobbyFromView(clean, 'g');
    expect(v.prev!.mo).toHaveProperty('g');
    expect(t.viewFor(neu, 'g').prev).toEqual(v.prev);
    expect(t.viewFor(neu, 'k').prev).toEqual({ ...v.prev, mo: undefined });
    for (const bad of [
      { ...v.prev!, g: 'poker' },
      { ...v.prev!, mo: { g: { '"><x': 1 } } },
      { ...v.prev!, rk: 7 },
      { ...v.prev!, rk: [['<img>', 1]] },
      { ...v.prev!, rk: [null] },
      { ...v.prev!, b: { '"><x': 1 } },
    ])
      expect(t.sanitizeView({ ...structuredClone(v), prev: bad } as never), JSON.stringify(bad)).toBe(false);
    const odd = {
      ...structuredClone(v),
      prev: { ...v.prev!, m: 'x', rk: [['g', 'eins', null, 'kein Konto']] },
    } as never as View;
    expect(t.sanitizeView(odd)).toBe(true);
    expect(odd.prev!.m).toBeTypeOf('number');
    expect(odd.prev!.rk).toEqual([['g', expect.any(Number)]]);
    for (const rk of [undefined, 7, [null], ['g']]) {
      const st = structuredClone(t.st);
      st.prev = { ...st.prev!, rk: rk as never };
      t.migrate(st);
      expect(st.prev).toBeUndefined();
    }
    const st = structuredClone(t.st);
    t.migrate(st);
    expect(st.prev).toEqual(t.st.prev);
  });
});

describe('W97 Nachreichen über die Brücke', () => {
  async function open(me = 'g') {
    const { App, watch } = await import('../../src/ui/app');
    const br = await import('../../src/native/bridge');
    Object.assign(App, { role: 'guest', me, code: 'ABCDE' });
    br.initBridge();
    return async (v: View | null) => {
      App.view = v;
      watch.fn?.();
      await flush();
    };
  }
  /** App beendet und neu geöffnet: Module frisch, nur localStorage bleibt */
  const relaunch = (): void => {
    vi.resetModules();
    posted = [];
  };

  it.each(['weiter offen', 'neu gestartet'])(
    'nächste Partie läuft schon, App %s: genau einmal mit late',
    async (how) => {
      const t = await tableOf('shithead');
      let show = await open();
      t.start();
      await show(t.viewFor(t.st, 'g'));
      await show(null);
      t.end();
      const want = t.resultOf(t.viewFor(t.st, 'g'), 'ABCDE');
      t.next();
      if (how === 'neu gestartet') {
        relaunch();
        show = await open();
      }
      expect(results()).toEqual([]);
      await show(t.viewFor(t.st, 'g'));
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toEqual([{ e: 'result', ...want, late: true }]);
      // Die laufende Partie meldet danach ganz normal
      t.end();
      await show(t.viewFor(t.st, 'g'));
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toHaveLength(2);
      expect(results()[1]).toMatchObject({ n: 2 });
      expect(results()[1]).not.toHaveProperty('late');
      // Auch nach dem nächsten Neustart kommt nichts doppelt
      relaunch();
      show = await open();
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toEqual([]);
    },
  );

  it('Tisch wieder in der Lobby, und Neustart genau am Partieende', async () => {
    for (const lobby of [true, false]) {
      relaunch();
      localStorage.clear();
      const t = await tableOf('durak');
      let show = await open();
      t.start();
      await show(t.viewFor(t.st, 'g'));
      t.end();
      if (lobby) expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
      relaunch();
      show = await open();
      await show(t.viewFor(t.st, 'g'));
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toHaveLength(1);
      expect(results()[0]).toMatchObject({ n: 1, late: true, of: 3 });
    }
  });

  it('App stirbt vor der Enthüllung: Das Ergebnis kommt nach dem Neustart', async () => {
    const t = await tableOf('shithead');
    let show = await open();
    t.start();
    await show(t.viewFor(t.st, 'g'));
    t.end();
    (await import('../../src/ui/app')).App.zerHide = 'k';
    await show(t.viewFor(t.st, 'g'));
    expect(results()).toEqual([]);
    relaunch();
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    expect(results()).toMatchObject([{ n: 1, late: true }]);
  });

  it('nichts ohne Merker, nach Übernahme eines KI-Platzes, an einem anderen Tisch und wenn man gegangen ist', async () => {
    const t = await tableOf('shithead');
    t.start();
    t.end();
    t.next();
    let show = await open();
    await show(t.viewFor(t.st, 'g'));
    expect(results(), 'ohne Merker').toEqual([]);

    // Kim hat Partie 2 auf Platz k gespielt und sitzt danach auf g
    relaunch();
    localStorage.setItem('schnautz:played', JSON.stringify({ table: 'ABCDE-1765289000000', n: 1, id: 'k' }));
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    expect(results(), 'anderer Platz').toEqual([]);

    relaunch();
    localStorage.setItem('schnautz:played', JSON.stringify({ table: 'ABCDE-1765289000001', n: 1, id: 'g' }));
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    expect(results(), 'anderer Abend').toEqual([]);

    const u = await tableOf('cabo');
    u.start();
    relaunch();
    localStorage.clear();
    show = await open();
    await show(u.viewFor(u.st, 'g'));
    u.quitPlayer(u.st, 'g', u.rng);
    u.end();
    u.reclaimSeat(u.st, 'g');
    relaunch();
    show = await open();
    await show(u.viewFor(u.st, 'g'));
    expect(results(), 'gegangen').toEqual([]);
  });

  it.each(['zu Ende gespielt', 'abgebrochen'])(
    '2.30: Wer nicht gesetzt hat und nach der Partie zurückkommt, bekommt das Ergebnis der KI nicht (%s)',
    async (how) => {
      const { unpaidSeat } = await import('../../src/game/flow');
      const t = await tableOf('durak');
      const show = await open();
      t.start();
      t.coins();
      await show(t.viewFor(t.st, 'g'));
      unpaidSeat(t.st, 'g', t.rng);
      await show(null);
      if (how === 'abgebrochen') expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
      else t.end();
      // Kim hat gesetzt, ihr Ergebnis steht in derselben Wertung
      const rk = how === 'abgebrochen' ? t.st.log.find((e) => e.k === 'abort') : t.st.prev;
      expect((rk as { rk: unknown[][] }).rk.find(([id]) => id === 'g')![2]).toBe(2);
      delete t.st.players.find((p) => p.id === 'g')!.acc;
      t.takeSeat(t.st, 'g', 'Ben');
      await show(t.viewFor(t.st, 'g'));
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toEqual([]);
    },
  );

  it.each(['{', '7', '{"table":3}', '{"table":"ABCDE-1765289000000","n":"1","id":"g"}'])(
    'kaputter Merker %s zählt wie keiner',
    async (raw) => {
      const t = await tableOf('schnautz');
      t.start();
      t.end();
      t.next();
      localStorage.setItem('schnautz:played', raw);
      const show = await open();
      await show(t.viewFor(t.st, 'g'));
      expect(results()).toEqual([]);
      expect(JSON.parse(localStorage.getItem('schnautz:played')!)).toMatchObject({ n: 2, id: 'g' });
    },
  );

  it('zwei Partien verpasst: Nur die letzte kommt nach', async () => {
    const t = await tableOf('schnautz');
    let show = await open();
    t.start();
    await show(t.viewFor(t.st, 'g'));
    t.end();
    t.next();
    t.end();
    t.next();
    relaunch();
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    await show(t.viewFor(t.st, 'g'));
    expect(results()).toMatchObject([{ n: 2, late: true }]);
  });

  it.each(['derselbe Gastgeber', 'ein Nachfolger nach einem Absturz'])(
    'eine Partie um Coins nennt spät alle Konten, auch wenn der Tisch danach privat ist (%s)',
    async (how) => {
      const t = await tableOf('durak');
      let show = await open();
      t.start();
      t.coins();
      await show(t.viewFor(t.st, 'g'));
      t.end();
      expect(t.act(t.st, 'h', { type: 'tolobby' }, t.rng)).toBeNull();
      expect(t.act(t.st, 'h', { type: 'rules', rules: { open: false } }, t.rng)).toBeNull();
      expect([t.st.rules.stake, t.st.players.some((p) => p.acc)]).toEqual([undefined, false]);
      const st = how === 'derselbe Gastgeber' ? t.st : t.lobbyFromView(structuredClone(t.viewFor(t.st, 'k')), 'k');
      relaunch();
      show = await open();
      await show(t.viewFor(st, 'g'));
      await show(t.viewFor(st, 'g'));
      expect(results()).toMatchObject([{ n: 1, late: true }]);
      const seats = results()[0].ranking as { id: string; acc?: string }[];
      expect(Object.fromEntries(seats.map((r) => [r.id, r.acc]))).toEqual({ h: ACC(0), g: ACC(1), k: ACC(2) });
    },
  );

  it('verpasster Abbruch mit Einsatz: aus dem Eintrag mit abort und late, auch wenn danach eine Partie endet', async () => {
    const t = await tableOf('shithead');
    t.coins(100);
    let show = await open();
    t.start();
    await show(t.viewFor(t.st, 'g'));
    expect(t.act(t.st, 'h', { type: 'restart' }, t.rng)).toBeNull();
    t.start();
    relaunch();
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    await show(t.viewFor(t.st, 'g'));
    expect(results()).toMatchObject([{ n: 1, abort: true, late: true }]);
    expect((results()[0].ranking as { id: string; left?: true }[]).at(-1)).toMatchObject({ id: 'h', left: true });
    expect(JSON.parse(localStorage.getItem('schnautz:played')!)).toMatchObject({ n: 2, id: 'g' });
  });

  it('sieht aus wie im Beispiel', async () => {
    const t = await tableOf('shithead');
    let show = await open();
    t.start();
    await show(t.viewFor(t.st, 'g'));
    t.end();
    relaunch();
    show = await open();
    await show(t.viewFor(t.st, 'g'));
    const ex = load('nachricht-result-late.json');
    const shape = (o: object) => Object.keys(o).sort();
    // W123: Momente gibt es nur, wenn der Person etwas gelang, spät gemeldet genauso wie sofort
    const { momente, ...rest } = results()[0];
    expect(shape(rest)).toEqual(shape(ex));
    expect(rest.late).toBe(true);
    expect(momente).toEqual(t.st.prev!.mo!.g);
  });
});
