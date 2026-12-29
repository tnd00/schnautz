/*
 * Paket 1 nach 2.18: W31 (Gastgeber weitergeben kurz nach dem Start) und W33 (Bilanz des Abends, src/game/evening.ts).
 */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { asEvening, EVENING_ROWS, eveningRows, myHeart } from '../../src/game/evening';
import { shSettleBets } from '../../src/game/bets';
import { lobbyFromView, quitPlayer, toLobby } from '../../src/game/flow';
import { awaitReturn, helloSeat, reclaimSeat, seatGuest, startPlan, takeSeat } from '../../src/game/seats';
import { addBot, addPlayer, countGame, migrate, newState, pIdx, removePlayer } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, paSkipOpen, PLAYABLE, playOut, rngF } from './helpers';

const G = 'p-0000000000b1';

/** Lobby wie in measure/zwei218.py: Gastgeber „Appwirt“ (h-app), ein Browsergast, KI-Füllen an */
function table(): State {
  const st = newState('h-app', 'Appwirt');
  st.rules.fill = true;
  expect(addPlayer(st, G, 'Browsergast')).toBeNull();
  return st;
}

/** Der Browsergast wird Gastgeber, sein Tab baut den Tisch auf (hostResume: alle anderen melden sich neu an) */
function handOver(st: State, mark: boolean): void {
  expect(act(st, 'h-app', { type: 'host', id: G })).toBeNull();
  if (mark) awaitReturn(st, G, 0, 20_000);
  else st.players.forEach((p) => p.id !== G && !p.bot && (p.online = false));
}

describe('W31 Gastgeber weitergeben kurz nach dem Start', () => {
  it('nachgestellt: ohne Merker räumt der schnelle Start den alten Gastgeber, er kommt mit anderer ID zurück', () => {
    const st = table();
    handOver(st, false);
    expect(act(st, G, { type: 'start' }, rngF(1))).toBeNull();
    expect(pIdx(st, 'h-app')).toBe(-1);
    // Die App meldet sich mit ihrem Schlüssel an und übernimmt einen KI-Platz
    const seat = helloSeat(st, { 'h-app': 'k-1' }, {}, 'h-app', 'k-1', 'Appwirt', () => 'p-0000000000a9');
    expect(seat.k).toBe('new');
    const r = seatGuest(st, seat.k === 'reject' ? '' : seat.pid, 'Appwirt');
    expect('id' in r && r.id.startsWith('b-')).toBe(true);
    // Die vor dem Start gelesene Kennung ist weg: genau die Ablehnung aus der Abnahme
    expect(codeOf(act(st, G, { type: 'host', id: 'h-app' }))).toBe('host.unknown');
  });

  it('mit Merker behält der alte Gastgeber den Platz und bekommt den Gastgeber zurück', () => {
    for (const fill of [true, false]) {
      const st = table();
      st.rules.fill = fill;
      handOver(st, true);
      expect(startPlan(st).seated).toBe(2);
      expect(act(st, G, { type: 'start' }, rngF(2))).toBeNull();
      expect(pIdx(st, 'h-app')).toBeGreaterThanOrEqual(0);
      // Zurück mit eigenem Schlüssel: derselbe Platz
      expect(helloSeat(st, { 'h-app': 'k-1' }, {}, 'h-app', 'k-1', 'Appwirt', () => 'p-x')).toEqual({
        k: 'own',
        pid: 'h-app',
      });
      st.players[pIdx(st, 'h-app')].online = true;
      expect(act(st, G, { type: 'host', id: 'h-app' })).toBeNull();
      expect(st.host).toBe('h-app');
    }
  });

  it('merkt nur, wer online war, KIs und den neuen Gastgeber nie', () => {
    const st = table();
    addBot(st, rngF(3));
    expect(addPlayer(st, 'p-0000000000c1', 'Weg')).toBeNull();
    st.players[pIdx(st, 'p-0000000000c1')].online = false;
    handOver(st, true);
    const by = (id: string) => st.players[pIdx(st, id)];
    expect(by('h-app')).toMatchObject({ online: false, rejoin: 20_000 });
    expect(by(G).rejoin).toBeUndefined();
    expect(by('p-0000000000c1').rejoin).toBeUndefined();
    expect(st.players.find((p) => p.bot)?.rejoin).toBeUndefined();
    // Wer vorher schon offline war, räumt beim Start wie bisher
    expect(act(st, G, { type: 'start' }, rngF(3))).toBeNull();
    expect(pIdx(st, 'p-0000000000c1')).toBe(-1);
  });

  it('auch der Weg zurück in die Lobby behält, wer gerade zurückkommt', () => {
    const st = table();
    expect(act(st, 'h-app', { type: 'start' }, rngF(4))).toBeNull();
    handOver(st, true);
    toLobby(st);
    expect(pIdx(st, 'h-app')).toBeGreaterThanOrEqual(0);
  });

  it('migrate wirft einen krummen Merker weg', () => {
    const st = table();
    (st.players[1] as { rejoin?: unknown }).rejoin = 'bald';
    migrate(st);
    expect(st.players[1].rejoin).toBeUndefined();
  });
});

