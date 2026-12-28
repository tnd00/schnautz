import { describe, expect, it } from 'vitest';
import { botPasch } from '../../src/bots/pasch';
import { act, fallbackMove } from '../../src/game/actions';
import { clockTurn, countTimeout } from '../../src/game/clock';
import { DEFAULT_RULES, PA_FIELDS, PA_SHORT } from '../../src/game/constants';
import { reignOf, resetRulesFor } from '../../src/game/games';
import { registerLogic } from '../../src/game/lazy-games';
import { paExtra, paLogic, paOpen, paScore, paTotal, paUpper, paWhyNot } from '../../src/game/pasch';
import { addPlayer, newState } from '../../src/game/state';
import type { LogEntry, PaCard, PaFling, PaField, PaRules, PaState, State } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { codeOf, paSkipOpen, rngF } from './helpers';

registerLogic('pasch', paLogic);

const R: PaRules = DEFAULT_RULES.pa;
const S = (dice: number[], f: PaField, card: PaCard = {}, r: PaRules = R) => paScore(dice, f, card, r);

/** Pasch-Tisch mit `n` Leuten, gestartet. */
function table(n: number, seed = 1, pa: Partial<PaRules> = {}, turnSecs = 0, open = false): State {
  const rng = rngF(seed);
  const st = newState('h', 'Host');
  expect(act(st, 'h', { type: 'game', game: 'pasch' }, rng)).toBeNull();
  act(st, 'h', { type: 'rules', rules: { turnSecs, seats: Math.max(4, n), fill: false, pa } }, rng);
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(act(st, 'h', { type: 'start' }, rng)).toBeNull();
  expect(st.players).toHaveLength(n);
  if (!open) paSkipOpen(st, rng);
  return st;
}
const cur = (st: State) => st.players[st.turn].id;
const pa = (st: State) => st.pa as PaState;
/** Würfel setzen, als wäre schon einmal geworfen */
function rolled(st: State, dice: number[]): void {
  pa(st).dice = dice;
  pa(st).roll = 1;
}

describe('Pasch: Felder', () => {
  it('oben zählt die Summe dieser Augen', () => {
    expect(S([1, 1, 3, 5, 1], 'n1')).toBe(3);
    expect(S([6, 6, 6, 2, 6], 'n6')).toBe(24);
    expect(S([2, 3, 4, 5, 6], 'n1')).toBe(0);
  });
  it('Dreier- und Viererpasch zählen alle Augen', () => {
    expect(S([3, 3, 3, 5, 6], 'k3')).toBe(20);
    expect(S([3, 3, 2, 5, 6], 'k3')).toBe(0);
    expect(S([4, 4, 4, 4, 1], 'k4')).toBe(17);
    expect(S([4, 4, 4, 4, 4], 'k4')).toBe(20);
    expect(S([4, 4, 4, 1, 1], 'k4')).toBe(0);
  });
  it('Full House braucht drei und zwei Gleiche, fünf Gleiche nur als Joker', () => {
    expect(S([2, 2, 5, 5, 5], 'full')).toBe(25);
    expect(S([2, 2, 5, 5, 1], 'full')).toBe(0);
    expect(S([5, 5, 5, 5, 2], 'full')).toBe(0);
    expect(S([5, 5, 5, 5, 5], 'full')).toBe(0);
    expect(S([5, 5, 5, 5, 5], 'full', { pasch: 50 })).toBe(25);
    expect(S([5, 5, 5, 5, 5], 'full', { pasch: 0 })).toBe(0);
    expect(S([5, 5, 5, 5, 5], 'full', { pasch: 50 }, { ...DEFAULT_RULES.pa, more: false, short: false })).toBe(0);
  });
  it('Straßen zählen auch mit Doppelten', () => {
    expect(S([1, 2, 3, 4, 4], 'small')).toBe(30);
    expect(S([3, 4, 5, 6, 3], 'small')).toBe(30);
    expect(S([1, 2, 3, 5, 6], 'small')).toBe(0);
    expect(S([2, 3, 4, 5, 6], 'small')).toBe(30);
    expect(S([5, 3, 4, 2, 1], 'large')).toBe(40);
    expect(S([1, 2, 3, 4, 6], 'large')).toBe(0);
    expect(S([1, 2, 3, 4, 4], 'large')).toBe(0);
    expect(S([6, 6, 6, 6, 6], 'large', { pasch: 50 })).toBe(40);
  });
  it('Pasch und Chance', () => {
    expect(S([6, 6, 6, 6, 6], 'pasch')).toBe(50);
    expect(S([6, 6, 6, 6, 5], 'pasch')).toBe(0);
    expect(S([1, 2, 3, 4, 6], 'chance')).toBe(16);
  });
  it('vor dem ersten Wurf zählt nichts', () => {
    expect(PA_FIELDS.map((f) => S([0, 0, 0, 0, 0], f)).every((x) => x === 0)).toBe(true);
  });
  it('Bonus 35 genau ab 63 oben, Zusatzbonus kommt dazu', () => {
    const at: PaCard = { n1: 3, n2: 6, n3: 9, n4: 12, n5: 15, n6: 18 };
    expect(paUpper(at)).toBe(63);
    expect(paTotal(at)).toBe(98);
    expect(paTotal({ ...at, n1: 2 })).toBe(62);
    expect(paTotal({ ...at, chance: 20, pasch: 50 }, 100)).toBe(63 + 35 + 70 + 100);
  });
  it('Zusatzbonus nur nach eingetragenem Pasch mit 50 und nur mit „Weitere Pasche“', () => {
    expect(paExtra([2, 2, 2, 2, 2], { pasch: 50 }, R)).toBe(50);
    expect(paExtra([2, 2, 2, 2, 2], {}, R)).toBe(0);
    expect(paExtra([2, 2, 2, 2, 2], { pasch: 0 }, R)).toBe(0);
    expect(paExtra([2, 2, 2, 2, 2], { pasch: 50 }, { ...DEFAULT_RULES.pa, more: false, short: false })).toBe(0);
    expect(paExtra([2, 2, 2, 2, 3], { pasch: 50 }, R)).toBe(0);
  });
  it('freie Felder in Blockreihenfolge, kurze Partie nur mit sieben', () => {
    expect(paOpen({ n2: 4, chance: 10 }, R)).toEqual(PA_FIELDS.filter((f) => f !== 'n2' && f !== 'chance'));
    expect(paOpen({}, { ...DEFAULT_RULES.pa, more: true, short: true })).toEqual([...PA_SHORT]);
    expect(PA_SHORT).toHaveLength(7);
  });
});

