/*
 * Oberfläche nachgeladener Spiele (Plan Hub, Spiel-Vertrag). Das Stück eines Spiels (etwa src/ui/pasch/index.ts) trägt
 * beim Laden Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein. Die Weichen der Oberfläche fragen `needUI`, das
 * immer geht: applyView zeigt eine Ansicht eines solchen Spiels erst, wenn sein Stück da ist (`gameMissing`).
 *
 * Ladefehler wie bei PeerJS: Beim stillen Vorladen passiert nichts, wartet jemand darauf, lädt main.ts die Seite neu.
 */
import { isLazy, type LazyKind } from '../game/lazy-games';
import type { GameKind, LogEntry, View } from '../game/types';
import type { CeremonyPlan } from './ceremony-plan';
import type { LevelCtx } from './levels';
import type { TableSpec } from './table/spec';

/** Was ein nachgeladenes Spiel der Oberfläche liefert */
export interface GameUI {
  /** Tischfläche nach dem gemeinsamen Gerüst (src/ui/table/spec.ts), samt Status und Ergebnisblatt */
  spec: TableSpec;
  /** Effekt eines Logeintrags dieses Spiels am Tisch (Flüge, Würfe, Klänge), wie src/ui/<spiel>/effects.ts */
  effect(c: LevelCtx, e: LogEntry): void;
  /** Drehbuch der Zeremonie am Partieende (src/ui/ceremony-plan.ts) */
  plan: CeremonyPlan;
  /** Tipp auf ein `[data-act]` am Tisch (src/ui/events.ts onAction fragt das Spiel zuerst). true: erledigt. */
  tap?(a: string, t: HTMLElement): boolean;
  /** Vor dem Zeichnen einer neuen Ansicht (src/ui/apply.ts, wie cbSyncSelection): Auswahl und Einblendungen abgleichen */
  sync?(prev: View | null, v: View, fresh: LogEntry[]): void;
  /** Vor dem Zeichnen: Lage merken, aus der danach `flights` fliegt (wie cbSnap) */
  snap?(prev: View): unknown;
  /** Nach dem Zeichnen: Würfe und Flüge von der gemerkten Lage aus (wie cbFlights), bei allen am Tisch */
  flights?(prev: View, v: View, snap: unknown, fresh: LogEntry[]): void;
  /** Tisch verlassen, neuer Tisch oder Zeremonie vorbei: Einblendungen und Auswahl weg (wie resetCaboUI) */
  reset?(): void;
  /** Schütteln aus der App (W26, src/native/bridge.ts): start beginnt, end beendet die Geste. true: erledigt. */
  shake?(phase: 'start' | 'end'): boolean;
}

const UI: Partial<Record<LazyKind, GameUI>> = {};

export function registerUI(g: LazyKind, m: GameUI): void {
  UI[g] = m;
}

export const uiOf = (g: LazyKind): GameUI | null => UI[g] ?? null;

/** Oberfläche des Spiels dieser Ansicht, nur bei nachgeladenen Spielen */
export const lazyUI = (g: GameKind): GameUI | null => (isLazy(g) ? (UI[g] ?? null) : null);

/** Alle geladenen Spiele räumen ihre Einblendungen ab (reset.ts, ceremony.ts) */
export function resetGameUIs(): void {
  Object.values(UI).forEach((m) => m.reset?.());
}

/** Für Weichen der Oberfläche: Das Stück ist da, sonst hätte applyView die Ansicht nicht durchgelassen. */
export function needUI(g: LazyKind): GameUI {
  const m = UI[g];
  if (!m) throw new Error(`Stück für ${g} fehlt`);
  return m;
}

/** Fehlt für dieses Spiel noch das Stück? Kartenspiele sind immer da. */
export const gameMissing = (g: GameKind): boolean => isLazy(g) && !UI[g];

const LOADERS: Record<LazyKind, () => Promise<unknown>> = {
  pasch: () => import('./pasch/index'),
};

const waits: Partial<Record<LazyKind, Promise<void>>> = {};
let quiet = false;

/** Läuft gerade nur stilles Vorladen eines Spiels? Dann lädt main.ts bei einem Ladefehler nicht neu. */
export const gameLoading = (): boolean => quiet;

/** Lädt das Stück eines Spiels (einmal). Kartenspiele sind sofort fertig. */
export function loadGame(g: GameKind, silent = false): Promise<void> {
  if (!isLazy(g) || UI[g]) return Promise.resolve();
  quiet = silent && (quiet || !waits[g]);
  waits[g] ??= LOADERS[g]()
    .then((m) => {
      // Hat main.ts den Ladefehler abgefangen, kommt statt des Stücks nichts an
      if (!m || !UI[g]) throw new Error(`Stück für ${g} fehlt`);
    })
    .catch((e: unknown) => {
      delete waits[g];
      throw e;
    })
    .finally(() => {
      quiet = false;
    });
  return waits[g];
}
