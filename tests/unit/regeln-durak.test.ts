/*
 * Durak: Sonderfälle zu den Regeltexten (src/ui/render/rules-doc.ts), die durak.test.ts nicht abdeckt: Nachziehen mit
 * fast leerem Stapel, Weiterschieben, Fertigwerden mitten in der Runde und wer die nächste Partie anfängt.
 */
import { strict as assert } from 'node:assert';
import { describe, expect, it } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { clockTurn } from '../../src/game/clock';
import { quitPlayer } from '../../src/game/flow';
import { reignOf } from '../../src/game/games';
import { reclaimSeat, seatGuest } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, Card, DkState, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, playOut, rngF } from './helpers';

/** Durak-Tisch mit `n` Leuten (h, p1, p2 …), gestartet */
function table(n: number, rng: Rng, transfer = false): { st: State; D: DkState } {
  const st = newState('h', 'Host');
  act(st, 'h', { type: 'game', game: 'durak' });
  act(st, 'h', { type: 'rules', rules: { turnSecs: 20, seats: Math.max(4, n), dk: { transfer } } });
  for (let i = 1; i < n; i++) assert.equal(addPlayer(st, `p${i}`, `P${i}`), null);
  assert.equal(act(st, 'h', { type: 'start' }, rng), null);
  assert.ok(st.dk);
  return { st, D: st.dk };
}

/** Feste Lage: Trumpf Herz, h greift p1 an. Gezogen wird vom Ende von `deck`, der Rest liegt auf dem Bito-Stapel */
function lay(hands: Record<string, Card[]>, deck: Card[] = [], transfer = false): { st: State; D: DkState } {
  const { st, D } = table(Object.keys(hands).length, rngF(5), transfer);
  Object.assign(D, { trump: 'H6', deck, P: hands, att: 'h', def: 'p1', limit: Math.min(6, hands.p1.length) });
  D.discard = 36 - deck.length - Object.values(hands).flat().length;
  st.turn = 0;
  return { st, D };
}

/**
 * Zufall, der nichts mischt: Karo, Herz und Pik werden zuerst gegeben, Kreuz zuletzt, ganz unten liegt die Kreuz 6.
 * `last` ist die Zahl nach dem Mischen
 */
function ordered(last = 0): Rng {
  let n = 0;
  return () => (n++ < 35 ? 0.9999999 : last);
}

const put = (...cards: Card[]): Action => ({ type: 'dkattack', idx: [], cards });
const push = (...cards: Card[]): Action => ({ type: 'dktransfer', idx: [], cards });
const beat = (ac: Card, c: Card): Action => ({ type: 'dkdefend', a: 0, i: 0, ac, c });
const PASS: Action = { type: 'dkpass' };
const TAKE: Action = { type: 'dktake' };

/** Züge der Reihe nach, jeder muss gehen */
function go(st: State, ...moves: [string, Action][]): void {
  for (const [pid, a] of moves) assert.equal(act(st, pid, a), null, `${pid}: ${JSON.stringify(a)}`);
}

/** Der jüngste Eintrag vom Geben */
const deal = (st: State) => st.log.filter((e) => e.k === 'dkdeal').at(-1);

