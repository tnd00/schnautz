/* W27 Gastgeber-Wechsel und W28 Lobby zum Mitmachen: Spiellogik ohne Netz. */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { CB_CLOCK } from '../../src/game/cabo';
import { LOBBY_CHAT_MAX } from '../../src/game/constants';
import { lobbyFromView, toBot } from '../../src/game/flow';
import { setReign } from '../../src/game/games';
import { seatGuest, setHost, successorOf, takeSeat } from '../../src/game/seats';
import { addBot, addPlayer, migrate, newState, pIdx } from '../../src/game/state';
import type { LogEntry, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { logText, persp } from '../../src/content/texts/log';
import { rngF } from './helpers';

const seat = (st: State, id: string) => st.players[pIdx(st, id)];
const last = (st: State) => st.log.at(-1) as LogEntry;

/** Gastgeber h, dann Mia, KI, Tom */
function table(): State {
  const st = newState('h', 'Lena');
  addPlayer(st, 'p-mia', 'Mia');
  addBot(st, rngF(1));
  addPlayer(st, 'p-tom', 'Tom');
  return st;
}

afterEach(() => {
  CB_CLOCK.now = null;
});

describe('W27 Reihenfolge am Tisch (since)', () => {
  it('zählt bei jedem neuen Platz weiter, keine Uhrzeit', () => {
    const st = table();
    expect(st.players.map((p) => p.since)).toEqual([1, 2, 3, 4]);
    expect(st.seq).toBe(4);
  });

  it('wer einen KI-Platz übernimmt, ist neu da, wer zurückholt, behält seinen Wert', () => {
    const st = table();
    const bot = st.players.find((p) => p.bot)!;
    takeSeat(st, bot.id, 'Ida');
    expect(seat(st, bot.id).since).toBe(5);
    st.phase = 'play';
    toBot(st, 'p-mia');
    const back = seatGuest(st, 'p-x', 'Mia');
    expect(back).toEqual({ id: 'p-mia' });
    expect(seat(st, 'p-mia').since).toBe(2);
  });

  it('trägt since in alten Ständen nach der Reihenfolge nach', () => {
    const st = table();
    st.players.forEach((p) => delete p.since);
    delete st.seq;
    migrate(st);
    expect(st.players.map((p) => p.since)).toEqual([1, 2, 3, 4]);
    st.rules.seats = 6;
    addPlayer(st, 'p-neu', 'Neu');
    expect(seat(st, 'p-neu').since).toBe(5);
  });
});

describe('W27 successorOf', () => {
  it('nimmt den Menschen, der am längsten da ist, ohne KI, offline oder weg', () => {
    const st = table();
    expect(successorOf(st)).toBe('p-mia');
    seat(st, 'p-mia').online = false;
    expect(successorOf(st)).toBe('p-tom');
    seat(st, 'p-mia').online = true;
    seat(st, 'p-mia').away = true;
    expect(successorOf(st)).toBe('p-tom');
    seat(st, 'p-tom').bot = true;
    expect(successorOf(st)).toBeNull();
  });

  it('zählt since, nicht die Reihenfolge in players, und lässt `without` aus', () => {
    const st = table();
    seat(st, 'p-tom').since = 0;
    expect(successorOf(st)).toBe('p-tom');
    expect(successorOf(st, 'p-tom')).toBe('h');
  });

  it('geht auch auf einer Ansicht', () => {
    const st = table();
    expect(successorOf(viewFor(st, 'p-tom'), 'h')).toBe('p-mia');
  });
});

describe('W27 setHost und Aktion host', () => {
  it('schreibt den Gastgeber um und loggt alten Namen und Grund', () => {
    const st = table();
    setHost(st, 'p-mia', 'leave');
    expect(st.host).toBe('p-mia');
    expect(last(st)).toMatchObject({ k: 'host', p: 'p-mia', name: 'Mia', from: 'h', fn: 'Lena', why: 'leave' });
  });

  it('gibt von Hand weiter, auch mitten in der Partie', () => {
    const st = table();
    expect(act(st, 'h', { type: 'start' }, rngF(2))).toBeNull();
    const hands = structuredClone(st.hands);
    expect(act(st, 'h', { type: 'host', id: 'p-tom' })).toBeNull();
    expect(st.host).toBe('p-tom');
    expect(last(st)).toMatchObject({ k: 'host', p: 'p-tom', from: 'h', why: 'hand' });
    expect(st.hands).toEqual(hands);
    // Der alte Gastgeber ist jetzt Gast
    expect(act(st, 'h', { type: 'host', id: 'h' })).toEqual({ e: 'any.hostOnly' });
  });

  it('lehnt mit Codes ab', () => {
    const st = table();
    const bot = st.players.find((p) => p.bot)!;
    expect(act(st, 'p-mia', { type: 'host', id: 'p-tom' })).toEqual({ e: 'any.hostOnly' });
    expect(act(st, 'h', { type: 'host', id: 'h' })).toEqual({ e: 'host.self' });
    expect(act(st, 'h', { type: 'host', id: bot.id })).toEqual({ e: 'host.bot' });
    expect(act(st, 'h', { type: 'host', id: 'p-weg' })).toEqual({ e: 'host.unknown' });
    seat(st, 'p-tom').online = false;
    expect(act(st, 'h', { type: 'host', id: 'p-tom' })).toEqual({ e: 'host.offline' });
    expect(st.host).toBe('h');
  });

  it('meldet den Wechsel ohne Geschlecht und aus jedem Blickwinkel', () => {
    const st = table();
    const text = (me: string) => {
      const t = persp({
        me,
        game: st.game,
        name: (id, fb) => st.players.find((p) => p.id === id)?.name ?? fb ?? 'Jemand',
        wrap: String,
        esc: String,
        card: String,
      });
      return logText(t, last(st))?.[1] ?? '';
    };
    setHost(st, 'p-mia', 'hand');
    expect(text('p-tom')).toContain('Mia übernimmt den Tisch von Lena.');
    expect(text('p-mia')).toContain('Du übernimmst den Tisch von Lena.');
    expect(text('h')).toContain('Mia übernimmt den Tisch von dir.');
    setHost(st, 'p-tom', 'leave');
    expect(text('p-tom')).toContain('Mia ist gegangen. Du übernimmst den Tisch.');
    setHost(st, 'h', 'lost');
    expect(text('p-mia')).toContain('Die Verbindung zu Tom ist weg. Lena übernimmt den Tisch.');
  });
});

describe('W27 lobbyFromView', () => {
  it('baut aus der letzten Ansicht eine Lobby mit gleichen Plätzen, Regeln und Bilanz', () => {
    const st = table();
    act(st, 'h', { type: 'rules', rules: { lives: 5, turnSecs: 0 } });
    act(st, 'h', { type: 'game', game: 'shithead' });
    seat(st, 'p-mia').stats = { shithead: { games: 3, wins: 2 } };
    setReign(st, 'shithead', 'p-mia', 'p-tom');
    expect(act(st, 'h', { type: 'start' }, rngF(3))).toBeNull();
    const v = viewFor(st, 'p-mia');

    const ns = lobbyFromView(v, 'p-mia');
    expect(ns.phase).toBe('lobby');
    expect(ns.host).toBe('p-mia');
    expect(ns.game).toBe('shithead');
    expect(ns.rules.lives).toBe(5);
    expect(ns.players.map((p) => p.id)).toEqual(st.players.map((p) => p.id));
    expect(ns.players.map((p) => p.name)).toEqual(st.players.map((p) => p.name));
    expect(ns.players.map((p) => !!p.bot)).toEqual(st.players.map((p) => !!p.bot));
    expect(seat(ns, 'p-mia').stats?.shithead).toEqual({ games: 3, wins: 2 });
    expect(ns.reigns?.shithead).toMatchObject({ win: 'p-mia', lose: 'p-tom' });
    // Nur der Nachfolger und die KIs sind verbunden, der alte Gastgeber bleibt offline auf seinem Platz
    expect(ns.players.filter((p) => p.online).map((p) => p.id)).toEqual(
      st.players.filter((p) => p.bot || p.id === 'p-mia').map((p) => p.id),
    );
    expect(seat(ns, 'h')).toMatchObject({ online: false });
    expect(seat(ns, 'h').bot).toBeUndefined();
    expect(ns.sh).toBeNull();
    expect(ns.hands).toEqual({});
    expect(last(ns)).toMatchObject({ k: 'host', p: 'p-mia', from: 'h', why: 'lost' });
    // Der neue Gastgeber kann gleich eine neue Partie starten, die Platz-IDs bleiben
    expect(act(ns, 'p-mia', { type: 'start' }, rngF(4))).toBeNull();
  });

  it('zählt since weiter, neue Gäste kommen hinten an', () => {
    const v = viewFor(table(), 'p-tom');
    const ns = lobbyFromView(v, 'p-tom');
    ns.rules.seats = 6;
    addPlayer(ns, 'p-neu', 'Neu');
    expect(seat(ns, 'p-neu').since).toBe(5);
    expect(successorOf(ns)).toBe('p-neu');
  });
});

describe('W28 Abstimmen', () => {
  it('eine Stimme je Platz, null nimmt sie zurück, die Ansicht trägt sie', () => {
    const st = table();
    expect(act(st, 'p-mia', { type: 'vote', game: 'durak' })).toBeNull();
    expect(act(st, 'p-tom', { type: 'vote', game: 'durak' })).toBeNull();
    expect(act(st, 'p-mia', { type: 'vote', game: 'cabo' })).toBeNull();
    expect(st.votes).toEqual({ 'p-mia': 'cabo', 'p-tom': 'durak' });
    expect(viewFor(st, 'p-tom').votes).toEqual({ 'p-mia': 'cabo', 'p-tom': 'durak' });
    // Wählen tut weiter der Gastgeber
    expect(st.game).toBe('schnautz');
    act(st, 'p-mia', { type: 'vote', game: null });
    act(st, 'p-tom', { type: 'vote', game: null });
    expect(st.votes).toBeUndefined();
  });

  it('nur Menschen, nur bekannte Spiele, nicht am festen offenen Tisch, auch während der Partie (W41)', () => {
    const st = table();
    const bot = st.players.find((p) => p.bot)!;
    expect(act(st, bot.id, { type: 'vote', game: 'durak' })).toBeNull();
    expect(act(st, 'p-mia', { type: 'vote', game: 'skat' as never })).toEqual({ e: 'any.unknown' });
    expect(st.votes).toBeUndefined();
    st.rules.open = true;
    st.rules.fixed = true;
    expect(act(st, 'p-mia', { type: 'vote', game: 'durak' })).toEqual({ e: 'vote.fixed', a: { g: 'schnautz' } });
    st.rules.open = false;
    act(st, 'p-mia', { type: 'vote', game: 'durak' });
    expect(act(st, 'h', { type: 'start' }, rngF(5))).toBeNull();
    expect(st.votes).toBeUndefined();
    expect(act(st, 'p-mia', { type: 'vote', game: 'durak' })).toBeNull();
    expect(st.votes).toEqual({ 'p-mia': 'durak' });
  });

  it('wer geht oder rausfliegt, nimmt die Stimme mit', () => {
    const st = table();
    act(st, 'p-mia', { type: 'vote', game: 'durak' });
    act(st, 'p-tom', { type: 'vote', game: 'cabo' });
    act(st, 'h', { type: 'kick', id: 'p-tom' });
    expect(st.votes).toEqual({ 'p-mia': 'durak' });
    seat(st, 'p-mia').online = false;
    act(st, 'h', { type: 'rmbot', id: 'p-mia' });
    expect(st.votes).toBeUndefined();
  });
});

describe('W28 Chat, Reaktionen und Würfe in der Lobby', () => {
  it('kürzt in der Lobby auf 120 Zeichen, am Tisch bleibt es bei 240', () => {
    const st = table();
    act(st, 'p-mia', { type: 'chat', text: 'x'.repeat(300) });
    expect(last(st)).toMatchObject({ k: 'chat', text: 'x'.repeat(LOBBY_CHAT_MAX) });
    act(st, 'h', { type: 'start' }, rngF(6));
    act(st, 'p-mia', { type: 'chat', text: 'y'.repeat(300) });
    expect(last(st)).toMatchObject({ k: 'chat', text: 'y'.repeat(240) });
  });

  it('filtert wie bei Namen, in der Lobby und seit W88 auch in der Partie', () => {
    const st = table();
    for (const phase of ['lobby', 'play']) {
      if (phase === 'play') act(st, 'h', { type: 'start' }, rngF(7));
      expect(st.phase === 'lobby').toBe(phase === 'lobby');
      const n = st.n;
      for (const pid of ['h', 'p-mia'])
        expect(act(st, pid, { type: 'chat', text: 'du H u r e n s o h n' })).toEqual({ e: 'chat.word' });
      expect(st.n).toBe(n);
      expect(act(st, 'p-mia', { type: 'chat', text: 'Erst mal ein Schinkenbrot.' })).toBeNull();
      expect(act(st, 'p-mia', { type: 'chat', text: 'Wer spielt Durak mit?' })).toBeNull();
      expect(last(st)).toMatchObject({ k: 'chat', text: 'Wer spielt Durak mit?' });
    }
  });

  it('am offenen Tisch bleibt es bei Kurzsprüchen', () => {
    const st = table();
    st.rules.open = true;
    expect(act(st, 'p-mia', { type: 'chat', text: 'hallo' })).toEqual({ e: 'open.chat' });
  });

  it('trägt die Zeit des Gastgebers, ohne Uhr fehlt sie', () => {
    const st = table();
    act(st, 'p-mia', { type: 'chat', text: 'ohne' });
    expect(last(st)).not.toHaveProperty('at');
    CB_CLOCK.now = () => 1234;
    act(st, 'p-mia', { type: 'chat', text: 'mit' });
    expect(last(st)).toMatchObject({ k: 'chat', text: 'mit', at: 1234 });
  });

  it('Reaktionen und Würfe gehen schon in der Lobby, Klänge nicht', () => {
    const st = table();
    expect(act(st, 'p-mia', { type: 'emote', e: '😂' })).toBeNull();
    expect(last(st)).toMatchObject({ k: 'emote', p: 'p-mia' });
    expect(act(st, 'p-mia', { type: 'toss', item: 'tomato', to: 'h' })).toBeNull();
    expect(last(st)).toMatchObject({ k: 'toss', p: 'p-mia', to: 'h', item: 'tomato' });
    const n = st.log.length;
    act(st, 'p-mia', { type: 'sound', s: 'horn' });
    expect(st.log.length).toBe(n);
  });
});
