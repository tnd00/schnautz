/* Hilfen für die Tests zu Rausschmiss: Tisch bauen, Würfel festlegen, Figuren hinstellen, prüfen, was immer gilt */
import { expect } from 'vitest';
import { raDaheim, raFeld, raLogic, raMoves, raOf, raRules, raTries, raWhyNot } from '../../src/game/raus';
import type { RaAction, RaLog, RaRules, RaState } from '../../src/game/raus-typen';
import { addPlayer, newState } from '../../src/game/state';
import type { Rng, State } from '../../src/game/types';

export const VORGABE: RaRules = { figs: 3, zwang: false, haus: false, tor: false, sechs: false };

export const ra = (st: State): RaState => raOf(st)!;
export const dran = (st: State): string => st.players[st.turn]?.id;
export const zug = (st: State, pid: string, a: RaAction, rng?: Rng) => raLogic.move(st, pid, 0, a as never, rng);
export const log = (st: State, ab = 0): RaLog[] =>
  st.log.filter((e) => e.n > ab && e.k.startsWith('ra')) as unknown as RaLog[];
/** Der letzte Eintrag dieser Art */
export const letzter = <K extends RaLog['k']>(st: State, k: K): Extract<RaLog, { k: K }> =>
  log(st)
    .filter((e): e is Extract<RaLog, { k: K }> => e.k === k)
    .at(-1)!;

/** Zufall, der genau diese Augen bringt. Ein Wurf zu viel ist ein Fehler im Test */
export function augen(...soll: number[]): Rng {
  return () => {
    const x = soll.shift();
    if (!x) throw new Error('mehr Würfe als erwartet');
    return (x - 0.5) / 6;
  };
}

export function roh(n: number, regeln: Partial<RaRules> = {}): State {
  const st = newState('h', 'Mia');
  Object.assign(st.rules, { seats: 8, turnSecs: 0, ra: { ...VORGABE, ...regeln } });
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(st.players).toHaveLength(n);
  // Erst jetzt: Ohne das Gerüst kennt der Tisch das Spiel nicht und ließe nur zwei Leute zu
  st.game = 'raus' as State['game'];
  return st;
}
/** Partie mit freiem Zufall, das Anwürfeln steht noch aus */
export function frisch(n: number, rng: Rng, regeln: Partial<RaRules> = {}): State {
  const st = roh(n, regeln);
  expect(raLogic.begin(st, rng, true)).toBeNull();
  return st;
}
/** Tisch nach dem Anwürfeln, `h` beginnt */
export function tisch(n: number, regeln: Partial<RaRules> = {}): State {
  const st = frisch(n, () => 0, regeln);
  for (let i = 0; i < n; i++) wirf(st, i ? 1 : 6);
  expect(dran(st)).toBe('h');
  expect(ra(st).s).toBeUndefined();
  return st;
}

/** Figuren hinstellen, in den Schritten ihrer Person. `wer` ist danach neu dran */
export function stell(st: State, P: Record<string, number[]>, wer = 'h'): void {
  const S = ra(st);
  Object.assign(S.P, P);
  st.turn = st.players.findIndex((p) => p.id === wer);
  delete S.pick;
  delete S.mid;
  S.left = raTries(S, raRules(st), wer);
  pruef(st);
}

export function wirf(st: State, x: number, pid = dran(st)): void {
  expect(zug(st, pid, { type: 'raroll', t: ra(st).t }, augen(x))).toBeNull();
  pruef(st);
}
export function zieh(st: State, i: number, pid = dran(st)): void {
  expect(zug(st, pid, { type: 'ramove', i, t: ra(st).t }, augen())).toBeNull();
  pruef(st);
}
/** Welche Figuren jetzt ziehen dürfen, bei mehreren wartenden alle */
export const darf = (st: State, pid = dran(st)): number[] =>
  ra(st)
    .P[pid].map((_, i) => i)
    .filter((i) => !raWhyNot(st, pid, { type: 'ramove', i }));
/** Abgelehnt und ohne Spuren im Stand */
export function nein(st: State, a: RaAction, pid = dran(st)): string | undefined {
  const vorher = JSON.stringify(st);
  const why = zug(st, pid, a, augen());
  expect(raWhyNot(st, pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
}

/** Was nach jedem Schritt gelten muss */
export function pruef(st: State): void {
  const S = ra(st);
  const R = raRules(st);
  const besetzt = new Set<number>();
  for (const id of S.ids) {
    const P = S.P[id];
    if (P.length !== R.figs) throw new Error(`${id} hat ${P.length} Figuren`);
    const da = P.filter((x) => x >= 0);
    if (new Set(da).size !== da.length) throw new Error(`${id}: zwei auf einem Feld (${P.join()})`);
    for (const x of P) {
      if (!Number.isInteger(x) || x < -1 || x >= S.W + R.figs) throw new Error(`${id}: Feld ${x} gibt es nicht`);
      const f = raFeld(S, id, x);
      if (f < 0) continue;
      if (besetzt.has(f)) throw new Error(`zwei auf Ringfeld ${f}`);
      besetzt.add(f);
    }
  }
  if (st.phase !== 'play') return;
  const id = dran(st);
  if (!S.ids.includes(id)) throw new Error('niemand ist dran');
  if (S.ids.some((x) => raDaheim(S, x) === R.figs)) throw new Error('alle daheim, aber es geht weiter');
  if (S.pick && !raMoves(S, R, id, S.d).length) throw new Error('ziehen, aber es geht nichts');
  if (!S.s && (S.left < 1 || S.left > 3)) throw new Error(`${S.left} Würfe übrig`);
}
