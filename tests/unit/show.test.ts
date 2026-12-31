/*
 * Party als Spielshow (src/game/show.ts, Vertrag show-vertrag.md): Rad, Sterne, Übergänge, Finale und was davon in den
 * Ansichten steht. Der letzte Block spielt 200 zufällige Abende mit Kommen, Gehen, Abbruch und Gastgeberwechsel und
 * rechnet die Sterne ein zweites Mal.
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { asEvening, EVENING_ROWS } from '../../src/game/evening';
import { lobbyFromView, quitPlayer } from '../../src/game/flow';
import { GAMES } from '../../src/game/games';
import { reclaimSeat, seatGuest } from '../../src/game/seats';
import { raRules } from '../../src/game/raus';
import { scHalves } from '../../src/game/schocken';
import { canRespin, halt, showFew, wheelOf } from '../../src/game/show';
import { addBot, addPlayer, countGame, maxSeats, newState, pIdx, seatLimit, tableMax } from '../../src/game/state';
import type { Evening, GameKind, Show, State } from '../../src/game/types';
import { VIEW_MAX_BYTES, viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { codeOf, LIVE, paSkipOpen, playOut, rngF } from './helpers';
import { ende } from './show-hilfe';

/** Party mit n Menschen: Gastgeber `h`, Gäste `a`, `b`, … */
function party(n = 3, of = 3): State {
  const st = newState('h', 'Mia');
  st.rules.seats = 8;
  for (let i = 1; i < n; i++) expect(addPlayer(st, 'abcdefg'[i - 1], `Gast ${i}`)).toBeNull();
  expect(act(st, 'h', { type: 'show', of })).toBeNull();
  return st;
}
const show = (st: State): Show => st.evening!.show!;
const stars = (st: State): Record<string, number | undefined> =>
  Object.fromEntries(st.evening!.rows.map((r) => [r.id, r.s]));

const alleBereit = (st: State): void => st.players.forEach((p) => act(st, p.id, { type: 'ready' }));
/** Rad drehen, bis es steht (src/net/show.ts), und das gezogene Spiel beginnen */
function spiele(st: State, rng = rngF(1)): GameKind {
  if (!show(st).next) expect(act(st, st.host, { type: 'start' }, rng)).toBeNull();
  if (show(st).at === 'rad') halt(st);
  expect(show(st).at).toBe('halt');
  expect(act(st, st.host, { type: 'start' }, rng)).toBeNull();
  expect(show(st).at).toBe('spiel');
  return st.game;
}

describe('Spielshow, was im Stand bleibt', () => {
  const voll = (): Evening => ({
    since: 5,
    games: 2,
    starts: 3,
    rows: [
      { id: 'h', name: 'Mia', g: { cabo: [1, 1, 0] }, mo: { spion: 2 }, s: 5, sn: 3, sl: 1, sh: 2 },
      { id: 'a', name: 'Ben', g: {}, s: 0, sn: 0 },
    ],
    show: {
      of: 5,
      at: 'finale',
      done: ['cabo', 'durak'],
      next: 'pasch',
      w: [
        ['pasch', 3],
        ['schnautz', 1],
      ],
      pos: 0.42,
      dreh: 4,
      neu: true,
      ki: true,
      keep: false,
      frei: true,
      off: ['cabo'],
      res: [['h'], ['a']],
      bonus: [{ t: 'cabo.spion', n: 2, ids: ['h'] }],
      win: ['h'],
    },
  });

  it('jedes Feld übersteht Prüfung, Speichern und den nächsten Zug', () => {
    expect(asEvening(JSON.parse(JSON.stringify(voll())))).toEqual(voll());
    const st = party(2);
    st.evening = voll();
    expect(act(st, 'h', { type: 'emote', e: '😂' })).toBeNull();
    expect(st.evening).toEqual(voll());
  });

  it('eine krumme Show kostet nicht den Abend, krumme Felder nicht die Show', () => {
    const mit = (x: object) => asEvening({ ...voll(), show: { ...voll().show, ...x } })!;
    for (const x of [{ of: 4 }, { at: 'pause' }, { done: 'cabo' }]) {
      expect(mit(x).show).toBeUndefined();
      expect(mit(x).rows).toHaveLength(2);
    }
    expect(asEvening({ ...voll(), show: 7 })!.show).toBeUndefined();
    expect(asEvening({ ...voll(), show: null })!.show).toBeUndefined();
    const s = mit({
      done: ['cabo', 'skat', 7],
      next: 'skat',
      w: [['pasch', -1], ['skat', 2], 'x', ['durak', 2]],
      pos: 7,
      dreh: 'viel',
      neu: 1,
      ki: 'ja',
      keep: 'ja',
      frei: 1,
      off: ['skat', 'pasch', 'pasch', 7],
      res: ['h'],
      win: [{}],
      bonus: [null, { t: 'x'.repeat(99), n: 1, ids: ['y'.repeat(99)] }, { t: 'a', n: -1, ids: [] }],
    }).show!;
    expect(s).toEqual({
      of: 5,
      at: 'finale',
      done: ['cabo'],
      dreh: 0,
      w: [['durak', 2]],
      off: ['pasch'],
      res: [[], []],
      win: [],
      bonus: [{ t: 'x'.repeat(24), n: 1, ids: ['y'.repeat(40)] }],
    });
  });
});

