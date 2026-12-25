/*
 * Pasch, Sonderfälle der Regeln: weitere Pasche beim Streichen und beim Gleichstand, Hausregeln zusammen, Anwürfeln und
 * Stechen über mehrere Runden, jemand geht dabei, die Uhr je Wurf mit jeder wählbaren Zeit.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { act } from '../../src/game/actions';
import { clockTurn, turnSecsOf } from '../../src/game/clock';
import { PA_FIELDS, PA_SHORT, TURN_SECS } from '../../src/game/constants';
import { quitPlayer } from '../../src/game/flow';
import { paLogic, paOpen } from '../../src/game/pasch';
import { reclaimSeat } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, ActResult, PaCard, PaField, PaRules, PaState, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { App } from '../../src/ui/app';
import { codeOf, paSkipOpen, rngF } from './helpers';

vi.mock('../../src/net/host', async (orig) => ({
  ...(await orig<typeof import('../../src/net/host')>()),
  hostCommit: () => {},
}));

/** Pasch mit `n` Leuten: h (Gastgeber), p1, p2 und so weiter. `open` lässt das Anwürfeln stehen */
function tisch(n: number, pa: Partial<PaRules> = {}, o: { secs?: number; open?: boolean } = {}): State {
  const rng = rngF(3);
  const st = newState('h', 'Hanna');
  expect(act(st, 'h', { type: 'game', game: 'pasch' }, rng)).toBeNull();
  const rules = { turnSecs: o.secs ?? 0, seats: 8, fill: false, pa };
  expect(act(st, 'h', { type: 'rules', rules }, rng)).toBeNull();
  for (let i = 1; i < n; i++) expect(addPlayer(st, `p${i}`, `P${i}`)).toBeNull();
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  if (!o.open) paSkipOpen(st, rng);
  return st;
}

const pa = (st: State): PaState => st.pa as PaState;
const dran = (st: State): string => st.players[st.turn]!.id;

/** Zufall, der genau diese Augen bringt, ein Wert je Würfel, der rollt */
function augen(...d: number[]): Rng {
  let k = 0;
  return () => (d[k++]! - 0.5) / 6;
}

/** Wurf der Person am Zug, `d` nur für die Würfel, die rollen */
const wirf = (st: State, d: number[], keep?: number[]): ActResult =>
  act(st, dran(st), { type: 'paroll', ...(keep ? { keep } : {}) }, augen(...d));

const trag = (st: State, f: PaField): ActResult => act(st, dran(st), { type: 'pascore', f });

/** Block voller Nullen, `frei` fehlt noch, `pts` steht drin */
const block = (frei: readonly PaField[], pts: PaCard = {}): PaCard =>
  ({ ...Object.fromEntries(PA_FIELDS.filter((f) => !frei.includes(f)).map((f) => [f, 0])), ...pts }) as PaCard;

/** Eine Runde Anwürfeln oder Stechen: Jede Person wirft fünfmal die Augen aus `w` */
function runde(st: State, w: Record<string, number>): void {
  for (const id of [...pa(st).s!.ids]) {
    expect(dran(st)).toBe(id);
    expect(wirf(st, Array<number>(5).fill(w[id]!))).toBeNull();
  }
}

