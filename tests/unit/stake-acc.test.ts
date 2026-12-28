/*
 * W37: Grundeinsatz am offenen Tisch (`rules.stake`) und Konto-Kennung je Platz (`Player.acc`). Der Einsatz kommt
 * mit dem Aufmachen und bleibt fest, fremde Kennungen stehen erst ab dem Start in der Ansicht. Ohne Einsatz nennt
 * niemand sein Konto.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { toBot } from '../../src/game/flow';
import { setOpenGuard } from '../../src/game/open-guard';
import { resultOf } from '../../src/game/result';
import { helloSeat, openSeats, reclaimSeat, seatGuest, setHost, takeSeat } from '../../src/game/seats';
import { addBot, addPlayer, migrate, newState, sanitizeRules } from '../../src/game/state';
import type { State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { adoptOk } from '../../src/net/host';
import { asSavedHost, isView } from '../../src/net/protocol';
import { begin, codeOf, rngF, seal } from './helpers';

const guard = { chat: () => true, phrase: () => undefined, names: () => true, hello: () => null };
afterEach(() => setOpenGuard(null));

const A = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const B = 'FFFFFFFF-1111-4222-8333-444444444444';
const seat = (st: State, id: string) => st.players.find((p) => p.id === id)!;

function openTable(stake?: number): State {
  const st = newState('h', 'Host');
  setOpenGuard(guard);
  expect(act(st, 'h', { type: 'rules', rules: { open: true, ...(stake ? { stake } : {}) } })).toBeNull();
  return st;
}

describe('W37 Einsatz', () => {
  it('sanitizeRules nimmt nur die sechs Werte und nur am offenen Tisch', () => {
    expect(sanitizeRules({ open: true, stake: 400 }).stake).toBe(400);
    expect(sanitizeRules({ open: true, stake: 300 }).stake).toBeUndefined();
    expect(sanitizeRules({ open: true, stake: '400' }).stake).toBeUndefined();
    expect(sanitizeRules({ stake: 400 }).stake).toBeUndefined();
    expect(sanitizeRules({ lives: 2 }, sanitizeRules({ open: true, stake: 3200 })).stake).toBe(3200);
  });

  it('kommt mit dem Aufmachen und bleibt danach fest', () => {
    const st = openTable(800);
    expect(st.rules.stake).toBe(800);
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { stake: 100 } }))).toBe('stake.fixed');
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { stake: null } as never }))).toBe('stake.fixed');
    expect(st.rules.stake).toBe(800);
    // Derselbe Wert und andere Regeln gehen (Sonderregeln am offenen Tisch nur mit Premium, W62)
    st.players[0].cosm = { design: 'sticker', vis: true };
    expect(act(st, 'h', { type: 'rules', rules: { stake: 800, lives: 2 } })).toBeNull();
    expect(act(st, 'h', { type: 'rules', rules: { turnSecs: 30 } })).toBeNull();
    expect(st.rules.stake).toBe(800);
  });

  it('ohne Einsatz aufgemacht bleibt er weg, nachreichen geht nicht', () => {
    const st = openTable();
    expect(st.rules.stake).toBeUndefined();
    expect(codeOf(act(st, 'h', { type: 'rules', rules: { stake: 200 } }))).toBe('stake.fixed');
  });

  it('privat gibt es keinen, zu schalten räumt ihn', () => {
    const st = newState('h', 'Host');
    expect(act(st, 'h', { type: 'rules', rules: { stake: 200 } })).toBeNull();
    expect(st.rules.stake).toBeUndefined();
    const o = openTable(1600);
    expect(act(o, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(o.rules.stake).toBeUndefined();
  });

  it('eine private Party geht um Coins auf: „Bereit“ fällt bei allen, ohne Konto beginnt nichts, zurück auf privat ohne', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'a', 'Anna');
    setOpenGuard(guard);
    for (const id of ['h', 'a']) expect(act(st, id, { type: 'ready' })).toBeNull();
    expect(st.players.map((p) => p.ready)).toEqual([true, true]);
    expect(act(st, 'h', { type: 'rules', rules: { open: true, stake: 100 } })).toBeNull();
    expect(st.rules.stake).toBe(100);
    expect(st.players.map((p) => p.ready)).toEqual([false, false]);
    expect(codeOf(act(st, 'a', { type: 'ready' }))).toBe('stake.noAcc');
    expect(codeOf(act(st, 'h', { type: 'start' }))).toBe('stake.noAcc');
    expect(st.phase).toBe('lobby');
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(st.rules.stake).toBeUndefined();
  });

  it('migrate wirft krumme Einsätze und Einsätze ohne offenen Tisch weg', () => {
    const st = openTable(400);
    st.rules.stake = 401;
    migrate(st);
    expect(st.rules.stake).toBeUndefined();
    st.rules.open = false;
    st.rules.stake = 400;
    migrate(st);
    expect(st.rules.stake).toBeUndefined();
  });
});

describe('W37 Konto-Kennung', () => {
  function table(): State {
    const st = openTable(400);
    addPlayer(st, 'a', 'Anna');
    addPlayer(st, 'b', 'Ben');
    return st;
  }

  it('setzt sie am eigenen Platz klein geschrieben, ohne Logeintrag', () => {
    const st = table();
    const n = st.log.length;
    expect(act(st, 'a', { type: 'acc', id: B })).toBeNull();
    expect(seat(st, 'a').acc).toBe(B.toLowerCase());
    expect(st.log.length).toBe(n);
    expect(act(st, 'a', { type: 'acc', id: null })).toBeNull();
    expect(seat(st, 'a').acc).toBeUndefined();
  });

  it('lehnt Krummes ab, KI-Plätze und Fremde bekommen keine', () => {
    const st = table();
    expect(codeOf(act(st, 'a', { type: 'acc', id: 'nope' }))).toBe('any.unknown');
    expect(codeOf(act(st, 'a', { type: 'acc', id: 42 } as never))).toBe('any.unknown');
    expect(codeOf(act(st, 'x', { type: 'acc', id: A }))).toBe('any.notSeated');
    seat(st, 'b').bot = true;
    expect(act(st, 'b', { type: 'acc', id: A })).toBeNull();
    expect(seat(st, 'b').acc).toBeUndefined();
  });

  it('fremde Kennungen erst ab dem Start, die eigene immer', () => {
    const st = table();
    act(st, 'h', { type: 'acc', id: A });
    act(st, 'a', { type: 'acc', id: B });
    const accs = (v: View) => v.players.map((p) => p.acc ?? null);
    expect(accs(viewFor(st, 'a'))).toEqual([null, B.toLowerCase(), null]);
    expect(accs(viewFor(st, 'h'))).toEqual([A, null, null]);
    for (const phase of ['play', 'end', 'over'] as const) {
      st.phase = phase;
      expect(accs(viewFor(st, 'b')), phase).toEqual([A, B.toLowerCase(), null]);
    }
  });

  it('ohne Einsatz steht an keinem Platz eine, weder im Stand noch in Ansicht und Ergebnis', () => {
    const st = newState('h', 'Host');
    addPlayer(st, 'a', 'Anna');
    expect(act(st, 'a', { type: 'acc', id: B })).toBeNull();
    expect(seat(st, 'a')).not.toHaveProperty('acc');
    // Auch ein Stand von früher, in dem noch eine steht, gibt sie nicht weiter und verliert sie beim Laden
    seat(st, 'a').acc = A;
    const old = structuredClone(st);
    migrate(old);
    expect(seat(old, 'a')).not.toHaveProperty('acc');
    st.phase = 'over';
    st.winner = 'h';
    expect(JSON.stringify(viewFor(st, 'h'))).not.toContain(A);
    expect(resultOf(viewFor(st, 'h'), 'ABCDE')?.ranking.some((r) => r.acc)).toBe(false);
  });

  it('wird der Tisch privat, geht mit dem Einsatz auch das Konto', () => {
    const st = table();
    act(st, 'h', { type: 'acc', id: A });
    act(st, 'a', { type: 'acc', id: B });
    expect(act(st, 'h', { type: 'rules', rules: { open: false } })).toBeNull();
    expect(st.rules.stake).toBeUndefined();
    expect(st.players.some((p) => p.acc)).toBe(false);
  });

  it('bleibt bei KI-Übernahme und Rückkehr, ein neuer Mensch auf dem Platz startet ohne', () => {
    const st = table();
    act(st, 'a', { type: 'acc', id: A });
    toBot(st, 'a');
    expect(seat(st, 'a').acc).toBe(A);
    reclaimSeat(st, 'a');
    expect(seat(st, 'a').acc).toBe(A);
    toBot(st, 'a');
    takeSeat(st, 'a', 'Neu');
    expect(seat(st, 'a').acc).toBeUndefined();
  });

  it('übersteht Speichern und Übergabe (asSavedHost) und die Prüfung der Ansicht', () => {
    const st = table();
    act(st, 'a', { type: 'acc', id: A });
    const saved = asSavedHost(
      JSON.parse(JSON.stringify({ me: 'h', name: 'Host', code: 'ABCDE', st, keys: {}, ts: 1 })),
    );
    expect(saved?.st.players.find((p) => p.id === 'a')?.acc).toBe(A);
    const v = JSON.parse(JSON.stringify(viewFor(st, 'a')));
    expect(isView(v) && v.players[1].acc).toBe(A);
  });

  it('migrate wirft krumme Kennungen weg', () => {
    const st = table();
    seat(st, 'a').acc = 'kaputt';
    seat(st, 'b').acc = A;
    migrate(st);
    expect(seat(st, 'a').acc).toBeUndefined();
    expect(seat(st, 'b').acc).toBe(A);
  });

  it('resultOf trägt die Kennung je Platz in der Wertung, wenn bekannt', () => {
    const st = table();
    st.game = 'schnautz';
    act(st, 'h', { type: 'acc', id: A });
    act(st, 'b', { type: 'acc', id: B });
    st.phase = 'over';
    st.winner = 'h';
    seat(st, 'a').out = seat(st, 'b').out = true;
    seat(st, 'a').outRound = 1;
    seat(st, 'b').outRound = 2;
    const r = resultOf(viewFor(st, 'a'), 'ABCDE');
    expect(r?.ranking).toEqual([
      { id: 'h', place: 1, acc: A },
      { id: 'b', place: 2, acc: B.toLowerCase() },
      { id: 'a', place: 3 },
    ]);
  });
});

/** Offener Tisch mit Einsatz 400: Gastgeber, Anna (Gast mit Gerät und Konto A) und Ben */
function stakeTable(stake: number | undefined = 400): State {
  const st = openTable(stake);
  addPlayer(st, 'p-00000000000a', 'Anna');
  addPlayer(st, 'b', 'Ben');
  const a = seat(st, 'p-00000000000a');
  a.dh = 'aa'.repeat(8);
  expect(act(st, a.id, { type: 'acc', id: A })).toBeNull();
  return seal(st);
}
const ANNA = 'p-00000000000a';
const play = (st: State) => {
  st.game = 'schnautz';
  expect(begin(st, rngF(3))).toBeNull();
  expect(st.phase).not.toBe('lobby');
};