describe('Spielshow, Regeln', () => {
  it('beginnt nur beim Gastgeber, in der Lobby, privat, ohne Coins und mit 3, 5 oder 7 Spielen', () => {
    const st = party(2);
    expect(codeOf(act(st, 'a', { type: 'show', of: 5 }))).toBe('any.hostOnly');
    for (const of of [1, 4, -3, 99, '5' as never])
      expect(codeOf(act(st, 'h', { type: 'show', of }))).toBe('any.unknown');
    expect(show(st)).toEqual({ of: 3, at: 'start', done: [], dreh: 0 });
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: true, stake: 100 } }))).toBe('show.private');
    expect(act(st, 'h', { type: 'show', of: 0 })).toBeNull();
    expect(st.evening!.show).toBeUndefined();
    expect(stars(st)).toEqual({ h: undefined, a: undefined });
    st.rules.open = true;
    expect(codeOf(act(st, 'h', { type: 'show', of: 5 }))).toBe('show.private');
  });

  it('ganz allein dreht nichts, erst mit einem zweiten Menschen oder einer KI', () => {
    const st = party(1);
    expect(showFew(st)).toBe(true);
    expect(codeOf(act(st, 'h', { type: 'spin' }))).toBe('show.few');
    expect(codeOf(act(st, 'h', { type: 'start' }))).toBe('show.few');
    expect(addPlayer(st, 'a', 'Ben')).toBeNull();
    expect(act(st, 'h', { type: 'spin' }, rngF(1))).toBeNull();
    expect(show(st).at).toBe('rad');
  });

  it('das Rad nimmt Stimmen als Gewicht, ohne Gespielte, und hält nie auf der Linie', () => {
    const st = party(3);
    act(st, 'a', { type: 'vote', game: 'pasch' });
    act(st, 'b', { type: 'vote', game: 'pasch' });
    show(st).done = ['cabo'];
    const w = Object.fromEntries(wheelOf(st));
    expect(w).toEqual({ ...Object.fromEntries(LIVE.filter((g) => g !== 'cabo').map((g) => [g, 1])), pasch: 3 });
    expect(codeOf(act(st, 'h', { type: 'game', game: 'durak' }))).toBe('show.game');
    let pasch = 0;
    const rng = rngF(9);
    for (let i = 0; i < 700; i++) {
      show(st).at = 'start';
      delete show(st).next;
      expect(act(st, 'h', { type: 'spin' }, rng)).toBeNull();
      const s = show(st);
      expect(s.next).not.toBe('cabo');
      expect(s.pos).toBeGreaterThanOrEqual(0.1);
      expect(s.pos).toBeLessThanOrEqual(0.9);
      expect(st.game).toBe(s.next);
      if (s.next === 'pasch') pasch++;
    }
    // Drei Teile gehören Pasch, vier Standardabweichungen Luft
    const p = 3 / Object.values(w).reduce((a, b) => a + b, 0);
    expect(Math.abs(pasch - 700 * p)).toBeLessThan(4 * Math.sqrt(700 * p * (1 - p)));
  });

  it('Rommé steht nur bis sechs Menschen auf dem Rad, überzählige KIs machen beim Drehen Platz', () => {
    const st = party(5, 7);
    for (let i = 0; i < 3; i++) expect(addBot(st)).toBeNull();
    // Mehr als sieben gespielte gibt es in keiner Show. Übrig sind Rommé und eins dahinter, der Zufall nimmt das erste
    show(st).done = LIVE.filter((g) => g !== 'romme').slice(0, 7);
    expect(act(st, 'h', { type: 'spin' }, () => 0)).toBeNull();
    expect(show(st).next).toBe('romme');
    expect(st.players.map((p) => !!p.bot)).toEqual([false, false, false, false, false, true]);
    halt(st);
    expect(act(st, 'h', { type: 'start' })).toBeNull();
    expect(show(st).at).toBe('spiel');
    expect(wheelOf(party(6)).map(([g]) => g)).toContain('romme');
    expect(wheelOf(party(7)).map(([g]) => g)).not.toContain('romme');
  });

  it('neu drehen geht einmal je Show, nie auf dasselbe Spiel und kostet nach einem Abbruch nichts', () => {
    for (let seed = 1; seed < 40; seed++) {
      const st = party(2);
      const rng = rngF(seed);
      // Nur noch ein ungespieltes Spiel: Neu drehen nimmt dann lieber ein gespieltes als dasselbe
      show(st).done = LIVE.slice(1, 1 + (seed % LIVE.length)) as GameKind[];
      act(st, 'h', { type: 'spin' }, rng);
      const eins = show(st).next;
      expect(act(st, 'h', { type: 'spin' }, rng)).toBeNull();
      expect(show(st).next).not.toBe(eins);
      expect(show(st)).toMatchObject({ neu: true, dreh: 2 });
      expect(codeOf(act(st, 'h', { type: 'spin' }, rng))).toBe('show.spun');
      const zwei = spiele(st, rng);
      act(st, 'h', { type: 'tolobby' });
      expect(show(st)).toMatchObject({ at: 'halt', next: zwei });
      expect(act(st, 'h', { type: 'spin' }, rng)).toBeNull();
      expect(show(st).next).not.toBe(zwei);
      // In einer neuen Show wieder, die Drehungen zählen weiter
      expect(act(st, 'h', { type: 'show', of: 5 })).toBeNull();
      expect(show(st)).toEqual({ of: 5, at: 'start', done: [], dreh: 3 });
    }
  });

  it('kurze Fassungen gelten nur für die gezogene Partie, auch nach Neudrehen, Abbruch und Finale', () => {
    for (const [g, von] of [
      ['cabo', false],
      ['pasch', true],
    ] as const)
      for (let seed = 1; seed < 30; seed++) {
        const st = party(2);
        st.rules.cb.rounds = von;
        st.rules.pa.short = von;
        const lies = () => ({ cabo: st.rules.cb.rounds, pasch: st.rules.pa.short });
        const rng = rngF(seed);
        act(st, 'h', { type: 'spin' }, rng);
        const soll = (n: GameKind | undefined) => ({ cabo: n === 'cabo' || von, pasch: n === 'pasch' || von });
        expect(lies()).toEqual(soll(show(st).next));
        act(st, 'h', { type: 'spin' }, rng);
        expect(lies()).toEqual(soll(show(st).next));
        spiele(st, rng);
        expect(lies(), g).toEqual(soll(st.game));
        if (seed % 3) ende(st, { h: 1, a: 2 });
        act(st, 'h', { type: 'tolobby' });
        if (seed % 3) expect(show(st).at).toBe('wahl');
        else expect(act(st, 'h', { type: 'show', of: 0 })).toBeNull();
        expect(lies()).toEqual({ cabo: von, pasch: von });
      }
  });

  it.each([0, 1, 2])('Schocken geht über eine Hälfte, danach steht wieder %i', (von) => {
    const st = party(2);
    st.rules.sc.halves = von;
    const felder = wheelOf(st).map(([g]) => g);
    act(st, 'h', { type: 'spin' }, () => (felder.indexOf('schocken') + 0.5) / felder.length);
    halt(st);
    expect([show(st).next, st.rules.sc.halves, scHalves(st)]).toEqual(['schocken', 1, 1]);
    // Der gemerkte Wert übersteht den Speicher, ein krummer nicht
    expect(asEvening(JSON.parse(JSON.stringify(st.evening)))!.show!.keep).toBe(von);
    expect(asEvening({ ...st.evening!, show: { ...show(st), keep: 3 } })!.show!.keep).toBeUndefined();
    alleBereit(st);
    act(st, 'h', { type: 'start' }, rngF(1));
    ende(st, { h: 1, a: 2 });
    act(st, 'h', { type: 'tolobby' });
    expect([show(st).at, st.rules.sc.halves]).toEqual(['wahl', von]);
  });

  it.each([
    [2, 3],
    [3, 5],
    [4, 8],
  ])('Rausschmiss geht mit zwei Figuren zu Ende, danach stehen wieder %i, zu %i', (von, n) => {
    for (let seed = 1; seed <= 20; seed++) {
      const st = party(n);
      st.rules.ra.figs = von;
      const felder = wheelOf(st).map(([g]) => g);
      act(st, 'h', { type: 'spin' }, () => (felder.indexOf('raus') + 0.5) / felder.length);
      halt(st);
      expect([show(st).next, st.rules.ra.figs, show(st).keep]).toEqual(['raus', 2, von]);
      expect(asEvening(JSON.parse(JSON.stringify(st.evening)))!.show!.keep).toBe(von);
      expect(asEvening({ ...st.evening!, show: { ...show(st), keep: 1 } })!.show!.keep).toBeUndefined();
      alleBereit(st);
      expect(act(st, 'h', { type: 'start' }, rngF(seed))).toBeNull();
      expect(raRules(st).figs).toBe(2);
      expect(Object.values(st.ra!.P).map((P) => P.length)).toEqual(Array(n).fill(2));
      playOut(st, rngF(seed));
      expect(st.phase).toBe('over');
      // Eine Person hat beide im Ziel, wer weniger weit kam, steht weiter hinten
      const S = st.ra!;
      const heim = (id: string): number => S.P[id].filter((x) => x >= S.W).length;
      const sieger = st.players.filter((p) => p.place === 1);
      expect([sieger.length, heim(sieger[0].id), st.winner]).toEqual([1, 2, sieger[0].id]);
      for (const p of st.players)
        for (const q of st.players) if (heim(p.id) > heim(q.id)) expect(p.place!).toBeLessThan(q.place!);
      act(st, 'h', { type: 'tolobby' });
      expect([show(st).at, st.rules.ra.figs, show(st).keep]).toEqual(['wahl', von, undefined]);
      expect(stars(st)[sieger[0].id]).toBe(3);
      expect(show(st).res![0]).toEqual([sieger[0].id]);
    }
  });

  it('Sterne: 3, 2, 1, zu zweit 2 und 0, ohne KI, gleicher Platz gleich viele', () => {
    const st = party(4);
    addBot(st, rngF(1));
    const ki = st.players.at(-1)!.id;
    spiele(st);
    ende(st, { [ki]: 1, h: 2, a: 3, b: 3, c: 5 });
    expect(stars(st)).toEqual({ h: 3, a: 2, b: 2, c: 0, [ki]: undefined });
    expect(show(st).res).toEqual([['h'], ['c']]);
    expect(st.evening!.rows.find((r) => r.id === 'c')?.sl).toBe(1);
    alleBereit(st);
    spiele(st);
    ende(st, { h: 4, a: 1, b: 2, c: 3, [ki]: 5 });
    expect(stars(st)).toMatchObject({ h: 3, a: 5, b: 4, c: 1 });
    expect(st.evening!.rows.map((r) => r.sn)).toEqual([0, 3, 2, 1, undefined]);
    const zwei = party(2);
    spiele(zwei);
    ende(zwei, { h: 2, a: 1 });
    expect(stars(zwei)).toEqual({ h: 0, a: 2 });
    alleBereit(zwei);
    spiele(zwei);
    // Beide gleichauf: niemand ist Letzter
    ende(zwei, { h: 1, a: 1 });
    expect(stars(zwei)).toEqual({ h: 2, a: 4 });
    expect(show(zwei).res).toEqual([['h', 'a'], []]);
  });

  it('Neue beginnen mit den wenigsten Sternen am Tisch, wer zurückkommt, mit den eigenen', () => {
    const st = party(4);
    spiele(st);
    ende(st, { h: 1, a: 2, b: 3, c: 4 });
    alleBereit(st);
    // c (0 Sterne) und a (2) gehen, die wenigsten hat jetzt b
    quitPlayer(st, 'c');
    quitPlayer(st, 'a');
    expect(addPlayer(st, 'n', 'Neu')).toBeNull();
    expect(stars(st)).toMatchObject({ n: 1, a: 2, c: 0 });
    // Mitten in der Partie gehen: Die KI sammelt nichts, der Platz lässt sich samt Sternen zurückholen
    spiele(st);
    quitPlayer(st, 'b');
    ende(st, { b: 1, h: 2, n: 3 });
    expect(stars(st)).toMatchObject({ h: 5, n: 1, 'b~2': 1, b: undefined });
    reclaimSeat(st, 'b');
    expect(stars(st)).toMatchObject({ b: 1 });
    // Nach dem Partieende gegangen: Die Ersten und Letzten behalten ihre Zeile
    expect(show(st).res).toEqual([['h'], ['n']]);
    quitPlayer(st, 'n');
    expect(show(st).res).toEqual([['h'], ['n~2']]);
  });

  it('wer vor der Show ging und wiederkommt, ist in ihr neu', () => {
    const st = party(3);
    act(st, 'h', { type: 'show', of: 0 });
    // Eine Zeile gibt es erst nach einer Partie
    countGame(st, 'durak', null, []);
    quitPlayer(st, 'b');
    act(st, 'h', { type: 'show', of: 3 });
    spiele(st);
    ende(st, { h: 1, a: 1 });
    alleBereit(st);
    expect(stars(st).b).toBeUndefined();
    expect(addPlayer(st, 'x', 'Gast 2')).toBeNull();
    expect(stars(st)).toEqual({ h: 2, a: 2, x: 2 });
  });
});