describe('Pasch: Zug', () => {
  it('Start: Blöcke leer, Würfel auf null, Runde 1', () => {
    const st = table(3);
    const P = pa(st);
    expect(st.phase).toBe('play');
    expect(Object.keys(P.P)).toEqual(['h', 'p1', 'p2']);
    expect(Object.values(P.P).every((c) => Object.keys(c).length === 0)).toBe(true);
    expect(P).toMatchObject({ dice: [0, 0, 0, 0, 0], roll: 0, t: 0, r: 1, x: {} });
    expect(st.log.some((e) => e.k === 'game' && e.game === 'pasch')).toBe(true);
    // Wer beginnt, entscheidet das Anwürfeln
    const open = st.log.filter((e) => e.k === 'paopen').at(-1);
    expect(open).toMatchObject({ first: cur(st) });
  });

  it('Halten erst nach dem ersten Wurf, höchstens drei Würfe', () => {
    const st = table(2);
    const me = cur(st);
    const rng = rngF(9);
    expect(codeOf(act(st, me, { type: 'pahold', i: 0 }, rng))).toBe('pa.noRoll');
    expect(codeOf(act(st, me, { type: 'pascore', f: 'chance' }, rng))).toBe('pa.noRoll');
    expect(act(st, me, { type: 'paroll' }, rng)).toBeNull();
    const first = [...pa(st).dice];
    expect(first.every((d) => d >= 1 && d <= 6)).toBe(true);
    expect(act(st, me, { type: 'pahold', i: 2 }, rng)).toBeNull();
    expect(pa(st).held).toEqual([false, false, true, false, false]);
    expect(codeOf(act(st, me, { type: 'pahold', i: 5 }, rng))).toBe('pa.noDie');
    expect(act(st, me, { type: 'paroll' }, rng)).toBeNull();
    expect(pa(st).dice[2]).toBe(first[2]);
    const log = st.log.filter((e) => e.k === 'paroll' && !e.o);
    expect(log[1]).toMatchObject({ r: 2, h: [2], p: me });
    expect(log[0]).not.toHaveProperty('h');
    // keep setzt genau diese Würfel
    expect(codeOf(act(st, me, { type: 'paroll', keep: [0, 0] }, rng))).toBe('pa.noDie');
    expect(codeOf(act(st, me, { type: 'paroll', keep: [0, 1, 2, 3, 4] }, rng))).toBe('pa.allHeld');
    const before = [...pa(st).dice];
    expect(act(st, me, { type: 'paroll', keep: [0, 4] }, rng)).toBeNull();
    expect(pa(st).held).toEqual([true, false, false, false, true]);
    expect([pa(st).dice[0], pa(st).dice[4]]).toEqual([before[0], before[4]]);
    expect(codeOf(act(st, me, { type: 'paroll' }, rng))).toBe('pa.noRolls');
  });

  it('fremder Zug wird abgelehnt, auch Schnautz-Passen und Fremdes', () => {
    const st = table(3);
    const other = st.players.find((p) => p.id !== cur(st))!.id;
    expect(codeOf(act(st, other, { type: 'paroll' }))).toBe('any.notYourTurn');
    expect(codeOf(act(st, cur(st), { type: 'pass' }))).toBe('any.unknown');
    expect(codeOf(act(st, cur(st), { type: 'cbcabo' }))).toBe('any.unknown');
  });

  it('Eintragen: genau ein freies Feld, auch mit 0, dann der nächste Platz', () => {
    const st = table(3);
    const me = cur(st);
    const i0 = st.turn;
    rolled(st, [1, 2, 2, 4, 6]);
    expect(codeOf(act(st, me, { type: 'pascore', f: 'nope' as PaField }))).toBe('pa.noField');
    expect(act(st, me, { type: 'pascore', f: 'pasch' })).toBeNull();
    expect(pa(st).P[me].pasch).toBe(0);
    expect(st.log.at(-1)).toMatchObject({ k: 'pascore', p: me, f: 'pasch', pts: 0 });
    expect(st.turn).toBe((i0 + 1) % 3);
    expect(pa(st)).toMatchObject({ dice: [0, 0, 0, 0, 0], held: [false, false, false, false, false], roll: 0, t: 1 });
    // Das Feld ist belegt, wenn man wieder dran ist
    pa(st).t = 3;
    st.turn = i0;
    rolled(st, [6, 6, 6, 6, 6]);
    expect(codeOf(act(st, me, { type: 'pascore', f: 'pasch' }))).toBe('pa.taken');
  });

  it('Runde zählt weiter, wenn alle einmal dran waren', () => {
    const st = table(2);
    for (let i = 0; i < 2; i++) expect(paLogic.auto(st, cur(st))).toBeNull();
    expect(pa(st)).toMatchObject({ t: 2, r: 2 });
  });
});