describe('Durak: Nachziehen', () => {
  it('ab dem Angreifer reihum, der Verteidiger zuletzt, der offene Trumpf ist die letzte Karte', () => {
    const { st, D } = lay(
      {
        h: ['D7', 'C10', 'S10', 'D10', 'CD', 'SD'],
        p1: ['C6', 'S6', 'D6', 'DD', 'DK', 'SA'],
        p2: ['C7', 'S7', 'C9', 'S9', 'CB', 'SB'],
        p3: ['C8', 'S8', 'D8', 'D9', 'DB', 'SK'],
      },
      ['H6', 'CK', 'DA'],
    );
    D.att = 'p2';
    D.def = 'p3';
    go(st, ['p2', put('C7', 'S7')], ['p3', beat('C7', 'C8')], ['p3', beat('S7', 'S8')]);
    go(st, ['h', put('D7')], ['p3', beat('D7', 'D8')], ['p2', PASS], ['h', PASS], ['p1', PASS]);
    // p2 fehlen zwei, h eine, p3 drei: Der Stapel reicht nur für p2 und h
    expect(D.P.p2).toEqual(expect.arrayContaining(['DA', 'CK']));
    expect(D.P.h).toContain('H6');
    expect([D.P.h, D.P.p1, D.P.p2, D.P.p3].map((c) => c.length)).toEqual([6, 6, 6, 3]);
    expect(D.deck).toEqual([]);
    expect([D.att, D.def]).toEqual(['p3', 'h']);
  });

  it('nach dem Weiterschieben zieht zuerst, wer angegriffen hat, die neue Person zuletzt', () => {
    const { st, D } = lay(
      {
        h: ['C7', 'C9', 'S9', 'D9', 'CB', 'SB'],
        p1: ['D7', 'C10', 'S10', 'D10', 'CD', 'SD'],
        p2: ['C8', 'S8', 'D8', 'DB', 'DD', 'SK'],
        p3: ['C6', 'S6', 'D6', 'DK', 'CA', 'SA'],
      },
      ['H6', 'CK'],
      true,
    );
    go(st, ['h', put('C7')], ['p1', push('D7')], ['p2', beat('C7', 'C8')], ['p2', beat('D7', 'D8')]);
    go(st, ['h', PASS], ['p1', PASS], ['p3', PASS]);
    expect(D.P.h).toContain('CK');
    expect(D.P.p1).toContain('H6');
    expect(D.P.p2).toHaveLength(4);
    expect([D.att, D.def]).toEqual(['p2', 'p3']);
  });

  it('erst ziehen alle nach, dann ist fertig, wer bei leerem Stapel nichts mehr hat', () => {
    /** p1 schlägt sechs Angriffe mit allen sechs Karten, h fehlen danach vier und p2 zwei */
    const six = (deck: Card[]): { st: State; D: DkState } => {
      const { st, D } = lay(
        {
          h: ['C7', 'S7', 'D7', 'D9', 'SB', 'SK'],
          p1: ['C9', 'S9', 'D10', 'DD', 'CK', 'CA'],
          p2: ['C6', 'S6', 'D6', 'C10', 'S10', 'CD'],
        },
        deck,
      );
      go(st, ['h', put('C7', 'S7', 'D7')]);
      go(st, ['p1', beat('C7', 'C9')], ['p1', beat('S7', 'S9')], ['p1', beat('D7', 'D10')]);
      go(st, ['h', put('D9')], ['p1', beat('D9', 'DD')]);
      go(st, ['p2', put('CD')], ['p1', beat('CD', 'CA')], ['p2', put('C10')], ['p1', beat('C10', 'CK')]);
      return { st, D };
    };
    // Sechs Karten im Stapel: Für p1 bleibt keine, obwohl beim letzten Schlag noch welche da lagen
    const out = six(['H6', 'DA', 'DK', 'SA', 'S8', 'C8']);
    expect(out.D.finished).toEqual(['p1']);
    expect([out.D.att, out.D.def]).toEqual(['p2', 'h']);
    // Eine mehr und p1 spielt mit dem offenen Trumpf weiter
    const on = six(['H6', 'H7', 'DA', 'DK', 'SA', 'S8', 'C8']);
    expect(on.D.finished).toEqual([]);
    expect(on.D.P.p1).toEqual(['H6']);
    expect(on.D.att).toBe('p1');
  });
});