describe('Spielshow, Übergänge', () => {
  it('jeder Weg aus dem Partieende führt in die Lobby, Revanche gibt es keine', () => {
    const wege: Record<string, (st: State) => void> = {
      bereit: alleBereit,
      force: (st) => act(st, 'h', { type: 'force' }),
      restart: (st) => act(st, 'h', { type: 'restart' }),
      tolobby: (st) => act(st, 'h', { type: 'tolobby' }),
      rematch: (st) => st.players.forEach((p) => act(st, p.id, { type: 'rematch' })),
      gehen: (st) => {
        act(st, 'h', { type: 'ready' });
        act(st, 'a', { type: 'ready' });
        quitPlayer(st, 'b');
      },
    };
    for (const [name, weg] of Object.entries(wege)) {
      const st = party(3);
      const g = spiele(st);
      ende(st, { h: 1, a: 2, b: 3 });
      expect(st.rematch ?? null, name).toBeNull();
      weg(st);
      expect(st.phase, name).toBe('lobby');
      expect(show(st), name).toMatchObject({ at: 'wahl', done: [g] });
      expect(show(st).next, name).toBeUndefined();
      expect(viewFor(st, 'a').eve?.[3]).toBe(1);
    }
  });

  it('echte Partien laufen vom Rad bis zum Finale durch, ohne Oberfläche nur mit „start“ und „bereit“', () => {
    for (const seed of [3, 4]) {
      const st = party(3, 7);
      st.rules.turnSecs = 0;
      const rng = rngF(seed);
      for (let i = 0; i < 40 && show(st).at !== 'finale'; i++) {
        spiele(st, rng);
        if (st.game === 'pasch') paSkipOpen(st, rng);
        const vorbei = (): boolean => st.phase === 'over';
        for (let r = 0; !vorbei() && r < 200; r++) {
          playOut(st, rng);
          if (!vorbei()) st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
        }
        expect(vorbei()).toBe(true);
        expect(st.rematch ?? null).toBeNull();
        alleBereit(st);
      }
      const s = show(st);
      expect(s.at).toBe('finale');
      expect(s.done).toHaveLength(7);
      expect(new Set(s.done).size).toBe(Math.min(7, LIVE.length));
      expect(s.win!.length).toBeGreaterThan(0);
      // Danach geht die Party ohne Show weiter, das Spiel wählt wieder der Gastgeber
      expect(act(st, 'h', { type: 'game', game: 'durak' })).toBeNull();
      expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
      expect(st.phase).toBe('play');
      expect(st.evening!.show).toBeUndefined();
    }
  });

  it('Abbruch: Die Partie zählt nicht, „Neue Partie“ beginnt dasselbe Spiel, „Jetzt Finale“ geht mittendrin', () => {
    const st = party(2);
    expect(codeOf(act(st, 'h', { type: 'finale' }))).toBe('show.early');
    const g = spiele(st);
    expect(codeOf(act(st, 'h', { type: 'finale' }))).toBe('show.early');
    expect(act(st, 'h', { type: 'restart' }, rngF(2))).toBeNull();
    expect(show(st)).toMatchObject({ at: 'spiel', done: [], next: g });
    ende(st, { h: 1, a: 2 });
    alleBereit(st);
    spiele(st);
    st.mo!.n = { a: { bombe: 9 } };
    expect(codeOf(act(st, 'a', { type: 'finale' }))).toBe('any.hostOnly');
    expect(act(st, 'h', { type: 'finale' })).toBeNull();
    expect(st.phase).toBe('lobby');
    expect(show(st)).toMatchObject({ at: 'finale', done: [g] });
    expect(show(st).bonus!.map((b) => b.t)).toEqual(['pech']);
    // 2 Sterne gegen den einen fürs Pech
    expect(stars(st)).toEqual({ h: 2, a: 1 });
    expect(show(st).win).toEqual(['h']);
    expect(st.evening!.games).toBe(1);
    // Noch eine Runde: alles auf null, der Server behält seine Zählung
    const { since, starts } = st.evening!;
    expect(act(st, 'h', { type: 'show', of: 3 })).toBeNull();
    expect(st.evening).toMatchObject({ since, starts, games: 1 });
    expect(st.evening!.rows.map(({ s, sn, sl, sh, mo }) => [s, sn, sl, sh, mo])).toEqual([
      [0, undefined, undefined, undefined, undefined],
      [0, undefined, undefined, undefined, undefined],
    ]);
  });

  it('mit zu wenigen Menschen wartet die Show, wo sie ist, zu zweit geht es weiter', () => {
    const st = party(2);
    spiele(st);
    ende(st, { h: 1, a: 2 });
    alleBereit(st);
    quitPlayer(st, 'a');
    for (const type of ['start', 'spin'] as const) expect(codeOf(act(st, 'h', { type }))).toBe('show.few');
    expect(show(st).at).toBe('wahl');
    expect(addPlayer(st, 'b', 'Neu')).toBeNull();
    // Ohne gezogenes Spiel dreht „start“, dafür reicht auf der Webseite ein Knopf
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect(show(st).at).toBe('rad');
    halt(st);
    // Auch vor dem gezogenen Spiel wartet sie
    quitPlayer(st, 'b');
    expect(codeOf(act(st, 'h', { type: 'start' }))).toBe('show.few');
    expect(addPlayer(st, 'c', 'Neuer')).toBeNull();
    const g = show(st).next;
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect([show(st).at, st.game]).toEqual(['spiel', g]);
  });

  it('nach dem Rad beginnt nichts von allein: Regeln ändern, bereit melden, der Gastgeber startet', () => {
    const st = party(3);
    act(st, 'a', { type: 'ready' });
    act(st, 'h', { type: 'spin' }, rngF(1));
    // Bereit war man vor dem Drehen, auch wenn das Rad dasselbe Spiel zieht, das zuletzt dran war
    expect(st.players.some((p) => p.ready)).toBe(false);
    // Ein zweiter Tipp auf „Spiel starten“ überspringt das Rad nicht
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect([st.phase, show(st).at]).toEqual(['lobby', 'rad']);
    halt(st);
    const { next } = show(st);
    expect(show(st)).toMatchObject({ at: 'halt', next: st.game });
    expect(show(st).w).toBeUndefined();
    alleBereit(st);
    expect([st.phase, show(st).at, show(st).next]).toEqual(['lobby', 'halt', next]);
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 45 } })).toBeNull();
    expect(codeOf(act(st, 'a', { type: 'start' }))).toBe('any.hostOnly');
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect([st.game, st.rules.turnSecs]).toEqual([next, 45]);
  });

  it('dasselbe Spiel noch einmal gezogen: Auch dann gilt „Bereit“ von vorher nicht mehr', () => {
    const st = party(2);
    st.game = LIVE[2];
    Object.assign(show(st), { done: [LIVE[0]], off: LIVE.filter((g) => g !== LIVE[2] && g !== LIVE[0]) });
    alleBereit(st);
    expect(act(st, 'h', { type: 'spin' }, rngF(1))).toBeNull();
    expect(show(st).next).toBe(LIVE[2]);
    expect(st.players.some((p) => p.ready)).toBe(false);
  });

  it('die kurze Fassung lässt sich vor dem Start ausschalten, nur für diese Partie', () => {
    for (const von of [false, true]) {
      const st = party(2);
      st.rules.cb.rounds = von;
      const felder = wheelOf(st).map(([g]) => g);
      act(st, 'h', { type: 'spin' }, () => (felder.indexOf('cabo') + 0.5) / felder.length);
      halt(st);
      expect([show(st).next, st.rules.cb.rounds]).toEqual(['cabo', true]);
      expect(act(st, 'h', { type: 'rules', rules: { cb: { ...st.rules.cb, rounds: false } } })).toBeNull();
      act(st, 'h', { type: 'start' }, rngF(1));
      expect(st.rules.cb.rounds).toBe(false);
      // Abgebrochen gilt das für den zweiten Anlauf weiter
      act(st, 'h', { type: 'tolobby' });
      expect(st.rules.cb.rounds).toBe(false);
      act(st, 'h', { type: 'spin' }, rngF(1));
      expect(show(st).next).not.toBe('cabo');
      expect(st.rules.cb.rounds).toBe(von);
    }
  });

  it('neu drehen geht einmal, auch noch in der Lobby danach, und sagt vorher, ob es geht', () => {
    const st = party(2);
    expect(canRespin(show(st))).toBe(false);
    act(st, 'h', { type: 'spin' }, rngF(1));
    halt(st);
    expect(canRespin(show(st))).toBe(true);
    const eins = show(st).next;
    expect(act(st, 'h', { type: 'spin' }, rngF(2))).toBeNull();
    expect(show(st)).toMatchObject({ at: 'rad', neu: true });
    expect(show(st).next).not.toBe(eins);
    for (const weiter of [() => undefined, () => halt(st)]) {
      weiter();
      expect(canRespin(show(st))).toBe(false);
      expect(codeOf(act(st, 'h', { type: 'spin' }))).toBe('show.spun');
    }
    // Nach einem Abbruch ist es wieder frei, aber nur bis zum nächsten Rad
    act(st, 'h', { type: 'start' }, rngF(1));
    act(st, 'h', { type: 'tolobby' });
    expect(canRespin(show(st))).toBe(true);
    expect(act(st, 'h', { type: 'spin' }, rngF(3))).toBeNull();
    expect(canRespin(show(st))).toBe(false);
    // Das erste Rad nach einem Spiel ist kein neues Drehen
    spiele(st);
    ende(st, { h: 1, a: 2 });
    alleBereit(st);
    expect(canRespin(show(st))).toBe(false);
    expect(act(st, 'h', { type: 'spin' }, rngF(4))).toBeNull();
  });

  it('wessen Handy beim Start gerade gesperrt ist, der behält den Platz', () => {
    const st = party(3);
    act(st, 'h', { type: 'spin' }, rngF(1));
    halt(st);
    st.players[pIdx(st, 'b')].online = false;
    expect(act(st, 'h', { type: 'start' }, rngF(1))).toBeNull();
    expect(pIdx(st, 'b')).toBeGreaterThanOrEqual(0);
  });

  it('nimmt der Gastgeber ein Spiel heraus, sind die Stimmen dafür frei, die anderen bleiben', () => {
    const st = party(3);
    const stimmt = (): void => {
      act(st, 'h', { type: 'vote', game: 'pasch' });
      act(st, 'a', { type: 'vote', game: 'pasch' });
      act(st, 'b', { type: 'vote', game: 'cabo' });
    };
    stimmt();
    expect(act(st, 'h', { type: 'showset', of: 5 })).toBeNull();
    expect(Object.keys(st.votes ?? {})).toHaveLength(3);
    expect(act(st, 'h', { type: 'showset', off: ['pasch'] })).toBeNull();
    expect(st.votes).toEqual({ b: 'cabo' });
    stimmt();
    expect(act(st, 'h', { type: 'show', of: 3, off: ['pasch', 'cabo'] })).toBeNull();
    expect(st.votes).toBeUndefined();
  });

  it('vom Rad genommene Spiele zieht es nie, zwei müssen bleiben, die Auswahl gilt auch für die nächste Show', () => {
    const st = party(3);
    const nur = (...an: GameKind[]): GameKind[] => LIVE.filter((g) => !an.includes(g));
    expect(codeOf(act(st, 'a', { type: 'showset', off: [] }))).toBe('any.hostOnly');
    for (const off of [nur(), nur('durak')])
      for (const a of [{ type: 'showset', off } as const, { type: 'show', of: 5, off } as const])
        expect(codeOf(act(st, 'h', a))).toBe('show.least');
    expect(show(st)).toEqual({ of: 3, at: 'start', done: [], dreh: 0 });
    expect(act(st, 'h', { type: 'showset', off: [...nur('durak', 'cabo'), 'skat' as never] })).toBeNull();
    expect(show(st).off).toEqual(GAMES.filter((g) => nur('durak', 'cabo').includes(g)));
    // Eine Stimme für ein herausgenommenes Spiel macht kein Feld auf
    act(st, 'a', { type: 'vote', game: 'pasch' });
    act(st, 'b', { type: 'vote', game: 'cabo' });
    expect(Object.fromEntries(wheelOf(st))).toEqual({ durak: 1, cabo: 2 });
    const da = new Set<GameKind>();
    const rng = rngF(5);
    for (let i = 0; i < 3; i++) {
      da.add(spiele(st, rng));
      ende(st, { h: 1, a: 2, b: 3 });
      alleBereit(st);
    }
    expect([...da].sort()).toEqual(['cabo', 'durak']);
    expect(show(st).at).toBe('finale');
    expect(codeOf(act(st, 'h', { type: 'showset', of: 5 }))).toBe('any.unknown');
    expect(act(st, 'h', { type: 'show', of: 3 })).toBeNull();
    expect(wheelOf(st).map(([g]) => g)).toEqual(GAMES.filter((g) => g === 'durak' || g === 'cabo'));
    expect(act(st, 'h', { type: 'show', of: 3, off: [] })).toBeNull();
    expect(show(st).off).toBeUndefined();
    expect(wheelOf(st)).toHaveLength(LIVE.length);
  });

  it('passt durch neue Leute kein übriges Spiel mehr, dreht das Rad ohne die Auswahl', () => {
    const st = party(6);
    const klein = LIVE.filter((g) => maxSeats(g) < 7);
    expect(klein).toContain('romme');
    expect(act(st, 'h', { type: 'showset', off: LIVE.filter((g) => g !== 'romme' && g !== 'durak') })).toBeNull();
    show(st).off = LIVE.filter((g) => !klein.includes(g));
    expect(wheelOf(st).map(([g]) => g)).toEqual(klein);
    expect(addPlayer(st, 'x', 'Siebte')).toBeNull();
    expect(wheelOf(st).map(([g]) => g)).toEqual(LIVE.filter((g) => !klein.includes(g)));
    // Zwei übrige, von denen nur eins mit so vielen geht, sind zu wenig
    const off = LIVE.filter((g) => g !== 'romme' && g !== 'durak');
    expect(codeOf(act(st, 'h', { type: 'showset', off }))).toBe('show.least');
  });

  it('nimmt der Gastgeber das gezogene Spiel vom Rad, bleibt es gezogen, aber neu drehen ist frei', () => {
    for (const wo of ['rad', 'halt'] as const) {
      const st = party(2);
      act(st, 'h', { type: 'spin' }, rngF(1));
      act(st, 'h', { type: 'spin' }, rngF(2));
      if (wo === 'halt') halt(st);
      const { next } = show(st);
      expect(canRespin(show(st)), wo).toBe(false);
      // Ein anderes Spiel vom Rad zu nehmen, ändert daran nichts
      const andere = LIVE.find((g) => g !== next)!;
      act(st, 'h', { type: 'showset', off: [andere] });
      expect(canRespin(show(st)), wo).toBe(false);
      act(st, 'h', { type: 'showset', off: [next!] });
      expect(show(st), wo).toMatchObject({ at: wo, next, frei: true });
      expect(act(st, 'h', { type: 'spin' }, rngF(3))).toBeNull();
      expect(show(st).next).not.toBe(next);
      expect(canRespin(show(st)), wo).toBe(false);
    }
  });

  it('vor dem Drehen zählen die Plätze der Spiele auf dem Rad, nicht das Spiel davor', () => {
    const st = party(6);
    for (const p of st.players.slice(1)) expect(p.bot).toBeFalsy();
    const plaetze = (): number[] => [
      seatLimit(st),
      tableMax(st),
      seatLimit(viewFor(st, 'a')),
      tableMax(viewFor(st, 'a')),
    ];
    st.game = 'romme';
    expect(plaetze()).toEqual([8, 8, 8, 8]);
    // Gezogen gilt es
    Object.assign(show(st), { next: 'romme', at: 'rad' });
    expect(plaetze()).toEqual([6, 6, 6, 6]);
    expect(codeOf(addPlayer(st, 'x', 'Siebte'))).toBe('seat.full');
    halt(st);
    expect(plaetze()).toEqual([6, 6, 6, 6]);
    act(st, 'h', { type: 'start' }, rngF(1));
    ende(st, Object.fromEntries(st.players.map((p, i) => [p.id, i + 1])));
    alleBereit(st);
    expect([show(st).at, st.game]).toEqual(['wahl', 'romme']);
    expect(plaetze()).toEqual([8, 8, 8, 8]);
    // Bleiben nur Rommé und eins dahinter, gehen höchstens sechs, sonst wären es mit sieben keine zwei mehr
    const off = LIVE.filter((g) => g !== 'romme' && g !== 'durak');
    expect(act(st, 'h', { type: 'showset', off })).toBeNull();
    expect(plaetze()).toEqual([6, 6, 6, 6]);
    expect(act(st, 'h', { type: 'showset', off: [] })).toBeNull();
    expect(addPlayer(st, 'x', 'Siebte')).toBeNull();
    expect(wheelOf(st).map(([g]) => g)).not.toContain('romme');
    // Nach dem Finale und ohne Show zählt wieder das Spiel
    st.players.pop();
    act(st, 'h', { type: 'finale' }, rngF(1));
    expect(plaetze()).toEqual([6, 6, 6, 6]);
    act(st, 'h', { type: 'show', of: 0 });
    expect(plaetze()).toEqual([6, 6, 6, 6]);
  });

  it('die Länge ändert sich mitten in der Show, Sterne und gespielte Spiele bleiben', () => {
    const st = party(2, 5);
    const g = [0, 1, 2].map((i) => {
      const x = spiele(st, rngF(i + 1));
      if (!i) expect(codeOf(act(st, 'h', { type: 'showset', of: 7 }))).toBe('any.lobbyOnly');
      ende(st, { h: 1, a: 2 });
      alleBereit(st);
      return x;
    });
    expect(codeOf(act(st, 'h', { type: 'showset', of: 3 }))).toBe('show.length');
    for (const of of [0, 4, '7' as never]) expect(codeOf(act(st, 'h', { type: 'showset', of }))).toBe('any.unknown');
    expect(act(st, 'h', { type: 'showset', of: 7 })).toBeNull();
    expect(show(st)).toMatchObject({ of: 7, at: 'wahl', done: g });
    expect(stars(st)).toEqual({ h: 6, a: 0 });
    expect(codeOf(act(newState('h', 'Mia'), 'h', { type: 'showset', of: 7 }))).toBe('any.unknown');
  });

  it('die Art der Party wechselt in jeder Lobby, die Siege des Abends bleiben', () => {
    const st = party(2);
    for (const bis of ['rad', 'halt', 'wahl'] as const) {
      if (bis === 'wahl') {
        spiele(st);
        ende(st, { h: 1, a: 2 });
        alleBereit(st);
      } else act(st, 'h', { type: 'spin' }, rngF(1));
      if (bis === 'halt') halt(st);
      expect(show(st).at).toBe(bis);
      const { games } = st.evening!;
      // Nur ein Spiel
      expect(act(st, 'h', { type: 'show', of: 0 })).toBeNull();
      expect(act(st, 'h', { type: 'game', game: 'durak' })).toBeNull();
      expect(act(st, 'h', { type: 'rules', rules: { fixed: true } })).toBeNull();
      expect([st.rules.fixed, st.game, st.evening!.games]).toEqual([true, 'durak', games]);
      expect([st.rules.cb.rounds, st.rules.pa.short]).toEqual([false, false]);
      // und zurück
      expect(act(st, 'h', { type: 'rules', rules: { fixed: false } })).toBeNull();
      expect(act(st, 'h', { type: 'show', of: 3 })).toBeNull();
      expect(show(st)).toMatchObject({ at: 'start', done: [] });
    }
    expect(st.evening!.games).toBe(1);
  });
});

