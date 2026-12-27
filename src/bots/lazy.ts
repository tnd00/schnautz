/*
 * KI nachgeladener Spiele (Plan Hub): Das Stück eines Spiels trägt seine KI hier ein, botDecide fragt sie. Ist das
 * Stück noch nicht da, zieht die KI nicht (botDecide liefert null). Kommt sie dazu, plant der Gastgeber über `botHook`
 * neu, sonst stünde die Partie, wenn gerade eine KI dran ist.
 */
import type { LazyKind } from '../game/lazy-games';
import type { Action, Rng, View } from '../game/types';
import type { BotLevel } from './config';

export type BotDecide = (v: View, rng: Rng | undefined, lvl: BotLevel, loose?: boolean) => Action | null;

/** Auch Spicker und Durak: Die Spiellogik bleibt im Einstieg, die KI kommt mit dem Tisch (src/ui/<spiel>/index.ts) */
type BotKind = LazyKind | 'cabo' | 'durak';

const BOTS: Partial<Record<BotKind, BotDecide>> = {};

/** Gesetzt von src/net/bots.ts */
export const botHook: { fn?: () => void } = {};

export function registerBot(g: BotKind, d: BotDecide): void {
  BOTS[g] = d;
  botHook.fn?.();
}

export const botOf = (g: BotKind): BotDecide | null => BOTS[g] ?? null;