describe('W37 Abnahme: Kosmetik bei Übernahme', () => {
  it('takeSeat räumt die Ausrüstung samt vis, reclaimSeat behält sie', () => {
    const st = table2();
    const a = seat(st, 'a');
    a.cosm = { design: 'legacy', emote: '01', vis: true };
    toBot(st, 'a');
    reclaimSeat(st, 'a');
    expect(a.cosm).toEqual({ design: 'legacy', emote: '01', vis: true });
    toBot(st, 'a');
    takeSeat(st, 'a', 'Web');
    expect(a.cosm).toBeUndefined();
    expect(viewFor(st, 'a').players.find((p) => p.id === 'a')?.cosm).toBeUndefined();
  });
});

describe('W37 Abnahme: Konto am Tisch mit Einsatz', () => {
  it('eine Kennung nur an einem Platz, groß oder klein, auch nicht an einer KI, die jemand verlassen hat', () => {
    const st = stakeTable();
    expect(codeOf(act(st, 'b', { type: 'acc', id: A.toUpperCase() }))).toBe('acc.taken');
    expect(seat(st, 'b').acc).toBeUndefined();
    expect(act(st, 'b', { type: 'acc', id: B })).toBeNull();
    // Dieselbe Kennung am eigenen Platz noch einmal ist kein Duplikat
    expect(act(st, ANNA, { type: 'acc', id: A })).toBeNull();
    seat(st, ANNA).bot = true;
    seat(st, ANNA).left = true;
    expect(codeOf(act(st, 'h', { type: 'acc', id: A }))).toBe('acc.taken');
  });

  it('ohne Einsatz lehnt der Gastgeber nichts ab, merkt sich aber auch nichts', () => {
    const st = stakeTable(0);
    expect(st.rules.stake).toBeUndefined();
    expect(act(st, 'b', { type: 'acc', id: A })).toBeNull();
    play(st);
    expect(act(st, 'b', { type: 'acc', id: B })).toBeNull();
    expect(act(st, 'b', { type: 'acc', id: null })).toBeNull();
    expect(st.players.some((p) => p.acc)).toBe(false);
  });

  it('vom Start bis zum Ende der Partie fest: Ändern, Löschen und neu Setzen abgelehnt, Gleiches geht', () => {
    const st = stakeTable();
    play(st);
    for (const phase of ['play', 'end', 'swap', 'peek', 'choose'] as const) {
      st.phase = phase;
      expect(codeOf(act(st, ANNA, { type: 'acc', id: B })), phase).toBe('acc.locked');
      expect(codeOf(act(st, ANNA, { type: 'acc', id: null })), phase).toBe('acc.locked');
      expect(codeOf(act(st, 'b', { type: 'acc', id: B })), phase).toBe('acc.locked');
      expect(act(st, ANNA, { type: 'acc', id: A.toUpperCase() }), phase).toBeNull();
    }
    expect(seat(st, ANNA).acc).toBe(A);
    expect(seat(st, 'b').acc).toBeUndefined();
    // Am Ende der Partie wieder frei, in der Lobby sowieso
    st.phase = 'over';
    expect(act(st, 'b', { type: 'acc', id: B })).toBeNull();
    st.phase = 'lobby';
    expect(act(st, 'b', { type: 'acc', id: null })).toBeNull();
  });
});