describe('Spielshow, allein gegen die KI', () => {
  /** Gastgeber `h` und n KIs */
  function allein(n = 3, of = 3): State {
    const st = party(1, of);
    for (let i = 0; i < n; i++) expect(addBot(st, rngF(i + 1))).toBeNull();
    return st;
  }
  const kis = (st: State): string[] => st.players.filter((p) => p.bot).map((p) => p.id);

  it('die KI sammelt Sterne wie ein Mensch, bekommt Bonussterne und kann den Abend gewinnen', () => {
    const st = allein(3);
    const [x, y, z] = kis(st);
    for (let i = 0; i < 3; i++) {
      spiele(st, rngF(i + 1));
      expect(show(st).ki).toBe(true);
      ende(st, { [x]: 1, h: 2, [y]: 3, [z]: 4 }, { [x]: { bombe: 2 }, h: { bombe: 1 } });
      if (i < 2) expect(stars(st)).toEqual({ [x]: 3 * (i + 1), h: 2 * (i + 1), [y]: i + 1, [z]: 0 });
      expect(show(st).res).toEqual([[x], [z]]);
      alleBereit(st);
    }
    const s = show(st);
    expect(s.at).toBe('finale');
    expect(s.win).toEqual([x]);
    // Pechvogel ist die KI, die dreimal Letzte war, die Bombe geht an die mit den meisten
    expect(s.bonus!.map((b) => [b.t.split('.').at(-1), b.n, b.ids])).toEqual(
      expect.arrayContaining([
        ['pech', 3, [z]],
        ['bombe', 6, [x]],
      ]),
    );
    expect(stars(st)[x]).toBe(9 + s.bonus!.filter((b) => b.ids.includes(x)).length);
  });

  it('mit „Freie Plätze mit KI füllen“ geht es auch ohne KI am Tisch los, der Start bringt sie mit', () => {
    const st = party(1);
    Object.assign(st.rules, { fill: true, seats: 4 });
    expect(showFew(st)).toBe(false);
    spiele(st);
    expect(kis(st)).toHaveLength(3);
    for (const id of kis(st)) expect(stars(st)[id]).toBe(0);
  });

  it('am üblichen Tisch (nur „Freie Plätze mit KI füllen“) bleiben dieselben KIs die ganze Show und können gewinnen', () => {
    const st = party(1);
    Object.assign(st.rules, { fill: true, seats: 4 });
    spiele(st);
    const da = kis(st);
    const [x, y, z] = da;
    for (let i = 0; i < 3; i++) {
      if (i) spiele(st, rngF(i + 1));
      ende(st, { [x]: 1, h: 2, [y]: 3, [z]: 4 });
      alleBereit(st);
      expect(st.phase).toBe('lobby');
      expect(kis(st)).toEqual(da);
      if (i < 2) expect(stars(st)).toEqual({ [x]: 3 * (i + 1), h: 2 * (i + 1), [y]: i + 1, [z]: 0 });
      // Ein gespeicherter Tisch bringt nach dem Neuladen alles wieder mit
      expect(asEvening(JSON.parse(JSON.stringify(st.evening)))).toEqual(st.evening);
    }
    expect(show(st)).toMatchObject({ at: 'finale', win: [x] });
    // Wer das Finale erst jetzt zu sehen bekommt, nimmt die Ansicht an, auch mit der KI als Siegerin
    const id = seatGuest(st, 'b', 'Ben');
    expect('id' in id).toBe(true);
    const v = JSON.parse(JSON.stringify(viewFor(st, 'id' in id ? id.id : '')));
    expect(sanitizeView(v)).toBeTruthy();
    expect(asEvening(v.evening)!.show).toMatchObject({ ki: true, win: [expect.stringContaining(x)] });
  });

  it('das Rad passt für alle am Tisch, auch für die KI', () => {
    expect(wheelOf(allein(5)).map(([g]) => g)).toContain('romme');
    expect(wheelOf(allein(6)).map(([g]) => g)).not.toContain('romme');
    const st = party(1);
    Object.assign(st.rules, { fill: true, seats: 8 });
    expect(wheelOf(st).map(([g]) => g)).not.toContain('romme');
  });

  it('kommt ein zweiter Mensch dazu, sind die Sterne der KI weg, geht er wieder, beginnt sie bei null', () => {
    const st = allein(3, 7);
    const [x, y, z] = kis(st);
    spiele(st);
    ende(st, { [x]: 1, h: 2, [y]: 3, [z]: 4 }, { [x]: { bombe: 2 } });
    alleBereit(st);
    // Auch der Platz auf der Treppe gehört ihr dann nicht mehr
    expect('id' in seatGuest(st, 'b', 'Ben')).toBe(true);
    const ben = st.players.find((p) => p.name === 'Ben')!.id;
    expect(show(st).ki).toBeUndefined();
    expect(show(st).res).toEqual([[], []]);
    for (const r of st.evening!.rows)
      if (r.bot) expect([r.s, r.sn, r.sl, r.mo]).toEqual([undefined, undefined, undefined, undefined]);
    expect(stars(st)[ben]).toBe(2);
    // Er geht mitten im Spiel: Das zählt die KI noch nicht mit, erst das nächste
    spiele(st);
    quitPlayer(st, ben);
    ende(st, { [y]: 1, h: 2 });
    expect(show(st).ki).toBeUndefined();
    expect(kis(st).map((id) => stars(st)[id])).toEqual(kis(st).map(() => undefined));
    alleBereit(st);
    spiele(st);
    expect(show(st).ki).toBe(true);
    const drei = kis(st).slice(0, 2);
    for (const id of kis(st)) expect(stars(st)[id]).toBe(0);
    ende(st, { [drei[0]]: 1, [drei[1]]: 2, h: 3 });
    expect(stars(st)).toMatchObject({ [drei[0]]: 3, [drei[1]]: 2 });
  });

  it('kommt der zweite Mensch mitten im Spiel, zählt schon dieses ohne die KI', () => {
    const st = allein(3);
    const [x] = kis(st);
    spiele(st);
    expect('id' in seatGuest(st, 'b', 'Ben')).toBe(true);
    expect(show(st).ki).toBeUndefined();
    ende(st, { [x]: 1, h: 2 });
    expect(stars(st)[x]).toBeUndefined();
    expect(show(st).res![0]).toEqual(['h']);
  });

  it('wer mitten im Spiel den Platz einer KI übernimmt, bekommt keinen ihrer Momente', () => {
    const st = allein(1);
    const [x] = kis(st);
    spiele(st);
    st.mo!.k!.n[x] = { feuer: 2 };
    expect(st.mo!.n[x]).toBeUndefined();
    st.rules.seats = 2;
    expect(seatGuest(st, 'b', 'Ben')).toMatchObject({ id: x });
    expect(st.mo!.k).toBeUndefined();
    ende(st, { [x]: 1, h: 2 });
    expect(st.prev!.mo?.[x]).toBeUndefined();
    expect(st.evening!.rows.find((r) => r.id === x)?.mo).toBeUndefined();
  });

  it('kommt jemand erst im Finale dazu, bleibt die KI Siegerin des Abends', () => {
    const st = allein(1);
    const [x] = kis(st);
    spiele(st);
    ende(st, { [x]: 1, h: 2 }, { [x]: { bombe: 1 } });
    // In der Wertung für die Herausforderungen steht nichts von ihr
    expect(st.prev!.mo).toBeUndefined();
    alleBereit(st);
    expect(act(st, 'h', { type: 'finale' }, rngF(1))).toBeNull();
    expect(show(st).win).toEqual([x]);
    const vorher = stars(st)[x];
    st.rules.seats = 2;
    expect(seatGuest(st, 'b', 'Ben')).toMatchObject({ id: x });
    expect(show(st).win).toEqual([`${x}~2`]);
    expect(stars(st)[`${x}~2`]).toBe(vorher);
    // Die nächste Show beginnt zu zweit und ohne sie
    expect(act(st, 'h', { type: 'show', of: 3 })).toBeNull();
    expect(show(st).ki).toBeUndefined();
    expect(stars(st)).toEqual({ h: 0, [x]: 0, [`${x}~2`]: undefined });
  });

  it('echte Partien: Die KI sammelt dabei Momente, zu zweit nie', () => {
    const momente = (menschen: number, seed: number): number => {
      const st = party(menschen, 7);
      for (let i = menschen; i < 4; i++) addBot(st, rngF(i));
      st.rules.turnSecs = 0;
      const rng = rngF(seed);
      let n = 0;
      for (let i = 0; i < 40 && show(st).at !== 'finale'; i++) {
        spiele(st, rng);
        if (st.game === 'pasch') paSkipOpen(st, rng);
        const vorbei = (): boolean => st.phase === 'over';
        for (let r = 0; !vorbei() && r < 200; r++) {
          playOut(st, rng);
          if (!vorbei()) st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
        }
        for (const id of Object.keys(st.prev!.mo ?? {})) expect(kis(st)).not.toContain(id);
        n = Math.max(
          n,
          ...st.evening!.rows.map((r) => (r.bot ? Object.values(r.mo ?? {}).reduce((a, b) => a + b, 0) : 0)),
        );
        alleBereit(st);
      }
      expect(show(st).at).toBe('finale');
      return n;
    };
    expect(momente(1, 5)).toBeGreaterThan(0);
    expect(momente(2, 5)).toBe(0);
  });

  it('100 zufällige Abende mit Kommen und Gehen: Die Sterne der KI stimmen mit einer zweiten Rechnung überein', () => {
    const zahl = { allein: 0, zuZweit: 0, gekommen: 0, gegangen: 0, mittendrin: 0, neuBeiNull: 0 };
    for (let g = 0; g < 100; g++) {
      const rng = rngF(400 + g);
      const wuerfel = (n: number): number => Math.floor(rng() * n);
      const st = allein(2 + wuerfel(4), 7);
      let nr = 0;
      /** Zweite Rechnung: Sterne je KI-Platz, null heißt, sie zählt gerade nicht */
      let soll: Map<string, number> | null = null;
      const leute = (): string[] => st.players.filter((p) => !p.bot).map((p) => p.id);
      const kommt = (): void => {
        if (leute().length < 3 && 'id' in seatGuest(st, `g${nr}`, `Gast ${nr++}`)) {
          soll = null;
          zahl.gekommen++;
        }
      };
      const geht = (): void => {
        const l = leute().filter((id) => id !== 'h');
        if (!l.length) return;
        quitPlayer(st, l[wuerfel(l.length)]);
        zahl.gegangen++;
      };
      const stimmt = (wo: string): void => {
        for (const id of kis(st)) expect(stars(st)[id], `Abend ${g}, ${wo}`).toBe(soll?.get(id));
        expect(!!show(st).ki, `Abend ${g}, ${wo}`).toBe(!!soll);
        expect(asEvening(JSON.parse(JSON.stringify(st.evening)))).toEqual(st.evening);
      };
      for (let i = 0; i < 7; i++) {
        if (rng() < 0.3) kommt();
        if (rng() < 0.4) geht();
        while (kis(st).length < 2) addBot(st, rng);
        spiele(st, rng);
        if (leute().length === 1) {
          if (!soll && i) zahl.neuBeiNull++;
          soll ??= new Map();
          for (const id of kis(st)) if (!soll.has(id)) soll.set(id, 0);
          zahl.allein++;
        } else zahl.zuZweit++;
        stimmt('beim Start');
        const vor = leute().length;
        if (rng() < 0.2) kommt();
        if (rng() < 0.2) geht();
        if (leute().length !== vor) zahl.mittendrin++;
        const platz = Object.fromEntries(st.players.map((p) => [p.id, 1 + wuerfel(st.players.length)]));
        const dabei = st.players.filter((p) => (soll ? true : !p.bot) && !p.late).map((p) => p.id);
        ende(st, platz);
        if (soll)
          for (const id of dabei) {
            const davor = dabei.filter((x) => platz[x] < platz[id]).length;
            if (soll.has(id)) soll.set(id, soll.get(id)! + ([3, 2, 1][davor] ?? 0));
          }
        stimmt('nach dem Spiel');
        act(st, 'h', { type: 'force' }, rng);
      }
      expect(show(st).at).toBe('finale');
      const sitzt = st.players.filter((p) => soll || !p.bot);
      for (const id of [...show(st).win!, ...show(st).bonus!.flatMap((b) => b.ids)])
        expect(sitzt.some((p) => p.id === id)).toBe(true);
      const top = Math.max(...sitzt.map((p) => stars(st)[p.id]!));
      expect([...show(st).win!].sort()).toEqual(
        sitzt
          .filter((p) => stars(st)[p.id] === top)
          .map((p) => p.id)
          .sort(),
      );
    }
    for (const [was, n] of Object.entries(zahl)) expect(n, was).toBeGreaterThan(20);
  });
});