describe('Pasch: Joker und weitere Pasche', () => {
  function jokerTable(card: PaCard, dice = [4, 4, 4, 4, 4], rules: Partial<PaRules> = {}) {
    const st = table(2, 1, { force: true, ...rules });
    const me = cur(st);
    pa(st).P[me] = { ...card };
    rolled(st, dice);
    return { st, me };
  }

  it('zuerst in das passende obere Feld, mit 50 obendrauf', () => {
    const { st, me } = jokerTable({ pasch: 50 });
    expect(paWhyNot(st, me, { type: 'pascore', f: 'full' })).toMatchObject({ e: 'pa.joker', a: { n: 4 } });
    expect(codeOf(act(st, me, { type: 'pascore', f: 'chance' }))).toBe('pa.joker');
    expect(act(st, me, { type: 'pascore', f: 'n4' })).toBeNull();
    expect(pa(st).P[me].n4).toBe(20);
    expect(pa(st).x[me]).toBe(50);
    expect(st.log.at(-1)).toMatchObject({ k: 'pascore', f: 'n4', pts: 20, x: 50 });
  });

  it('oberes Feld voll: jedes untere Feld zählt voll, oben ist verboten', () => {
    const { st, me } = jokerTable({ pasch: 50, n4: 12 });
    expect(codeOf(act(st, me, { type: 'pascore', f: 'n1' }))).toBe('pa.jokerLow');
    expect(act(st, me, { type: 'pascore', f: 'large' })).toBeNull();
    expect(pa(st).P[me].large).toBe(40);
    expect(pa(st).x[me]).toBe(50);
  });

  it('unten alles voll: 0 in einem freien oberen Feld', () => {
    const low = { k3: 1, k4: 1, full: 25, small: 30, large: 40, pasch: 50, chance: 9 };
    const { st, me } = jokerTable({ ...low, n4: 8 });
    expect(act(st, me, { type: 'pascore', f: 'n2' })).toBeNull();
    expect(pa(st).P[me].n2).toBe(0);
  });

  it('ohne 50 bei Pasch, ohne den Schalter oder in der kurzen Partie gibt es keinen Joker', () => {
    for (const [card, rules] of [
      [{ pasch: 0 }, {}],
      [{ pasch: 50 }, { more: false }],
      [{}, {}],
    ] as const) {
      const { st, me } = jokerTable(card, [3, 3, 3, 3, 3], rules);
      expect(paWhyNot(st, me, { type: 'pascore', f: 'chance' })).toBeNull();
      expect(act(st, me, { type: 'pascore', f: 'full' })).toBeNull();
      expect(pa(st).P[me].full).toBe(0);
      expect(pa(st).x[me]).toBeUndefined();
    }
    const short = jokerTable({}, [3, 3, 3, 3, 3], { short: true });
    expect(codeOf(act(short.st, short.me, { type: 'pascore', f: 'full' }))).toBe('pa.noField');
    expect(act(short.st, short.me, { type: 'pascore', f: 'n1' })).toBeNull();
  });

  it('wer gerade Pasch einträgt, bekommt keinen Zusatzbonus', () => {
    const { st, me } = jokerTable({});
    expect(act(st, me, { type: 'pascore', f: 'pasch' })).toBeNull();
    expect(pa(st).P[me].pasch).toBe(50);
    expect(pa(st).x[me]).toBeUndefined();
  });
});

