/*
 * W123: Momente einer Partie (src/game/momente.ts). Was zählt, wem es gehört und wer es wann sieht. Der Vertrag mit App
 * und Server steht in docs/plans/2026-12-26-herausforderungen.md im Swift-Repo.
 */
import { strict as assert } from 'node:assert';
import { beforeAll, describe, expect, it } from 'vitest';
import { PA_FIELDS } from '../../src/game/constants';
import { botDecide } from '../../src/bots';
import { botCabo } from '../../src/bots/cabo';
import { registerBot } from '../../src/bots/lazy';
import { botPasch } from '../../src/bots/pasch';
import { act, fallbackMove } from '../../src/game/actions';
import { noteTimeout } from '../../src/game/clock';
import { eveningRows } from '../../src/game/evening';
import { toBot } from '../../src/game/flow';
import { registerLogic } from '../../src/game/lazy-games';
import { paLogic } from '../../src/game/pasch';
import { roLogic } from '../../src/game/romme';
import { botRomme } from '../../src/bots/romme';
import { mmLogic } from '../../src/game/maumau';
import { botMaumau } from '../../src/bots/maumau';
import { giLogic } from '../../src/game/gier';
import { botGier } from '../../src/bots/gier';
import { scLogic } from '../../src/game/schocken';
import { botSchocken } from '../../src/bots/schocken';
import { resultOf } from '../../src/game/result';
import { finishRound } from '../../src/game/schnautz';
import { reclaimSeat, takeSeat } from '../../src/game/seats';
import { addLog, addPlayer, migrate, newState } from '../../src/game/state';
import type { Action, Card, GameKind, PaCard, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { sanitizeState, sanitizeView } from '../../src/net/sanitize-view';
import { imBau, rngF, glRace } from './helpers';

beforeAll(() => {
  registerLogic('pasch', paLogic);
  registerLogic('schocken', scLogic);
  registerBot('cabo', botCabo);
  registerBot('pasch', botPasch);
  registerBot('schocken', botSchocken);
  registerLogic('romme', roLogic);
  registerBot('romme', botRomme);
  registerLogic('maumau', mmLogic);
  registerBot('maumau', botMaumau);
  registerLogic('gier', giLogic);
  registerBot('gier', botGier);
});

const WEGE: Readonly<Record<GameKind, readonly string[]>> = {
  schnautz: ['s31', 'feuer', 'letztes'],
  shithead: ['verbrannt', 'bombe', 'kein'],
  durak: ['abwehr', 'druck', 'sechs'],
  cabo: ['ruf', 'spion', 'hundert'],
  pasch: ['pasch', 'strasse', 'p250'],
  schocken: ['aus', 'eins', 'rein'],
  romme: ['joker', 'anlegen', 'hand'],
  maumau: ['ladung', 'bube', 'trocken'],
  // Die drei Momente zählen mit dem Kern (src/game/momente.ts)
  bunt: [],
  gier: ['sieben', 'nachschlag', 'sauber'],
  glocke: ['fix', 'streich', 'letzte'],
  raus: ['tuer', 'rache', 'doppel'],
};

function table(game: GameKind, n = 3, rules: Record<string, unknown> = {}): State {
  const rng = rngF(7);
  const st = newState('h', 'Hanna');
  act(st, 'h', { type: 'game', game }, rng);
  expect(act(st, 'h', { type: 'rules', rules: { seats: Math.max(4, n), turnSecs: 0, ...rules } }, rng)).toBeNull();
  for (let i = 1; i < n; i++) assert.equal(addPlayer(st, `p${i}`, `P${i}`), null);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  return st;
}

/** Züge der Reihe nach, jeder muss gehen. Mit `ki` zieht die KI für die Person */
function go(st: State, pid: string, a: Action, ki = false): void {
  assert.equal(act(st, pid, a, rngF(3), ki), null, `${pid}: ${JSON.stringify(a)}`);
}
const zahl = (st: State, id: string): Record<string, number> => st.mo?.n[id] ?? st.prev?.mo?.[id] ?? {};

describe('Schnautz', () => {
  const lage = (): State => {
    const st = table('schnautz');
    st.hands = { h: ['CA', 'CK', 'D7'], p1: ['S7', 'H8', 'D9'], p2: ['S8', 'H9', 'D10'] };
    st.middle = ['CD', 'H7', 'S9'];
    st.turn = 0;
    st.phase = 'play';
    return st;
  };

  it('31 zählt, wer die Karte selbst geholt hat, nicht wenn die KI sie holte', () => {
    const st = lage();
    go(st, 'h', { type: 'swap', h: 2, m: 0 });
    expect(st.phase).toBe('end');
    expect(st.mo?.n).toEqual({ h: { s31: 1 } });
    const ki = lage();
    go(ki, 'h', { type: 'swap', h: 2, m: 0 }, true);
    expect(ki.phase).toBe('end');
    expect(ki.mo?.n).toEqual({});
  });

  it('zählt auch eine Runde, die an act() vorbei endete, bevor neu gegeben wird', () => {
    const st = lage();
    st.hands.h = ['CA', 'CK', 'CD'];
    finishRound(st, 'schnautz', 'h');
    st.players.slice(1).forEach((p) => (p.ready = true));
    go(st, 'h', { type: 'ready' });
    expect(st.round).toBe(2);
    expect(zahl(st, 'h').s31).toBeGreaterThanOrEqual(1);
  });

  it('ein abgelehnter Zug ändert nichts, auch nicht am Zählwerk', () => {
    const st = lage();
    noteTimeout(st, 'h');
    const vorher = JSON.stringify(st);
    expect(act(st, 'p1', { type: 'swap', h: 0, m: 0 })).not.toBeNull();
    expect(JSON.stringify(st)).toBe(vorher);
  });

  it('was vor dem eigenen Zug an act() vorbei im Verlauf stand, gehört niemandem', () => {
    const st = table('shithead');
    addLog(st, { k: 'shplay', p: 'h', cards: ['H4'] } as never);
    addLog(st, { k: 'shburn', p: 'h', four: true, cnt: 4 } as never);
    go(st, 'h', { type: 'here' });
    expect(zahl(st, 'h')).toEqual({});
  });

  it('drei Asse sind ein Feuer, der Sieg mit 0 Leben zählt am Ende', () => {
    const st = lage();
    st.hands.h = ['CA', 'SA', 'D7'];
    st.middle = ['HA', 'H7', 'S9'];
    st.players.forEach((p) => (p.lives = 0));
    go(st, 'h', { type: 'swap', h: 2, m: 0 });
    expect(st.phase).toBe('over');
    expect(st.prev?.mo).toEqual({ h: { feuer: 1, letztes: 1 } });
    expect(st.mo).toBeUndefined();
  });
});

describe('Shithead', () => {
  const lage = (pile: Card[], hand: Card[]): State => {
    const st = table('shithead');
    for (const p of st.players) go(st, p.id, { type: 'shready' });
    const S = st.sh!;
    delete S.win;
    S.pile = pile;
    S.P.h.hand = [...hand, 'C5', 'S6'];
    st.turn = 0;
    return st;
  };
  const legen = (st: State, n: number, ki = false): void =>
    go(st, 'h', { type: 'shplay', from: 'hand', idx: Array.from({ length: n }, (_, i) => i) }, ki);

  it('eine 10 zählt nur auf einem Stapel mit Karten', () => {
    const voll = lage(['C7'], ['H10']);
    legen(voll, 1);
    expect(zahl(voll, 'h')).toEqual({ verbrannt: 1 });
    const leer = lage([], ['H10', 'S10']);
    legen(leer, 2);
    expect(leer.sh!.burned.length).toBeGreaterThan(0);
    expect(zahl(leer, 'h')).toEqual({});
  });

  it('vier Gleiche sind eine Bombe, die der KI nicht', () => {
    const st = lage(['C9', 'D9', 'S9'], ['H9']);
    legen(st, 1);
    expect(zahl(st, 'h')).toEqual({ bombe: 1 });
    const ki = lage(['C9', 'D9', 'S9'], ['H9']);
    legen(ki, 1, true);
    expect(zahl(ki, 'h')).toEqual({});
  });
});

describe('Durak', () => {
  const lage = (hands: Record<string, Card[]>, transfer = false): State => {
    const st = table('durak', Object.keys(hands).length, { dk: { transfer } });
    Object.assign(st.dk!, {
      trump: 'H6',
      deck: [],
      P: hands,
      att: 'h',
      def: 'p1',
      limit: Math.min(6, hands.p1!.length),
    });
    st.turn = 0;
    return st;
  };
  const auf = (c: Card): Action => ({ type: 'dkattack', idx: [], cards: [c] });
  const zu = (ac: Card, c: Card): Action => ({ type: 'dkdefend', a: 0, i: 0, ac, c });

  it('ein ganzer Angriff ist eine Abwehr, auch wenn andere ihn mit Passen beenden', () => {
    const st = lage({ h: ['C7', 'S8', 'SK'], p1: ['C9', 'CK', 'DK'], p2: ['S9', 'SA'] });
    go(st, 'h', auf('C7'));
    go(st, 'p1', zu('C7', 'C9'));
    go(st, 'p2', auf('S9'));
    go(st, 'p1', { type: 'dktake' });
    go(st, 'h', { type: 'dkpass' });
    go(st, 'p2', { type: 'dkpass' });
    // Aufgenommen: Druck für den, der eröffnet hat, keine Abwehr
    expect(st.mo?.n).toEqual({ h: { druck: 1 } });
    const ab = lage({ h: ['C7', 'S8', 'SK'], p1: ['C9', 'CK', 'DK'], p2: ['S7', 'SA'] });
    go(ab, 'h', auf('C7'));
    go(ab, 'p1', zu('C7', 'C9'));
    go(ab, 'h', { type: 'dkpass' });
    go(ab, 'p2', { type: 'dkpass' });
    expect(ab.mo?.n).toEqual({ p1: { abwehr: 1 } });
  });

  it('schlug die KI eine der Karten oder eröffnete sie, zählt es nicht', () => {
    const ab = lage({ h: ['C7', 'D7', 'SK'], p1: ['C9', 'DK', 'CK'], p2: ['S9', 'SA'] });
    go(ab, 'h', auf('C7'));
    go(ab, 'p1', zu('C7', 'C9'), true);
    go(ab, 'h', auf('D7'));
    go(ab, 'p1', zu('D7', 'DK'));
    go(ab, 'h', { type: 'dkpass' });
    go(ab, 'p2', { type: 'dkpass' });
    expect(ab.log.some((e) => e.k === 'dkbito')).toBe(true);
    expect(ab.mo?.n).toEqual({});
    const druck = lage({ h: ['C7', 'S8'], p1: ['D9', 'DK'] });
    go(druck, 'h', auf('C7'), true);
    go(druck, 'p1', { type: 'dktake' });
    go(druck, 'h', { type: 'dkpass' });
    expect(druck.mo?.n).toEqual({});
  });

  it('kommt der eigene Angriff durch Weiterschieben zurück, ist Aufnehmen kein Druck', () => {
    const st = lage({ h: ['C7', 'S8', 'SK'], p1: ['D7', 'DK'] }, true);
    go(st, 'h', auf('C7'));
    go(st, 'p1', { type: 'dktransfer', idx: [], cards: ['D7'] });
    // Mehr als zwei Karten passen nicht gegen h, das Aufnehmen gilt sofort
    go(st, 'h', { type: 'dktake' });
    expect(st.log.some((e) => e.k === 'dkpickup' && e.p === 'h')).toBe(true);
    expect(st.mo?.n).toEqual({});
  });

  it('sechs Karten in einem Angriff abgewehrt', () => {
    const c = (s: string, r: string[]): Card[] => r.map((x) => `${s}${x}` as Card);
    const st = lage({
      h: ['C7', 'S7', 'D7', 'C8', 'S8', 'D8', 'SA'],
      p1: [...c('H', ['7', '8', '9', '10', 'B', 'D']), 'SK'],
    });
    st.dk!.limit = 6;
    go(st, 'h', { type: 'dkattack', idx: [], cards: ['C7', 'S7', 'D7'] });
    go(st, 'p1', zu('C7', 'H8'));
    go(st, 'h', { type: 'dkattack', idx: [], cards: ['C8', 'S8', 'D8'] });
    for (const [a, d] of [
      ['S7', 'H7'],
      ['D7', 'H9'],
      ['C8', 'H10'],
      ['S8', 'HB'],
      ['D8', 'HD'],
    ] as [Card, Card][])
      go(st, 'p1', zu(a, d));
    expect(zahl(st, 'p1')).toEqual({ abwehr: 1, sechs: 1 });
  });
});

describe('Spicker', () => {
  const lage = (P: Record<string, Card[]>, rules = {}): State => {
    const st = table('cabo', 3, { cb: rules });
    for (const p of st.players) go(st, p.id, { type: 'cblook', ids: st.cb!.P[p.id]!.slice(0, 2).map((s) => s.id) });
    let id = 900;
    for (const [pid, row] of Object.entries(P)) st.cb!.P[pid] = row.map((c) => ({ id: id++, c }));
    st.turn = 0;
    return st;
  };
  /** h ruft, die anderen ziehen und legen ab */
  const ruf = (st: State, ki = false): void => {
    go(st, 'h', { type: 'cbcabo' }, ki);
    while (st.phase === 'play') fallbackMove(st, st.players[st.turn]!.id, rngF(2));
  };
  const GUT = { h: ['CA', 'S2'], p1: ['C9', 'S9'], p2: ['D9', 'D8'] } as Record<string, Card[]>;

  it('richtig gerufen zählt am Partieende, nicht der Ruf der KI', () => {
    const st = lage(GUT);
    ruf(st);
    expect(st.mo?.n).toEqual({ h: { ruf: 1 } });
    const ki = lage(GUT);
    ruf(ki, true);
    expect(ki.mo?.n).toEqual({});
    const falsch = lage({ ...GUT, h: ['CK', 'SK'] });
    ruf(falsch);
    expect(falsch.mo?.n).toEqual({});
  });

  it('genau 100 Punkte', () => {
    const st = lage(GUT);
    st.players[1]!.cbp = 100 - 18;
    ruf(st);
    expect(st.log.some((e) => e.k === 'cbreset' && e.p === 'p1')).toBe(true);
    expect(zahl(st, 'p1')).toEqual({ hundert: 1 });
  });
});

describe('Pasch', () => {
  /** Würfelt genau diese Augen */
  const augen = (...d: number[]): (() => number) => {
    let i = 0;
    return () => ((d[i++ % d.length] ?? 1) - 0.5) / 6;
  };
  const lage = (): State => {
    const st = table('pasch', 2);
    const P = st.pa!;
    delete P.s;
    Object.assign(P, { roll: 0, dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false] });
    st.turn = 0;
    return st;
  };
  const wurf = (st: State, d: number[], keep?: number[], ki = false): void =>
    assert.equal(act(st, 'h', { type: 'paroll', ...(keep ? { keep } : {}) }, augen(...d), ki), null);

  it('jeder Pasch und jede große Straße einmal, nicht noch einmal beim Liegenlassen', () => {
    const st = lage();
    wurf(st, [6, 6, 6, 6, 2]);
    expect(zahl(st, 'h')).toEqual({});
    wurf(st, [6], [0, 1, 2, 3]);
    expect(st.pa!.dice).toEqual([6, 6, 6, 6, 6]);
    wurf(st, [6], [0, 1, 2, 3]);
    expect(zahl(st, 'h')).toEqual({ pasch: 1 });
    const gr = lage();
    wurf(gr, [2, 3, 4, 5, 6]);
    expect(zahl(gr, 'h')).toEqual({ strasse: 1 });
    const kl = lage();
    wurf(kl, [1, 2, 3, 4, 6]);
    expect(zahl(kl, 'h')).toEqual({});
    const ki = lage();
    wurf(ki, [5, 5, 5, 5, 5], undefined, true);
    expect(zahl(ki, 'h')).toEqual({});
    // Mit gesparten Würfen ist ein Pasch keine Kunst, die Straße schon
    const viele = lage();
    viele.rules.pa!.save = true;
    wurf(viele, [5, 5, 5, 5, 5]);
    wurf(viele, [2, 3, 4, 5, 6], []);
    expect(zahl(viele, 'h')).toEqual({ strasse: 1 });
  });

  it.each([
    [250, {}, {}],
    [251, {}, { p250: 1 }],
    // Geschenkt oder ein Unglück, beides zählt nicht
    [300, { save: true }, {}],
    [300, { low: true }, {}],
  ])('Endstand %i mit %j', (summe, pa, soll) => {
    const st = lage();
    Object.assign(st.rules.pa!, pa);
    const P = st.pa!;
    // Alle Felder voll bis auf das letzte von h, das bekommt 0 Punkte (fünf verschiedene Augen sind kein Dreier)
    const leer = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
    P.P = { h: { ...leer, chance: summe }, p1: { ...leer } };
    delete P.P.h!.k3;
    P.t = PA_FIELDS.length * 2 - 1;
    wurf(st, [1, 2, 3, 4, 6]);
    go(st, 'h', { type: 'pascore', f: 'k3' });
    expect(st.phase).toBe('over');
    expect(zahl(st, 'h')).toEqual(soll);
  });
});

