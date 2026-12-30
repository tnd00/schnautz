/*
 * W100: „Bereit oder raus“ an Tischen mit Einsatz, der Kern. Bereit heißt dort „ich setze für die nächste Partie“, und
 * eine Partie beginnt nur über goStake (src/net/call.ts), nie über eine Aktion. Ohne Einsatz bleibt alles wie bisher.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, goStake } from '../../src/game/actions';
import { lobbyFromView, toBot, toLobby } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { abortResultOf, resultOf } from '../../src/game/result';
import { freeGame, helloSeat, lacking, openSeats, reclaimSeat, seatGuest, successorOf } from '../../src/game/seats';
import { addBot, countGame, newState } from '../../src/game/state';
import type { Action, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeView } from '../../src/net/sanitize-view';
import { codeOf, rngF } from './helpers';

const ANNA = 'p-00000000000a';
const BEN = 'p-00000000000b';
const NEU = 'p-0000000000ff';
const ACC = (i: number) => `0000000${i}-aaaa-4bbb-8ccc-dddddddddddd`;
const seat = (st: { players: State['players'] }, id: string) => st.players.find((p) => p.id === id)!;
const bereit = (st: { players: State['players'] }) => st.players.filter((p) => p.ready).map((p) => p.id);
const laeuft = (st: State) => !['lobby', 'end', 'over'].includes(st.phase);
const go = (st: State, id: string, a: Action) => expect(act(st, id, a, rngF(3))).toBeNull();

beforeEach(() => setOpenGuard({ chat: () => true, phrase: () => undefined, names: () => true, hello: () => null }));
afterEach(() => setOpenGuard(null));

/** Offener Tisch in der Lobby: Gastgeber h, Anna und Ben, alle da, mit Konto und Siegel, keiner bereit */
function table(stake: number | undefined = 400): State {
  const st = newState('h', 'Host');
  go(st, 'h', { type: 'rules', rules: { open: true, fill: false, ...(stake ? { stake } : {}) } });
  expect(seatGuest(st, ANNA, 'Anna')).toEqual({ id: ANNA });
  expect(seatGuest(st, BEN, 'Ben')).toEqual({ id: BEN });
  st.players.forEach((p, i) =>
    Object.assign(p, { online: true, acc: ACC(i), sl: String(i).repeat(32), since: 10 + i }),
  );
  st.game = 'schnautz';
  return st;
}
const alle = (st: State) => ['h', ANNA, BEN].forEach((id) => go(st, id, { type: 'ready' }));
function playing(): State {
  const st = table();
  alle(st);
  expect(goStake(st, rngF(3))).toBeNull();
  expect(laeuft(st)).toBe(true);
  return st;
}
/** Partie vorbei, der Gastgeber hat gewonnen, Anna darf fordern */
function over(): State {
  const st = playing();
  Object.assign(st, { phase: 'over', winner: 'h', rematch: { game: st.games, can: [ANNA], by: null } });
  st.players.forEach((p) => (p.ready = false));
  return st;
}

