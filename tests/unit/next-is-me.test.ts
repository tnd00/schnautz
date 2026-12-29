/* Kachel „Du“ im Gegner-Karussell (2.13): Wann bin ich als Nächstes dran? */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from '../../src/game/actions';
import { addPlayer, newState } from '../../src/game/state';
import type { GameKind, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { App } from '../../src/ui/app';
import { nextIsMe } from '../../src/ui/helpers';
import * as gier from './gier-tisch';
import { rngF } from './helpers';
import * as maumau from './maumau-tisch';
import * as bunt from './bunt-tisch';
import * as romme from './romme-tisch';

afterEach(() => (App.me = ''));

function table(game: GameKind): State {
  const rng = rngF(3);
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game }, rng);
  act(st, 'h', { type: 'rules', rules: { turnSecs: 0, seats: 5 } }, rng);
  for (let i = 1; i < 5; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  st.phase = 'play';
  return st;
}
/** Sicht von `me`, während der Platz `turn` dran ist */
const at = (st: State, me: string, turn: number): boolean => {
  st.turn = turn;
  App.me = me;
  return nextIsMe(viewFor(st, me));
};

describe('nextIsMe', () => {
  it('ist wahr, wenn die Person vor mir dran ist, sonst falsch', () => {
    const st = table('cabo');
    expect(at(st, 'p2', 1)).toBe(true);
    expect(at(st, 'p2', 0)).toBe(false);
    expect(at(st, 'p2', 2)).toBe(false);
    expect(at(st, 'h', 4)).toBe(true);
  });

  it('überspringt, wer raus oder bei Shithead fertig ist', () => {
    const st = table('shithead');
    st.sh!.finished.push('p2');
    expect(at(st, 'p3', 1)).toBe(true);
    const sz = table('schnautz');
    sz.players[2].out = true;
    expect(at(sz, 'p3', 1)).toBe(true);
  });

  it('geht es bei Shithead andersherum, kommt der Platz davor', () => {
    const st = table('shithead');
    st.sh!.rev = true;
    expect(at(st, 'p2', 3)).toBe(true);
    expect(at(st, 'p2', 1)).toBe(false);
    expect(at(st, 'p4', 0)).toBe(true);
  });

  it('wer gerufen oder geklopft hat, kommt nicht mehr dran', () => {
    const st = table('cabo');
    st.cb!.cabo = 'p2';
    expect(at(st, 'p2', 1)).toBe(false);
    const sz = table('schnautz');
    sz.knocker = 'p2';
    expect(at(sz, 'p2', 1)).toBe(false);
  });

  it('bei Durak nie, dort gibt es keine feste Reihe', () => {
    const st = table('durak');
    expect(at(st, 'p2', 1)).toBe(false);
  });

  it('Gier: nur wer noch drin ist, und nie, solange ein Nachschlag oder eine Wahl läuft', () => {
    const st = gier.tisch(4, 'z5 z6 z7 z8');
    expect(at(st, 'p1', 0)).toBe(true);
    st.gi!.P.p1.s = 'done';
    expect(at(st, 'p1', 0), 'satt').toBe(false);
    expect(at(st, 'p2', 0), 'die nächste, die noch drin ist').toBe(true);
    st.gi!.P.p2.s = 'bust';
    expect(at(st, 'p2', 0), 'futsch').toBe(false);
    expect(at(st, 'p3', 0)).toBe(true);
    st.gi!.ask = { c: 'heim', to: ['p1', 'p3'] };
    expect(at(st, 'p3', 0), 'Wahl').toBe(false);
    delete st.gi!.ask;
    st.gi!.todo = [{ k: 'take', p: 'p3', by: 'h', left: 2, held: [] }];
    expect(at(st, 'p3', 0), 'Nachschlag').toBe(false);
  });

  it('Mau-Mau: mit gedrehter Richtung andersherum, und wer aussetzt, wird übersprungen', () => {
    const st = maumau.lage(['C8 HK', 'C10 S7', 'D8 SA', 'CK DK'], { pile: 'C9' });
    expect(at(st, 'p1', 0)).toBe(true);
    st.mm!.rev = true;
    expect(at(st, 'p1', 0)).toBe(false);
    expect(at(st, 'p3', 0)).toBe(true);
    // Nach der Acht setzt p1 aus und ist dafür kurz am Zug oder gleich übersprungen, als Nächstes kommt p2
    for (const eight of [false, true]) {
      const x = maumau.lage(['C8 HK', 'C10 S7', 'D8 SA', 'CK DK'], { pile: 'C9' }, { eight });
      maumau.leg(x, 'C8');
      const t = x.turn;
      expect(at(x, eight ? 'p2' : 'p3', t)).toBe(true);
      expect(at(x, 'p1', t)).toBe(false);
    }
  });

  it('Bunt: mit gedrehter Richtung andersherum, und wer aussetzt, wird übersprungen', () => {
    const st = bunt.lage(['1s 26', '28 29', '36 37', '46 47']);
    expect(at(st, 'p1', 0)).toBe(true);
    bunt.bu(st).rev = true;
    expect(at(st, 'p1', 0)).toBe(false);
    expect(at(st, 'p3', 0)).toBe(true);
    delete bunt.bu(st).rev;
    bunt.leg(st, '1s');
    expect(st.players[st.turn].id).toBe('p2');
    expect(at(st, 'p3', st.turn)).toBe(true);
    expect(at(st, 'p1', st.turn)).toBe(false);
  });

  it('Rommé, Mau-Mau und Bunt: Wer erst später dazukam, spielt die Runde nicht mit', () => {
    for (const st of [romme.tisch(3), maumau.tisch(3), bunt.tisch(3)]) {
      addPlayer(st, 'neu', 'Neu');
      expect(at(st, 'neu', 2)).toBe(false);
      expect(at(st, 'h', 2)).toBe(true);
    }
  });

  it('Schocken: Wer in dieser Runde schon gewürfelt hat, kommt nicht noch einmal dran', () => {
    const st = table('schocken');
    const S = st.sc!;
    S.order = ['p2', 'p3', 'p4', 'h', 'p1'];
    expect(at(st, 'p3', 2)).toBe(true);
    for (const id of ['p2', 'p3', 'p4', 'h']) S.cups[id] = { d: [1, 2, 3], n: 1 };
    expect(at(st, 'p2', 1), 'p1 wirft als Letzte').toBe(false);
    delete S.cups.h;
    expect(at(st, 'h', 1)).toBe(true);
  });

  it('der alte Stand eines anderen Spiels zählt nicht', () => {
    const st = table('schnautz');
    st.gi = gier.tisch(4, 'z5 z6 z7 z8').gi;
    st.gi!.P.p2.s = 'done';
    st.mm = { ...maumau.tisch(4).mm!, rev: true };
    st.sc = table('schocken').sc;
    App.me = 'p2';
    st.turn = 1;
    // So liegt es beim Gastgeber, bevor viewFor den Stand anderer Spiele herausnimmt
    expect(nextIsMe({ ...viewFor(st, 'p2'), gi: st.gi, sc: st.sc })).toBe(true);
  });
});