describe('Rommé', () => {
  /** h ist dran, alle haben ausgelegt, von p1 liegt eine Reihe mit Joker */
  const lage = (hand: Card[], open = ['h', 'p1', 'p2']): State => {
    const st = table('romme');
    const S = st.ro!;
    const figs = [{ id: 1, by: 'p1', k: 'run' as const, c: ['H5', 'X1', 'H7'] as Card[], at: 5 }];
    Object.assign(S, { P: { h: hand, p1: ['C2', 'C3'], p2: ['S2', 'S3'] }, figs, fid: 1, open, pile: ['D2'] });
    S.deck = ['C9', 'S9', 'C10', 'D9:2'];
    st.turn = 0;
    return st;
  };
  const zieh: Action = { type: 'rodraw', from: 'deck' };
  const tausch: Action = { type: 'roswap', f: 1, card: 'H6' };
  const joker: Action = { type: 'roadd', f: 1, cards: ['X1'] };
  const an: Action = { type: 'roadd', f: 1, cards: ['H8'] };
  const ab: Action = { type: 'rodrop', card: 'C4' };

  it('zählt erst beim Ablegen, Zurückgenommenes nie', () => {
    const st = lage(['H6', 'H8', 'C4', 'S5']);
    for (const a of [zieh, an, tausch, joker]) go(st, 'h', a);
    expect(zahl(st, 'h')).toEqual({});
    const mit = structuredClone(st);
    go(mit, 'h', ab);
    // Der Joker geht wieder an dieselbe fremde Reihe
    expect(zahl(mit, 'h')).toEqual({ joker: 1, anlegen: 2 });
    go(st, 'h', { type: 'roback' });
    go(st, 'h', ab);
    expect(zahl(st, 'h')).toEqual({});
  });

  it('läuft nur die Uhr ab, bleibt das Eigene, was die KI gelegt hat, zählt nicht', () => {
    const uhr = lage(['H6', 'H8', 'C4', 'S5']);
    for (const a of [zieh, an]) go(uhr, 'h', a);
    fallbackMove(uhr, 'h', rngF(1));
    expect(zahl(uhr, 'h')).toEqual({ anlegen: 1 });
    const ki = lage(['H6', 'H8', 'C4', 'S5']);
    go(ki, 'h', zieh);
    go(ki, 'h', an, true);
    go(ki, 'h', ab);
    expect(zahl(ki, 'h')).toEqual({});
    // Der nächste eigene Zug zählt wieder
    for (const id of ['p1', 'p2']) fallbackMove(ki, id, rngF(1));
    for (const a of [zieh, tausch, joker, { type: 'rodrop', card: 'S5' } as Action]) go(ki, 'h', a);
    expect(zahl(ki, 'h')).toEqual({ joker: 1, anlegen: 1 });
  });

  it('Hand-Rommé nur aus eigener Hand und nur in einem Zug', () => {
    const drei: Action = { type: 'rolay', cards: ['C5', 'C6', 'C7'] };
    const aus: Action = { type: 'rodrop', card: 'D9:2' };
    const st = lage(['C5', 'C6', 'C7'], ['p1']);
    for (const a of [zieh, drei, aus]) go(st, 'h', a);
    expect(zahl(st, 'h')).toEqual({ hand: 1 });
    const vorher = lage(['C5', 'C6', 'C7']);
    for (const a of [zieh, drei, aus]) go(vorher, 'h', a);
    expect(zahl(vorher, 'h')).toEqual({});
    const ki = lage(['C5', 'C6', 'C7'], ['p1']);
    go(ki, 'h', zieh);
    go(ki, 'h', drei, true);
    go(ki, 'h', aus);
    expect(zahl(ki, 'h')).toEqual({});
  });
});

