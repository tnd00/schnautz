/*
 * Pasch, Sonderfälle der Regeln: weitere Pasche beim Streichen und beim Gleichstand, Hausregeln zusammen, Anwürfeln und
 * Stechen über mehrere Runden, jemand geht dabei, die Uhr je Wurf mit jeder wählbaren Zeit. Am Ende die Zusatzregeln
 * aus 2.33 (Würfe aufsparen, Serviert, Wenigste Punkte gewinnen).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { botDecide } from '../../src/bots/index';
import { paRank } from '../../src/bots/pasch';
import { ctxOfState, rejectText } from '../../src/content/texts';
import { abortRanking } from '../../src/game/abort';
import { act } from '../../src/game/actions';
import { clockTurn, paRollsOf, turnSecsOf } from '../../src/game/clock';
import { DEFAULT_RULES, PA_FIELDS, PA_SHORT, TURN_SECS } from '../../src/game/constants';
import { quitPlayer } from '../../src/game/flow';
import { paLogic, paOpen, paScore, paServed, paTotal, paWhyNot } from '../../src/game/pasch';
import { reclaimSeat } from '../../src/game/seats';
import { addPlayer, newState } from '../../src/game/state';
import type { Action, ActResult, PaCard, PaField, PaRules, PaState, Rng, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { CLOCK, expireClock, hostClock, resetClock } from '../../src/net/clock';
import { H } from '../../src/net/host';
import { sanitizeView } from '../../src/net/sanitize-view';
import { App } from '../../src/ui/app';
import { cueOf, paPechOf } from '../../src/ui/levels';
import { paMax, paPicks, paSaved } from '../../src/ui/pasch/logic';
import { paLeadOf, paMoment } from '../../src/ui/pasch/moments';
import { paSheet } from '../../src/ui/pasch/sheet';
import { paStatus } from '../../src/ui/pasch/status';
import { meNote } from '../../src/ui/pasch/table';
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

// ---------------------------------------------------------------------------------------------------------------
// Zusatzregeln 2.33

/** Wer dran ist, wirft einmal Unsinn und trägt sein oberstes freies Feld ein */
function weiter(st: State): void {
  expect(wirf(st, [1, 2, 2, 3, 5])).toBeNull();
  expect(trag(st, paOpen(pa(st).P[dran(st)]!, st.rules.pa)[0]!)).toBeNull();
}

