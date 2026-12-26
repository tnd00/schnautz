/* Hilfen für die Rommé-Tests: Tisch bauen, ziehen, Ansicht, Kartenzählung */
import { expect } from 'vitest';
import { roDeck, roLogic, RO_RULES, roOf, roView, roWhyNot } from '../../src/game/romme';
import type { RoAction, RoFig, RoRules, RoState } from '../../src/game/romme-typen';
import { addPlayer, newState, pIdx } from '../../src/game/state';
import type { Action, Card, GameKind, Rng, State, View } from '../../src/game/types';
import { rngF } from './helpers';

export const ro = (st: State): RoState => roOf(st)!;
export const dran = (st: State): string => st.players[st.turn].id;

/**
 * shortcut: Solange act() und viewFor() Rommé nicht kennen, gehen die Tests direkt an roLogic und roView. Beim Einhängen
 * durch act() und viewFor() ersetzen
 */
export const act = (st: State, pid: string, a: RoAction, rng?: Rng) =>
  roLogic.move(st, pid, pIdx(st, pid), a as unknown as Action, rng);
export function sicht(st: State, pid: string): View {
  const v = structuredClone(st);
  return { ...v, me: pid, ro: roView(ro(v), pid, v.phase) } as unknown as View;
}

export const ok = (st: State, a: RoAction, pid = dran(st), rng?: Rng): void => expect(act(st, pid, a, rng)).toBeNull();
/** Abgelehnt, mit demselben Grund in der Ansicht und ohne Spuren im Stand */
export function nein(st: State, a: RoAction, pid = dran(st)): string | undefined {
  const vorher = JSON.stringify(st);
  const why = act(st, pid, a);
  expect(roWhyNot(sicht(st, pid), pid, a)).toEqual(why);
  expect(JSON.stringify(st)).toBe(vorher);
  return why?.e;
}

export function tisch(n: number, regeln: Partial<RoRules> = {}, seed = 1): State {
  const st = newState('h', 'Mia');
  Object.assign(st.rules, { seats: 8, turnSecs: 0, ro: { ...RO_RULES, ...regeln } });
  for (let i = 1; i < n; i++) addPlayer(st, `p${i}`, `P${i}`);
  // Erst jetzt, addPlayer kennt für Rommé noch keine Höchstzahl
  st.game = 'romme' as string as GameKind;
  expect(roLogic.begin(st, rngF(seed), true)).toBeNull();
  return st;
}

export interface Lage {
  /** Hand von h, dann p1, p2. Als Text mit Leerzeichen */
  h: string;
  p1?: string;
  p2?: string;
  pile?: string;
  /** Oben liegt die letzte. Ohne Angabe alle übrigen Karten */
  deck?: string;
  figs?: Pick<RoFig, 'by' | 'k' | 'c' | 'at'>[];
  open?: string[];
}
export const k = (s: string): Card[] => s.split(' ').filter(Boolean);

/** Tisch mit festen Karten, h ist dran und hat noch nicht gezogen */
export function lage(l: Lage, regeln: Partial<RoRules> = {}): State {
  const st = tisch(l.p2 === undefined ? 2 : 3, regeln);
  const S = ro(st);
  S.P = { h: k(l.h), p1: k(l.p1 ?? 'C2 C3'), ...(l.p2 === undefined ? {} : { p2: k(l.p2) }) };
  S.pile = k(l.pile ?? 'D2');
  S.figs = (l.figs ?? []).map((f, i) => ({ ...f, id: i + 1 }));
  S.fid = S.figs.length;
  S.open = l.open ?? [];
  const weg = [...Object.values(S.P).flat(), ...S.pile, ...S.figs.flatMap((f) => f.c)];
  expect(new Set(weg).size, 'Karte doppelt in der Lage').toBe(weg.length);
  S.deck = l.deck === undefined ? roDeck(rngF(3)).filter((c) => !weg.includes(c)) : k(l.deck);
  st.turn = pIdx(st, 'h');
  return st;
}
/** Vom Stapel ziehen, `c` liegt dort oben */
export function zieh(st: State, c: Card): void {
  const D = ro(st).deck;
  if (D.includes(c)) D.splice(D.indexOf(c), 1);
  D.push(c);
  ok(st, { type: 'rodraw', from: 'deck' });
}

export function alleKarten(st: State): Card[] {
  const S = ro(st);
  return [...S.deck, ...S.pile, ...Object.values(S.P).flat(), ...S.figs.flatMap((f) => f.c)];
}
