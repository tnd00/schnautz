/* W37: Der Schlüssel der laufenden Partie (Brücke `match`) ist derselbe, den `result` am Ende meldet */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { asEvening, newEvening } from '../../src/game/evening';
import { lobbyFromView } from '../../src/game/flow';
import { abortResultOf, matchOf, resultOf } from '../../src/game/result';
import { addPlayer, migrate, newState } from '../../src/game/state';
import type { GameKind, LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { PLAYABLE, playOut, rngF, seal } from './helpers';

describe('W37 matchOf', () => {
  it.each(PLAYABLE)('%s: während der Partie gleich wie result am Ende, auch für Gäste', (game) => {
    const rng = rngF(7);
    const st: State = newState('p0', 'P0');
    for (let i = 1; i < 3; i++) addPlayer(st, `p${i}`, `P${i}`);
    st.evening = { ...newEvening(5000), games: 2, starts: 2 };
    if (game !== 'schnautz') expect(act(st, 'p0', { type: 'game', game }, rng)).toBeNull();
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const during = [matchOf(viewFor(st, 'p0'), 'ABCDE'), matchOf(viewFor(st, 'p1'), 'ABCDE')];
    playOut(st, rng, () => false);
    expect(st.phase).toBe('over');
    const r = resultOf(viewFor(st, 'p1'), 'ABCDE')!;
    expect(during).toEqual([
      { table: 'ABCDE-5000', n: 3 },
      { table: 'ABCDE-5000', n: 3 },
    ]);
    expect({ table: r.table, n: r.n }).toEqual(during[0]);
  });
});

/** Vier Plätze, Abend mit zwei beendeten Partien, mit Einsatz an einem offenen Tisch */
function stakeTable(game: GameKind, stake = true): State {
  const st: State = newState('p0', 'P0');
  for (let i = 1; i < 4; i++) addPlayer(st, `p${i}`, `P${i}`);
  st.evening = { ...newEvening(5000), games: 2, starts: 2 };
  if (stake) Object.assign(seal(st).rules, { open: true, stake: 100 });
  st.game = game;
  return st;
}

const abortOf = (st: State) => [...st.log].reverse().find((e) => e.k === 'abort') as Extract<LogEntry, { k: 'abort' }>;

describe('W37 Fall 12: Nummer der Partie (starts)', () => {
  it('Gast nach sanitizeView sieht dasselbe n wie der Gastgeber', () => {
    const rng = rngF(3);
    const st = stakeTable('durak');
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const guest = structuredClone(viewFor(st, 'p1'));
    expect(sanitizeView(guest)).toBe(true);
    expect(guest.eve).toEqual([5000, 2, 3]);
    expect(matchOf(guest, 'ABCDE')).toEqual(matchOf(viewFor(st, 'p0'), 'ABCDE'));
    expect(matchOf(guest, 'ABCDE')).toEqual({ table: 'ABCDE-5000', n: 3 });
  });

  it.each(['restart', 'tolobby'] as const)('Abbruch (%s), dann neue Partie: n plus eins', (how) => {
    const rng = rngF(4);
    const st = stakeTable('shithead', false);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    expect(matchOf(viewFor(st, 'p0'), 'X').n).toBe(3);
    expect(act(st, 'p0', { type: how }, rng)).toBeNull();
    if (how === 'tolobby') expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    expect(matchOf(viewFor(st, 'p2'), 'X').n).toBe(4);
    expect(st.evening).toMatchObject({ games: 2, starts: 4 });
    playOut(st, rng, () => false);
    expect(resultOf(viewFor(st, 'p1'), 'X')!.n).toBe(4);
  });

  it('Speichern und Fortsetzen behalten starts und n', () => {
    const rng = rngF(5);
    const st = stakeTable('cabo');
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const back = JSON.parse(JSON.stringify(st)) as State;
    migrate(back);
    expect(back.evening?.starts).toBe(3);
    expect(matchOf(viewFor(back, 'p3'), 'X')).toEqual(matchOf(viewFor(st, 'p3'), 'X'));
    // Alte Stände ohne starts zählen die beendeten Partien
    expect(asEvening({ since: 1, games: 4, rows: [] })?.starts).toBe(4);
  });

  it('Nachfolger nach Absturz mitten in der Partie: gleiche table, höheres n', () => {
    const rng = rngF(6);
    const st = stakeTable('schnautz', false);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const v = viewFor(st, 'p1');
    expect(v.evening).toBeUndefined();
    const before = matchOf(v, 'ABCDE');
    // Ohne Abend aus der Lobby (G.evening fehlt): Beginn und Starts kommen aus eve
    const lobby = lobbyFromView(v, 'p1');
    expect(lobby.evening).toMatchObject({ since: 5000, starts: 3 });
    // Die anderen melden sich beim neuen Gastgeber zurück
    lobby.players.forEach((p) => (p.online = true));
    expect(act(lobby, 'p1', { type: 'start' }, rng)).toBeNull();
    const after = matchOf(viewFor(lobby, 'p2'), 'ABCDE');
    expect(after.table).toBe(before.table);
    expect(after.n).toBe(before.n + 1);
    // Ohne Einsatz kein abort
    expect(lobby.log.some((e) => e.k === 'abort')).toBe(false);
  });
});

describe('W37 Fall 12: Abbruch-Wertung mit Einsatz', () => {
  /** Partie starten, `set` stellt den Stand her, dann bricht der Gastgeber ab */
  function abortWith(game: GameKind, set: (st: State) => void, how: 'tolobby' | 'restart' = 'tolobby') {
    const rng = rngF(8);
    const st = stakeTable(game);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    set(st);
    expect(act(st, 'p0', { type: how }, rng)).toBeNull();
    return abortOf(st);
  }

  it('Shithead: Fertige vorn, dann weniger Karten, Gleichstand teilt, Gastgeber zuletzt', () => {
    const e = abortWith('shithead', (st) => {
      const P = st.sh!.P;
      st.sh!.finished = ['p2'];
      P.p2 = { hand: [], up: [], down: [] };
      P.p1 = { hand: P.p1.hand.slice(0, 2), up: [], down: P.p1.down.slice(0, 1) };
      P.p3 = { hand: P.p3.hand.slice(0, 1), up: P.p3.up.slice(0, 1), down: P.p3.down.slice(0, 1) };
      P.p0 = { hand: [], up: [], down: [] };
    });
    expect(e).toMatchObject({
      m: 3,
      rk: [
        ['p2', 1],
        ['p1', 2],
        ['p3', 2],
        ['p0', 4, 1],
      ],
    });
  });

  it('Durak: Raus in Reihenfolge, dann weniger Karten', () => {
    const e = abortWith('durak', (st) => {
      const D = st.dk!;
      D.finished = ['p3', 'p1'];
      D.P.p2 = D.P.p2.slice(0, 1);
    });
    expect(e.rk).toEqual([
      ['p3', 1],
      ['p1', 2],
      ['p2', 3],
      ['p0', 4, 1],
    ]);
  });

  it('Schnautz: mehr Leben besser, Ausgeschiedene nach Runde', () => {
    const e = abortWith('schnautz', (st) => {
      const [p0, p1, p2, p3] = st.players;
      Object.assign(p0, { lives: 3 });
      Object.assign(p1, { lives: 2 });
      Object.assign(p2, { out: true, outRound: 1 });
      Object.assign(p3, { out: true, outRound: 2 });
    });
    expect(e.rk).toEqual([
      ['p1', 1],
      ['p3', 2],
      ['p2', 3],
      ['p0', 4, 1],
    ]);
  });

  it('Spicker: weniger Punkte besser, der Gastgeber kennt alle Karten', () => {
    const e = abortWith('cabo', (st) => {
      const row = (...cs: string[]) => cs.map((c, i) => ({ id: 90 + i, c }));
      Object.assign(st.cb!.P, { p1: row('C9', 'C9'), p2: row('CA', 'HK'), p3: row('C5', 'C5', 'C3') });
    });
    expect(e.rk).toEqual([
      ['p2', 1],
      ['p3', 2],
      ['p1', 3],
      ['p0', 4, 1],
    ]);
  });

  it('Pasch: mehr Punkte besser, KIs mit Bit 2', () => {
    const e = abortWith(
      'pasch',
      (st) => {
        Object.assign(st.pa!.P, { p1: { n6: 18 }, p2: { n6: 24 }, p3: { n6: 18 } });
        st.players[3].bot = true;
      },
      'restart',
    );
    expect(e.rk).toEqual([
      ['p2', 1],
      ['p1', 2],
      ['p3', 2, 2],
      ['p0', 4, 1],
    ]);
  });

  it('ohne Einsatz keine Wertung im abort', () => {
    const rng = rngF(9);
    const st = stakeTable('durak', false);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    expect(act(st, 'p0', { type: 'tolobby' }, rng)).toBeNull();
    expect(abortOf(st)).toEqual(expect.not.objectContaining({ rk: expect.anything() }));
    expect(abortOf(st).m).toBeUndefined();
  });

  it('Nachfolger wertet aus seiner Ansicht, Spicker nur mit Sichtbarem, alter Gastgeber zuletzt', () => {
    const rng = rngF(10);
    const st = stakeTable('cabo');
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const row = (...cs: [string, boolean][]) => cs.map(([c, up], i) => ({ id: 80 + i, c, ...(up ? { up } : {}) }));
    // Verdeckt liegt bei p2 viel, sichtbar wenig: zählt nur, was der Nachfolger sieht
    Object.assign(st.cb!.P, {
      p1: row(['C9', true], ['CK', false]),
      p2: row(['C2', true], ['CK', false], ['CD', false]),
      p3: row(['C5', true], ['C5', true]),
    });
    const v = structuredClone(viewFor(st, 'p1'));
    expect(sanitizeView(v)).toBe(true);
    const lobby = lobbyFromView(v, 'p1');
    const e = abortOf(lobby);
    expect(e).toMatchObject({
      p: 'p0',
      game: 'cabo',
      m: 3,
      rk: [
        ['p2', 1],
        ['p1', 2],
        ['p3', 3],
        ['p0', 4, 1],
      ],
    });
    // Der abort steht vor „Zurück in der Lobby“ und vor dem Wechsel des Gastgebers
    const ks = lobby.log.map((x) => x.k);
    expect(ks.indexOf('abort')).toBeLessThan(ks.indexOf('lobby'));
    expect(ks.indexOf('lobby')).toBeLessThan(ks.lastIndexOf('host'));
    // Die Wertung kommt unverändert durch die Prüfung beim Gast
    const gv = structuredClone(viewFor(lobby, 'p2'));
    expect(sanitizeView(gv)).toBe(true);
    expect(abortOf(gv as unknown as State).rk).toEqual(e.rk);
    // Für den Gast: Ergebnis aus dem Eintrag, Tisch der abgebrochenen Partie
    expect(abortResultOf(gv, e, 'ABCDE')).toMatchObject({
      game: 'cabo',
      table: 'ABCDE-5000',
      n: 3,
      place: 1,
      of: 4,
      humans: 4,
      bots: 0,
      abort: true,
      ranking: [
        { id: 'p2', place: 1 },
        { id: 'p1', place: 2 },
        { id: 'p3', place: 3 },
        { id: 'p0', place: 4, left: true },
      ],
    });
  });
});

describe('W37 Fall 12: Konten aller Plätze am Tisch mit Einsatz', () => {
  const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
  function withAcc(stake: boolean): State {
    const st = stakeTable('durak', stake);
    st.players.forEach((p, i) => (p.acc = ACC(i)));
    return st;
  }

  it('mit Einsatz sieht jeder Platz fremde Konten auch mitten in der Partie, ohne Einsatz nicht', () => {
    const rng = rngF(11);
    for (const stake of [true, false]) {
      const st = withAcc(stake);
      expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
      const v = structuredClone(viewFor(st, 'p2'));
      expect(sanitizeView(v)).toBe(true);
      expect(v.players.find((p) => p.id === 'p1')?.acc).toBe(stake ? ACC(1) : undefined);
      expect(v.players.find((p) => p.id === 'p2')?.acc).toBe(ACC(2));
    }
  });

  it('Nachfolger schreibt alle Konten in die Wertung, jedes Gerät meldet sie vollständig', () => {
    const rng = rngF(12);
    const st = withAcc(true);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const v = structuredClone(viewFor(st, 'p1'));
    expect(sanitizeView(v)).toBe(true);
    const lobby = lobbyFromView(v, 'p1');
    const e = abortOf(lobby);
    expect(e.rk!.map((s) => s[3])).toEqual(e.rk!.map(([id]) => ACC(Number(id.slice(1)))));
    // Auch wenn ein Platz danach fehlt, kommt seine Kennung aus der Wertung
    const gv = structuredClone(viewFor(lobby, 'p3'));
    expect(sanitizeView(gv)).toBe(true);
    gv.players = gv.players.filter((p) => p.id !== 'p0');
    const r = abortResultOf(gv, abortOf(gv as unknown as State), 'ABCDE')!;
    expect(r.ranking.every((x) => x.acc === ACC(Number(x.id.slice(1))))).toBe(true);
  });
});

describe('W37 Fall 12: Randfälle vor 2.21.1', () => {
  it('alter Stand ohne starts mitten in der Partie: die laufende Partie behält ihre Nummer', () => {
    const rng = rngF(13);
    const st = stakeTable('durak', false);
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const n = matchOf(viewFor(st, 'p1'), 'X').n;
    const back = JSON.parse(JSON.stringify(st)) as State;
    delete (back.evening as { starts?: number }).starts;
    migrate(back);
    expect(matchOf(viewFor(back, 'p1'), 'X').n).toBe(n);
    // In der Lobby zählt ein alter Stand die beendeten Partien
    const lob = JSON.parse(JSON.stringify(stakeTable('durak', false))) as State;
    delete (lob.evening as { starts?: number }).starts;
    migrate(lob);
    expect(lob.evening?.starts).toBe(2);
  });

  it('Nachfolger mit veraltetem Abend aus der Lobby: Nummer aus eve, Zeilen bleiben', () => {
    const rng = rngF(14);
    const st = stakeTable('durak', false);
    const stale = structuredClone(viewFor(st, 'p1')).evening!;
    stale.rows = [{ id: 'p1~x', name: 'P1', g: { durak: [1, 1, 0] } } as never];
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    const v = viewFor(st, 'p1');
    const lobby = lobbyFromView({ ...v, evening: stale }, 'p1');
    expect(lobby.evening).toMatchObject({ since: 5000, starts: 3 });
    expect(lobby.evening!.rows.length).toBeGreaterThan(0);
  });

  it('Konten fremder Plätze am Tisch mit Einsatz nur während der Partie, nicht in der Lobby', () => {
    const rng = rngF(15);
    const st = stakeTable('durak');
    st.players.forEach((p, i) => (p.acc = `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`));
    expect(viewFor(st, 'p2').players.find((p) => p.id === 'p1')?.acc).toBeUndefined();
    expect(act(st, 'p0', { type: 'start' }, rng)).toBeNull();
    expect(viewFor(st, 'p2').players.find((p) => p.id === 'p1')?.acc).toBeDefined();
    expect(act(st, 'p0', { type: 'tolobby' }, rng)).toBeNull();
    expect(viewFor(st, 'p2').players.find((p) => p.id === 'p1')?.acc).toBeUndefined();
    // Die Wertung im abort trägt sie trotzdem
    expect(abortOf(st).rk!.every((s) => typeof s[3] === 'string')).toBe(true);
  });
});
