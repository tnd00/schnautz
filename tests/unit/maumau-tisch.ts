/* Hilfen für die Mau-Mau-Tests: Tisch bauen, Lage setzen, Ansicht, Kartenzählung */
import { expect } from 'vitest';
import { act as spiel } from '../../src/game/actions';
import { registerLogic } from '../../src/game/lazy-games';
import { viewFor } from '../../src/game/view';
import { mmDeck, mmLogic, mmView, mmWhyNot } from '../../src/game/maumau';
import type { MmAction, MmRules, MmState } from '../../src/game/maumau-typen';
import type { ActResult, Card, LogEntry, Rng, State, View } from '../../src/game/types';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import { rngF } from './helpers';

registerLogic('maumau', mmLogic);

export const REGELN: MmRules = {
  rounds: 1,
  stack: true,
  jack: false,
  ace: false,
  nine: false,
  eight: false,
  noplay: false,
  noend: false,
};

export const mm = (st: State): MmState => st.mm!;
export const dran = (st: State): string => st.players[st.turn].id;

export const act = (st: State, pid: string, a: MmAction, rng: Rng = rngF(9)): ActResult => spiel(st, pid, a, rng);
export const sicht = (st: State, pid: string): View => viewFor(st, pid);
/** Nur der Kern, ohne Zähler und Momente drumherum: für sehr viele Schritte */
export const direkt = (st: State, pid: string, a: MmAction, rng?: Rng): ActResult =>
  mmLogic.move(st, pid, pIdx(st, pid), a, rng);
/** Nur der Teil von Mau-Mau, für viele Schritte: `viewFor` kopiert jedes Mal den ganzen Verlauf */
export const leicht = (st: State, pid: string): View =>
  ({ ...st, mm: mmView(structuredClone(mm(st)), pid, st.phase), me: pid }) as unknown as View;

export const ok = (st: State, a: MmAction, pid = dran(st), rng?: Rng): void => expect(act(st, pid, a, rng)).toBeNull();
export const leg = (st: State, card: Card, pid = dran(st)): void => ok(st, { type: 'mmplay', card }, pid);
/** Abgelehnt, mit demselben Grund in der Ansicht und ohne Spuren im Stand */
export function nein(st: State, a: MmAction, pid = dran(st)): string | undefined {
  const vorher = JSON.stringify(st);
  const why = act(st, pid, a);
  expect(why, 'sollte abgelehnt werden').not.toBeNull();
  expect(mmWhyNot(sicht(st, pid), pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
}

/** h, p1, p2 sitzen in dieser Reihenfolge */
export function tisch(n: number, regeln: Partial<MmRules> = {}, seed = 1): State {
  const st = newState('h', 'Mia');
  st.game = 'maumau';
  Object.assign(st.rules, { seats: 8, turnSecs: 0, mm: { ...REGELN, ...regeln } });
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(mmLogic.begin(st, rngF(seed), true)).toBeNull();
  return st;
}

export const k = (s: string): Card[] => s.split(' ').filter(Boolean);

/** Tisch mit festen Karten, h ist dran. Oben liegt jeweils die letzte Karte. Ohne `deck` alle übrigen */
export function lage(
  hands: string[],
  l: { pile?: string; deck?: string } & Partial<Omit<MmState, 'pile' | 'deck' | 'P'>> = {},
  regeln: Partial<MmRules> = {},
): State {
  const st = tisch(hands.length, regeln);
  const { pile = 'H9', deck, ...rest } = l;
  const S = mm(st);
  S.P = Object.fromEntries(st.players.map((p, i) => [p.id, k(hands[i])]));
  S.pile = k(pile);
  const weg = [...Object.values(S.P).flat(), ...S.pile];
  expect(new Set(weg).size, 'Karte doppelt in der Lage').toBe(weg.length);
  S.deck = deck === undefined ? mmDeck(hands.length, rngF(3)).filter((c) => !weg.includes(c)) : k(deck);
  Object.assign(S, rest);
  st.turn = pIdx(st, 'h');
  st.log = [];
  return st;
}

/** Karte oben auf den Stapel */
export function oben(st: State, c: Card): void {
  const D = mm(st).deck;
  if (D.includes(c)) D.splice(D.indexOf(c), 1);
  D.push(c);
}

export const alleKarten = (st: State): Card[] => [...mm(st).deck, ...mm(st).pile, ...Object.values(mm(st).P).flat()];
export const arten = (st: State): string[] => st.log.map((e) => e.k);
export const eintrag = (st: State, art: string): LogEntry | undefined => st.log.filter((e) => e.k === art).at(-1);