describe('Pasch: weitere Pasche', () => {
  it('Ist beides voll, wird ein oberes Feld gestrichen und die Zusatzpunkte gibt es trotzdem', () => {
    for (const force of [false, true]) {
      const st = tisch(2, { force });
      const me = dran(st);
      pa(st).P[me] = block(['n1', 'n2'], { pasch: 50 });
      expect(wirf(st, [4, 4, 4, 4, 4])).toBeNull();
      expect(codeOf(trag(st, 'n4'))).toBe('pa.taken');
      expect(trag(st, 'n2')).toBeNull();
      expect(pa(st).P[me]!.n2).toBe(0);
      expect(pa(st).x[me]).toBe(50);
    }
  });

  it('Jeder weitere Pasch bringt seine Punkte, der zweite ersetzt den ersten nicht', () => {
    const st = tisch(2, { hundred: true });
    const me = dran(st);
    pa(st).P[me] = { pasch: 50 };
    expect(wirf(st, [3, 3, 3, 3, 3])).toBeNull();
    expect(trag(st, 'n3')).toBeNull();
    expect(pa(st).x[me]).toBe(100);
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(trag(st, 'chance')).toBeNull();
    expect(dran(st)).toBe(me);
    expect(wirf(st, [6, 6, 6, 6, 6])).toBeNull();
    expect(trag(st, 'large')).toBeNull();
    // 50 Pasch, 15 Dreier, 40 große Straße, zweimal 100 obendrauf
    expect(paLogic.pts(st, me)).toBe(305);
  });

  it('Joker-Pflicht und Weitere Pasche 100 gelten nur zusammen mit Weitere Pasche', () => {
    const start = (more: boolean): { st: State; me: string } => {
      const st = tisch(2, { more, force: true, hundred: true });
      const me = dran(st);
      pa(st).P[me] = { pasch: 50 };
      expect(wirf(st, [2, 2, 2, 2, 2])).toBeNull();
      return { st, me };
    };
    const aus = start(false);
    expect(trag(aus.st, 'full')).toBeNull();
    expect(pa(aus.st).P[aus.me]).toEqual({ pasch: 50, full: 0 });
    expect(pa(aus.st).x[aus.me]).toBeUndefined();
    const an = start(true);
    expect(codeOf(trag(an.st, 'full'))).toBe('pa.joker');
    expect(trag(an.st, 'n2')).toBeNull();
    expect(pa(an.st).P[an.me]).toEqual({ pasch: 50, n2: 10 });
    expect(pa(an.st).x[an.me]).toBe(100);
  });

  it('Zusatzpunkte zählen beim Gleichstand vorn mit und führen ins Stechen', () => {
    const st = tisch(2);
    pa(st).P = {
      h: block(['n3'], { pasch: 50 }),
      p1: block([], { small: 30, large: 40, chance: 30 }),
    };
    st.turn = 0;
    // Gestrichen, aber 50 obendrauf: 100 gegen 100
    expect(wirf(st, [4, 4, 4, 4, 4])).toBeNull();
    expect(trag(st, 'n3')).toBeNull();
    expect(st.phase).toBe('play');
    expect(pa(st).s?.ids).toEqual(['h', 'p1']);
    runde(st, { h: 1, p1: 6 });
    expect(st.winner).toBe('p1');
    expect(st.players.map((p) => p.place)).toEqual([2, 1]);
  });
});

describe('Pasch: Würfel halten', () => {
  it('Freigegebene Würfel rollen wieder, mit fünf gehaltenen geht kein Wurf', () => {
    const st = tisch(2);
    const me = dran(st);
    expect(wirf(st, [1, 2, 3, 4, 5])).toBeNull();
    for (let i = 0; i < 5; i++) expect(act(st, me, { type: 'pahold', i })).toBeNull();
    expect(codeOf(wirf(st, [6]))).toBe('pa.allHeld');
    expect(codeOf(act(st, me, { type: 'pashake' }))).toBe('pa.allHeld');
    expect(act(st, me, { type: 'pahold', i: 2 })).toBeNull();
    expect(wirf(st, [6])).toBeNull();
    expect(pa(st).dice).toEqual([1, 2, 6, 4, 5]);
    // Gehaltenes bleibt bis zum dritten Wurf gehalten, auch das lässt sich noch freigeben
    expect(act(st, me, { type: 'pahold', i: 0 })).toBeNull();
    expect(wirf(st, [3, 3])).toBeNull();
    expect(pa(st).dice).toEqual([3, 2, 3, 4, 5]);
  });

  it('Der erste Wurf und jeder Anwurf rollen alle fünf, auch wenn jemand etwas halten will', () => {
    const st = tisch(2);
    expect(wirf(st, [6, 6, 6, 6, 6], [0, 1])).toBeNull();
    expect(pa(st).dice).toEqual([6, 6, 6, 6, 6]);
    expect(pa(st).held).toEqual([false, false, false, false, false]);
    // Ab dem zweiten Wurf gilt das Halten
    expect(wirf(st, [1, 1, 1], [0, 1])).toBeNull();
    expect(pa(st).dice).toEqual([6, 6, 1, 1, 1]);
    const auf = tisch(2, {}, { open: true });
    const wer = dran(auf);
    expect(wirf(auf, [2, 2, 2, 2, 2], [0, 1, 2, 3, 4])).toBeNull();
    expect(pa(auf).s?.d[wer]).toEqual([2, 2, 2, 2, 2]);
  });
});