/** Spielt mit auto bis zum Ende, prüft dabei die Uhr: neuer Schlüssel pro Wurf, Schütteln ändert nichts */
/** Feste Saat für die Würfe, sonst endet die Partie ab und zu gleich und ein Stechen bringt Züge dazu */
function playAll(st: State, rng = rngF(1)): number {
  let turns = 0;
  for (; st.phase === 'play' && turns < 2000; turns++) {
    const me = cur(st);
    const key = clockTurn(st).key;
    if (st.rules.turnSecs) expect(key).not.toBe('');
    expect(act(st, me, { type: 'pashake' }, rng)).toBeNull();
    expect(clockTurn(st).key).toBe(key);
    const stich = !!pa(st).s;
    expect(act(st, me, { type: 'paroll' }, rng)).toBeNull();
    if (key) expect(clockTurn(st).key).not.toBe(key);
    // Im Stechen ist der Zug mit dem einen Wurf vorbei
    if (!stich) expect(paLogic.auto(st, me, rng)).toBeNull();
    if (st.phase === 'play' && key) expect(clockTurn(st).key).not.toBe(key);
  }
  return turns;
}

describe('Pasch: ganze Partie', () => {
  it('Gleichstand nach dem letzten Feld: ganze Partie zu acht mit Stechen (Saat 17), danach paend', () => {
    const st = table(8, 5, {}, 20);
    st.players.forEach((p) => (p.bot = false));
    // Zwei Gleiche vorn stechen mit je einem Wurf, das sind zwei Züge mehr als Felder
    expect(playAll(st, rngF(17))).toBe(8 * PA_FIELDS.length + 2);
    expect(st.phase).toBe('over');
    const kinds = st.log.map((e) => e.k);
    expect(kinds).toContain('pastich');
    expect(kinds.lastIndexOf('pastich')).toBeLessThan(kinds.indexOf('paend'));
  });

  it.each([2, 8])('%i Leute spielen bis paend, Sieger bekommt die Krone', (n) => {
    const st = table(n, 5, {}, 20);
    st.players.forEach((p) => (p.bot = false));
    expect(playAll(st)).toBe(n * PA_FIELDS.length);
    expect(st.phase).toBe('over');
    expect(pa(st).r).toBe(PA_FIELDS.length);
    expect(Object.values(pa(st).P).every((c) => paOpen(c, R).length === 0)).toBe(true);
    const tot = (id: string) => paTotal(pa(st).P[id], pa(st).x[id] ?? 0);
    const high = Math.max(...st.players.map((p) => tot(p.id)));
    expect(st.winner).toBe(st.players.find((p) => tot(p.id) === high)!.id);
    expect(reignOf(st)?.win).toBe(st.winner);
    expect(reignOf(st)?.lose ?? null).toBeNull();
    st.players.forEach((p) => expect(p.place).toBe(1 + st.players.filter((x) => tot(x.id) > tot(p.id)).length));
    const end = st.log.findIndex((e) => e.k === 'paend');
    expect(st.log[end]).toMatchObject({ p: st.winner });
    expect(st.log.slice(end + 1).every((e) => e.k !== 'pascore')).toBe(true);
    expect(st.players.find((p) => p.id === st.winner)!.stats?.pasch?.wins).toBe(1);
    expect(st.rematch?.can.length).toBeGreaterThan(0);
    expect(st.rematch?.can).not.toContain(st.winner);
  });

  it('kurze Partie hat sieben Runden', () => {
    const st = table(3, 2, { short: true });
    playAll(st);
    // Gezählt werden die Einträge, ein Stechen am Ende bringt Würfe ohne Eintrag dazu
    expect(st.log.filter((e) => e.k === 'pascore')).toHaveLength(3 * 7);
    expect(Object.keys(pa(st).P[st.players[0].id]).sort()).toEqual([...PA_SHORT].sort());
  });

  it('Gleichstand vorn: die Gleichen würfeln selbst, pastich vor paend, Verlierer wird Zweiter', () => {
    const st = table(3);
    const full = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
    st.players.forEach((p) => (pa(st).P[p.id] = { ...full }));
    const last = st.players[2].id;
    delete pa(st).P[last].chance;
    st.turn = 2;
    const [a, b] = [st.players[0].id, st.players[1].id];
    pa(st).P[a].chance = 10;
    pa(st).P[b].chance = 10;
    rolled(st, [1, 1, 1, 1, 2]);
    const before = st.log.length;
    expect(act(st, last, { type: 'pascore', f: 'chance' })).toBeNull();
    // Noch nicht vorbei: a sticht zuerst, nur würfeln ist erlaubt
    expect(st.phase).toBe('play');
    expect(pa(st).s?.ids).toEqual([a, b]);
    expect(st.players[st.turn].id).toBe(a);
    expect(act(st, a, { type: 'pascore', f: 'n1' })).toEqual(expect.objectContaining({ e: 'pa.stich' }));
    expect(act(st, a, { type: 'pahold', i: 0 })).toEqual(expect.objectContaining({ e: 'pa.stich' }));
    expect(act(st, b, { type: 'paroll' })).toEqual(expect.objectContaining({ e: 'any.notYourTurn' }));
    const rng = rngF(3);
    for (let guard = 0; st.phase === 'play' && guard < 50; guard++)
      expect(act(st, st.players[st.turn].id, { type: 'paroll', fl: { a: 12.4, v: 300 } }, rng)).toBeNull();
    expect(st.phase).toBe('over');
    const fresh = st.log.slice(before);
    const ks = fresh.map((e) => e.k);
    expect(ks.lastIndexOf('pastich')).toBeLessThan(ks.indexOf('paend'));
    const rolls = fresh.filter((e) => e.k === 'paroll') as Extract<LogEntry, { k: 'paroll' }>[];
    expect(rolls.every((e) => e.s && e.fl?.a === 12 && e.fl.v === 100)).toBe(true);
    const last2 = fresh.filter((e) => e.k === 'pastich').at(-1) as Extract<LogEntry, { k: 'pastich' }>;
    const sum = (id: string): number => last2.d[id].reduce((x, y) => x + y, 0);
    const w = Object.keys(last2.d).reduce((x, y) => (sum(y) > sum(x) ? y : x));
    expect(st.winner).toBe(w);
    expect(st.players.find((p) => p.id === w)!.place).toBe(1);
    expect(st.players.find((p) => p.id === (w === a ? b : a))!.place).toBe(2);
    expect(st.players[2].place).toBe(3);
  });

  it('Uhr pro Wurf: neu nach jedem Wurf, nach dem dritten 1,5-fache Zeit (erste Runde eine Stufe kürzer, W61)', () => {
    const st = table(2);
    st.rules.turnSecs = 20;
    const me = cur(st);
    const k0 = clockTurn(st);
    expect(k0.extra).toBe(0);
    const keys = [k0.key];
    for (let r = 1; r <= 3; r++) {
      expect(act(st, me, { type: 'paroll' }, rngF(r))).toBeNull();
      const t = clockTurn(st);
      expect(keys).not.toContain(t.key);
      keys.push(t.key);
      expect(t.extra).toBe(r === 3 ? 7500 : 0);
    }
  });

  it('Stechen über zwei Runden: wer später ausscheidet, steht vor dem, der früher ausschied', () => {
    const st = table(3);
    const full = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
    st.players.forEach((p) => (pa(st).P[p.id] = { ...full }));
    const [a, b, c] = st.players.map((p) => p.id);
    delete pa(st).P[c].chance;
    st.turn = 2;
    pa(st).P[a].chance = 6;
    pa(st).P[b].chance = 6;
    rolled(st, [1, 1, 1, 1, 2]);
    expect(act(st, c, { type: 'pascore', f: 'chance' })).toBeNull();
    // Runde 1: a und b gleich, c schwächer. Runde 2: a vor b
    const seq = [
      [5, 5, 5, 5, 5],
      [5, 5, 5, 5, 5],
      [1, 1, 1, 1, 1],
      [6, 6, 6, 6, 6],
      [2, 2, 2, 2, 2],
    ];
    for (const d of seq) {
      const vals = d.map((x) => (x - 1) / 6 + 0.01);
      let k = 0;
      expect(act(st, st.players[st.turn].id, { type: 'paroll' }, () => vals[k++])).toBeNull();
    }
    expect(st.phase).toBe('over');
    expect(st.winner).toBe(a);
    expect(st.players.map((p) => p.place)).toEqual([1, 2, 3]);
  });

  it('Stechen per Ersatzzug (Uhr, KI) läuft bis zum Ende', () => {
    const st = table(2);
    const full = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
    st.players.forEach((p) => (pa(st).P[p.id] = { ...full }));
    const [a, b] = [st.players[0].id, st.players[1].id];
    delete pa(st).P[b].chance;
    pa(st).P[a].chance = 6;
    st.turn = 1;
    rolled(st, [1, 1, 1, 1, 2]);
    expect(act(st, b, { type: 'pascore', f: 'chance' })).toBeNull();
    expect(pa(st).s).toBeTruthy();
    const rng = rngF(9);
    for (let guard = 0; st.phase === 'play' && guard < 50; guard++)
      expect(paLogic.auto(st, st.players[st.turn].id, rng)).toBeNull();
    expect(st.phase).toBe('over');
    expect([a, b]).toContain(st.winner);
  });

  it('Schütteln: einmal je Wurf hörbar, Wurf mit Geste trägt Richtung und Schwung begrenzt', () => {
    const st = table(2);
    const me = st.players[st.turn].id;
    const other = st.players[(st.turn + 1) % 2].id;
    expect(act(st, other, { type: 'pashake' })).toEqual(expect.objectContaining({ e: 'any.notYourTurn' }));
    const n0 = st.log.length;
    expect(act(st, me, { type: 'pashake' })).toBeNull();
    expect(act(st, me, { type: 'pashake' })).toBeNull();
    expect(st.log.slice(n0).map((e) => e.k)).toEqual(['pashake']);
    expect(act(st, me, { type: 'paroll', fl: { a: -999, v: -5 } }, rngF(1))).toBeNull();
    const e = st.log.at(-1) as Extract<LogEntry, { k: 'paroll' }>;
    expect(e.fl).toEqual({ a: -180, v: 0 });
    expect(pa(st).shk).toBeUndefined();
    expect(act(st, me, { type: 'pashake' })).toBeNull();
    expect(st.log.at(-1)?.k).toBe('pashake');
    // Unsinn als Geste zählt als Wurf ohne Geste
    expect(act(st, me, { type: 'paroll', fl: { a: 'x' } as unknown as PaFling }, rngF(2))).toBeNull();
    expect((st.log.at(-1) as Extract<LogEntry, { k: 'paroll' }>).fl).toBeUndefined();
  });

  it('Krone verteidigt: paend mit again, Revanche wertet nach Punkten', () => {
    const st = table(2, 3);
    playAll(st);
    const w = st.winner!;
    const loser = st.players.find((p) => p.id !== w)!.id;
    expect(act(st, loser, { type: 'rematch' })).toBeNull();
    expect(act(st, w, { type: 'ready' })).toBeNull();
    expect(st.phase).toBe('play');
    expect(st.games).toBe(2);
    paSkipOpen(st);
    // Der Verteidiger gewinnt sicher
    const full = Object.fromEntries(PA_FIELDS.map((f) => [f, 0])) as PaCard;
    st.players.forEach((p) => (pa(st).P[p.id] = { ...full }));
    delete pa(st).P[cur(st)].chance;
    pa(st).P[w].n6 = 30;
    rolled(st, [1, 1, 1, 2, 2]);
    expect(act(st, cur(st), { type: 'pascore', f: 'chance' })).toBeNull();
    expect(st.winner).toBe(w);
    expect(st.log.filter((e) => e.k === 'paend').at(-1)).toMatchObject({ p: w, again: true });
    expect(st.log.at(-1)).toMatchObject({ k: 'rematchend', p: loser, res: 'lost' });
  });
});