describe('W33 Abend', () => {
  it('zählt jede Partie in der Zeile der Person, über Spielwechsel hinweg', () => {
    const st = table();
    countGame(st, 'shithead', G, ['h-app']);
    countGame(st, 'durak', 'h-app', []);
    expect(st.evening?.games).toBe(2);
    expect(st.evening?.rows).toEqual([
      { id: 'h-app', name: 'Appwirt', g: { shithead: [1, 0, 1], durak: [1, 1, 0] } },
      { id: G, name: 'Browsergast', g: { shithead: [1, 1, 0], durak: [1, 0, 0] } },
    ]);
    // p.stats bleibt die Bilanz am Platz
    expect(st.players[0].stats?.shithead).toEqual({ games: 1, wins: 0 });
  });

  it('Übernahme: die KI behält ihre Zeile unter neuer ID, der Mensch bekommt eine eigene', () => {
    const st = table();
    addBot(st, rngF(5));
    const bot = st.players[2];
    const ki = bot.name;
    countGame(st, 'schnautz', bot.id, [G]);
    takeSeat(st, bot.id, 'Mia');
    countGame(st, 'schnautz', bot.id, []);
    const rows = eveningRows(st.evening ?? null, st.players);
    expect(rows.find((r) => r.id === `${bot.id}~2`)).toMatchObject({ name: ki, bot: true, played: 1, wins: 1 });
    expect(rows.find((r) => r.id === bot.id)).toMatchObject({ name: 'Mia', bot: false, played: 1, wins: 1 });
    // p.stats wurde bei der Übernahme wie bisher auf null gesetzt
    expect(st.players[2].stats?.schnautz).toEqual({ games: 1, wins: 1 });
  });

  it('wer geht, bleibt mit seinem Namen, wer in der Partie geht, zählt nicht weiter, die KI bekommt eine Zeile', () => {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c2', 'Ben')).toBeNull();
    countGame(st, 'durak', null, ['p-0000000000c2']);
    removePlayer(st, 'p-0000000000c2');
    st.phase = 'play';
    quitPlayer(st, G);
    expect(st.players[pIdx(st, G)].bot).toBe(true);
    countGame(st, 'durak', null, [G]);
    const rows = eveningRows(st.evening ?? null, st.players);
    expect(rows.find((r) => r.id === 'p-0000000000c2')).toMatchObject({ name: 'Ben', bot: false, played: 1, last: 1 });
    expect(rows.find((r) => r.id === `${G}~2`)).toMatchObject({ name: 'Browsergast', bot: false, played: 1, last: 0 });
    expect(rows.find((r) => r.id === G)).toMatchObject({ name: 'Browsergast', bot: true, played: 1, last: 1 });
  });

  it('wer zurückkommt, zählt in seiner alten Zeile weiter, nie doppelt', () => {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c2', 'Ben')).toBeNull();
    countGame(st, 'durak', 'p-0000000000c2', []);
    // In der Lobby gegangen, über einen neuen Platz zurück (anderes Gerät, andere ID)
    removePlayer(st, 'p-0000000000c2');
    expect(addPlayer(st, 'p-0000000000c3', 'ben')).toBeNull();
    countGame(st, 'durak', null, []);
    // In der Lobby gegangen, über einen KI-Platz zurück
    removePlayer(st, 'p-0000000000c3');
    addBot(st, rngF(7));
    const bot = st.players.at(-1)!;
    countGame(st, 'durak', null, []);
    takeSeat(st, bot.id, 'Ben');
    countGame(st, 'durak', null, []);
    // Mitten in der Partie gegangen und den Platz zurückgeholt
    st.phase = 'play';
    quitPlayer(st, bot.id);
    countGame(st, 'durak', bot.id, []);
    reclaimSeat(st, bot.id);
    countGame(st, 'durak', null, []);
    const rows = eveningRows(st.evening ?? null, st.players);
    const ben = rows.filter((r) => r.name.toLowerCase() === 'ben' && !r.bot);
    expect(ben).toEqual([expect.objectContaining({ id: bot.id, played: 4, wins: 1 })]);
    // Die KIs auf dem Platz: die vor der Übernahme und die, während Ben weg war
    expect(rows.filter((r) => r.bot).map((r) => [r.id, r.played, r.wins])).toEqual([
      [`${bot.id}~2`, 1, 0],
      [`${bot.id}~4`, 1, 1],
    ]);
    expect(rows).toHaveLength(5);
  });

  it('wer sitzt und noch nichts gespielt hat, steht mit null da', () => {
    const st = table();
    const zero = { played: 0, wins: 0, last: 0, bets: 0, betHits: 0, betPts: 0, hearts: 0, perGame: {} };
    expect(eveningRows(st.evening ?? null, st.players)).toEqual([
      { id: 'h-app', name: 'Appwirt', bot: false, ...zero },
      { id: G, name: 'Browsergast', bot: false, ...zero },
    ]);
  });

  it('höchstens 16 Zeilen, zuerst fallen Gegangene mit wenigen Partien', () => {
    const st = table();
    countGame(st, 'shithead', null, []);
    for (let i = 0; i < 20; i++) {
      const id = `p-${String(i).padStart(12, '0')}`;
      expect(addPlayer(st, id, `Gast ${i}`)).toBeNull();
      countGame(st, 'shithead', null, []);
      if (i < 19) removePlayer(st, id);
    }
    const ids = st.evening?.rows.map((r) => r.id) ?? [];
    expect(ids).toHaveLength(EVENING_ROWS);
    expect(ids).toEqual(expect.arrayContaining(['h-app', G, `p-${'19'.padStart(12, '0')}`]));
    expect(eveningRows(st.evening ?? null, st.players)).toHaveLength(EVENING_ROWS);
  });

  it('bleibt beim Absturz des Gastgebers (Lobby aus der letzten Ansicht) und im Speicher nur in passender Form', () => {
    const st = table();
    st.evening!.since = 1765289000000;
    countGame(st, 'cabo', G, ['h-app']);
    const lobby = lobbyFromView(viewFor(st, G), G);
    expect(lobby.evening).toEqual(st.evening);
    expect(
      asEvening({ since: 1, games: 1, rows: [{ id: 'a', name: 'A', g: { cabo: [1, 0, 0], skat: [1, 1, 1] } }] }),
    ).toEqual({
      since: 1,
      games: 1,
      // W37: Alte Stände ohne Starts zählen die beendeten Partien
      starts: 1,
      rows: [{ id: 'a', name: 'A', g: { cabo: [1, 0, 0] } }],
    });
    expect(asEvening({ since: 1, games: 1, rows: [{ id: 'a', name: 'A', g: { cabo: [1, -1, 0] } }] })?.rows).toEqual([
      { id: 'a', name: 'A', g: {} },
    ]);
    expect(asEvening({ since: 'gestern', games: 1, rows: [] })).toBeNull();
    const bad = table();
    (bad as { evening?: unknown }).evening = { rows: 3 };
    migrate(bad);
    expect(bad.evening).toBeUndefined();
  });
});