describe('W37 Abnahme: Rückkehr an einen Platz mit Konto nur mit Schlüssel', () => {
  const KEYS = { [ANNA]: 'k-anna' };
  const DH = 'aa'.repeat(8);

  it('Lobby: offline mit gleichem Namen und Gerät gibt einen neuen Platz statt des alten', () => {
    const st = stakeTable();
    seat(st, ANNA).online = false;
    const r = seatGuest(st, 'p-0000000000ff', 'Anna', DH);
    expect(r).toEqual({ id: 'p-0000000000ff' });
    expect(seat(st, ANNA).online).toBe(false);
    // Ohne Einsatz holt Name plus Gerät den Platz wie bisher
    const free = stakeTable(0);
    seat(free, ANNA).online = false;
    expect(seatGuest(free, 'p-0000000000ff', 'Anna', DH)).toEqual({ id: ANNA });
  });

  it('Partie: den KI-Platz mit Konto holt nur der Schlüssel zurück, Fremde bekommen ihn nicht', () => {
    const st = stakeTable();
    play(st);
    toBot(st, ANNA);
    expect(seat(st, ANNA).acc).toBe(A);
    // Name und Gerät mit der Platz-ID (beide stehen in jeder Ansicht): ein frischer Beitritt
    expect(helloSeat(st, KEYS, {}, ANNA, 'k-fremd', 'Anna', () => 'p-0000000000ff', DH)).toEqual({
      k: 'new',
      pid: 'p-0000000000ff',
    });
    // Der frische Beitritt findet keinen anderen KI-Platz: die bestehende Ablehnung, der Platz bleibt
    const r = seatGuest(st, 'p-0000000000ff', 'Anna', DH);
    expect('err' in r && r.err.e).toBe('seat.fullPlaying');
    expect(seat(st, ANNA)).toMatchObject({ bot: true, acc: A });
    expect(openSeats(st)).toBe(0);
    // Mit dem Schlüssel ist es Anna
    expect(helloSeat(st, KEYS, {}, ANNA, 'k-anna', 'Anna', () => 'p-x', DH)).toEqual({ k: 'reclaim', pid: ANNA });
  });

  it('Nach der Partie: Fremde bekommen eine andere KI, ohne Einsatz holt Name plus Gerät den Platz wie bisher', () => {
    const st = stakeTable();
    addBot(st);
    const bot = st.players.at(-1)!.id;
    play(st);
    toBot(st, ANNA);
    // W100: Mitten in der Partie ist dort keine KI zu haben
    expect(openSeats(st)).toBe(0);
    st.phase = 'over';
    expect(openSeats(st)).toBe(1);
    expect(seatGuest(st, 'p-0000000000ff', 'Anna', DH)).toEqual({ id: bot });
    expect(seat(st, ANNA).acc).toBe(A);
    const free = stakeTable(0);
    play(free);
    toBot(free, ANNA);
    expect(helloSeat(free, KEYS, {}, ANNA, 'k-fremd', 'Anna', () => 'p-x', DH)).toEqual({ k: 'reclaim', pid: ANNA });
  });

  it('W94: Nach einer Übernahme bekommt der Gastgeber von vorhin seinen Platz zurück, sonst niemand', () => {
    const hello = (st: State, name: string, keys: Record<string, string> = {}) =>
      helloSeat(st, keys, {}, 'h', 'k-neu', name, () => 'p-0000000000ff', DH);
    const FRESH = { k: 'new', pid: 'p-0000000000ff' };
    const st = stakeTable();
    // Noch Gastgeber: Mit seiner Platz-ID kommt niemand auf seinen Platz
    seat(st, 'h').online = false;
    expect(hello(st, 'Host')).toEqual(FRESH);
    setHost(st, ANNA, 'lost');
    // Er ist noch verbunden
    seat(st, 'h').online = true;
    expect(hello(st, 'Host')).toEqual(FRESH);
    seat(st, 'h').online = false;
    expect(hello(st, 'Host')).toEqual({ k: 'own', pid: 'h' });
    expect(adoptOk(st, 'h', 'Host', ANNA, seat(st, 'h').sl)).toBe(true);
    expect(adoptOk(st, 'h', 'Host', ANNA)).toBe(false);
    // Falscher Name, ein schon vergebener Schlüssel, ein Platz der KI: wie ein frischer Beitritt
    expect(hello(st, 'Kalle')).toEqual(FRESH);
    expect(hello(st, 'Host', { h: 'k-anders' })).toEqual(FRESH);
    toBot(st, 'h');
    expect(seat(st, 'h').bot).toBe(true);
    // hostDrop kann auch einen Platz offline setzen, den schon die KI hat
    seat(st, 'h').online = false;
    expect(hello(st, 'Host')).toEqual(FRESH);
  });

  it('ein KI-Platz ohne Konto ist nach der Partie wieder zu haben', () => {
    const st = stakeTable();
    play(st);
    seat(st, 'b').dh = 'bb'.repeat(8);
    toBot(st, 'b');
    st.phase = 'over';
    expect(seatGuest(st, 'p-0000000000fe', 'Ben', 'bb'.repeat(8))).toEqual({ id: 'b' });
    expect(seat(st, 'b').bot).toBeUndefined();
  });
});

describe('W38 Abnahme: migrate prüft die Ausrüstung', () => {
  it('nur Namen aus dem Katalog, Listen nur aus gültigen Stellen, vis nur als true', () => {
    const st = table2();
    const [h, a, b] = st.players;
    h.cosm = { design: 'legacy', karten: 'gibtsnicht', wurf: '0z1!1', emote: 5, vis: 'ja' } as never;
    a.cosm = 'kaputt' as never;
    b.cosm = { karten: 'vinyl', klang: 'zz', vis: true };
    migrate(st);
    expect(h.cosm).toEqual({ design: 'legacy', wurf: '01' });
    expect(a.cosm).toBeUndefined();
    expect('cosm' in a).toBe(false);
    // W75: Eine Liste bleibt eine Liste, auch wenn nichts Gültiges übrig ist
    expect(b.cosm).toEqual({ karten: 'vinyl', klang: '', vis: true });
  });
});

function table2(): State {
  const st = newState('h', 'Host');
  addPlayer(st, 'a', 'Anna');
  addPlayer(st, 'b', 'Ben');
  return st;
}