describe('W100 Beginn', () => {
  it('Spiel starten macht nur den Gastgeber bereit', () => {
    const st = table();
    go(st, 'h', { type: 'start' });
    expect(st.phase).toBe('lobby');
    expect(bereit(st)).toEqual(['h']);
    expect(codeOf(act(st, ANNA, { type: 'start' }))).toBe('any.hostOnly');
  });

  it('auch wenn alle bereit sind, beginnt in Lobby und nach der Partie nichts von selbst', () => {
    for (const st of [table(), over()]) {
      const { phase } = st;
      alle(st);
      expect(lacking(st)).toEqual([]);
      expect(st.phase).toBe(phase);
      go(st, 'h', { type: phase === 'lobby' ? 'start' : 'force' });
      expect(st.phase).toBe(phase);
      expect(goStake(st, rngF(4))).toBeNull();
      expect(laeuft(st)).toBe(true);
    }
  });

  it.each([
    ['nicht bereit', { ready: false }],
    ['nicht da', { online: false }],
    ['ohne Konto', { acc: undefined }],
    ['ohne Siegel', { sl: undefined }],
  ])('%s: Die Person fehlt, es geht nicht los', (_, was) => {
    const st = table();
    alle(st);
    Object.assign(seat(st, BEN), was);
    expect(lacking(st).map((p) => p.id)).toEqual([BEN]);
    expect(codeOf(goStake(st))).toBe('stake.wait');
    expect(st.phase).toBe('lobby');
  });

  it('KIs fehlen nie, mitten in der Partie beginnt keine zweite', () => {
    const st = table();
    expect(addBot(st)).toBeNull();
    alle(st);
    expect(goStake(st, rngF(3))).toBeNull();
    expect(codeOf(goStake(st))).toBe('any.running');
  });

  it('Neu starten bricht mit Wertung ab und wartet in der Lobby, nach der Partie bleibt das Ergebnis stehen', () => {
    const st = playing();
    seat(st, BEN).online = false;
    go(st, 'h', { type: 'restart' });
    expect(st.phase).toBe('lobby');
    expect(bereit(st)).toEqual(['h']);
    expect(st.players).toHaveLength(3);
    expect(st.log.filter((e) => e.k === 'abort')).toMatchObject([{ rk: expect.any(Array) }]);
    const o = over();
    go(o, ANNA, { type: 'ready' });
    go(o, 'h', { type: 'restart' });
    expect(o.phase).toBe('over');
    expect(bereit(o)).toEqual(['h', ANNA]);
    expect(o.log.some((e) => e.k === 'abort')).toBe(false);
  });

  it('ohne Einsatz bleibt es wie bisher', () => {
    const st = table(0);
    st.players.forEach((p) => delete p.acc);
    go(st, 'h', { type: 'start' });
    expect(laeuft(st)).toBe(true);
    st.phase = 'over';
    st.players.forEach((p) => (p.ready = false));
    alle(st);
    expect(laeuft(st)).toBe(true);
    go(st, 'h', { type: 'restart' });
    expect(laeuft(st)).toBe(true);
  });
});

describe('W100 Bereit nur mit Konto', () => {
  it('ready, rematch und jeder Knopf zum Starten: stake.noAcc, nichts ändert sich', () => {
    for (const st of [table(), over()]) {
      st.players.forEach((p) => delete p.acc);
      const n = st.log.length;
      const host: Action['type'][] = st.phase === 'lobby' ? ['start'] : ['force', 'restart'];
      for (const type of ['ready', ...host] as const)
        expect(codeOf(act(st, 'h', { type } as Action)), type).toBe('stake.noAcc');
      expect(codeOf(act(st, ANNA, { type: 'ready' }))).toBe('stake.noAcc');
      if (st.phase === 'over') expect(codeOf(act(st, ANNA, { type: 'rematch' }))).toBe('stake.noAcc');
      expect(bereit(st)).toEqual([]);
      expect(st.log).toHaveLength(n);
      expect(st.rematch?.by ?? null).toBeNull();
    }
  });

  it('das Rundenende mitten in der Partie fragt nicht danach', () => {
    const st = playing();
    st.phase = 'end';
    st.players.forEach((p) => {
      p.ready = false;
      delete p.acc;
    });
    alle(st);
    expect(laeuft(st)).toBe(true);
  });

  it('sitzt das Konto schon an einem anderen Platz, wird man nicht bereit und es geht nicht los', () => {
    const st = table();
    delete seat(st, BEN).acc;
    expect(codeOf(act(st, BEN, { type: 'acc', id: ACC(1) }))).toBe('acc.taken');
    go(st, 'h', { type: 'ready' });
    go(st, ANNA, { type: 'ready' });
    expect(codeOf(act(st, BEN, { type: 'ready' }))).toBe('stake.noAcc');
    expect(codeOf(goStake(st))).toBe('stake.wait');
  });

  it('ein anderes oder gelöschtes Konto nimmt Bereit zurück, dasselbe noch einmal nicht', () => {
    const st = table();
    alle(st);
    go(st, ANNA, { type: 'acc', id: ACC(1).toUpperCase() });
    expect(bereit(st)).toEqual(['h', ANNA, BEN]);
    go(st, ANNA, { type: 'acc', id: ACC(7) });
    go(st, BEN, { type: 'acc', id: null });
    expect(bereit(st)).toEqual(['h']);
  });

  it('Bereit lässt sich nur um Coins und nur zwischen zwei Partien zurücknehmen', () => {
    const st = table();
    for (const [phase, left] of [
      ['lobby', []],
      ['over', []],
      ['end', ['h']],
    ] as const) {
      st.phase = phase;
      st.players[0].ready = true;
      go(st, 'h', { type: 'ready', off: true });
      expect(bereit(st), phase).toEqual(left);
    }
    const free = table(0);
    go(free, 'h', { type: 'ready' });
    go(free, 'h', { type: 'ready', off: true });
    expect(bereit(free)).toEqual(['h']);
  });

  it('eine Forderung macht bereit, und der Sieger bleibt es, mit und ohne Coins', () => {
    for (const stake of [400, undefined]) {
      const st = over();
      if (!stake) delete st.rules.stake;
      go(st, 'h', { type: 'ready' });
      st.reigns = { schnautz: { game: 'schnautz', win: 'h', lose: null } };
      go(st, ANNA, { type: 'rematch' });
      expect(bereit(st)).toEqual(['h', ANNA]);
      expect(st.rematchDuel).toMatchObject({ by: ANNA, vs: 'h' });
      expect(st.phase).toBe('over');
    }
  });

  it('ohne Siegel sagt die Ablehnung warum, statt trotz „Bereit“ zu fehlen', () => {
    const st = table();
    delete seat(st, ANNA).sl;
    expect(codeOf(act(st, ANNA, { type: 'ready' }))).toBe('open.device');
    expect(bereit(st)).toEqual([]);
    st.phase = 'end';
    go(st, ANNA, { type: 'ready' });
    expect(bereit(st)).toEqual([ANNA]);
  });
});