describe('W33 Letzte je Spiel', () => {
  const lastOf = (st: State, g: GameKind): string[] =>
    st.evening?.rows.filter((r) => r.g[g]?.[2]).map((r) => r.id) ?? [];

  it.each(PLAYABLE)('%s: nach den Regeln des Spiels', (game) => {
    for (const seed of [1, 2, 3]) {
      const st = newState('h', 'Tina');
      st.game = game;
      for (let i = 0; i < 3; i++) addBot(st, rngF(seed * 10 + i));
      const rng = rngF(seed);
      expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
      if (game === 'pasch') paSkipOpen(st, rng);
      playOut(st, rng);
      // Schnautz braucht mehrere Runden: weiter, bis die Partie vorbei ist
      for (let r = 0; st.phase !== 'over' && r < 60; r++) {
        st.players.forEach((p) => act(st, p.id, { type: 'ready' }, rng));
        playOut(st, rng);
      }
      expect(st.phase).toBe('over');
      expect(st.evening?.games).toBe(1);
      const last = lastOf(st, game);
      const places = st.players.map((p) => p.place ?? 0);
      switch (game) {
        case 'shithead':
          expect(last).toEqual(st.sh?.shithead ? [st.sh.shithead] : []);
          break;
        case 'durak': {
          const d = (st.result as { durak?: string | null }).durak;
          expect(last).toEqual(d ? [d] : []);
          break;
        }
        case 'schnautz': {
          const first = Math.min(...st.players.filter((p) => p.out).map((p) => p.outRound ?? Infinity));
          expect(last.sort()).toEqual(
            st.players
              .filter((p) => p.outRound === first)
              .map((p) => p.id)
              .sort(),
          );
          expect(last.length).toBeGreaterThan(0);
          break;
        }
        case 'schocken':
          expect(last).toEqual([st.reigns!.schocken!.lose]);
          break;
        case 'maumau':
        case 'bunt':
        case 'glocke':
        case 'raus':
        case 'gier': {
          // Ein Gleichstand hinten hat keinen Hamster, keinen Krümel und keinen Fußabtreter
          const lose = st.reigns![game]!.lose;
          expect(last).toEqual(lose ? [lose] : []);
          break;
        }
        case 'cabo':
        case 'romme':
        case 'pasch':
          expect(last.sort()).toEqual(
            st.players
              .filter((p) => p.place === Math.max(...places))
              .map((p) => p.id)
              .sort(),
          );
          expect(last).not.toContain(st.winner);
          break;
        default:
          throw new Error(game);
      }
    }
  });
});

