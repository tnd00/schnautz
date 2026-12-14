import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { openGuard, setOpenGuard } from '../../src/game/open-guard';
import { helloSeat, kickSeat, markStranger, openSeats, seatGuest } from '../../src/game/seats';
import { toBot } from '../../src/game/flow';
import { addBot, addPlayer, newState } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, rngF } from './helpers';

const GOOD = 'Gut gespielt!';
const guard = {
  chat: (t: string) => t === GOOD,
  phrase: () => undefined,
  names: (st: State) => st.players.every((p) => p.name !== 'Böse'),
  hello: () => null,
};

function lobby(n: number): State {
  const st = newState('h', 'Host');
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  return st;
}

const chats = (st: State) => st.log.filter((e) => e.k === 'chat');

afterEach(() => setOpenGuard(null));

describe('Offene Tische: Chat nur mit Kurzsprüchen', () => {
  it('ohne Wächter lehnt der offene Tisch jeden Chat ab', () => {
    const st = lobby(2);
    st.rules.open = true;
    expect(openGuard()).toBeNull();
    expect(codeOf(act(st, 'p1', { type: 'chat', text: 'hi' }))).toBe('open.chat');
    expect(chats(st)).toHaveLength(0);
  });

  it('mit Wächter gehen nur Kurzsprüche durch', () => {
    const st = lobby(2);
    st.rules.open = true;
    setOpenGuard(guard);
    expect(codeOf(act(st, 'p1', { type: 'chat', text: 'du Depp' }))).toBe('open.chat');
    expect(act(st, 'p1', { type: 'chat', text: GOOD })).toBeNull();
    expect(chats(st).map((e) => e.text)).toEqual([GOOD]);
  });

  it('KI darf frei reden, ein Mensch nicht per bot-Flag', () => {
    const rng = rngF(1);
    const st = lobby(2);
    addBot(st, rng);
    st.rules.open = true;
    setOpenGuard(guard);
    const bot = st.players.find((p) => p.bot)!;
    expect(act(st, bot.id, { type: 'chat', text: 'Na, schon nervös?', bot: true })).toBeNull();
    expect(codeOf(act(st, 'p1', { type: 'chat', text: 'frei', bot: true }))).toBe('open.chat');
    expect(chats(st)).toHaveLength(1);
  });

  it('privater Tisch bleibt wie heute', () => {
    const st = lobby(2);
    expect(st.rules.open).toBe(false);
    expect(act(st, 'p1', { type: 'chat', text: 'frei wie immer' })).toBeNull();
    expect(chats(st)).toHaveLength(1);
  });
});

describe('Offene Tische: Schalter', () => {
  it('geht ohne Wächter nicht an', () => {
    const st = lobby(2);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: true } }))).toBe('open.names');
    expect(st.rules.open).toBe(false);
  });

  it('geht nicht an, solange ein Name am Tisch nicht passt', () => {
    const st = lobby(1);
    addPlayer(st, 'p1', 'Böse');
    setOpenGuard(guard);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: true } }))).toBe('open.names');
    expect(st.rules.open).toBe(false);
  });

  it('geht mit passenden Namen an und wieder aus, nur in der Lobby', () => {
    const rng = rngF(2);
    const st = lobby(1);
    setOpenGuard(guard);
    expect(act(st, 'h', { type: 'rules', rules: { open: true } })).toBeNull();
    expect(st.rules.open).toBe(true);
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(st.rules.open).toBe(false);
    act(st, 'h', { type: 'rules', rules: { open: true } });
    addBot(st, rng);
    act(st, 'h', { type: 'start' }, rng);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: false } }))).toBe('any.lobbyOnly');
    expect(st.rules.open).toBe(true);
  });

  it('W66: bleibt offen, sobald ein Fremder kam, andere Regeln gehen weiter', () => {
    const st = lobby(2);
    setOpenGuard(guard);
    act(st, 'h', { type: 'rules', rules: { open: true } });
    // Wer vor dem Aufmachen saß, zählt nicht, fremd ist nur, wer aus der Liste kam (W70, hostHello mit ot)
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
    expect('err' in seatGuest(st, 'p-0123456789ab', 'Fremd', 'f'.repeat(16))).toBe(false);
    expect(viewFor(st, 'h').rules.locked).toBeUndefined();
    markStranger(
      st,
      st.players.find((p) => p.id === 'p-0123456789ab')!,
    );
    expect(viewFor(st, 'h').rules.locked).toBe(true);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { open: false } }))).toBe('open.locked');
    expect(st.rules.open).toBe(true);
    st.players[0].cosm = { design: 'sticker', vis: true };
    expect(act(st, 'h', { type: 'rules', rules: { lives: 4 } })).toBeNull();
    expect(st.rules.open).toBe(true);
  });

  it('beim Aufmachen verschwindet freier Chat von vorher, KI-Sprüche bleiben', () => {
    const rng = rngF(5);
    const st = lobby(2);
    addBot(st, rng);
    const bot = st.players.find((p) => p.bot)!;
    act(st, 'p1', { type: 'chat', text: 'privater Kram' });
    act(st, bot.id, { type: 'chat', text: 'Na, schon nervös?', bot: true });
    setOpenGuard(guard);
    expect(act(st, 'h', { type: 'rules', rules: { open: true } })).toBeNull();
    expect(chats(st).map((e) => e.text)).toEqual(['Na, schon nervös?']);
  });
});

