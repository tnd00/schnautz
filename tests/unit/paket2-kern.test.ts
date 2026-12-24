/* Paket 2 (2.19), Kern: W34 dh an jedem Tisch und Chat melden, W18 Blockierte mit Namen, W36 Ergebnis der Partie */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '../../src/game/actions';
import { resultOf } from '../../src/game/result';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, Player, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { quitPlayer } from '../../src/game/flow';
import { PLAYABLE, playOut, rngF } from './helpers';

vi.mock('../../src/net/host', () => ({
  H: { dirOn: false, conns: new Map(), info: new WeakMap(), peer: { open: true, on: vi.fn(), disconnect: vi.fn() } },
  hostCommit: vi.fn(),
  hostSend: vi.fn(),
}));
vi.mock('../../src/ui/native', async (orig) => ({ ...(await orig<object>()), isApp: vi.fn(() => true) }));
vi.mock('../../src/net/device', () => ({ deviceHash: vi.fn(async () => 'ab'.repeat(8)) }));
vi.mock('../../src/ui/feedback', () => ({ toast: vi.fn() }));

const DH = 'cd'.repeat(8);

let mem: Map<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.resetModules();
  mem = new Map();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  });
  vi.stubGlobal('location', { hostname: 'localhost' });
  fetchMock = vi.fn(async () => new Response('', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

/** Tisch mit Plätzen h, a, b (und mehr) in Phase over */
function over(game: State['game'], set: (st: State) => void, more: string[] = []): State {
  const st = newState('h', 'Host');
  for (const id of ['a', 'b', ...more]) addPlayer(st, id, id.toUpperCase());
  st.game = game;
  st.phase = 'over';
  set(st);
  return st;
}
const seat = (st: State, id: string): Player => st.players.find((p) => p.id === id)!;
// Die Teilstände hier sind nur so voll, wie resultOf sie liest, deshalb ohne viewFor
const res = (st: State, me = 'h') =>
  resultOf({ ...structuredClone(st), me, eve: [1234, 7] } as unknown as View, 'ABCDE');
/** Wertung als Liste `[id, place]`, `left` als drittes Feld */
const rk = (r: ReturnType<typeof res>) => r?.ranking.map((x) => (x.left ? [x.id, x.place, true] : [x.id, x.place]));

describe('W36 resultOf', () => {
  it('liefert erst am Partieende etwas', () => {
    const st = newState('h', 'Host');
    expect(resultOf(viewFor(st, 'h'), 'ABCDE')).toBeNull();
  });

  it('Shithead: Reihenfolge der Fertigen, Shithead zuletzt, eigene Bomben, KI gezählt', () => {
    const st = over('shithead', (st) => {
      const P = { hand: [], up: [], down: [] };
      st.sh = { deck: [], pile: [], burned: [], P: { h: P, a: P, b: P }, finished: ['a', 'h'], shithead: 'b' };
      st.sh.bombs = { h: 2, a: 1 };
      [seat(st, 'a').place, seat(st, 'h').place, seat(st, 'b').place] = [1, 2, 3];
      seat(st, 'b').bot = true;
    });
    expect(res(st)).toEqual({
      game: 'shithead',
      table: 'ABCDE-1234',
      n: 7,
      place: 2,
      of: 3,
      humans: 2,
      bots: 1,
      bombs: 2,
      ranking: [
        { id: 'a', place: 1 },
        { id: 'h', place: 2 },
        { id: 'b', place: 3 },
      ],
    });
    expect(res(st, 'a')).toMatchObject({ place: 1, bombs: 1 });
    expect(res(st, 'b')).toMatchObject({ place: 3, bombs: 0 });
  });

  it('Durak: geteilter erster Platz in Reihenfolge des Fertigwerdens', () => {
    const st = over('durak', (st) => {
      st.dk = { P: { h: [], a: [], b: ['H7'] }, finished: ['h', 'a'], durak: 'b' } as unknown as State['dk'];
      [seat(st, 'h').place, seat(st, 'a').place, seat(st, 'b').place] = [1, 1, 3];
    });
    expect(res(st, 'a')).toMatchObject({ place: 1, of: 3, bombs: 0 });
    expect(rk(res(st, 'a'))).toEqual([
      ['h', 1],
      ['a', 1],
      ['b', 3],
    ]);
    expect(res(st, 'b')?.place).toBe(3);
  });

  it('Schnautz: Sieger vorn, wer später rausflog davor, gleiche Runde teilt den Platz', () => {
    const st = over(
      'schnautz',
      (st) => {
        st.winner = 'a';
        Object.assign(seat(st, 'h'), { out: true, outRound: 5 });
        Object.assign(seat(st, 'b'), { out: true, outRound: 3 });
        Object.assign(seat(st, 'c'), { out: true, outRound: 3 });
      },
      ['c'],
    );
    const r = res(st, 'c');
    expect(rk(r)).toEqual([
      ['a', 1],
      ['h', 2],
      ['b', 3],
      ['c', 3],
    ]);
    expect(r).toMatchObject({ place: 3, of: 4 });
    expect(res(st, 'a')?.place).toBe(1);
  });

  it('Cabo und Pasch: Plätze der Endwertung, nur wer in der Partie saß', () => {
    for (const game of ['cabo', 'pasch'] as const) {
      const st = over(game, (st) => {
        const P = { h: [], a: [] };
        if (game === 'cabo') st.cb = { P } as unknown as State['cb'];
        else st.pa = { P } as unknown as State['pa'];
        [seat(st, 'h').place, seat(st, 'a').place, seat(st, 'b').place] = [2, 1, 1];
      });
      expect(res(st)).toMatchObject({ game, place: 2, of: 2, humans: 2, bots: 0 });
      expect(rk(res(st))).toEqual([
        ['a', 1],
        ['h', 2],
      ]);
      expect(res(st, 'b')?.place).toBe(0);
    }
  });
});

describe('W36 resultOf nach echten Partien über act()', () => {
  /** Partie mit `n` Plätzen bis zum Ende, `mid` läuft einmal nach zehn Zügen */
  function played(game: State['game'], n: number, seed: number, mid?: (st: State) => void): State {
    const rng = rngF(seed * 31 + n);
    const st = newState('p0', 'P0');
    for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
    if (game !== 'schnautz') expect(act(st, 'p0', { type: 'game', game }, rng)).toBeNull();
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    let moves = 0;
    playOut(st, rng, (s) => (moves++ === 10 && mid?.(s), false));
    expect(st.phase).toBe('over');
    return st;
  }

  it('jedes Spiel: gleiche Wertung für alle, nach Platz sortiert, passend zu Platz, Sieger und Abend', () => {
    for (const game of PLAYABLE)
      for (const n of [2, 3, 4])
        for (const seed of [1, 2, 3]) {
          const st = played(game, n, seed);
          const ids = st.players.map((p) => p.id);
          const rs = ids.map((id) => resultOf(viewFor(st, id), 'ABCDE')!);
          const at = `${game} ${n} ${seed}`;
          expect(new Set(rs.map((r) => JSON.stringify(r.ranking))).size, at).toBe(1);
          const ranking = rs[0].ranking;
          expect(ranking.map((x) => x.id).sort(), at).toEqual([...ids].sort());
          expect(
            ranking.map((x) => x.place),
            at,
          ).toEqual(ranking.map((x) => x.place).sort((a, b) => a - b));
          rs.forEach((r, i) => {
            expect(r, at).toMatchObject({ game, of: n, humans: n, bots: 0, n: st.evening!.games });
            expect(r.table, at).toBe(`ABCDE-${st.evening!.since}`);
            expect(r.place, at).toBe(ranking.find((x) => x.id === ids[i])!.place);
          });
          if (game !== 'schnautz') for (const p of st.players) expect(r0(rs, p.id), at).toBe(p.place);
          if (st.winner)
            expect(
              ranking.filter((x) => x.place === 1).map((x) => x.id),
              at,
            ).toEqual([st.winner]);
          expect(ranking.some((x) => x.left)).toBe(false);
          if (game === 'shithead')
            expect(rs.reduce((a, r) => a + r.bombs, 0)).toBe(
              Object.values(st.sh!.bombs ?? {}).reduce((a, b) => a + b, 0),
            );
        }
  });

  it('wer mitten in der Partie geht, steht mit left in der Wertung, die nächste Partie nicht mehr', () => {
    for (const game of PLAYABLE) {
      const st = played(game, 3, 4, (s) => quitPlayer(s, 'p1'));
      const r = resultOf(viewFor(st, 'p0'), 'ABCDE')!;
      expect(
        r.ranking.find((x) => x.id === 'p1'),
        game,
      ).toMatchObject({ left: true });
      expect(
        r.ranking.filter((x) => x.left),
        game,
      ).toHaveLength(1);
      expect(r, game).toMatchObject({ humans: 2, bots: 1, n: 1 });
      const rng = rngF(9);
      st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
      if (st.phase === 'over') expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
      if (st.phase !== 'over') playOut(st, rng);
      const r2 = resultOf(viewFor(st, 'p0'), 'ABCDE')!;
      expect(r2.n, game).toBe(2);
      expect(
        r2.ranking.some((x) => x.left),
        game,
      ).toBe(false);
    }
  });
});

const r0 = (rs: { ranking: { id: string; place: number }[] }[], id: string): number =>
  rs[0].ranking.find((x) => x.id === id)!.place;

describe('W36 Bomben in Shithead', () => {
  it('vier Gleiche gespielt zählen als Bombe der Person, eine 10 nicht', () => {
    const rng = rngF(3);
    const st = newState('h', 'H');
    addPlayer(st, 'p1', 'P');
    act(st, 'h', { type: 'game', game: 'shithead' }, rng);
    st.rules.sh.four = false;
    act(st, 'h', { type: 'start' }, rng);
    st.players.forEach((p) => act(st, p.id, { type: 'shready' }, rng));
    const S = st.sh!;
    S.win = null;
    const tp = (): string => st.players[st.turn].id;
    S.P[tp()].hand = ['H10', 'HK', 'S9'];
    expect(act(st, tp(), { type: 'shplay', from: 'hand', idx: [0] }, rng)).toBeNull();
    expect(S.bombs).toBeUndefined();
    S.pile = ['H7', 'S7', 'C7'];
    const who = tp();
    S.P[who].hand = ['D7', 'HK', 'S9'];
    expect(act(st, who, { type: 'shplay', from: 'hand', idx: [0] }, rng)).toBeNull();
    expect(S.bombs).toEqual({ [who]: 1 });
    expect(viewFor(st, who).sh?.bombs).toEqual({ [who]: 1 });
  });
});

describe('W34 Gerätekennung und Chat melden', () => {
  it('dh steht auch am privaten Tisch in der Ansicht', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'a', 'Anna');
    st.players[1].dh = DH;
    expect(st.rules.open).toBeFalsy();
    expect(viewFor(st, 'h').players[1].dh).toBe(DH);
  });

  it('report mit Text schickt kind chat und kürzt auf 240 Zeichen, ohne Text bleiben die Felder weg', async () => {
    const dir = await import('../../src/net/directory');
    expect(await dir.report('ABCDE', 'Anna', 'verhalten', DH, '  ' + 'x'.repeat(300))).toBe(true);
    expect(await dir.report('ABCDE', 'Anna', 'spam', DH)).toBe(true);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies[0]).toMatchObject({ p_kind: 'chat', p_text: 'x'.repeat(dir.REPORT_TEXT_MAX), p_gemeldet: DH });
    expect(bodies[1]).not.toHaveProperty('p_kind');
    expect(bodies[1]).not.toHaveProperty('p_text');
  });

  it('die Migration nimmt kind und text an und hält die Grenze von 240 Zeichen', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/20261210140000_meldung_chat.sql', import.meta.url),
      'utf8',
    ).replace(/--.*$/gm, '');
    const args = sql
      .match(/create or replace function public\.meldung\(([^)]*)\)/i)?.[1]
      .split(',')
      .map((a) => a.trim().split(/\s+/)[0]);
    expect(args).toEqual(['p_code', 'p_name', 'p_grund', 'p_melder', 'p_gemeldet', 'p_kind', 'p_text']);
    expect(sql).toContain('> 240');
    expect(sql).toMatch(/drop function if exists public\.meldung\(text, text, text, text, text\)/);
  });
});