describe('W31 Merker nach einem Absturz und alte Merker', () => {
  it('die Lobby aus der letzten Ansicht hält allen, die online waren, den Platz, ein schneller Start räumt sie nicht', () => {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c1', 'Weg')).toBeNull();
    st.players[pIdx(st, 'p-0000000000c1')].online = false;
    expect(addPlayer(st, 'p-0000000000c2', 'Dritte')).toBeNull();
    const lobby = lobbyFromView(viewFor(st, G), G, 1000, 21_000);
    const by = (id: string) => lobby.players[pIdx(lobby, id)];
    expect(by('h-app')).toMatchObject({ online: false, rejoin: 21_000 });
    expect(by('p-0000000000c2')).toMatchObject({ online: false, rejoin: 21_000 });
    expect(by('p-0000000000c1').rejoin).toBeUndefined();
    // hostResume merkt noch einmal mit seiner Uhr: die frischen Merker bleiben
    awaitReturn(lobby, G, 1500, 21_500);
    expect(by('p-0000000000c2').rejoin).toBe(21_000);
    expect(act(lobby, G, { type: 'start' }, rngF(8))).toBeNull();
    expect(lobby.players.map((p) => p.id)).toEqual(expect.arrayContaining(['h-app', G, 'p-0000000000c2']));
    expect(pIdx(lobby, 'p-0000000000c1')).toBe(-1);
  });

  it('abgelaufene Merker und solche von einer anderen Uhr fallen weg', () => {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c1', 'Alt')).toBeNull();
    expect(addPlayer(st, 'p-0000000000c2', 'Zukunft')).toBeNull();
    Object.assign(st.players[pIdx(st, 'p-0000000000c1')], { online: false, rejoin: 500 });
    Object.assign(st.players[pIdx(st, 'p-0000000000c2')], { online: false, rejoin: 9e15 });
    Object.assign(st.players[pIdx(st, G)], { rejoin: 5000 });
    awaitReturn(st, G, 1000, 21_000);
    expect(st.players.map((p) => p.rejoin)).toEqual([21_000, undefined, undefined, undefined]);
  });
});