describe('Schocken', () => {
  const augen = (d: number[]): (() => number) => {
    let i = 0;
    return () => ((d[i++] ?? 1) - 0.5) / 6;
  };
  /** Drei Leute, h beginnt */
  const lage = (): State => {
    const st = table('schocken');
    st.sc!.order = ['h', 'p1', 'p2'];
    st.turn = 0;
    return st;
  };
  const wurf = (st: State, id: string, d: number[], ki = false): void =>
    assert.equal(act(st, id, { type: 'scthrow' }, augen(d), ki), null);
  /** h wirft zweimal und liegt hinten, p1 und p2 bleiben beim ersten Wurf. `ki` zieht für p1 */
  const runde = (st: State, p1: number[], ki: { wurf?: boolean; steht?: boolean } = {}): void => {
    wurf(st, 'h', [2, 3, 5]);
    wurf(st, 'h', [2, 2, 1]);
    go(st, 'h', { type: 'scstand' });
    wurf(st, 'p1', p1, ki.wurf);
    go(st, 'p1', { type: 'scstand' }, ki.steht);
    wurf(st, 'p2', [6, 6, 4]);
    go(st, 'p2', { type: 'scstand' });
  };

  it('Schock aus im ersten Wurf zählt dreifach, nicht wenn die KI warf oder stehen ließ', () => {
    const st = lage();
    runde(st, [1, 1, 1]);
    expect(st.phase).toBe('end');
    expect(['h', 'p1', 'p2'].map((id) => zahl(st, id))).toEqual([{}, { aus: 1, eins: 1, rein: 1 }, { rein: 1 }]);
    for (const ki of [{ wurf: true }, { steht: true }]) {
      const st = lage();
      runde(st, [1, 1, 1], ki);
      expect(['h', 'p1', 'p2'].map((id) => zahl(st, id))).toEqual([{}, {}, { rein: 1 }]);
    }
  });

  it('half die KI nur in einer früheren Runde, fällt allein die saubere Hälfte weg', () => {
    const st = lage();
    runde(st, [6, 6, 5], { wurf: true });
    expect(st.phase).toBe('play');
    runde(st, [1, 1, 1]);
    expect(['h', 'p1', 'p2'].map((id) => zahl(st, id))).toEqual([{}, { aus: 1, eins: 1 }, { rein: 1 }]);
  });

  it('gibt es nur einen Wurf, ist Stehenlassen keine Kunst', () => {
    const st = lage();
    wurf(st, 'h', [2, 2, 1]);
    go(st, 'h', { type: 'scstand' });
    wurf(st, 'p1', []);
    // Mit dem letzten Wurf gehen die Becher hoch, erst da fallen die verdeckten Würfel
    wurf(st, 'p2', [1, 1, 1, 6, 6, 4]);
    expect(st.phase).toBe('end');
    expect(zahl(st, 'p1')).toEqual({ aus: 1, rein: 1 });
  });
});