describe('W18 Blockierte mit Namen', () => {
  it('alte Einträge ohne Namen bleiben, neue merken den Namen, Freigeben räumt ihn weg', async () => {
    mem.set('schnautz:blocked', JSON.stringify(['ef'.repeat(8)]));
    const b = await import('../../src/open/blocked');
    expect(b.blockedList()).toEqual([{ dh: 'ef'.repeat(8), name: '' }]);
    b.blockDh(DH, 'Anna');
    expect(b.blockedList()).toEqual([
      { dh: 'ef'.repeat(8), name: '' },
      { dh: DH, name: 'Anna' },
    ]);
    // Ohne Namen bleibt der gemerkte stehen
    b.blockDh(DH);
    expect(b.blockedList().at(-1)).toEqual({ dh: DH, name: 'Anna' });
    b.unblockDh(DH);
    expect(b.blockedList()).toEqual([{ dh: 'ef'.repeat(8), name: '' }]);
    expect(JSON.parse(mem.get('schnautz:blockednames') ?? '{}')).toEqual({});
  });

  it('stumm an jedem Tisch, der zuletzt gesehene Name wird gemerkt', async () => {
    const b = await import('../../src/open/blocked');
    const { muted } = await import('../../src/ui/blocked');
    b.blockDh(DH, 'Anna');
    const st = newState('h', 'Host');
    addPlayer(st, 'a', 'Annika');
    st.players[1].dh = DH;
    const v: View = viewFor(st, 'h');
    const chat = { k: 'chat', p: 'a', n: 1, text: 'hi' } as unknown as LogEntry;
    expect(v.rules.open).toBeFalsy();
    expect(muted(v, chat)).toBe(true);
    expect(muted(v, { ...chat, k: 'shplay' } as unknown as LogEntry)).toBe(false);
    expect(b.blockedList()).toEqual([{ dh: DH, name: 'Annika' }]);
  });
});