describe('W33 Kürzen, Tipps und Gleichstand', () => {
  it('über 16 Zeilen fallen zuerst KIs ohne Platz, dann Gegangene mit den wenigsten Partien', () => {
    const st = table();
    const ev = st.evening!;
    for (let i = 0; i < 6; i++) ev.rows.push({ id: `b-${i}`, name: `KI ${i}`, bot: true, g: { durak: [9, 0, 0] } });
    for (let i = 0; i < 10; i++) ev.rows.push({ id: `p-${i}`, name: `Weg ${i}`, g: { durak: [i + 1, 0, 0] } });
    countGame(st, 'durak', null, []);
    const humans = Array.from({ length: 10 }, (_, i) => `p-${i}`);
    expect(ev.rows.map((r) => r.id)).toEqual(['b-2', 'b-3', 'b-4', 'b-5', ...humans, 'h-app', G]);
    // Die KIs gehen trotz vieler Partien vor den Menschen, dann der Mensch mit den wenigsten
    for (let i = 0; i < 5; i++) ev.rows.push({ id: `p-x${i}`, name: `Neu ${i}`, g: { durak: [2, 0, 0] } });
    countGame(st, 'durak', null, []);
    expect(ev.rows.map((r) => r.id)).toEqual([...humans.slice(1), 'h-app', G, 'p-x0', 'p-x1', 'p-x2', 'p-x3', 'p-x4']);
  });

  it('Tipps zählen je Zeile und Spiel, Treffer mit den festgeschriebenen Punkten', () => {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c2', 'Ben')).toBeNull();
    st.game = 'shithead';
    st.sh = { finished: [G, 'p-0000000000c2'], P: {}, bets: { [G]: { on: 'h-app', q: 2, n: 1 } } } as never;
    countGame(st, 'shithead', G, ['h-app']);
    shSettleBets(st, 'h-app');
    st.sh = { finished: [G], P: {}, bets: { [G]: { on: 'p-0000000000c2', q: 1, n: 1 } } } as never;
    countGame(st, 'shithead', G, ['h-app']);
    shSettleBets(st, 'h-app');
    const rows = eveningRows(st.evening ?? null, st.players);
    expect(rows.find((r) => r.id === G)).toMatchObject({
      bets: 2,
      betHits: 1,
      betPts: 2,
      perGame: { shithead: { games: 2, wins: 2, last: 0, bets: 2, betHits: 1, betPts: 2 } },
    });
    expect(rows.find((r) => r.id === 'h-app')).toMatchObject({ bets: 0, perGame: { shithead: { bets: 0 } } });
    expect(st.evening?.rows.find((r) => r.id === 'h-app')?.g.shithead).toEqual([2, 0, 2]);
    expect(asEvening(JSON.parse(JSON.stringify(st.evening)))).toEqual(st.evening);
  });

  it('Spicker: sind am Ende alle gleich, ist niemand Letzter', () => {
    const rng = rngF(16);
    const st = newState('h', 'Host');
    act(st, 'h', { type: 'game', game: 'cabo' }, rng);
    act(st, 'h', { type: 'rules', rules: { turnSecs: 0, cb: { target: 50 } } }, rng);
    expect(addPlayer(st, 'p1', 'P1')).toBeNull();
    expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
    const C = st.cb!;
    st.players.forEach((p) => act(st, p.id, { type: 'cblook', ids: C.P[p.id].slice(0, 2).map((s) => s.id) }));
    const a = st.players[st.turn].id;
    const b = st.players.find((p) => p.id !== a)!.id;
    st.players.forEach((p) => (p.cbp = 51));
    // Lauter rote Könige: beide haben null Punkte in der Runde und gleich viele insgesamt
    Object.values(C.P).forEach((row) => row.forEach((s) => (s.c = 'HK')));
    act(st, a, { type: 'cbcabo' });
    act(st, b, { type: 'cbdraw', from: 'deck' });
    act(st, b, { type: 'cbdiscard' });
    if (C.power) act(st, b, { type: 'cbskip' });
    expect(st.phase).toBe('over');
    expect(st.players.map((p) => p.place)).toEqual([1, 1]);
    expect(st.evening?.rows.map((r) => r.g.cabo?.[2])).toEqual([0, 0]);
  });
});

