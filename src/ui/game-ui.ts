/*
 * Oberfläche nachgeladener Spiele (Plan Hub, Spiel-Vertrag). Das Stück eines Spiels (etwa src/ui/pasch/index.ts) trägt
 * beim Laden Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein. Die Weichen der Oberfläche fragen `needUI`, das
 * immer geht: applyView zeigt eine Ansicht eines solchen Spiels erst, wenn sein Stück da ist (`gameMissing`).
 *
 * Ladefehler wie bei PeerJS: Beim stillen Vorladen passiert nichts, wartet jemand darauf, lädt main.ts die Seite neu.
 * Nur die Lobby versucht es selbst wieder.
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
  /**
   * Tipp auf ein `[data-act]` am Tisch (src/ui/events.ts onAction fragt das Spiel zuerst). true: erledigt.
   * `viaCar`: Der Tipp kam schon aufgelöst aus dem Karussell (initCarousel).
   */
  tap?(a: string, t: HTMLElement, viaCar: boolean): boolean;
  /** Tipp am Tisch neben jedes `[data-act]` (wie cbTapAway: gewählte Karte loslassen) */
  away?(): void;
  /** Vor dem Zeichnen einer neuen Ansicht (src/ui/apply.ts, wie cbSyncSelection): Auswahl und Einblendungen abgleichen */
  sync?(prev: View | null, v: View, fresh: LogEntry[]): void;
  /**
   * Bringt diese Ansicht einen Ablauf, der ihren Ausgang erst am Ende zeigen darf (Schocken: Lüften)? Dann läuft er wie
   * bei Shithead mit SEQ.busy: `start` nach dem ersten Zeichnen, nach `ms` erst `end`, dann Zeichnen, Meldungen und Verlauf
   */
  show?(prev: View, v: View, fresh: LogEntry[]): { ms: number; start(): void; end(): void } | null;
  /** Vor dem Zeichnen: Lage merken, aus der danach `flights` fliegt (wie cbSnap) */
  snap?(prev: View): unknown;
  /** Nach dem Zeichnen: Würfe und Flüge von der gemerkten Lage aus (wie cbFlights), bei allen am Tisch */
  flights?(prev: View, v: View, snap: unknown, fresh: LogEntry[]): void;
  /**
   * Was das Spiel gerade von der Tischmusik will (src/ui/music.ts fragt bei jedem musicSync): `still` schweigt sie,
   * `drum` ist die Lautstärke der Trommel, die im Takt mitläuft, `who` wechselt mit der Person, für die sie schlägt
   */
  music?(v: View): { still: boolean; drum?: { gain: number; who: string } };
  /** Tisch verlassen, neuer Tisch oder Zeremonie vorbei: Einblendungen und Auswahl weg (wie resetCaboUI) */
  reset?(): void;
  /**
   * Schütteln aus der App (W26, src/native/bridge.ts): start beginnt, end beendet die Geste mit einem Wurf, stop ohne
   * (W87). `finger` beim start: Ein Finger rührt den Becher, das klappert auch ohne „Schütteln zum Würfeln“. true:
   * erledigt, bei stop immer. Ein Text heißt, dass der Wurf gerade liegen bleibt (W125), er sagt, wie es weitergeht.
   */
  shake?(phase: 'start' | 'end' | 'stop', finger?: boolean): boolean | string;
}

/**
 * Spiele mit nachgeladener Oberfläche: die nachgeladenen Spiele, Spicker und Durak. Bei den beiden bleiben Spiellogik
 * und Ansicht im Einstieg, Tisch und KI (src/ui/cabo/index.ts, src/ui/durak/index.ts) laden nach, damit im
 * Einstiegsstück Platz bleibt.
 */
export type UIKind = LazyKind | 'cabo' | 'durak';
export const hasLazyUI = (g: GameKind): g is UIKind => isLazy(g) || g === 'cabo' || g === 'durak';

const UI: Partial<Record<UIKind, GameUI>> = {};

export function registerUI(g: UIKind, m: GameUI): void {
  UI[g] = m;
}

export const uiOf = (g: GameKind): GameUI | null => (hasLazyUI(g) ? (UI[g] ?? null) : null);

/** Oberfläche des Spiels dieser Ansicht, nur bei nachgeladenen Spielen */
export const lazyUI = (g: GameKind): GameUI | null => (isLazy(g) ? (UI[g] ?? null) : null);

/** Alle geladenen Spiele räumen ihre Einblendungen ab (reset.ts, ceremony.ts) */
export function resetGameUIs(): void {
  Object.values(UI).forEach((m) => m.reset?.());
}

/** Für Weichen der Oberfläche: Das Stück ist da, sonst hätte applyView die Ansicht nicht durchgelassen. */
export function needUI(g: UIKind): GameUI {
  const m = UI[g];
  if (!m) throw new Error(`Stück für ${g} fehlt`);
  return m;
}

/** Fehlt für dieses Spiel noch das Stück? Schnautz und Shithead sind immer da. */
export const gameMissing = (g: GameKind): boolean => hasLazyUI(g) && !UI[g];

type Lobby = typeof import('./render/lobby');
let LOBBY: Lobby | null = null;
/** Lobby samt Einstellungen (render/lobby.ts), ein Stück wie die Spiele. null, bis es da ist */
export const lobbyUI = (): Lobby | null => LOBBY;

const LOADERS: Record<UIKind | 'lobby', () => Promise<unknown>> = {
  lobby: () => import('./render/lobby').then((m) => (LOBBY = m)),
  pasch: () => import('./pasch/index'),
  schocken: () => import('./schocken/index'),
  romme: () => import('./romme/index'),
  maumau: () => import('./maumau/index'),
  gier: () => import('./gier/index'),
  glocke: () => import('./glocke/index'),
  raus: () => import('./raus/index'),
  bunt: () => import('./bunt/index'),
  cabo: () => import('./cabo/index'),
  durak: () => import('./durak/index'),
};

const waits: Partial<Record<UIKind | 'lobby', Promise<void>>> = {};
/** Was gerade lädt: true, wenn jemand darauf wartet, false beim stillen Vorladen */
const busy = new Map<UIKind | 'lobby', boolean>();

/** Läuft gerade nur stilles Vorladen eines Spiels? Dann lädt main.ts bei einem Ladefehler nicht neu. */
export const gameLoading = (): boolean => busy.size > 0 && ![...busy.values()].includes(true);

/** Lädt das Stück eines Spiels oder der Lobby (einmal). Schnautz und Shithead sind sofort fertig. */
export function loadGame(g: GameKind | 'lobby', silent = false): Promise<void> {
  const there = (): unknown => (g === 'lobby' ? LOBBY : !hasLazyUI(g) || UI[g]);
  if (there()) return Promise.resolve();
  const k = g as UIKind | 'lobby';
  // Die Lobby versucht es von selbst wieder und fragt dabei nach einer neuen Version (render/index.ts), nie blind neu laden
  busy.set(k, k !== 'lobby' && (!silent || !!busy.get(k)));
  waits[k] ??= LOADERS[k]()
    .then((m) => {
      // Hat main.ts den Ladefehler abgefangen, kommt statt des Stücks nichts an
      if (!m || !there()) throw new Error(`Stück für ${g} fehlt`);
    })
    .catch((e: unknown) => {
      delete waits[k];
      throw e;
    })
    .finally(() => {
      busy.delete(k);
    });
  return waits[k];
}
