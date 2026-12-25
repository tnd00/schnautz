/* Rauswerfen in der Lobby (2.11.1): Aktion, Sperrliste, Abweisung, Speichern und View. */
import { describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { banKey, isBanned, seatGuest, takeSeat } from '../../src/game/seats';
import { beginGame } from '../../src/game/flow';
import { migrate, newState, pIdx } from '../../src/game/state';
import type { State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { asSavedHost } from '../../src/net/protocol';
import { logLine } from '../../src/ui/render/log';
import { App } from '../../src/ui/app';
import { codeOf, msgOf, rngF } from './helpers';

/** Gastgeber h, dazu Kalle (online), Lena (offline) und eine KI. */
function table(): State {
  const st = newState('h', 'Tahna');
  act(st, 'h', { type: 'rules', rules: { seats: 5 } }, rngF(1));
  seatGuest(st, 'p-kalle', 'Kalle');
  seatGuest(st, 'p-lena', 'Lena');
  st.players[pIdx(st, 'p-lena')].online = false;
  act(st, 'h', { type: 'addbot' }, rngF(2));
  return st;
}

describe('Rauswerfen', () => {
  it('wirft Menschen online und offline raus und sperrt den Namen', () => {
    const st = table();
    expect(act(st, 'h', { type: 'kick', id: 'p-kalle' }, rngF(3))).toBeNull();
    expect(act(st, 'h', { type: 'kick', id: 'p-lena' }, rngF(3))).toBeNull();
    expect(st.players.map((p) => p.name)).not.toContain('Kalle');
    expect(st.players.map((p) => p.name)).not.toContain('Lena');
    expect(st.ban).toEqual(['kalle', 'lena']);
    const e = st.log.at(-1)!;
    expect(e).toMatchObject({ k: 'kick', p: 'h', to: 'p-lena', out: 'Lena' });
    App.me = 'p-uschi';
    expect(logLine(viewFor(st, 'h'), e)?.[1]).toBe('<b>Tahna</b> wirft <b>Lena</b> raus. Tschüss!');
    App.me = '';
  });

  it('nie den Gastgeber, keine KI, nur der Gastgeber und nur in der Lobby', () => {
    const st = table();
    const bot = st.players.find((p) => p.bot)!;
    expect(codeOf(act(st, 'h', { type: 'kick', id: 'h' }, rngF(3)))).toBe('any.noSuchSeat');
    expect(codeOf(act(st, 'h', { type: 'kick', id: bot.id }, rngF(3)))).toBe('any.noSuchSeat');
    expect(codeOf(act(st, 'h', { type: 'kick', id: 'p-weg' }, rngF(3)))).toBe('any.noSuchSeat');
    expect(msgOf(act(st, 'p-kalle', { type: 'kick', id: 'p-lena' }, rngF(3)))).toBe('Nur der Gastgeber kann das.');
    expect(beginGame(st, rngF(4))).toBeNull();
    expect(msgOf(act(st, 'h', { type: 'kick', id: 'p-kalle' }, rngF(5)))).toBe('Das geht nur vor dem Start.');
    expect(st.ban).toBeUndefined();
  });

  it('sperrt Schlüssel und Namen ohne Groß und Klein, ein neuer Tisch ist frei', () => {
    const st = table();
    act(st, 'h', { type: 'kick', id: 'p-kalle' }, rngF(3));
    banKey(st, 'k-aaaaaaaaaaaa');
    banKey(st, undefined);
    expect(isBanned(st, 'k-bbbbbbbbbbbb', 'KALLE')).toBe(true);
    expect(isBanned(st, 'k-aaaaaaaaaaaa', 'Neu')).toBe(true);
    expect(isBanned(st, 'k-bbbbbbbbbbbb', 'Uschi')).toBe(false);
    expect(st.ban).toEqual(['kalle', 'k-aaaaaaaaaaaa']);
    expect(isBanned(newState('h', 'Tahna'), 'k-aaaaaaaaaaaa', 'Kalle')).toBe(false);
  });

  it('hält die Liste kurz', () => {
    const st = newState('h', 'Tahna');
    for (let i = 0; i < 40; i++) banKey(st, `k-${String(i).padStart(12, '0')}`);
    expect(st.ban?.length).toBe(30);
    banKey(st, 'k-zzzzzzzzzzzz');
    expect(st.ban?.length).toBe(30);
    expect(isBanned(st, `k-${String(0).padStart(12, '0')}`, 'x')).toBe(false);
    expect(isBanned(st, `k-${String(39).padStart(12, '0')}`, 'x')).toBe(true);
  });

  it('übersteht Speichern und Laden, kaputte Listen fallen weg', () => {
    const st = table();
    act(st, 'h', { type: 'kick', id: 'p-kalle' }, rngF(3));
    banKey(st, 'k-aaaaaaaaaaaa');
    const back = asSavedHost(JSON.parse(JSON.stringify({ code: 'ABCD', me: 'h', name: 'Tahna', st, keys: {}, ts: 1 })));
    migrate(back!.st);
    expect(isBanned(back!.st, 'k-aaaaaaaaaaaa', 'x')).toBe(true);
    expect(isBanned(back!.st, 'k-x', 'Kalle')).toBe(true);
    const bad = { ...st, ban: { n: ['kalle'] } } as unknown as State;
    migrate(bad);
    expect(bad.ban).toBeUndefined();
  });

  it('die Sperrliste steht in keiner View', () => {
    const st = table();
    act(st, 'h', { type: 'kick', id: 'p-kalle' }, rngF(3));
    banKey(st, 'k-aaaaaaaaaaaa');
    for (const me of ['h', 'p-lena']) {
      const v = viewFor(st, me);
      expect('ban' in v).toBe(false);
      expect(JSON.stringify(v)).not.toContain('k-aaaaaaaaaaaa');
    }
    expect(st.ban).toContain('k-aaaaaaaaaaaa');
  });
});

describe('Verlauf: Hinsetzen nennt den Namen aus dem Eintrag (Restfehler 25)', () => {
  it('sagt „Du“, solange der Platz noch derselben Person gehört', () => {
    const st = table();
    const join = st.log.find((e) => e.k === 'join' && e.p === 'p-kalle')!;
    App.me = 'p-kalle';
    expect(logLine(viewFor(st, 'p-kalle'), join)?.[1]).toBe('<b>Du</b> sitzt jetzt mit am Tisch.');
    App.me = 'h';
    expect(logLine(viewFor(st, 'h'), join)?.[1]).toBe('<b>Kalle</b> sitzt jetzt mit am Tisch.');
    App.me = '';
  });

  it('sagt nach der Übernahme eines Menschenplatzes weder „Du“ noch den neuen Namen', () => {
    const st = table();
    const join = st.log.find((e) => e.k === 'join' && e.p === 'p-kalle')!;
    expect(beginGame(st, rngF(4))).toBeNull();
    // Kalle geht mitten in der Partie, die KI spielt weiter, dann übernimmt Bartholomäus den Platz samt ID
    const seat = st.players[pIdx(st, 'p-kalle')];
    seat.bot = true;
    seat.left = true;
    takeSeat(st, 'p-kalle', 'Bartholomäus');
    for (const me of ['p-kalle', 'h']) {
      App.me = me;
      expect(logLine(viewFor(st, me), join)?.[1]).toBe('<b>Kalle</b> sitzt jetzt mit am Tisch.');
    }
    App.me = '';
  });
});