describe('Pasch, Würfe aufsparen', () => {
  it('Was übrig bleibt, gibt es im nächsten eigenen Zug dazu, ohne Obergrenze', () => {
    const st = tisch(2, { save: true });
    const me = dran(st);
    expect(paRollsOf(st, me)).toBe(3);
    for (let r = 1; r <= 5; r++) {
      weiter(st);
      expect(paRollsOf(st, me)).toBe(3 + 2 * r);
      weiter(st);
    }
    expect(dran(st)).toBe(me);
    for (let r = 1; r <= 13; r++) expect(wirf(st, [1, 2, 3, 4, 6]), `Wurf ${r}`).toBeNull();
    expect(paWhyNot(st, me, { type: 'paroll' })).toEqual({ e: 'pa.noRolls', a: { n: 13 } });
    expect(rejectText({ e: 'pa.noRolls', a: { n: 13 } }, ctxOfState(st, me))).toContain('13');
    expect(trag(st, 'chance')).toBeNull();
    expect(paRollsOf(st, me)).toBe(3);
  });

  it('Halten, Schütteln und Ansagen gehen bis vor dem letzten erlaubten Wurf, die Uhr gibt erst danach mehr Zeit', () => {
    const st = tisch(2, { save: true, call: true }, { secs: 30 });
    const me = dran(st);
    pa(st).sv = { [me]: 1 };
    pa(st).r = 2;
    for (let r = 1; r <= 3; r++) {
      expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
      if (r === 1) expect(act(st, me, { type: 'pacall', f: 'chance' })).toBeNull();
      expect(paWhyNot(st, me, { type: 'pahold', i: 0 }), `Wurf ${r}`).toBeNull();
      expect(paWhyNot(st, me, { type: 'pashake' })).toBeNull();
      expect(clockTurn(st).extra).toBe(0);
    }
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    for (const a of [{ type: 'pahold', i: 0 }, { type: 'pashake' }, { type: 'paroll' }] as Action[])
      expect(codeOf(paWhyNot(st, me, a)), a.type).toBe('pa.noRolls');
    expect(clockTurn(st).extra).toBe(15_000);
  });

  it('Das Guthaben gehört dem Platz, der Ersatzzug spart mit, und ohne die Regel gibt es keins', () => {
    const st = tisch(2, { save: true });
    const me = dran(st);
    expect(paLogic.auto(st, me, rngF(1))).toBeNull();
    expect(pa(st).sv).toEqual({ [me]: 2 });
    expect(paRollsOf(st, dran(st))).toBe(3);
    const ohne = tisch(2);
    weiter(ohne);
    expect('sv' in pa(ohne)).toBe(false);
    for (let i = 0; i < 3; i++) expect(wirf(ohne, [1, 2, 3, 4, 6])).toBeNull();
    expect(paWhyNot(ohne, dran(ohne), { type: 'paroll' })).toEqual({ e: 'pa.noRolls' });
  });

  it('Krummes Guthaben eines fremden Gastgebers macht die Ansicht nicht kaputt', () => {
    const st = tisch(2, { save: true });
    const v = JSON.parse(JSON.stringify(viewFor(st, 'h')));
    v.pa.sv = { h: 'viele', p1: -4 };
    expect(sanitizeView(v)).toBe(true);
    expect(v.pa.sv).toEqual({ h: 0, p1: 0 });
    expect(paRollsOf(v, 'h')).toBe(3);
  });

  it('Die KI sammelt unterwegs und verbraucht im letzten eigenen Zug alles, was noch hilft', () => {
    const st = tisch(2, { save: true });
    const me = dran(st);
    pa(st).sv = { [me]: 6 };
    pa(st).P[me] = block(['pasch']);
    pa(st).P[st.players.find((p) => p.id !== me)!.id] = block(['pasch']);
    let n = 0;
    while (dran(st) === me && st.phase === 'play' && n++ < 20) {
      const a = botDecide(viewFor(st, me), rngF(n), 'strong')!;
      if (a.type === 'pascore') break;
      // Nie mehr als zwei Gleiche, der Pasch fehlt also bis zuletzt
      expect(act(st, me, a, augen(1, 2, 3, 4, 5))).toBeNull();
    }
    expect(pa(st).roll).toBe(9);
    // Am Anfang der Partie lässt sie nach einem guten Wurf die übrigen Würfe liegen
    const früh = tisch(2, { save: true });
    expect(wirf(früh, [2, 3, 4, 5, 6])).toBeNull();
    expect(botDecide(viewFor(früh, dran(früh)), rngF(1), 'strong')).toEqual({ type: 'pascore', f: 'large' });
  });

  it('Die KI trägt früher ein, weil ein gesparter Wurf später mehr bringt', () => {
    const frueh = (save: boolean): number => {
      let n = 0;
      for (let g = 1; g <= 80; g++) {
        const st = tisch(2, { save });
        const me = dran(st);
        const rng = rngF(g);
        let w = 0;
        while (dran(st) === me) {
          const a = botDecide(viewFor(st, me), rng, 'strong')!;
          if (a.type === 'paroll') w++;
          expect(act(st, me, a, rng)).toBeNull();
        }
        if (w < 3) n++;
      }
      return n;
    };
    expect(frueh(true)).toBeGreaterThan(frueh(false) + 10);
  });
});

