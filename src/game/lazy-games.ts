/*
 * Nachgeladene Spiele (Plan Hub, Spiel-Vertrag): Spiele außerhalb der vier Kartenspiele liegen in eigenen Stücken und
 * tragen sich beim Laden hier ein (Oberfläche in src/ui/game-ui.ts, KI in src/bots/lazy.ts). Jede Weiche nach Spiel fragt
 * im Fall eines solchen Spiels dieses Verzeichnis. Ist das Stück noch nicht da, liefert sie einen neutralen Wert oder
 * lehnt mit `net.loading` ab, die Spiellogik selbst lädt nie etwas.
 */
import type { RoState, RoView } from './romme-typen';
import type { ActResult, Action, GameKind, Phase, Player, Rng, Rules, State, Table } from './types';

/** Spiele, die nachladen */
export type LazyKind = Extract<GameKind, 'pasch' | 'schocken' | 'romme'>;

export const isLazy = (g: GameKind): g is LazyKind => g === 'pasch' || g === 'schocken' || g === 'romme';

/** Was ein nachgeladenes Spiel der Spiellogik liefert */
export interface GameLogic {
  /** Partie beginnen, wie shStart, dkStart, cbStart */
  begin(st: State, rng: Rng | undefined, keepOffline: boolean): ActResult;
  /** Nächste Runde nach dem Rundenende, wenn das Spiel Runden kennt */
  nextRound(st: State, rng?: Rng): void;
  /** Ein Zug des Spiels, nachdem act() Platz und Phase geprüft hat */
  move(st: State, pid: string, pi: number, a: Action, rng?: Rng): ActResult;
  /** Ein einfacher Zug für diesen Platz (abgelaufene Uhr, Offline, abgelehnter KI-Zug) */
  auto(st: State, pid: string, rng?: Rng): ActResult;
  /** Auf wen die Partie gerade wartet */
  waiting(t: Table): string[];
  /** Wer in der laufenden Partie noch mitspielt */
  live(t: Table): Player[];
  /** Die Regeln dieses Spiels wie im Standard, für „Auf Standard zurücksetzen“ */
  resetRules(): Partial<Rules>;
  /** W37 Fall 12: Stand eines Platzes für die Abbruch-Wertung, mehr ist besser */
  pts(t: Table, id: string): number;
  /** Rommé: was Platz `pid` vom Stand sehen darf. `S` ist schon eine Kopie (viewFor) */
  view?(S: RoState, pid: string, phase: Phase): RoView;
}

const LOGIC: Partial<Record<LazyKind, GameLogic>> = {};

export function registerLogic(g: LazyKind, m: GameLogic): void {
  LOGIC[g] = m;
}

/** Die Spiellogik, wenn ihr Stück schon geladen ist, sonst null */
export const logicOf = (g: LazyKind): GameLogic | null => LOGIC[g] ?? null;