describe('Pasch: Anwürfeln und Stechen', () => {
  it('Zweimal Gleichstand beim Anwürfeln und jemand geht: nur die Besten werfen nach, danach geht es reihum', () => {
    const st = tisch(4, {}, { open: true });
    const [a, b, c, d] = pa(st).s!.ids as [string, string, string, string];
    runde(st, { [a]: 5, [b]: 1, [c]: 5, [d]: 2 });
    expect(pa(st).s?.ids).toEqual([a, c]);
    // Der Gastgeber kann nicht gehen, ohne dass der Tisch wechselt
    const weg = a === 'h' ? c : a;
    quitPlayer(st, weg);
    expect(st.players.find((p) => p.id === weg)?.bot).toBe(true);
    runde(st, { [a]: 3, [c]: 3 });
    expect(pa(st).s?.ids).toEqual([a, c]);
    runde(st, { [a]: weg === a ? 6 : 1, [c]: weg === c ? 6 : 1 });
    expect(pa(st).s).toBeUndefined();
    expect(dran(st)).toBe(weg);
    const start = st.turn;
    for (let k = 0; k < 4; k++) {
      expect([st.turn, pa(st).r]).toEqual([(start + k) % 4, 1]);
      expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
      expect(trag(st, 'chance')).toBeNull();
    }
    expect([st.turn, pa(st).r]).toEqual([start, 2]);
  });

  it('Stechen zu viert: Wer früher ausscheidet, steht weiter hinten, gemeinsam Ausgeschiedene teilen den Platz', () => {
    const st = tisch(5);
    const vorn = ['h', 'p1', 'p2', 'p3'];
    for (const id of vorn) pa(st).P[id] = block([], { chance: 10 });
    pa(st).P.p4 = block(['chance']);
    st.turn = 4;
    expect(wirf(st, [1, 1, 1, 1, 2])).toBeNull();
    expect(trag(st, 'chance')).toBeNull();
    expect(pa(st).s?.ids).toEqual(vorn);
    // Alle gleich, niemand scheidet aus
    runde(st, { h: 3, p1: 3, p2: 3, p3: 3 });
    expect(pa(st).s?.ids).toEqual(vorn);
    runde(st, { h: 6, p1: 6, p2: 3, p3: 2 });
    expect(pa(st).s?.ids).toEqual(['h', 'p1']);
    // Wer im Stechen geht, sticht als KI weiter und kann gewinnen
    quitPlayer(st, 'p1');
    runde(st, { h: 1, p1: 6 });
    expect(st.phase).toBe('over');
    expect(st.winner).toBe('p1');
    expect(st.players.map((p) => p.place)).toEqual([2, 1, 3, 3, 5]);
  });

  it('Der Bonus ab 63 oben entscheidet auch die kurze Partie', () => {
    const st = tisch(2, { short: true });
    pa(st).P = {
      h: { n2: 6, n3: 9, n4: 12, n5: 15, n6: 18, chance: 5 },
      // 62 oben, einer zu wenig
      p1: { n1: 2, n2: 6, n3: 9, n4: 12, n5: 15, n6: 18, chance: 30 },
    };
    st.turn = 0;
    expect(wirf(st, [1, 1, 1, 5, 6])).toBeNull();
    expect(trag(st, 'n1')).toBeNull();
    expect(st.phase).toBe('over');
    expect([paLogic.pts(st, 'h'), paLogic.pts(st, 'p1')]).toEqual([63 + 5 + 35, 62 + 30]);
    expect(st.winner).toBe('h');
  });
});