describe('W100 Plätze', () => {
  const KEYS = { [ANNA]: 'k-anna' };
  const back = (st: State) => helloSeat(st, KEYS, {}, ANNA, 'k-anna', 'Anna', () => NEU);

  it('mitten in der Partie ist keine KI zu haben, danach schon', () => {
    const st = table();
    expect(addBot(st)).toBeNull();
    const ki = st.players.at(-1)!.id;
    alle(st);
    expect(goStake(st, rngF(3))).toBeNull();
    for (const phase of ['play', 'end', 'swap', 'peek', 'choose'] as const) {
      st.phase = phase;
      expect(openSeats(st), phase).toBe(0);
      expect(codeOf((seatGuest(st, NEU, 'Neu') as { err: never }).err), phase).toBe('seat.fullPlaying');
    }
    st.phase = 'over';
    expect(openSeats(st)).toBe(1);
    expect(seatGuest(st, NEU, 'Neu')).toEqual({ id: ki });
  });

  it('wer geht, holt seinen Platz in dieser Partie zurück, mit der nächsten wird er eine gewöhnliche KI', () => {
    const st = playing();
    toBot(st, ANNA);
    expect(back(st)).toEqual({ k: 'reclaim', pid: ANNA });
    st.phase = 'over';
    expect(back(st)).toEqual({ k: 'reclaim', pid: ANNA });
    expect(openSeats(st)).toBe(0);
    ['h', BEN].forEach((id) => go(st, id, { type: 'ready' }));
    expect(goStake(st, rngF(5))).toBeNull();
    const ki = seat(st, ANNA);
    expect([ki.bot, ki.left, ki.acc, ki.sl, ki.dh]).toEqual([true, undefined, undefined, undefined, undefined]);
    // Neue Partie, ohne Einsatz von Anna: draußen, bis sie vorbei ist. Danach kommt sie als neuer Mensch auf den Platz
    expect(back(st)).toEqual({ k: 'new', pid: NEU });
    st.phase = 'over';
    expect(back(st)).toEqual({ k: 'take', pid: ANNA });
  });

  it.each(['lobby', 'over'] as const)('in der Phase %s erbt niemand das „Bereit“ einer KI', (phase) => {
    for (const stake of [400, undefined]) {
      const st = table();
      if (!stake) delete st.rules.stake;
      expect(addBot(st)).toBeNull();
      st.phase = phase;
      const ki = st.players.at(-1)!;
      ki.ready = true;
      expect(seatGuest(st, NEU, 'Neu')).toEqual({ id: ki.id });
      expect(seat(st, ki.id)).toMatchObject({ name: 'Neu', ready: !stake });
      // Wer in der Partie ging und danach zurückkommt, ebenso
      toBot(st, ANNA);
      seat(st, ANNA).ready = true;
      reclaimSeat(st, ANNA);
      expect(seat(st, ANNA).bot).toBeUndefined();
      expect(seat(st, ANNA).ready).toBe(!stake);
    }
  });

  it('ohne Einsatz gehört der Platz der KI weiter dem, der ging, auch über die nächste Partie, nur ohne Konto', () => {
    const st = table(0);
    go(st, 'h', { type: 'start' });
    toBot(st, ANNA);
    go(st, 'h', { type: 'restart' });
    expect(seat(st, ANNA)).toMatchObject({ bot: true, left: true });
    expect(seat(st, ANNA)).not.toHaveProperty('acc');
    expect(back(st)).toEqual({ k: 'reclaim', pid: ANNA });
  });
});

