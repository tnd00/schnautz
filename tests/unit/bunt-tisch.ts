/* Hilfen für die Tests zu Bunt: Tisch bauen, Lage setzen, Ansicht, Kartenzählung. Muster ist maumau-tisch.ts */
import { expect } from 'vitest';
import { act as spiel } from '../../src/game/actions';
import { buLogic, buView, buWhyNot } from '../../src/game/bunt';
import { buCards } from '../../src/game/bunt-karten';
import type { BuAction, BuRules, BuState } from '../../src/game/bunt-typen';
import { DEFAULT_RULES } from '../../src/game/constants';
import { registerLogic } from '../../src/game/lazy-games';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { ActResult, Card, LogEntry, Rng, State, View } from '../../src/game/types';
import { viewFor } from '../../src/game/view';
import { rngF } from './helpers';

registerLogic('bunt', buLogic);

export const bu = (st: State): BuState => st.bu!;
export const dran = (st: State): string => st.players[st.turn].id;

export const act = (st: State, pid: string, a: BuAction, rng: Rng = rngF(9)): ActResult => spiel(st, pid, a, rng);
export const sicht = (st: State, pid: string): View => viewFor(st, pid);
/** Nur der Kern, ohne Zähler und Momente drumherum: für sehr viele Schritte */
export const direkt = (st: State, pid: string, a: BuAction, rng?: Rng): ActResult =>
  buLogic.move(st, pid, pIdx(st, pid), a, rng);
/** Nur der Teil von Bunt, für viele Schritte: `viewFor` kopiert jedes Mal den ganzen Verlauf */
export const leicht = (st: State, pid: string): View =>
  ({ ...st, bu: buView(structuredClone(bu(st)), pid, st.phase, st.log), me: pid }) as unknown as View;

/** Kurz geschrieben: `17` ist u17:0, `17b` u17:1, `w` uw:0, `w4c` uw4:2. Farbe 1 bis 4, dann 0 bis 9, s, r, p oder a (Wild) */
export function karte(s: string): Card {
  const [, bild, nr] = /^([1-4][0-9srpa]|w4?)([b-h]?)$/.exec(s)!;
  return `u${bild}:${nr ? 'abcdefgh'.indexOf(nr) : 0}`;
}
export const k = (s: string): Card[] => s.split(' ').filter(Boolean).map(karte);

export const ok = (st: State, a: BuAction, pid = dran(st), rng?: Rng): void => expect(act(st, pid, a, rng)).toBeNull();
export const leg = (st: State, card: string, pid = dran(st)): void =>
  ok(st, { type: 'buplay', card: karte(card) }, pid);
/** Karten der Ablage, die alle sehen: die oberen drei, nach „Alles weg“ alles, was mit ihr kam */
export function offen(st: State): Card[] {
  const e = st.log.filter((x) => x.k === 'buplay').at(-1);
  const off = e?.k === 'buplay' && e.c === bu(st).pile.at(-1) ? (e.off ?? 0) : 0;
  return bu(st).pile.slice(-Math.max(3, off + 1));
}
/** Abgelehnt, mit demselben Grund in der Ansicht und ohne Spuren im Stand */
export function nein(st: State, a: BuAction, pid = dran(st)): string | undefined {
  const vorher = JSON.stringify(st);
  const why = act(st, pid, a);
  expect(why, 'sollte abgelehnt werden').not.toBeNull();
  expect(buWhyNot(sicht(st, pid), pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
}
export const legNein = (st: State, card: string, pid = dran(st)): string | undefined =>
  nein(st, { type: 'buplay', card: karte(card) }, pid);

/** h, p1, p2 sitzen in dieser Reihenfolge. „Erwischen“ ist hier aus, dazu gibt es bunt-erwischen.test.ts */
export function tisch(n: number, regeln: Partial<BuRules> = {}, seed = 1): State {
  const st = newState('h', 'Mia');
  st.game = 'bunt';
  Object.assign(st.rules, { seats: 8, turnSecs: 0, bu: { ...DEFAULT_RULES.bu, catch: false, ...regeln } });
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  expect(buLogic.begin(st, rngF(seed), true)).toBeNull();
  return st;
}

/** Tisch mit festen Karten, `am` ist dran. Oben liegt jeweils die letzte Karte. Ohne `deck` alle übrigen */
export function lage(
  hands: string[],
  l: { pile?: string; deck?: string; am?: string } & Partial<Omit<BuState, 'pile' | 'deck' | 'P'>> = {},
  regeln: Partial<BuRules> = {},
): State {
  const st = tisch(hands.length, regeln);
  const { pile = '15', deck, am = 'h', ...rest } = l;
  const S = bu(st);
  S.P = Object.fromEntries(st.players.map((p, i) => [p.id, k(hands[i])]));
  S.pile = k(pile);
  const weg = [...Object.values(S.P).flat(), ...S.pile, ...k(deck ?? '')];
  expect(new Set(weg).size, 'Karte doppelt in der Lage').toBe(weg.length);
  S.deck = deck === undefined ? buCards(st.rules.bu.wild).filter((c) => !weg.includes(c)) : k(deck);
  Object.assign(S, rest);
  st.turn = pIdx(st, am);
  st.log = [];
  return st;
}

/** Diese Karten oben auf den Stapel, die letzte wird zuerst gezogen */
export function oben(st: State, s: string): void {
  const c = k(s);
  bu(st).deck = [...bu(st).deck.filter((x) => !c.includes(x)), ...c];
}

export const zahl = (st: State, id: string): number => bu(st).P[id].length;
export const alleKarten = (st: State): Card[] => [...bu(st).deck, ...bu(st).pile, ...Object.values(bu(st).P).flat()];
export const arten = (st: State): string[] => st.log.map((e) => e.k);
export const eintrag = (st: State, art: string): LogEntry | undefined => st.log.filter((e) => e.k === art).at(-1);