describe('Spielshow, Absturz des Gastgebers', () => {
  /** Was der Nachfolger `a` daraus baut: seine letzte Ansicht, den Abend kennt er aus der letzten Lobby */
  const nach = (st: State, abend: Evening | undefined): State => {
    const v = structuredClone(viewFor(st, 'a'));
    return lobbyFromView({ ...v, evening: v.evening ?? abend }, 'a', 1000, 21_000);
  };

  it('mitten in der Partie wartet dasselbe Spiel, die Regeln des Gastgebers kommen danach zurück', () => {
    for (let seed = 1; seed < 25; seed++) {
      const st = party(3);
      const rng = rngF(seed);
      act(st, 'h', { type: 'spin' }, rng);
      const abend = structuredClone(viewFor(st, 'a').evening);
      const g = spiele(st, rng);
      const b = nach(st, abend);
      expect(show(b)).toMatchObject({ at: 'halt', next: g, done: [] });
      expect(b.host).toBe('a');
      b.players.forEach((p) => (p.online = true));
      expect(act(b, 'a', { type: 'start' }, rng)).toBeNull();
      expect(b.game).toBe(g);
      ende(b, { h: 1, a: 2, b: 3 });
      alleBereit(b);
      expect(b.rules.cb.rounds).toBe(false);
      expect(b.rules.pa.short).toBe(false);
      expect(stars(b)).toEqual({ h: 3, a: 2, b: 1 });
    }
  });

  it('nach dem Partieende zählt er die Sterne nach, beim letzten Spiel gibt es gleich das Finale', () => {
    const st = party(3);
    act(st, 'h', { type: 'spin' }, rngF(1));
    const abend = structuredClone(viewFor(st, 'a').evening);
    const g = spiele(st);
    ende(st, { h: 1, a: 2, b: 3 });
    const b = nach(st, abend);
    expect(show(b)).toMatchObject({ at: 'halt', done: [g] });
    expect(show(b).next).toBeUndefined();
    expect(stars(b)).toEqual({ h: 3, a: 2, b: 1 });
    // Wer nicht mitspielte, kennt die Wertung nicht: Dasselbe Spiel noch einmal
    delete st.prev;
    expect(show(nach(st, abend))).toMatchObject({ at: 'halt', done: [], next: g });
    abend!.show!.done = ['durak', 'cabo'];
    const c = nach(
      Object.assign(st, {
        prev: {
          g,
          s: 0,
          m: 1,
          rk: [
            ['h', 2],
            ['a', 1],
            ['b', 3],
          ],
        },
      }),
      abend,
    );
    expect(show(c)).toMatchObject({ at: 'finale', win: ['a'] });
  });

  it('sitzt der Nachfolger danach allein mit der KI, zählt sie erst ab dem nächsten Spiel', () => {
    const st = party(2);
    addBot(st, rngF(1));
    const ki = st.players.at(-1)!.id;
    act(st, 'h', { type: 'spin' }, rngF(1));
    const abend = structuredClone(viewFor(st, 'a').evening);
    spiele(st);
    ende(st, { [ki]: 1, h: 2, a: 3 });
    // Der Platz des alten Gastgebers ist schon weg, und wer auf `a` sitzt, kam erst während der Partie
    const v = structuredClone(viewFor(st, 'a'));
    v.players = v.players.filter((p) => p.id !== 'h');
    v.players.find((p) => p.id === 'a')!.name = 'Neu';
    const b = lobbyFromView({ ...v, evening: v.evening ?? abend }, 'a', 1000, 21_000);
    expect(show(b).ki).toBeUndefined();
    expect(stars(b)).toEqual({ h: 2, a: 0, 'a~2': 0, [ki]: undefined });
    expect(show(b).res).toEqual([['h'], ['a']]);
    b.players.forEach((p) => (p.online = true));
    spiele(b);
    expect(stars(b)[ki]).toBe(0);
  });

  it('aus start und finale bleibt der Zustand, aus wahl und rad wird halt', () => {
    const st = party(2);
    expect(show(nach(st, undefined)).at).toBe('start');
    act(st, 'h', { type: 'spin' }, rngF(1));
    expect(show(nach(st, undefined)).at).toBe('halt');
    spiele(st);
    ende(st, { h: 1, a: 2 });
    alleBereit(st);
    expect(show(nach(st, undefined)).at).toBe('halt');
    act(st, 'h', { type: 'finale' });
    expect(show(nach(st, undefined))).toEqual(show(st));
  });
});