describe('W100 Nachfolge', () => {
  it('zwischen zwei Partien zuerst die Bereiten, sonst zählt nur, wer am längsten da ist', () => {
    const st = table();
    expect(successorOf(st)).toBe(ANNA);
    go(st, BEN, { type: 'ready' });
    expect(successorOf(st)).toBe(BEN);
    expect(successorOf(viewFor(st, ANNA))).toBe(BEN);
    go(st, ANNA, { type: 'ready' });
    expect(successorOf(st)).toBe(ANNA);
    seat(st, ANNA).ready = false;
    st.phase = 'over';
    expect(successorOf(st)).toBe(BEN);
    // Rundenende: Bereit heißt dort nur „weiter“
    st.phase = 'end';
    expect(successorOf(st)).toBe(ANNA);
    const free = table(0);
    go(free, BEN, { type: 'ready' });
    expect(successorOf(free)).toBe(ANNA);
  });

  it('nach einem Absturz bleibt bereit, wer es war, ihr Konto kommt nach und nimmt es ihnen nicht', () => {
    const seen = (st: State): View => JSON.parse(JSON.stringify(viewFor(st, BEN))) as View;
    const st = table();
    [ANNA, BEN].forEach((id) => go(st, id, { type: 'ready' }));
    const next = lobbyFromView(seen(st), BEN);
    expect(bereit(next)).toEqual([ANNA, BEN]);
    expect(seat(next, ANNA).acc).toBeUndefined();
    expect(lacking(next).map((p) => p.id)).toContain(ANNA);
    go(next, ANNA, { type: 'acc', id: ACC(1) });
    expect(bereit(next)).toEqual([ANNA, BEN]);
    // Nach der Partie ebenso, mitten darin nicht: Dort galt „bereit“ dem Rundenende
    const o = over();
    go(o, BEN, { type: 'ready' });
    expect(bereit(lobbyFromView(seen(o), BEN))).toEqual([BEN]);
    o.phase = 'end';
    expect(bereit(lobbyFromView(seen(o), BEN))).toEqual([]);
    const free = table(0);
    go(free, ANNA, { type: 'ready' });
    expect(bereit(lobbyFromView(seen(free), BEN))).toEqual([]);
  });

  it('zurück in die Lobby fängt von vorn an', () => {
    const st = over();
    alle(st);
    toLobby(st, true);
    expect(bereit(st)).toEqual([]);
  });
});

