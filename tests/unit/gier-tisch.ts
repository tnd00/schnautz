/* Hilfen für die Gier-Tests: Tisch bauen, die nächsten Karten festlegen, Kartenzählung */
import { expect } from 'vitest';
import { GI_CARDS, giAll } from '../../src/game/gier-karten';
import { giDeck, giLogic, giOf, giRules, giSeen, giWhyNot } from '../../src/game/gier';
import type { GiAction, GiLog, GiRules, GiSeat, GiState } from '../../src/game/gier-typen';
import { DEFAULT_RULES } from '../../src/game/constants';
import { addPlayer, newState } from '../../src/game/state';
import type { Rng, State } from '../../src/game/types';

export const gi = (st: State): GiState => giOf(st)!;
export const dran = (st: State): string => st.players[st.turn]?.id;
export const zug = (st: State, pid: string, a: GiAction, rng?: Rng) => giLogic.move(st, pid, 0, a, rng);
export const log = (st: State, ab = 0): GiLog[] =>
  st.log.filter((e): e is typeof e & GiLog => e.n > ab && e.k.startsWith('gi'));
export const arten = (st: State, ab = 0): string[] => log(st, ab).map((e) => e.k);

/** Zufall für ganze Partien (mulberry32). Bei `rngF` ist die erste Zahl für kleine Seeds fast gleich, es begänne also immer dieselbe Person */
export function wuerfel(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zufall, der genau diese Karten bringt (`z7`), der Reihe nach. Eine zu viel ist ein Fehler im Test */
export function kommt(st: State, karten: string): Rng {
  const soll = karten.split(' ').filter(Boolean);
  return () => {
    const k = soll.shift();
    if (!k) throw new Error('mehr Karten als erwartet');
    let D = giDeck(gi(st), giRules(st));
    // Leer: Der Kern hat gerade gemischt, der Stapel ist alles, was nicht zu sehen ist
    if (!D.length) D = giAll(giRules(st).plain).filter((c) => !giSeen(gi(st)).includes(c));
    const i = D.findIndex((c) => c.startsWith(`${k}:`));
    if (i < 0) throw new Error(`${k} ist nicht im Stapel`);
    return (i + 0.5) / D.length;
  };
}

/** Tisch vor dem Austeilen, `h` beginnt. `start` sind die Karten der ersten Runde */
export function tisch(n: number, start: string, regeln: Partial<GiRules> = {}): State {
  const st = roh(n, regeln);
  let erste = true;
  const rng = (): number => {
    if (!erste) return karten();
    erste = false;
    return 0;
  };
  const karten = kommt(st, start);
  expect(giLogic.begin(st, rng, true)).toBeNull();
  return st;
}
/** Ohne Angabe reihum, so sind die Fälle geschrieben. Am Stück steht in gier-stueck.test.ts */
export function roh(n: number, regeln: Partial<GiRules> = {}): State {
  const st = newState('h', 'Mia');
  st.game = 'gier';
  Object.assign(st.rules, { seats: 8, turnSecs: 0, gi: { ...DEFAULT_RULES.gi, reihum: true, ...regeln } });
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(st.players).toHaveLength(n);
  return st;
}
export function frisch(n: number, seed: number, regeln: Partial<GiRules> = {}): State {
  const st = roh(n, regeln);
  expect(giLogic.begin(st, wuerfel(seed), true)).toBeNull();
  return st;
}

export const nimm = (st: State, karten: string, pid = dran(st)): void =>
  expect(zug(st, pid, { type: 'gidraw', t: gi(st).t }, kommt(st, karten))).toBeNull();
export const stopp = (st: State, pid = dran(st)): void =>
  expect(zug(st, pid, { type: 'gistop', t: gi(st).t }, kommt(st, ''))).toBeNull();
export const gib = (st: State, to: string, karten = ''): void =>
  expect(zug(st, dran(st), { type: 'gipick', to, t: gi(st).t }, kommt(st, karten))).toBeNull();
/** Abgelehnt und ohne Spuren im Stand */
export function nein(st: State, a: GiAction, pid = dran(st)): string | undefined {
  const vorher = JSON.stringify(st);
  const why = zug(st, pid, a);
  expect(giWhyNot(st, pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
}

/** Was vor jemandem liegt, als Text ohne Nummern */
export const liegt = (st: State, id: string): string =>
  gi(st)
    .P[id].c.map((c) => c.split(':')[0])
    .join(' ');
export const lage = (st: State, id: string): GiSeat['s'] => gi(st).P[id].s;

/** Jede Karte gibt es genau einmal: gespielt, zu sehen oder im Stapel. Dazu gilt, was immer gelten muss */
export function pruef(st: State): void {
  const S = gi(st);
  const R = giRules(st);
  const da = [...S.used, ...giSeen(S)];
  if (new Set(da).size !== da.length) throw new Error(`Karte doppelt: ${da.sort().join()}`);
  const alle = new Set(giAll(R.plain));
  if (da.some((c) => !alle.has(c))) throw new Error('fremde Karte');
  if (da.length + giDeck(S, R).length !== alle.size) throw new Error('Karten fehlen');
  for (const [id, P] of Object.entries(S.P)) {
    const z = P.c.filter((c) => c[0] === 'z').map((c) => c.split(':')[0]);
    if (new Set(z).size !== z.length || z.length > 7) throw new Error(`Zahlen bei ${id}: ${z.join()}`);
    if ((P.s === 'bust') !== !!P.bad) throw new Error(`raus ohne doppelte Zahl: ${id}`);
  }
  if (st.phase !== 'play') {
    if (S.ask || S.todo.length || S.deal.length) throw new Error('Offenes nach der Runde');
    return;
  }
  const id = dran(st);
  if (!id) throw new Error('niemand ist dran');
  if (S.ask) {
    if (S.ask.to.length < 2) throw new Error('Wahl ohne Auswahl');
    if (S.ask.to.some((x) => S.P[x].s !== 'in')) throw new Error('Ziel ist nicht drin');
  } else if (S.P[id].s !== 'in') throw new Error('dran, aber nicht drin');
}
export const KARTEN = GI_CARDS;