describe('Pasch, Serviert', () => {
  const FELDER: [PaField, number[], number][] = [
    ['full', [2, 2, 3, 3, 3], 25],
    ['small', [1, 2, 3, 4, 6], 30],
    ['large', [2, 3, 4, 5, 6], 40],
    ['k4', [4, 4, 4, 4, 1], 17],
    ['pasch', [5, 5, 5, 5, 5], 50],
  ];

  it('Eine echte Kombination im ersten Wurf gibt 5 mehr, später und ohne die Regel nicht', () => {
    for (const [f, d, pts] of FELDER)
      for (const served of [true, false])
        for (const wurf of [1, 2]) {
          const st = tisch(2, { served });
          const me = dran(st);
          if (wurf === 2) expect(wirf(st, [1, 1, 2, 4, 6])).toBeNull();
          expect(wirf(st, d, wurf === 2 ? [] : undefined)).toBeNull();
          expect(trag(st, f)).toBeNull();
          const extra = served && wurf === 1;
          expect(pa(st).P[me]![f], `${f} Wurf ${wurf} ${served}`).toBe(pts + (extra ? 5 : 0));
          const e = st.log.at(-1)!;
          expect(e.k === 'pascore' && e.srv, f).toBe(extra ? true : undefined);
        }
  });

  it('Andere Felder, die kurze Partie und ein Wurf, der nicht passt, bekommen nichts dazu', () => {
    const R = { ...DEFAULT_RULES.pa, served: true };
    for (const f of ['n3', 'k3', 'chance'] as const) expect(paServed([3, 3, 3, 3, 3], f, R, 1), f).toBe(0);
    expect(paScore([1, 1, 2, 4, 6], 'full', {}, R, 1)).toBe(0);
    expect(paServed([3, 3, 3, 3, 3], 'k4', { ...R, short: true }, 1)).toBe(0);
  });

  it('Als Joker gibt es nichts extra, ein echter Viererpasch aus fünf Gleichen schon', () => {
    for (const [f, pts] of [
      ['full', 25],
      ['small', 30],
      ['large', 40],
      ['k4', 35],
    ] as const) {
      const st = tisch(2, { served: true });
      const me = dran(st);
      pa(st).P[me] = { pasch: 50 };
      expect(wirf(st, [6, 6, 6, 6, 6])).toBeNull();
      expect(trag(st, f)).toBeNull();
      expect(pa(st).P[me]![f], f).toBe(pts);
      expect(pa(st).x[me]).toBe(50);
    }
  });

  it('Auch ein servierter Pasch (55) macht den nächsten zum weiteren Pasch, für Regeln und KI', () => {
    const st = tisch(2, { served: true, force: true });
    const me = dran(st);
    expect(wirf(st, [4, 4, 4, 4, 4])).toBeNull();
    expect(trag(st, 'pasch')).toBeNull();
    expect(pa(st).P[me]!.pasch).toBe(55);
    weiter(st);
    expect(wirf(st, [6, 6, 6, 6, 6])).toBeNull();
    expect(codeOf(trag(st, 'full'))).toBe('pa.joker');
    expect(botDecide(viewFor(st, me), rngF(1), 'strong')).toEqual({ type: 'pascore', f: 'n6' });
    expect(trag(st, 'n6')).toBeNull();
    expect(pa(st).x[me]).toBe(50);
  });

  it('Die KI bewertet denselben Wurf mit den Extrapunkten', () => {
    // Oben zu, unten sind kleine Straße und Chance frei: serviert zählt nur die Straße mehr
    const v = (served: boolean) => paRank(block(['k4', 'chance']), { served }, [5, 5, 5, 5, 6], undefined, 1);
    expect(v(true)[0]).toBe('k4');
    expect(paPicks({ ...viewMit([1, 2, 3, 4, 6], { served: true }) }, 'h').find((p) => p.f === 'small')?.pts).toBe(35);
  });
});

/** Ansicht von h, h ist dran und hat gerade zum ersten Mal `d` gewürfelt */
function viewMit(d: number[], r: Partial<PaRules>): ReturnType<typeof viewFor> {
  const st = tisch(2, r);
  st.turn = st.players.findIndex((p) => p.id === 'h');
  expect(wirf(st, d)).toBeNull();
  return viewFor(st, 'h');
}