describe('R1 Allein mit KIs begonnen: Der Tisch bleibt offen', () => {
  /** Der Gastgeber spielt allein gegen zwei KIs, gesetzt hat niemand */
  function allein(): State {
    const st = table();
    st.players.length = 1;
    for (let i = 0; i < 2; i++) expect(addBot(st)).toBeNull();
    go(st, 'h', { type: 'ready' });
    expect(goStake(st, rngF(3))).toBeNull();
    expect([laeuft(st), st.solo]).toEqual([true, st.evening!.starts]);
    return st;
  }
  const dazu = (st: State): string => {
    const r = seatGuest(st, NEU, 'Neu');
    if ('err' in r) throw new Error(r.err.e);
    return r.id;
  };
  const wertung = (st: State, id: string) => {
    const v = viewFor(st, id);
    expect(sanitizeView(v)).toBe(true);
    return resultOf(v, 'ABCDE')!;
  };

  it('ein KI-Platz ist mitten in der Partie zu haben, sein Konto bringt der Neue erst danach', () => {
    const st = allein();
    expect(openSeats(st)).toBe(2);
    const id = dazu(st);
    expect(openSeats(st)).toBe(1);
    expect(seat(st, id)).toMatchObject({ name: 'Neu', joined: true });
    expect(codeOf(act(st, id, { type: 'acc', id: ACC(7) }))).toBe('acc.locked');
    // Die nächste beginnt um Coins, sobald beide bereit sind und ein Konto haben
    st.phase = 'over';
    go(st, id, { type: 'acc', id: ACC(7) });
    seat(st, id).sl = '7'.repeat(32);
    for (const p of ['h', id]) go(st, p, { type: 'ready' });
    expect(goStake(st, rngF(4))).toBeNull();
    expect(st.solo).toBe(st.evening!.starts - 1);
    expect(seat(st, id).joined).toBeUndefined();
    expect(openSeats(st)).toBe(0);
  });

  it('die Partie zählt für den Neuen nicht und für den Gastgeber wie gegen KIs', () => {
    const st = allein();
    const id = dazu(st);
    // Zwischendurch weg und wieder da ändert nichts
    toBot(st, id);
    expect(helloSeat(st, { [id]: 'k' }, {}, id, 'k', 'Neu', () => NEU)).toEqual({ k: 'reclaim', pid: id });
    reclaimSeat(st, id);
    st.phase = 'over';
    st.winner = id;
    countGame(st, 'schnautz', id);
    expect(wertung(st, id)).toMatchObject({ place: 0, n: st.evening!.starts });
    expect(wertung(st, 'h')).toMatchObject({ humans: 1, bots: 2, of: 3 });
    expect(wertung(st, 'h').place).toBeGreaterThan(0);
    expect([seat(st, 'h').stats?.schnautz?.games, seat(st, id).stats?.schnautz]).toEqual([1, undefined]);
    expect(st.evening!.rows.find((r) => r.id === id)?.g).toEqual({});
  });

  it('auch ein Abbruch zählt für den Neuen nicht, egal ob der Gastgeber abbricht oder abstürzt', () => {
    const st = allein();
    const id = dazu(st);
    const v = viewFor(st, id);
    go(st, 'h', { type: 'tolobby' });
    for (const s of [st, lobbyFromView(v, id)]) {
      const e = [...s.log].reverse().find((x) => x.k === 'abort')!;
      if (e.k !== 'abort') throw new Error();
      expect(abortResultOf(viewFor(s, id), e, 'ABCDE')).toMatchObject({ place: 0, humans: 1, abort: true });
      expect(abortResultOf(viewFor(s, 'h'), e, 'ABCDE')!.place).toBe(3);
      // Für diese Nummer nennt auch der Nachfolger keine Konten
      expect(freeGame(s)).toBe(true);
    }
  });

  it('haben zwei gesetzt oder fehlt der Abend, bleibt es bei keinem freien Platz', () => {
    const st = table();
    expect(addBot(st)).toBeNull();
    alle(st);
    expect(goStake(st, rngF(3))).toBeNull();
    expect([freeGame(st), openSeats(st)]).toEqual([false, 0]);
    delete st.evening;
    expect([freeGame(st), openSeats(st)]).toEqual([false, 0]);
  });
});