describe('Spielshow, was Ansichten zeigen', () => {
  it('vor dem Finale verrät keine die Zähler für Bonussterne, mitten in der Partie fehlt der ganze Abend', () => {
    const st = party(3, 5);
    st.evening!.rows[0].sh = 4;
    spiele(st);
    ende(st, { h: 1, a: 2, b: 3 }, { a: { bombe: 3 }, b: { abwehr: 2 } });
    const pruefe = (): void => {
      for (const p of st.players) {
        const v = viewFor(st, p.id);
        expect(JSON.stringify(v.evening ?? '')).not.toMatch(/"(?:sl|sh|mo|bonus|win)"/);
        // Die eigenen Momente der letzten Partie bekam die App schon immer (W123)
        for (const q of Object.keys(v.prev?.mo ?? {})) expect(q).toBe(p.id);
      }
    };
    pruefe();
    expect(viewFor(st, 'a').evening).toBeUndefined();
    alleBereit(st);
    pruefe();
    expect(st.evening!.rows.find((r) => r.id === 'b')).toMatchObject({ sl: 1, mo: { abwehr: 2 } });
    act(st, 'h', { type: 'finale' });
    const v = viewFor(st, 'a');
    expect(v.evening!.show!.bonus).toHaveLength(3);
    expect(JSON.stringify(v.evening!.rows)).not.toMatch(/"(?:sl|sh|mo)"/);
  });

  it('die vollste Lobby im Finale passt in eine Nachricht', () => {
    const st = party(8, 7);
    const ev = st.evening!;
    st.players.forEach((p, i) => (p.name = `Spielerin ${i} äöüäöü`.slice(0, 16)));
    ev.rows = Array.from({ length: EVENING_ROWS }, (_, i) => ({
      id: st.players[i]?.id ?? `g-xxxxxxxxxx${i}~10`,
      name: st.players[i]?.name ?? `Gegangen ${i} äöü`.slice(0, 16),
      g: Object.fromEntries(GAMES.map((g) => [g, [100, 100, 100, 100, 100, 100]])) as Evening['rows'][0]['g'],
      s: 21,
      sn: 3,
      sl: 7,
      sh: 9,
    }));
    ev.show!.done = [...GAMES, 'durak'].slice(0, 7) as GameKind[];
    ev.show!.dreh = 12;
    expect(act(st, 'h', { type: 'finale' })).toBeNull();
    expect(show(st).bonus!.length).toBeGreaterThan(1);
    st.log = [];
    const n = new TextEncoder().encode(JSON.stringify(viewFor(st, 'a'))).byteLength;
    // Der Rest gehört Kosmetik, Kennungen und Verlauf
    expect(n).toBeLessThan(VIEW_MAX_BYTES * 0.71);
  });
});