describe('Pasch, Wenigste Punkte gewinnen', () => {
  /** Vier Leute mit diesen Punkten vor dem letzten Eintrag der Person am Zug, die 0 einträgt */
  function ende(pts: Record<string, number>, low = true): State {
    const st = tisch(4, { low });
    const me = dran(st);
    for (const [id, n] of Object.entries(pts)) pa(st).P[id] = block(id === me ? ['pasch'] : [], { chance: n });
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(trag(st, 'pasch')).toBeNull();
    return st;
  }
  const platz = (st: State): Record<string, number | undefined> =>
    Object.fromEntries(st.players.map((p) => [p.id, p.place]));

  it('Plätze, Sieg, Krone, Letzte und Revanche stehen auf dem Kopf', () => {
    const P = { h: 20, p1: 5, p2: 12, p3: 20 };
    const st = ende(P);
    expect(st.phase).toBe('over');
    expect(platz(st)).toEqual({ p1: 1, p2: 2, h: 3, p3: 3 });
    expect(st.winner).toBe('p1');
    expect(st.reigns?.pasch?.win).toBe('p1');
    const letzte = (id: string) => st.evening!.rows.find((r) => r.id === id)!.g.pasch![2];
    expect([letzte('h'), letzte('p1'), letzte('p2'), letzte('p3')]).toEqual([1, 0, 0, 1]);
    expect(st.rematch?.can).toEqual(['h', 'p3']);
    // Gegenprobe ohne die Regel
    const normal = ende({ h: 20, p1: 5, p2: 12, p3: 19 }, false);
    expect(normal.winner).toBe('h');
    expect(normal.rematch?.can).toEqual(['p1']);
  });

  it('Bonus und weitere Pasche zählen wie immer und schaden', () => {
    const st = tisch(2, { low: true });
    const me = dran(st);
    const du = st.players.find((p) => p.id !== me)!.id;
    // 63 oben sind mit Bonus 98, die Chance mit 30 und oben 62 nur 92
    pa(st).P[me] = block(['pasch'], { n6: 30, n5: 25, n4: 8 });
    pa(st).P[du] = block([], { n6: 30, n5: 25, n4: 7, chance: 30 });
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(trag(st, 'pasch')).toBeNull();
    expect(st.winner).toBe(du);
  });

  it('Das Stechen gewinnt die kleinste Summe, das Anwürfeln weiter die größte', () => {
    const st = tisch(3, { low: true }, { open: true });
    runde(st, { h: 2, p1: 6, p2: 3 });
    expect(dran(st)).toBe('p1');
    for (const id of ['h', 'p1', 'p2']) pa(st).P[id] = block(id === 'p1' ? ['pasch'] : [], { chance: 9 });
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(trag(st, 'pasch')).toBeNull();
    expect(pa(st).s?.ids).toEqual(['h', 'p1', 'p2']);
    runde(st, { h: 2, p1: 5, p2: 2 });
    expect(pa(st).s?.ids).toEqual(['h', 'p2']);
    runde(st, { h: 4, p2: 1 });
    expect(st.winner).toBe('p2');
    expect(platz(st)).toEqual({ p2: 1, h: 2, p1: 3 });
  });

  it('Bricht der Gastgeber ab, liegt vorn, wer am wenigsten hat', () => {
    const st = tisch(4, { low: true });
    for (const [id, n] of Object.entries({ h: 1, p1: 30, p2: 5, p3: 12 })) pa(st).P[id] = { chance: n };
    expect(abortRanking(st, 'h').map(([id, p]) => [id, p])).toEqual([
      ['p2', 1],
      ['p3', 2],
      ['p1', 3],
      ['h', 4],
    ]);
    st.rules.pa.low = false;
    expect(abortRanking(st, 'h')[0]![0]).toBe('p1');
  });

  it('Der Ersatzzug und die KI tragen möglichst wenig ein', () => {
    const st = tisch(2, { low: true });
    const me = dran(st);
    expect(paLogic.auto(st, me, augen(6, 6, 5, 5, 6))).toBeNull();
    expect(Object.values(pa(st).P[me]!)).toEqual([0]);
    // Fünf Sechser am Ende: Null in die Einser statt 30 in die Chance
    const v = view6();
    expect(paPicks(v, 'h')[0]).toEqual({ f: 'n1', pts: 0 });
    expect(botDecide(v, rngF(1), 'strong')).toEqual({ type: 'pascore', f: 'n1' });
  });

  /** h hat dreimal gewürfelt, es liegen fünf Sechser, frei sind Einser, Sechser und Chance */
  function view6(): ReturnType<typeof viewFor> {
    const st = tisch(2, { low: true });
    st.turn = st.players.findIndex((p) => p.id === 'h');
    pa(st).P.h = block(['n1', 'n6', 'chance']);
    for (let i = 0; i < 3; i++) expect(wirf(st, [6, 6, 6, 6, 6])).toBeNull();
    return viewFor(st, 'h');
  }

  it('Die KI holt weit weniger Punkte als zufälliges Eintragen und als die normale Strategie', () => {
    const schnitt = (wahl: 'ki' | 'zufall' | 'viel'): number => {
      let sum = 0;
      const G = 25;
      for (let g = 0; g < G; g++) {
        const rng = rngF(g + 400);
        const st = tisch(2, { low: true });
        for (let i = 0; st.phase === 'play' && !pa(st).s && i < 500; i++) {
          const id = dran(st);
          const v = viewFor(st, id);
          if (wahl === 'viel') v.rules = { ...v.rules, pa: { ...v.rules.pa, low: false } };
          let a = botDecide(v, rng, 'normal')!;
          if (wahl === 'zufall') {
            const frei = paOpen(pa(st).P[id]!, st.rules.pa);
            a = pa(st).roll ? { type: 'pascore', f: frei[Math.floor(rng() * frei.length)]! } : { type: 'paroll' };
          }
          expect(act(st, id, a, rng)).toBeNull();
        }
        for (const p of st.players) sum += paTotal(pa(st).P[p.id]!, pa(st).x[p.id] ?? 0) / 2;
      }
      return sum / G;
    };
    const [ki, zufall, viel] = [schnitt('ki'), schnitt('zufall'), schnitt('viel')];
    console.log(
      `Wenigste Punkte, Schnitt je Block: KI ${ki.toFixed(1)}, Zufall ${zufall.toFixed(1)}, normale KI ${viel.toFixed(1)}`,
    );
    expect(ki).toBeLessThan(zufall / 2);
    expect(zufall).toBeLessThan(viel);
  });
});