describe('Pasch: Rahmen', () => {
  it('waiting, live und die offene Ansicht', () => {
    const st = table(3);
    expect(paLogic.waiting(st)).toEqual([cur(st)]);
    expect(paLogic.live(st).map((p) => p.id)).toEqual(['h', 'p1', 'p2']);
    const v = viewFor(st, 'p1');
    expect(v.pa).toEqual(st.pa);
    expect(paLogic.waiting(v)).toEqual([cur(st)]);
    expect(paWhyNot(v, cur(st), { type: 'paroll' })).toBeNull();
  });

  it('auto spielt den ganzen Zug, auch über fallbackMove, und lehnt fremde Plätze ab', () => {
    const st = table(3);
    const me = cur(st);
    const other = st.players.find((p) => p.id !== me)!.id;
    expect(codeOf(paLogic.auto(st, other))).toBe('any.notYourTurn');
    fallbackMove(st, me);
    expect(pa(st).t).toBe(1);
    expect(Object.keys(pa(st).P[me])).toHaveLength(1);
    // Nach einem Wurf nimmt auto das Feld mit den meisten Punkten
    rolled(st, [2, 2, 2, 3, 3]);
    const next = cur(st);
    expect(paLogic.auto(st, next)).toBeNull();
    expect(pa(st).P[next]).toEqual({ full: 25 });
  });

  it('AFK: drei abgelaufene Uhren, dann spielt die KI', () => {
    const st = table(2, 1, {}, 20);
    st.players.forEach((p) => (p.bot = false));
    const me = cur(st);
    for (let i = 0; i < 3; i++) {
      st.turn = st.players.findIndex((p) => p.id === me);
      const from = st.n;
      expect(clockTurn(st).ids).toEqual([me]);
      fallbackMove(st, me);
      countTimeout(st, me, from, clockTurn(st).swap);
    }
    expect(st.players.find((p) => p.id === me)!.away).toBe(true);
    st.turn = st.players.findIndex((p) => p.id === me);
    expect(clockTurn(st).away).toBe(true);
    // Ein eigener Zug holt zurück
    expect(act(st, me, { type: 'paroll' })).toBeNull();
    expect(st.players.find((p) => p.id === me)!.away).toBeUndefined();
  });

  it('Schalter in der Lobby und Zurücksetzen', () => {
    const st = newState('h', 'Host');
    act(st, 'h', { type: 'game', game: 'pasch' });
    act(st, 'h', { type: 'rules', rules: { pa: { short: true } } });
    expect(st.rules.pa).toEqual({ ...DEFAULT_RULES.pa, more: true, short: true });
    expect(resetRulesFor('pasch')).toMatchObject({ pa: { ...DEFAULT_RULES.pa, more: true, short: false } });
  });
});