describe('Pasch: Hausregeln zusammen, Sonderfälle', () => {
  it('Kurze Partie von oben nach unten zu acht: sieben Runden, in jeder tragen alle dasselbe Feld ein', () => {
    const st = tisch(8, { short: true, order: true });
    const rng = rngF(11);
    for (let i = 0; i < 8 * 7; i++) {
      const wer = dran(st);
      expect(pa(st).r).toBe(1 + Math.floor(i / 8));
      const f = PA_SHORT[pa(st).r - 1];
      expect(paLogic.auto(st, wer, rng)).toBeNull();
      expect(st.log.filter((e) => e.k === 'pascore').at(-1)).toMatchObject({ p: wer, f });
    }
    expect(Object.values(pa(st).P).every((card) => !paOpen(card, st.rules.pa).length)).toBe(true);
    // Vorbei oder vorn gleichauf, dann wird gestochen
    expect(st.phase === 'over' || !!pa(st).s).toBe(true);
  });

  it('Mit Ansage und Von oben nach unten: Ansagen geht nur fürs oberste freie Feld und gilt nur für diesen Zug', () => {
    const st = tisch(2, { call: true, order: true });
    const me = dran(st);
    pa(st).P[me] = { n1: 1 };
    const sag = (f: PaField): ActResult => act(st, me, { type: 'pacall', f });
    expect(wirf(st, [6, 6, 6, 5, 4])).toBeNull();
    expect(codeOf(sag('full'))).toBe('pa.order');
    expect(codeOf(sag('n1'))).toBe('pa.taken');
    // Auch wenn nur ein Feld in Frage kommt, muss es vor dem zweiten Wurf angesagt sein
    expect(codeOf(wirf(st, [5, 5], [0, 1, 2]))).toBe('pa.callFirst');
    expect(sag('n2')).toBeNull();
    expect(wirf(st, [5, 5], [0, 1, 2])).toBeNull();
    // Full House liegt, angesagt sind die Zweier: gestrichen
    expect(trag(st, 'n2')).toBeNull();
    expect(pa(st).P[me]).toEqual({ n1: 1, n2: 0 });
    expect(dran(st)).not.toBe(me);
    expect(wirf(st, [1, 1, 1, 1, 2])).toBeNull();
    expect(codeOf(wirf(st, [1], [0, 1, 2, 3]))).toBe('pa.callFirst');
  });

  it('Wer nach der Ansage geht: Die KI trägt ins angesagte Feld ein, der Block bleibt für die Rückkehr', () => {
    const st = tisch(3, { call: true });
    const rng = rngF(5);
    while (dran(st) === 'h') expect(paLogic.auto(st, 'h', rng)).toBeNull();
    const me = dran(st);
    const platz = st.turn;
    const t0 = pa(st).t;
    expect(wirf(st, [6, 6, 6, 6, 5])).toBeNull();
    expect(act(st, me, { type: 'pacall', f: 'n1' })).toBeNull();
    expect(wirf(st, [5], [0, 1, 2, 3])).toBeNull();
    quitPlayer(st, me);
    expect(st.players[platz]).toMatchObject({ id: me, bot: true });
    expect(pa(st)).toMatchObject({ dice: [6, 6, 6, 6, 5], roll: 2, c: 'n1' });
    for (let i = 0; i < 4 && pa(st).t === t0; i++) {
      const a = botDecide(viewFor(st, me, true), rng, 'normal');
      expect(a).not.toBeNull();
      expect(act(st, me, a!, rng)).toBeNull();
    }
    expect(Object.keys(pa(st).P[me]!)).toEqual(['n1']);
    expect(st.turn).toBe((platz + 1) % 3);
    reclaimSeat(st, me);
    expect(st.players[platz]!.bot).toBeUndefined();
    while (dran(st) !== me) expect(paLogic.auto(st, dran(st), rng)).toBeNull();
    expect(wirf(st, [1, 1, 1, 1, 1])).toBeNull();
    expect(codeOf(trag(st, 'n1'))).toBe('pa.taken');
    expect(trag(st, 'pasch')).toBeNull();
  });
});