describe('Durak: Grenze der Angriffskarten', () => {
  it('nach dem Weiterschieben zählen die Karten der neuen Person', () => {
    const { st, D } = lay(
      { h: ['C7', 'S7', 'CK'], p1: ['D7', 'S10', 'D10', 'CD', 'SD', 'H9'], p2: ['C8', 'D8'] },
      [],
      true,
    );
    go(st, ['h', put('C7')]);
    // Gegen p1 mit sechs Karten ginge die zweite Sieben noch
    expect(act(structuredClone(st), 'h', put('S7'))).toBeNull();
    // p2 hat genau so viele Karten, wie dann liegen
    go(st, ['p1', push('D7')]);
    expect(D.def).toBe('p2');
    expect(codeOf(act(st, 'h', put('S7')))).toBe('dk.room');
  });

  it('gilt auch beim Dazulegen, wenn der Verteidiger aufnimmt', () => {
    const { st, D } = lay({
      h: ['C7', 'S7', 'CK', 'SK'],
      p1: ['S9', 'D10'],
      p2: ['D7', 'C10', 'CB', 'H7'],
    });
    go(st, ['h', put('C7')], ['p1', TAKE]);
    expect(act(st, 'p2', put('D7', 'H7'))).toEqual({ e: 'dk.room', a: { n: 1 } });
    go(st, ['p2', put('D7')]);
    expect([...D.P.p1].sort()).toEqual(['C7', 'D10', 'D7', 'S9']);
    expect(D.P.h).toContain('S7');
    expect(D.att).toBe('p2');
  });
});

describe('Durak: Weiterschieben zu zweit', () => {
  it('wer weitergeschoben hat, darf nachlegen, dann kommt alles zurück', () => {
    const { st, D } = lay(
      { h: ['C7', 'S7', 'C9', 'S9', 'CB', 'SB'], p1: ['D7', 'S10', 'D10', 'CD', 'SD', 'H7'] },
      ['H6', 'CK', 'CA'],
      true,
    );
    go(st, ['h', put('C7')], ['p1', push('D7')]);
    expect(D.def).toBe('h');
    expect(codeOf(act(st, 'h', put('S7')))).toBe('dk.defending');
    go(st, ['p1', put('H7')], ['h', push('S7')]);
    expect(D.def).toBe('p1');
    expect(D.table.map((p) => p.a)).toEqual(['C7', 'D7', 'H7', 'S7']);
    go(st, ['p1', TAKE]);
    expect(D.P.p1).toHaveLength(8);
    // p1 setzt aus, h zieht nach und greift wieder an
    expect(D.P.h).toHaveLength(6);
    expect([D.att, D.def]).toEqual(['h', 'p1']);
  });
});