describe('Pasch: Regeln nach Schmidt und Hausregeln', () => {
  it('Anwürfeln: alle werfen einmal, die höchste Summe beginnt, Gleichstand wirft nach', () => {
    const st = table(3, 4, {}, 0, true);
    expect(pa(st).s?.k).toBe('open');
    const first = cur(st);
    expect(codeOf(act(st, first, { type: 'pascore', f: 'chance' }))).toBe('pa.open');
    // die ersten zwei gleich hoch, der dritte niedrig: die zwei werfen nach, dann gewinnt der zweite
    const seq = [
      [6, 6, 6, 6, 6],
      [6, 6, 6, 6, 6],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [2, 2, 2, 2, 2],
    ];
    const ids: string[] = [];
    for (const d of seq) {
      const vals = d.map((x) => (x - 1) / 6 + 0.01);
      let k = 0;
      ids.push(cur(st));
      expect(act(st, cur(st), { type: 'paroll' }, () => vals[k++])).toBeNull();
    }
    expect(pa(st).s).toBeUndefined();
    expect(cur(st)).toBe(ids[1]);
    expect(pa(st).t).toBe(0);
    expect(pa(st).roll).toBe(0);
    const opens = st.log.filter((e) => e.k === 'paopen');
    expect(opens).toHaveLength(2);
    expect(opens[0]).not.toHaveProperty('first');
    expect(opens[1]).toMatchObject({ first: ids[1] });
    expect(st.log.filter((e) => e.k === 'paroll').every((e) => (e as { o?: boolean }).o)).toBe(true);
  });

  it('Joker frei (Schmidt): weiterer Pasch unten voll oder oben, ohne Pflicht', () => {
    const st = table(2);
    const me = cur(st);
    pa(st).P[me] = { pasch: 50 };
    rolled(st, [4, 4, 4, 4, 4]);
    expect(paWhyNot(st, me, { type: 'pascore', f: 'n4' })).toBeNull();
    expect(act(st, me, { type: 'pascore', f: 'large' })).toBeNull();
    expect(pa(st).P[me].large).toBe(40);
    expect(pa(st).x[me]).toBe(50);
  });

  it('Weitere Pasche 100: jeder weitere Pasch gibt 100', () => {
    const st = table(2, 1, { hundred: true });
    const me = cur(st);
    pa(st).P[me] = { pasch: 50 };
    rolled(st, [2, 2, 2, 2, 2]);
    expect(act(st, me, { type: 'pascore', f: 'chance' })).toBeNull();
    expect(pa(st).x[me]).toBe(100);
  });

  it('Mit Ansage: erst ansagen, dann weiterwürfeln, eingetragen wird nur dort', () => {
    const st = table(2, 1, { call: true });
    const me = cur(st);
    expect(codeOf(act(st, me, { type: 'pacall', f: 'full' }))).toBe('pa.noRoll');
    expect(act(st, me, { type: 'paroll' }, rngF(3))).toBeNull();
    expect(codeOf(act(st, me, { type: 'paroll' }))).toBe('pa.callFirst');
    expect(act(st, me, { type: 'pacall', f: 'full' })).toBeNull();
    expect(st.log.at(-1)).toMatchObject({ k: 'pacall', p: me, f: 'full' });
    expect(codeOf(act(st, me, { type: 'pacall', f: 'chance' }))).toBe('pa.callDone');
    expect(act(st, me, { type: 'paroll' }, rngF(4))).toBeNull();
    expect(codeOf(act(st, me, { type: 'pascore', f: 'chance' }))).toBe('pa.called');
    expect(act(st, me, { type: 'pascore', f: 'full' })).toBeNull();
    expect(pa(st).c).toBeUndefined();
    // Direkt nach dem ersten Wurf eintragen geht ohne Ansage
    const other = cur(st);
    expect(act(st, other, { type: 'paroll' }, rngF(5))).toBeNull();
    expect(act(st, other, { type: 'pascore', f: 'chance' })).toBeNull();
  });

  it('Ohne Ansage-Regel gibt es kein Ansagen', () => {
    const st = table(2);
    const me = cur(st);
    rolled(st, [1, 2, 3, 4, 5]);
    expect(codeOf(act(st, me, { type: 'pacall', f: 'full' }))).toBe('pa.noCall');
  });

  it('Von oben nach unten: nur das oberste freie Feld', () => {
    const st = table(2, 1, { order: true });
    const me = cur(st);
    pa(st).P[me] = { n1: 2 };
    rolled(st, [6, 6, 6, 2, 2]);
    expect(codeOf(act(st, me, { type: 'pascore', f: 'full' }))).toBe('pa.order');
    expect(act(st, me, { type: 'pascore', f: 'n2' })).toBeNull();
    expect(pa(st).P[me].n2).toBe(4);
  });

  it('Hausregeln laufen mit dem Ersatzzug bis zum Ende', () => {
    for (const rules of [{ call: true }, { order: true }, { call: true, order: true, force: true, hundred: true }]) {
      const st = table(3, 7, rules);
      const rng = rngF(11);
      for (let i = 0; st.phase === 'play' && i < 400; i++) expect(paLogic.auto(st, cur(st), rng)).toBeNull();
      expect(st.phase).toBe('over');
    }
  });
});