describe('Pasch: Uhr je Wurf', () => {
  afterEach(() => {
    resetClock();
    H.st = null;
    App.role = null;
    vi.useRealTimers();
  });

  it('Jede wählbare Zeit: erste Runde eine Stufe kürzer, nach dem dritten Wurf die Hälfte mehr', () => {
    // Gewählt, in der ersten Runde
    const zeiten = [
      [10, 10],
      [15, 10],
      [20, 15],
      [30, 20],
      [45, 30],
      [60, 45],
      [90, 60],
    ] as const;
    expect(zeiten.map(([s]) => s)).toEqual(TURN_SECS.filter((s) => s > 0));
    for (const [secs, erste] of zeiten) {
      const st = tisch(2, {}, { secs, open: true });
      // Das Anwürfeln zählt noch nicht zur ersten Runde
      expect(turnSecsOf(st)).toBe(secs);
      paSkipOpen(st, rngF(3));
      for (const [r, soll] of [
        [1, erste],
        [2, secs],
      ] as const)
        for (let k = 0; k < 2; k++) {
          expect(pa(st).r).toBe(r);
          for (let w = 1; w <= 3; w++) {
            const { key, extra } = clockTurn(st);
            expect([turnSecsOf(st), extra]).toEqual([soll, 0]);
            expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
            expect(clockTurn(st).key).not.toBe(key);
          }
          expect([turnSecsOf(st), clockTurn(st).extra]).toEqual([soll, soll * 500]);
          expect(trag(st, r === 1 ? 'chance' : 'k3')).toBeNull();
        }
    }
    const ohne = tisch(2, {}, { secs: 0 });
    expect(wirf(ohne, [1, 2, 3, 4, 6])).toBeNull();
    expect(clockTurn(ohne).ids).toEqual([]);
  });

  it('Nur ein Wurf bringt neue Zeit, Halten, Freigeben, Ansagen und Schütteln nicht', () => {
    const st = tisch(2, { call: true }, { secs: 30 });
    const me = dran(st);
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    const { key } = clockTurn(st);
    const zuege: Action[] = [
      { type: 'pahold', i: 0 },
      { type: 'pahold', i: 0 },
      { type: 'pacall', f: 'chance' },
      { type: 'pashake' },
    ];
    for (const a of zuege) {
      expect(act(st, me, a)).toBeNull();
      expect(clockTurn(st).key, a.type).toBe(key);
    }
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(clockTurn(st).key).not.toBe(key);
  });

  it('Läuft die Uhr beim letzten Anwurf ab, wirft die KI nur an, den ersten Zug hat die Person selbst', () => {
    vi.useFakeTimers();
    const st = tisch(2, {}, { secs: 30, open: true });
    const erste = dran(st);
    expect(wirf(st, [1, 1, 1, 1, 1])).toBeNull();
    const letzte = dran(st);
    // Der Ersatzwurf ist echter Zufall. Mit 0 Augen gegenüber beginnt danach sicher, wer die Uhr verpasst hat
    pa(st).s!.d[erste] = [0, 0, 0, 0, 0];
    App.role = 'host';
    H.st = st;
    hostClock(st, 0);
    expect(CLOCK.ids).toEqual([letzte]);
    expect(CLOCK.total).toBe(30_000);
    const { key } = CLOCK;
    expect(expireClock()).toBe(true);
    expect(pa(st).s).toBeUndefined();
    expect(dran(st)).toBe(letzte);
    expect(pa(st).roll).toBe(0);
    expect(pa(st).P[letzte]).toEqual({});
    // Neue Uhr für den ersten eigenen Wurf, jetzt mit der kürzeren Zeit der ersten Runde
    hostClock(st, 0);
    expect(CLOCK.key).not.toBe(key);
    expect(CLOCK.ids).toEqual([letzte]);
    expect(CLOCK.total).toBe(20_000);
  });
});

describe('Pasch: Joker unten', () => {
  it('ein weiterer Pasch zählt als Full House, kleine und große Straße voll, der erste nicht', () => {
    for (const [f, pts] of [
      ['full', 25],
      ['small', 30],
      ['large', 40],
    ] as const)
      for (const zweiter of [true, false]) {
        const st = tisch(2);
        const me = dran(st);
        pa(st).P[me] = zweiter ? { pasch: 50, n6: 18 } : { n6: 18 };
        expect(wirf(st, [6, 6, 6, 6, 6])).toBeNull();
        expect(trag(st, f)).toBeNull();
        expect(pa(st).P[me]![f], `${f}, weiterer Pasch ${zweiter}`).toBe(zweiter ? pts : 0);
      }
  });
});