describe('Spielshow, 200 zufällige Abende', () => {
  it('jede endet, kein Spiel kommt doppelt, solange ein anderes übrig ist, die Sterne stimmen', () => {
    const zahl = {
      abbruch: 0,
      absturz: 0,
      absturzEnde: 0,
      gegangen: 0,
      zurueck: 0,
      uebernahme: 0,
      wechsel: 0,
      neu: 0,
      bonus: 0,
    };
    for (let g = 0; g < 200; g++) {
      const rng = rngF(9000 + g);
      const wuerfel = (n: number): number => Math.floor(rng() * n);
      const of = [3, 5, 7][g % 3];
      let nr = 0;
      let st = party(2 + wuerfel(4), of);
      st.rules.fill = wuerfel(2) === 0;
      st.rules.seats = Math.max(st.players.length, 3 + wuerfel(6));
      const regeln = { cabo: wuerfel(2) === 0, pasch: wuerfel(2) === 0 };
      st.rules.cb.rounds = regeln.cabo;
      st.rules.pa.short = regeln.pasch;
      /** Zweite Rechnung: Sterne je Name */
      let soll = new Map(st.players.map((p) => [p.name, 0]));
      const da = (): string[] => st.players.filter((p) => !p.bot).map((p) => p.name);
      const neuer = (name: string): void => {
        if (soll.has(name)) return void zahl.zurueck++;
        const andere = da().filter((x) => x !== name && soll.has(x));
        soll.set(name, Math.min(...andere.map((x) => soll.get(x)!)));
      };
      const weg = [...Array.from({ length: 4 }, (_, i) => `Später ${i}`)];
      const kommt = (): void => {
        if (!weg.length) return;
        const name = weg.splice(wuerfel(weg.length), 1)[0];
        // Mit seinem Schlüssel holt jemand den eigenen Platz von der KI zurück (helloSeat), sonst entscheidet seatGuest
        const eigen = st.players.find((p) => p.left && p.name === name);
        const ki = st.players.filter((p) => p.bot).map((p) => p.id);
        if (eigen) reclaimSeat(st, eigen.id);
        const r = eigen ? { id: eigen.id } : seatGuest(st, `n${nr++}`, name);
        if (!('id' in r)) return void weg.push(name);
        if (ki.includes(r.id)) zahl.uebernahme++;
        neuer(name);
      };
      const geht = (): void => {
        const l = st.players.filter((p) => !p.bot && p.id !== st.host);
        if (!l.length) return;
        const p = l[wuerfel(l.length)];
        weg.push(p.name);
        quitPlayer(st, p.id);
        zahl.gegangen++;
      };
      const stimmt = (wo: string): void => {
        for (const p of st.players.filter((x) => !x.bot))
          expect(st.evening!.rows.find((r) => r.id === p.id)?.s, `Abend ${g}, ${wo}, ${p.name}`).toBe(soll.get(p.name));
        expect(asEvening(JSON.parse(JSON.stringify(st.evening))), wo).toEqual(st.evening);
        for (const r of st.evening!.rows) if (r.bot) expect(r.s, wo).toBeUndefined();
      };
      const absturz = (abend: Evening): void => {
        const erbe = st.players.find((p) => !p.bot && p.id !== st.host);
        if (!erbe) return;
        const v = structuredClone(viewFor(st, erbe.id));
        st = lobbyFromView({ ...v, evening: v.evening ?? abend }, erbe.id, 1000, 21_000);
        st.players.forEach((p) => (p.online = true));
        zahl.absturz++;
      };

      let schritte = 0;
      while (show(st).at !== 'finale') {
        expect(++schritte, `Abend ${g} endet nicht`).toBeLessThan(400);
        for (const p of st.players)
          if (!p.bot && rng() < 0.5) act(st, p.id, { type: 'vote', game: LIVE[wuerfel(LIVE.length)] });
        if (rng() < 0.3) kommt();
        if (rng() < 0.15) geht();
        while (da().length < 2) kommt();
        if (rng() < 0.05) absturz(st.evening!);
        if (rng() < 0.1) {
          const l = st.players.filter((p) => !p.bot && p.id !== st.host);
          act(st, st.host, { type: 'host', id: l[wuerfel(l.length)].id });
          zahl.wechsel++;
        }
        if (show(st).done.length && rng() < 0.02) {
          act(st, st.host, { type: 'finale' }, rng);
          break;
        }
        if (show(st).at !== 'halt' || !show(st).next) {
          const vor = [...show(st).done];
          expect(act(st, st.host, { type: 'start' }, rng)).toBeNull();
          // Was mit so vielen Menschen geht und noch nicht dran war
          const geht = LIVE.filter((g) => st.players.filter((p) => !p.bot).length <= maxSeats(g));
          const an = geht.filter((g) => !show(st).off?.includes(g));
          if (an.length) expect(an).toContain(show(st).next);
          const offen = (an.length ? an : geht).filter((g) => !vor.includes(g));
          if (offen.length) expect(vor).not.toContain(show(st).next);
          if (!show(st).neu && rng() < 0.2) {
            const eins = show(st).next;
            expect(act(st, st.host, { type: 'spin' }, rng)).toBeNull();
            expect(show(st).next).not.toBe(eins);
            if (offen.some((g) => g !== eins)) expect(vor).not.toContain(show(st).next);
            zahl.neu++;
          }
        }
        if (show(st).at === 'rad') halt(st);
        if (rng() < 0.1) {
          act(st, st.host, { type: 'showset', off: LIVE.filter(() => rng() < 0.4) });
          expect(show(st).next).toBeTruthy();
        }
        stimmt('vor der Partie');
        const abend = structuredClone(viewFor(st, st.host).evening!);
        const vorher = new Map(soll);
        expect(act(st, st.host, { type: 'start' }, rng), `Abend ${g}`).toBeNull();
        expect(show(st).at).toBe('spiel');
        if (rng() < 0.3) geht();
        if (rng() < 0.3) kommt();
        const x = rng();
        /** Der Nachfolger kennt nur den Abend vor der Partie, wer seitdem kam, ist für ihn neu */
        const zurueckgesetzt = (): void => {
          soll = vorher;
          da().forEach((n) => soll.has(n) || neuer(n));
        };
        if (x < 0.12) {
          act(st, st.host, { type: 'tolobby' });
          expect(show(st).at).toBe('halt');
          zahl.abbruch++;
          stimmt('nach dem Abbruch');
          continue;
        }
        if (x < 0.18 && da().length > 1) {
          absturz(abend);
          zurueckgesetzt();
          expect(show(st).at).toBe('halt');
          stimmt('nach dem Absturz');
          continue;
        }
        // Zufällige Plätze mit Gleichstand, Sterne rechnet der Test über die sortierte Liste
        const n = st.players.length;
        const platz = Object.fromEntries(st.players.map((p) => [p.id, 1 + wuerfel(n)]));
        const erster = Math.min(...Object.values(platz));
        for (const k of Object.keys(platz)) platz[k] -= erster - 1;
        const punkte = (): void => {
          const l = st.players.filter((p) => !p.bot).sort((a, b) => platz[a.id] - platz[b.id]);
          const gibt = l.length > 2 ? [3, 2, 1] : [2, 0];
          let stern = 0;
          l.forEach((p, i) => {
            if (!i || platz[p.id] !== platz[l[i - 1].id]) stern = gibt[i] ?? 0;
            soll.set(p.name, soll.get(p.name)! + stern);
          });
        };
        const leute = st.players.filter((p) => !p.bot).map((p) => p.id);
        const vorbei = [...show(st).done, st.game];
        ende(st, platz, Object.fromEntries(leute.map((id) => [id, { bombe: wuerfel(3), aus: wuerfel(2) }])));
        if (rng() < 0.08 && leute.length > 1) {
          absturz(abend);
          zurueckgesetzt();
          punkte();
          zahl.absturzEnde++;
        } else {
          punkte();
          if (rng() < 0.2) geht();
          act(st, st.host, { type: 'force' }, rng);
        }
        expect(st.phase).toBe('lobby');
        expect(show(st).done, `Abend ${g}`).toEqual(vorbei);
        if (show(st).at !== 'finale') stimmt('nach der Partie');
        expect(show(st).at === 'finale').toBe(vorbei.length >= of);
      }
      const s = show(st);
      expect(s.bonus!.length).toBeLessThanOrEqual(3);
      zahl.bonus += s.bonus!.length;
      const sitzt = st.players.filter((p) => !p.bot);
      for (const b of s.bonus!) {
        expect(b.n).toBeGreaterThan(0);
        expect(b.ids.length).toBeGreaterThan(0);
        for (const id of b.ids) {
          const p = sitzt.find((q) => q.id === id);
          expect(p, 'Bonusstern für jemanden, der nicht da ist').toBeTruthy();
          soll.set(p!.name, soll.get(p!.name)! + 1);
        }
      }
      stimmt('im Finale');
      const top = Math.max(...sitzt.map((p) => soll.get(p.name)!));
      expect([...s.win!].sort()).toEqual(
        sitzt
          .filter((p) => soll.get(p.name) === top)
          .map((p) => p.id)
          .sort(),
      );
      expect({ cabo: st.rules.cb.rounds, pasch: st.rules.pa.short }).toEqual(regeln);
    }
    for (const [was, n] of Object.entries(zahl)) expect(n, was).toBeGreaterThan(20);
  }, 60_000);
});