describe('Pasch, Zusatzregeln am Tisch', () => {
  /** Ansicht von `me` samt Gerät, wie der Tisch sie zeichnet */
  function sicht(st: State, me: string): ReturnType<typeof viewFor> {
    const v = viewFor(st, me);
    Object.assign(App, { me, role: 'host', view: v });
    return v;
  }
  afterEach(() => void Object.assign(App, { me: '', role: null, view: null }));
  const nackt = (h: string): string => h.replace(/<[^>]+>/g, '');
  type Eintrag = Extract<State['log'][number], { k: 'pascore' }>;
  const eintrag = (st: State): Eintrag => st.log.filter((e): e is Eintrag => e.k === 'pascore').at(-1)!;

  it('Würfe aufsparen: Status und Zeile unter dem Block sagen, was noch da ist, im Zug zählt es herunter', () => {
    const st = tisch(2, { save: true });
    const me = dran(st);
    pa(st).sv = { [me]: 2 };
    pa(st).P[me] = { n1: 3 };
    let v = sicht(st, me);
    expect(meNote(v)).toBe('2 Würfe gespart · Bonus 3/63');
    expect(nackt(paStatus(v).sub)).toContain('2 gesparte Würfe');
    const rest: number[] = [];
    for (let r = 1; r <= 5; r++) {
      expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
      v = sicht(st, me);
      rest.push(paSaved(v, me));
      if (r < 5) expect(nackt(paStatus(v).main)).toContain(`Wurf ${r} von 5`);
    }
    expect(rest).toEqual([2, 2, 2, 1, 0]);
    // Ohne die Regel steht dort weiter nur der Bonus
    expect(meNote(sicht(tisch(2), 'h'))).toBe('Du hast oben 0 von 63 für 35 Bonus');
  });

  it('Würfe aufsparen: „nach drei Würfen nichts“ sagt der Tisch nur, wenn es wirklich nur drei waren', () => {
    const pech = (sv: number) => {
      const st = tisch(2, { save: true });
      pa(st).sv = { [dran(st)]: sv };
      for (let i = 0; i < 3; i++) expect(wirf(st, [1, 1, 3, 4, 6])).toBeNull();
      return paPechOf(st.log.filter((e) => e.k === 'paroll').at(-1)!, st);
    };
    expect(pech(0)).toBe('nothing');
    expect(pech(1)).toBeNull();
  });

  it('Serviert: Höchstwerte im Block und die Meldung kennen die Extrapunkte', () => {
    const mit = { ...DEFAULT_RULES.pa, served: true };
    const mehr = PA_FIELDS.filter((f) => paMax(f, mit) === paMax(f) + 5);
    expect(mehr).toEqual(['k4', 'full', 'small', 'large', 'pasch']);
    expect(PA_FIELDS.filter((f) => paMax(f, mit) !== paMax(f))).toEqual(mehr);
    expect(paMax('full', { ...mit, short: true })).toBe(paMax('full'));
    const st = tisch(2, { served: true });
    const prev = viewFor(st, 'h');
    expect(wirf(st, [2, 2, 3, 3, 3])).toBeNull();
    expect(trag(st, 'full')).toBeNull();
    const e = eintrag(st);
    expect(e).toMatchObject({ pts: 30, srv: true });
    // Aus Sicht der anderen Person, den eigenen gewöhnlichen Eintrag meldet der Tisch nicht
    const lage = { prev, v: viewFor(st, 'h'), fresh: [e], me: e.p === 'h' ? 'p1' : 'h', seqd: false };
    expect(cueOf(e, lage)).toMatchObject({ level: 'mid', taunt: true });
    expect(cueOf({ ...e, srv: undefined }, lage)?.level).toBe('small');
  });

  it('Wenigste Punkte: Führung zählt von unten, ein Wechsel wird nicht gemeldet, viel ist das Pech', () => {
    const lage = (low: boolean) => {
      const st = tisch(3, { low });
      for (const p of st.players) pa(st).P[p.id] = block(PA_FIELDS.slice(0, 5));
      const [a, b, c] = [dran(st), ...st.players.map((p) => p.id).filter((id) => id !== dran(st))] as [
        string,
        string,
        string,
      ];
      Object.assign(pa(st).P[a]!, { chance: 9 });
      Object.assign(pa(st).P[b]!, { chance: 14 });
      Object.assign(pa(st).P[c]!, { chance: 25 });
      pa(st).r = 9;
      pa(st).t = 24;
      return { st, a, b, c };
    };
    const { st, a, b } = lage(true);
    expect(paLeadOf(viewFor(st, a))).toEqual({ ids: [a], pts: 9, gap: 5, next: b });
    const n = lage(false);
    expect(paLeadOf(viewFor(n.st, n.a))).toEqual({ ids: [n.c], pts: 25, gap: 11, next: n.b });
    // a trägt so viel ein, dass sich die Spitze ändert: mit der Regel verliert a sie, ohne holt a sie sich
    const moment = (L: ReturnType<typeof lage>) => {
      const prev = viewFor(L.st, L.a);
      expect(wirf(L.st, [5, 5, 5, 5, 5])).toBeNull();
      expect(trag(L.st, 'n5')).toBeNull();
      const e = eintrag(L.st);
      return { m: paMoment(prev, viewFor(L.st, L.a), e, [e]), pech: paPechOf(e, L.st) };
    };
    expect(moment({ st, a, b, c: '' })).toEqual({ m: null, pech: 'much' });
    expect(moment(n)).toMatchObject({ m: { k: 'lead' }, pech: null });
  });

  it('Wenigste Punkte: Das Blatt ordnet von unten, der Bonus ist kein Lob, Nullen sind kein Pech', () => {
    const st = tisch(3, { low: true });
    const me = dran(st);
    const [x, y] = st.players.map((p) => p.id).filter((id) => id !== me) as [string, string];
    pa(st).P[x] = block([], { n5: 20, n6: 30, n4: 16 });
    pa(st).P[y] = block([], { chance: 11 });
    pa(st).P[me] = block(['pasch'], { chance: 6 });
    expect(wirf(st, [1, 2, 3, 4, 6])).toBeNull();
    expect(trag(st, 'pasch')).toBeNull();
    expect(paPechOf(eintrag(st), st)).toBeNull();
    const s = paSheet(sicht(st, me))!;
    expect(s.key).toBe(me);
    expect(s.rows.map((r) => [r.id, r.place])).toEqual([
      [me, 1],
      [y, 2],
      [x, 3],
    ]);
    expect(s.rows[2]!.core).toContain('Bonus +35');
    expect(s.rows[2]!.core).not.toContain('good');
  });
});