describe('Wem es gehört und wer es sieht', () => {
  const zuEnde = (st: State, seed: number, auto = false): void => {
    const rng = rngF(seed);
    for (let i = 0; i < 6000 && st.phase !== 'over'; i++) {
      if (st.sh?.win?.lock) act(st, st.host, { type: 'shunlock', id: st.sh.win.id }, rng);
      if (glRace(st, rng)) continue;
      let moved = false;
      for (const p of st.players) {
        const a = botDecide(viewFor(st, p.id), rng, 'normal');
        if (a && !act(st, p.id, a, rng, auto)) {
          moved = true;
          if (a.type !== 'ready') break;
        }
      }
      if (!moved) fallbackMove(st, st.players[st.turn]?.id ?? 'h', rng);
    }
    expect(st.phase).toBe('over');
  };

  it.each((Object.keys(WEGE) as GameKind[]).filter((g) => !imBau(g)))(
    '%s: über viele Partien nur bekannte Wege, nie vorher in einer Ansicht',
    (game) => {
      const gesehen = new Set<string>();
      for (let g = 0; g < 25; g++) {
        const st = table(game, 2 + (g % 4), { fill: false });
        const rng = rngF(g + 50);
        for (let i = 0; i < 40 && st.phase !== 'over'; i++) {
          const p = st.players[i % st.players.length]!;
          const v = viewFor(st, p.id);
          expect('mo' in v).toBe(false);
          const a = botDecide(v, rng, 'normal');
          if (a) act(st, p.id, a, rng);
        }
        zuEnde(st, g);
        for (const p of st.players) {
          const v = viewFor(st, p.id);
          expect(Object.keys(v.prev?.mo ?? {})).toEqual(v.prev?.mo ? [p.id] : []);
          expect(sanitizeView(JSON.parse(JSON.stringify(v)))).toBeTruthy();
          const r = resultOf(v, 'TEST1')!;
          expect(r.momente).toEqual(st.prev?.mo?.[p.id]);
          for (const [weg, x] of Object.entries(r.momente ?? {})) {
            expect(WEGE[game]).toContain(weg);
            expect(x).toBeGreaterThan(0);
            gesehen.add(weg);
          }
          expect(st.evening?.rows.find((x) => x.id === p.id)?.mo).toEqual(r.momente);
        }
      }
      // Was in 25 Partien nie vorkam, hätte dieser Lauf nicht geprüft
      console.log('momente', game, [...gesehen].join(' '));
      expect(gesehen.size).toBeGreaterThan(0);
    },
  );

  it('spielt die KI für alle, bleibt nur, was am Ergebnis hängt', () => {
    const st = table('durak', 3);
    zuEnde(st, 4, true);
    expect(st.prev?.mo).toBeUndefined();
    const sh = table('shithead', 3);
    zuEnde(sh, 4, true);
    // Kein Shithead geworden, zwei von drei. Einzelne Züge der KI nach abgelaufener Uhr schaden nicht
    expect(Object.values(sh.prev?.mo ?? {})).toEqual([{ kein: 1 }, { kein: 1 }]);
  });

  it('saß die KI zwischendurch auf dem Platz, fällt weg, was am Ergebnis hängt', () => {
    let fertig = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const st = table('shithead', 3);
      toBot(st, 'p1');
      fallbackMove(st, 'p1', rngF(1));
      reclaimSeat(st, 'p1');
      zuEnde(st, seed);
      for (const id of ['h', 'p2']) expect(!!zahl(st, id).kein, id).toBe(st.sh!.finished.includes(id));
      expect(zahl(st, 'p1').kein).toBeUndefined();
      if (st.sh!.finished.includes('p1')) fertig++;
    }
    // Nur wer nicht Shithead wurde, hätte es sonst bekommen
    expect(fertig).toBeGreaterThan(0);
    // Wer am Ende weg ist, bekommt es auch nicht
    const weg = table('shithead', 2);
    weg.players.forEach((p) => (p.away = true));
    zuEnde(weg, 4, true);
    expect(weg.prev?.mo).toBeUndefined();
  });

  it('wer einen Platz übernimmt, erbt keine Zahlen, wer zurückkommt, behält seine', () => {
    const st = table('durak', 3);
    st.mo!.n = { p1: { abwehr: 3 }, h: { druck: 1 } };
    toBot(st, 'p1');
    const zurueck = structuredClone(st);
    reclaimSeat(zurueck, 'p1');
    expect(zurueck.mo?.n.p1).toEqual({ abwehr: 3 });
    takeSeat(st, 'p1', 'Neu');
    expect(st.mo?.n).toEqual({ h: { druck: 1 } });
  });

  it('geht bei der Übergabe mit, die Summen des Abends bleiben beim Gastgeber', () => {
    const st = table('durak', 3);
    st.mo!.n = { h: { druck: 2 } };
    const gleich = (): State => {
      const x = JSON.parse(JSON.stringify(st)) as State;
      expect(sanitizeState(x)).toBe(true);
      migrate(x);
      return x;
    };
    expect(gleich().mo).toEqual(st.mo);
    zuEnde(st, 9);
    const summe = st.evening!.rows.find((r) => r.id === 'h')!.mo!;
    expect(summe.druck).toBeGreaterThanOrEqual(2);
    expect(gleich().evening?.rows.find((r) => r.id === 'h')?.mo).toEqual(summe);
    go(st, 'h', { type: 'tolobby' });
    expect(st.phase).toBe('lobby');
    const v = viewFor(st, 'p1');
    expect(v.evening?.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(v.evening)).not.toContain('druck');
    expect(JSON.stringify(eveningRows(st.evening!, st.players))).not.toContain('druck');
  });

  it('ein Stand ohne Zählwerk (alter Gastgeber) liefert kein Feld', () => {
    const st = table('durak', 3);
    delete st.mo;
    zuEnde(st, 9);
    expect(resultOf(viewFor(st, 'h'), 'TEST1')).not.toHaveProperty('momente');
  });
});