describe('Offene Tische: freie Plätze', () => {
  const fits = (st: State): boolean => !('err' in seatGuest(structuredClone(st), 'p-0123456789ab', 'Neu'));

  it('openSeats stimmt mit seatGuest überein', () => {
    const rng = rngF(3);
    const cases: State[] = [];
    const a = lobby(3);
    cases.push(a);
    const full = lobby(4);
    cases.push(full);
    const withBots = lobby(2);
    act(withBots, 'h', { type: 'rules', rules: { fill: true } }, rng);
    act(withBots, 'h', { type: 'start' }, rng);
    cases.push(withBots);
    const noBots = lobby(2);
    act(noBots, 'h', { type: 'rules', rules: { seats: 2 } }, rng);
    act(noBots, 'h', { type: 'start' }, rng);
    cases.push(noBots);
    const lobbyBots = lobby(2);
    addBot(lobbyBots, rng);
    addBot(lobbyBots, rng);
    cases.push(lobbyBots);
    expect(cases.map(openSeats)).toEqual([1, 0, 2, 0, 2]);
    for (const st of cases) expect(openSeats(st) > 0).toBe(fits(st));
  });
});

describe('Offene Tische: Rauswerfen und Gerätekennung', () => {
  const DH = 'ab'.repeat(8);

  it('Rauswerfen in der Lobby sperrt auch dh', () => {
    const st = lobby(2);
    st.players[1].dh = DH;
    expect(kickSeat(st, 'h', 'p1')).toBeNull();
    expect(st.ban).toContain(DH);
  });

  it('in der Partie wirft niemand raus, auch der Gastgeber nicht', () => {
    const rng = rngF(4);
    for (const open of [false, true]) {
      const st = lobby(3);
      st.rules.open = open;
      act(st, 'h', { type: 'start' }, rng);
      expect(codeOf(act(st, 'h', { type: 'kick', id: 'p1' }))).toBe('any.lobbyOnly');
      expect(st.players.some((p) => p.id === 'p1' && !p.bot)).toBe(true);
    }
  });

  it('dh steht an jedem Tisch in der Ansicht (W34)', () => {
    const st = lobby(2);
    st.players.forEach((p, i) => (p.dh = String(i).repeat(16)));
    expect(viewFor(st, 'p1').players.map((p) => p.dh)).toEqual(['0'.repeat(16), '1'.repeat(16)]);
    st.rules.open = true;
    expect(viewFor(st, 'p1').players.map((p) => p.dh)).toEqual(['0'.repeat(16), '1'.repeat(16)]);
  });
});

describe('Offene Tische: Platz per Namen nur mit demselben Gerät', () => {
  const A = 'aa'.repeat(8);
  const B = 'bb'.repeat(8);
  const id = (r: ReturnType<typeof seatGuest>) => ('id' in r ? r.id : null);

  function offline(open: boolean): State {
    const st = lobby(1);
    st.rules.open = open;
    expect(id(seatGuest(st, 'p-00000000aaaa', 'Lena', A))).toBe('p-00000000aaaa');
    st.players[1].dh = A;
    st.players[1].online = false;
    return st;
  }

  it('offline sitzender Platz: fremdes Gerät bekommt ihn nicht, dasselbe schon', () => {
    expect(id(seatGuest(offline(true), 'p-00000000bbbb', 'lena', B))).not.toBe('p-00000000aaaa');
    expect(id(seatGuest(offline(true), 'p-00000000bbbb', 'lena', undefined))).not.toBe('p-00000000aaaa');
    expect(id(seatGuest(offline(true), 'p-00000000cccc', 'Lena', A))).toBe('p-00000000aaaa');
  });

  it('privater Tisch: der Name reicht wie bisher', () => {
    expect(id(seatGuest(offline(false), 'p-00000000bbbb', 'lena', B))).toBe('p-00000000aaaa');
  });

  it('verlassener Platz in der Partie: Zurückholen nur mit demselben Gerät, dh bleibt beim Gehen', () => {
    const rng = rngF(6);
    const st = offline(true);
    st.players[1].online = true;
    act(st, 'h', { type: 'start' }, rng);
    toBot(st, 'p-00000000aaaa');
    expect(st.players[1].dh).toBe(A);
    const keys = {};
    const fresh = () => 'p-00000000dddd';
    expect(helloSeat(st, keys, {}, 'p-00000000aaaa', 'k', 'Lena', fresh, B)).toEqual({
      k: 'take',
      pid: 'p-00000000aaaa',
    });
    expect(helloSeat(st, keys, {}, 'p-00000000aaaa', 'k', 'Lena', fresh, A)).toEqual({
      k: 'reclaim',
      pid: 'p-00000000aaaa',
    });
  });
});