describe('Pasch: Hausregeln zusammen', () => {
  it('Mit Ansage und Joker-Pflicht: angesagtes Feld geht vor, keine Sackgasse', () => {
    const st = table(2, 1, { call: true, force: true });
    const me = cur(st);
    pa(st).P[me] = { pasch: 50 };
    rolled(st, [1, 2, 3, 4, 6]);
    expect(act(st, me, { type: 'pacall', f: 'chance' })).toBeNull();
    pa(st).dice = [3, 3, 3, 3, 3];
    pa(st).roll = 2;
    expect(paWhyNot(st, me, { type: 'pascore', f: 'chance' })).toBeNull();
    expect(codeOf(act(st, me, { type: 'pascore', f: 'n3' }))).toBe('pa.called');
    expect(act(st, me, { type: 'pascore', f: 'chance' })).toBeNull();
    expect(pa(st).P[me].chance).toBe(15);
    expect(pa(st).x[me]).toBe(50);
  });

  it('Joker-Pflicht lässt sich nicht mit einer Ansage umgehen (Frage 102), die KI hält sich daran', () => {
    const st = table(2, 1, { call: true, force: true });
    const me = cur(st);
    pa(st).P[me] = { pasch: 50 };
    rolled(st, [4, 4, 4, 4, 4]);
    expect(codeOf(act(st, me, { type: 'pacall', f: 'large' }))).toBe('pa.joker');
    for (let seed = 1; seed < 9; seed++) {
      const a = botPasch(viewFor(st, me), rngF(seed), 'normal')!;
      expect(paWhyNot(st, me, a), a.type).toBeNull();
    }
    expect(act(st, me, { type: 'pacall', f: 'n4' })).toBeNull();
    // Ist das obere Feld voll, geht unten alles, oben erst, wenn unten nichts mehr frei ist
    pa(st).c = undefined;
    pa(st).P[me] = { pasch: 50, n4: 12 };
    expect(codeOf(act(st, me, { type: 'pacall', f: 'n1' }))).toBe('pa.jokerLow');
    expect(act(st, me, { type: 'pacall', f: 'large' })).toBeNull();
  });

  it('Ersatzzug im Anwürfeln: der eine Wurf gilt, auch wenn danach dieselbe Person beginnt', () => {
    for (let seed = 1; seed < 60; seed++) {
      const st = table(3, seed, {}, 0, true);
      const rng = rngF(seed);
      for (let i = 0; pa(st).s && i < 50; i++) expect(paLogic.auto(st, cur(st), rng)).toBeNull();
      expect(pa(st).s).toBeUndefined();
      expect(pa(st).roll).toBe(0);
    }
  });

  it('alle Schalter zusammen: KI-Partien laufen ohne Ablehnung bis zum Ende', () => {
    const keys = ['force', 'call', 'order', 'hundred', 'more', 'short'] as const;
    for (let m = 0; m < 64; m += 7) {
      const rules = Object.fromEntries(keys.map((k, i) => [k, !!(m & (1 << i))])) as Partial<PaRules>;
      const st = table(3, m + 1, rules);
      const rng = rngF(m + 3);
      for (let i = 0; st.phase === 'play' && i < 800; i++) expect(paLogic.auto(st, cur(st), rng)).toBeNull();
      expect(st.phase).toBe('over');
    }
  });
});