describe('W40 Herz des Abends', () => {
  function party(): State {
    const st = table();
    expect(addPlayer(st, 'p-0000000000c2', 'Ben')).toBeNull();
    addBot(st, rngF(9));
    return st;
  }
  const hearts = (st: State) =>
    Object.fromEntries(eveningRows(st.evening ?? null, st.players).map((r) => [r.bot ? 'KI' : r.name, r.hearts]));

  it('nicht an sich selbst, nicht an eine KI, nur an Zeilen des Abends, umsetzen und zurücknehmen', () => {
    const st = party();
    const bot = st.players.find((p) => p.bot)!;
    expect(act(st, G, { type: 'heart', to: G })).toEqual({ e: 'heart.self' });
    expect(act(st, G, { type: 'heart', to: bot.id })).toEqual({ e: 'heart.bot' });
    expect(act(st, G, { type: 'heart', to: 'p-niemand' })).toEqual({ e: 'heart.unknown' });
    expect(act(st, G, { type: 'heart', to: 5 as never })).toEqual({ e: 'heart.unknown' });
    // KIs vergeben keins
    expect(act(st, bot.id, { type: 'heart', to: G })).toBeNull();
    expect(act(st, G, { type: 'heart', to: 'h-app' })).toBeNull();
    expect(act(st, 'p-0000000000c2', { type: 'heart', to: 'h-app' })).toBeNull();
    expect(hearts(st)).toEqual({ Appwirt: 2, Browsergast: 0, Ben: 0, KI: 0 });
    expect(act(st, G, { type: 'heart', to: 'p-0000000000c2' })).toBeNull();
    expect(act(st, 'p-0000000000c2', { type: 'heart', to: null })).toBeNull();
    expect(hearts(st)).toEqual({ Appwirt: 0, Browsergast: 0, Ben: 1, KI: 0 });
    expect(myHeart(st.evening ?? null, st.players, G)).toBe('p-0000000000c2');
    // Auch mitten in der Partie
    expect(act(st, 'h-app', { type: 'start' }, rngF(10))).toBeNull();
    expect(act(st, 'h-app', { type: 'heart', to: G })).toBeNull();
  });

  it('wer geht, behält bekommene Herzen, das eigene verfällt und lebt beim Wiederkommen nicht auf', () => {
    const st = party();
    act(st, G, { type: 'heart', to: 'p-0000000000c2' });
    act(st, 'p-0000000000c2', { type: 'heart', to: G });
    act(st, 'h-app', { type: 'heart', to: 'p-0000000000c2' });
    // Ben geht in der Lobby, sein Herz zählt nicht mehr, seine zwei bleiben
    removePlayer(st, 'p-0000000000c2');
    expect(hearts(st)).toEqual({ Appwirt: 0, Browsergast: 0, Ben: 2, KI: 0 });
    expect(act(st, G, { type: 'heart', to: 'p-0000000000c2' })).toBeNull();
    // Er kommt über einen neuen Platz zurück: Zeile und Herzen wandern mit, sein altes Herz nicht
    expect(addPlayer(st, 'p-0000000000c3', 'Ben')).toBeNull();
    expect(hearts(st)).toEqual({ Appwirt: 0, Browsergast: 0, Ben: 2, KI: 0 });
    expect(st.evening?.hearts).toEqual({ [G]: 'p-0000000000c3', 'h-app': 'p-0000000000c3' });
    // Mitten in der Partie gehen: Die Zeile löst sich, die Herzen gehen mit, die KI bekommt keins
    expect(act(st, 'h-app', { type: 'start' }, rngF(11))).toBeNull();
    countGame(st, st.game, null, []);
    quitPlayer(st, 'p-0000000000c3');
    expect(st.evening?.hearts).toEqual({ [G]: 'p-0000000000c3~2', 'h-app': 'p-0000000000c3~2' });
    expect(act(st, G, { type: 'heart', to: 'p-0000000000c3' })).toEqual({ e: 'heart.bot' });
  });

  it('bleibt im Speicher und beim Gastgeberwechsel, krumme Herzen fallen weg', () => {
    const st = party();
    act(st, G, { type: 'heart', to: 'h-app' });
    const lobby = lobbyFromView(viewFor(st, G), G);
    expect(lobby.evening?.hearts).toEqual({ [G]: 'h-app' });
    expect(
      asEvening({ since: 0, games: 0, rows: [{ id: 'a', name: 'A', g: {} }], hearts: { x: 'a', y: 'b', z: 3 } })
        ?.hearts,
    ).toEqual({ x: 'a' });
  });
});

it('asEvening begrenzt die Momente je Zeile, sonst bläht ein umgebauter Gastgeber den Stand bei der Übergabe auf', () => {
  const viele = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`m${i}`, i]));
  const row = (mo: object) => asEvening({ since: 1, games: 1, rows: [{ id: 'a', name: 'A', g: {}, mo }] })!.rows[0].mo!;
  expect(Object.keys(row(viele))).toHaveLength(40);
  expect(row({ ['x'.repeat(13)]: 1, hundert: 2, krumm: 1.5 })).toEqual({ hundert: 2 });
});
