/*
 * KI nachgeladener Spiele (Plan Hub): Das Stück eines Spiels trägt seine KI hier ein, botDecide fragt sie. Ist das
 * Stück noch nicht da, zieht die KI nicht (botDecide liefert null), der Gastgeber versucht es beim nächsten Takt neu.
 */
import type { LazyKind } from '../game/lazy-games';
import type { Action, Rng, View } from '../game/types';
import type { BotLevel } from './config';

export type BotDecide = (v: View, rng: Rng | undefined, lvl: BotLevel) => Action | null;

const BOTS: Partial<Record<LazyKind, BotDecide>> = {};

export function registerBot(g: LazyKind, d: BotDecide): void {
  BOTS[g] = d;
}

export const botOf = (g: LazyKind): BotDecide | null => BOTS[g] ?? null;