describe('Durak: Fertig mitten in der Partie', () => {
  it('ist der Verteidiger nach dem Bito fertig, greift die Person nach ihm an', () => {
    const { st, D } = lay({ h: ['C7', 'CK', 'SK'], p1: ['C8'], p2: ['S9', 'D9'], p3: ['S10', 'D10'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')]);
    expect(D.finished).toEqual(['p1']);
    expect([D.att, D.def]).toEqual(['p2', 'p3']);
  });

  it('nach dem Aufnehmen greift die nächste Person an, die noch Karten hat', () => {
    const { st, D } = lay({ h: ['C7', 'CK'], p1: ['S9', 'D10'], p2: ['D7'], p3: ['S10', 'SB'] });
    go(st, ['h', put('C7')], ['p2', put('D7')], ['p1', TAKE]);
    expect(D.finished).toEqual(['p2']);
    expect([D.att, D.def]).toEqual(['p3', 'h']);
  });

  it('nach einem geteilten ersten Platz kommt der dritte', () => {
    const { st, D } = lay({ h: ['C7'], p1: ['C8'], p2: ['S9'], p3: ['D9', 'D10'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')], ['p2', put('S9')], ['p3', TAKE]);
    expect(D.durak).toBe('p3');
    expect(st.players.map((p) => p.place)).toEqual([1, 1, 3, 4]);
  });

  it('wer allein zuerst fertig war, hat die Krone auch, wenn die Letzten gleichzeitig fertig werden', () => {
    const { st, D } = lay({ h: ['C7'], p1: ['C8', 'D9'], p2: ['DB'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')], ['p2', PASS]);
    expect(D.finished).toEqual(['h']);
    go(st, ['p1', put('D9')], ['p2', beat('D9', 'DB')]);
    expect(st.phase).toBe('over');
    expect(D.durak).toBeNull();
    expect(reignOf(st)).toMatchObject({ win: 'h', lose: null });
  });
});

describe('Durak: Wer anfängt', () => {
  /** Zu sechst zu Ende gespielt, der Durak ist nicht der Gastgeber */
  function ended(): { st: State; durak: string } {
    for (let seed = 1; seed < 50; seed++) {
      const rng = rngF(seed);
      const { st, D } = table(6, rng);
      playOut(st, rng);
      if (st.phase === 'over' && D.durak && D.durak !== 'h') return { st, durak: D.durak };
    }
    throw new Error('keine passende Partie');
  }
  const readyAll = (st: State): void => st.players.forEach((p) => act(st, p.id, { type: 'ready' }, ordered()));

  it('der niedrigste Trumpf, ohne Trumpf auf der Hand der Zufall', () => {
    // Zu zweit sind nur Karo und Herz verteilt, Trumpf ist Kreuz
    for (const [last, att] of [
      [0, 'h'],
      [0.99, 'p1'],
    ] as const) {
      const { st, D } = table(2, ordered(last));
      expect(D.trump).toBe('C6');
      expect(D.att).toBe(att);
      expect(deal(st)).toMatchObject({ rnd: true });
    }
    // Zu fünft gehen Kreuz Ass, König und Dame an p2, p3 und p4
    const five = table(5, ordered());
    expect(five.D.P.p4).toContain('CD');
    expect([five.D.att, five.D.def]).toEqual(['p4', 'h']);
    expect(deal(five.st)).not.toHaveProperty('rnd');
  });

  it('geht der Durak nach der Partie, wird die KI auf seinem Platz zuerst angegriffen', () => {
    const { st, durak } = ended();
    const before = st.players[st.players.findIndex((p) => p.id === durak) - 1].id;
    quitPlayer(st, durak);
    readyAll(st);
    expect(st.phase).toBe('play');
    expect([st.dk?.att, st.dk?.def]).toEqual([before, durak]);
    expect(deal(st)).toMatchObject({ prev: true });
  });

  it('sitzt der Durak nicht mehr am Tisch, beginnt wieder der niedrigste Trumpf', () => {
    // Ein neuer Mensch auf seinem Platz ist nicht der Durak. Zu sechst hat p5 die Kreuz 6
    const taken = ended();
    quitPlayer(taken.st, taken.durak);
    expect(seatGuest(taken.st, 'p-00000000000a', 'Mia')).toEqual({ id: taken.durak });
    readyAll(taken.st);
    expect([taken.st.dk?.att, taken.st.dk?.def]).toEqual(['p5', 'h']);
    // Platz ganz weg: Zu fünft hat die letzte Person die Kreuz Dame
    const gone = ended();
    gone.st.players.forEach((p) => (p.online = p.id !== gone.durak));
    go(gone.st, ['h', { type: 'tolobby' }]);
    expect(gone.st.players).toHaveLength(5);
    expect(act(gone.st, 'h', { type: 'start' }, ordered())).toBeNull();
    expect([gone.st.dk?.att, gone.st.dk?.def]).toEqual([gone.st.players[4].id, 'h']);
  });
});

describe('Durak: Jemand ist weg', () => {
  it('geht der Verteidiger mitten im Angriff, läuft für die KI keine Uhr, nach der Rückkehr wieder', () => {
    const { st, D } = lay({ h: ['C7', 'CK'], p1: ['C8', 'S9'], p2: ['S10', 'D10'] });
    go(st, ['h', put('C7')]);
    expect(clockTurn(st).ids).toEqual(['p1']);
    quitPlayer(st, 'p1');
    expect(clockTurn(st).ids).toEqual([]);
    reclaimSeat(st, 'p1');
    expect(clockTurn(st).ids).toEqual(['p1']);
    go(st, ['p1', beat('C7', 'C8')]);
    expect(D.table).toEqual([{ a: 'C7', by: 'h', d: 'C8' }]);
  });

  it('Ersatzzug für den Verteidiger: billigste Karte, Trumpf erst, wenn nichts anderes schlägt, sonst aufnehmen', () => {
    const { st, D } = lay({ h: ['C8', 'D8', 'S9', 'SK'], p1: ['C9', 'CA', 'H7'], p2: ['D10', 'DB'] });
    st.players[1].online = false;
    const SKIP: Action = { type: 'skip' };
    go(st, ['h', put('C8')], ['h', SKIP]);
    expect(D.table[0].d).toBe('C9');
    go(st, ['h', put('S9')], ['h', SKIP]);
    expect(D.table[1].d).toBe('H7');
    go(st, ['h', put('D8')], ['h', SKIP]);
    expect(D.P.p1).toHaveLength(6);
    expect(D.att).toBe('p2');
  });
});

describe('Durak: Grenze zu Beginn jedes Angriffs', () => {
  it('nach einem abgewehrten Angriff zählen die Karten der Person, die als Nächste verteidigt', () => {
    const { st, D } = lay({ h: ['C7', 'CK', 'SK'], p1: ['C8', 'S9', 'D9', 'H9'], p2: ['S10', 'D10'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')], ['h', PASS], ['p2', PASS]);
    expect([D.att, D.def]).toEqual(['p1', 'p2']);
    expect(act(st, 'p1', put('S9', 'D9', 'H9'))).toEqual({ e: 'dk.room', a: { n: 2 } });
    go(st, ['p1', put('S9', 'D9')]);
    expect(codeOf(act(st, 'p1', put('H9')))).toBe('dk.room');
  });

  it('gezählt wird zu Beginn, geschlagene Karten machen die Grenze nicht kleiner', () => {
    const { st, D } = lay({ h: ['C7', 'S7', 'D7', 'H7', 'CK'], p1: ['C8', 'S8', 'D8'], p2: ['S10', 'D10'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')]);
    expect(act(st, 'h', put('S7', 'D7', 'H7'))).toEqual({ e: 'dk.room', a: { n: 2 } });
    go(st, ['h', put('S7', 'D7')]);
    expect(D.table).toHaveLength(3);
  });
});

describe('Durak: nach dem Unentschieden und mitten im Schlagen', () => {
  it('nach einem Unentschieden beginnt in der nächsten Partie wieder der niedrigste Trumpf', () => {
    const { st, D } = lay({ h: ['C7'], p1: ['C8'] });
    go(st, ['h', put('C7')], ['p1', beat('C7', 'C8')]);
    expect([st.phase, D.durak]).toEqual(['over', null]);
    const ranks = ['6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'];
    const starts = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = structuredClone(st);
      const rng = rngF(seed);
      t.players.forEach((p) => act(t, p.id, { type: 'ready' }, rng));
      const N = t.dk!;
      const low = Object.entries(N.P)
        .flatMap(([id, cs]) => cs.map((c) => ({ id, s: c[0], r: ranks.indexOf(c.slice(1)) })))
        .filter((x) => x.s === N.trump[0])
        .sort((a, b) => a.r - b.r)[0];
      if (!low) continue;
      expect(N.att, `Saat ${seed}`).toBe(low.id);
      starts.add(low.id);
    }
    expect(starts).toEqual(new Set(['h', 'p1']));
  });

  it('geht der Verteidiger mit halb geschlagenem Tisch, schlägt die KI nur noch den Rest', () => {
    const { st, D } = lay({ h: ['C7', 'S7', 'CK'], p1: ['C8', 'S9', 'D10'], p2: ['HD', 'DB'] });
    go(st, ['h', put('C7', 'S7')], ['p1', beat('C7', 'C8')]);
    quitPlayer(st, 'p1');
    expect(D.def).toBe('p1');
    const a = botDecide(viewFor(st, 'p1', true), rngF(3));
    expect(a).not.toBeNull();
    expect(act(st, 'p1', a!)).toBeNull();
    expect(D.table).toEqual([
      { a: 'C7', by: 'h', d: 'C8' },
      { a: 'S7', by: 'h', d: 'S9' },
    ]);
    expect(D.P.p1).toEqual(['D10']);
  });
});
