/*
 * Nachgeladene Spiele (Plan Hub, Spiel-Vertrag): Spiele außerhalb der vier Kartenspiele liegen in eigenen Stücken und
 * tragen sich beim Laden hier ein (Oberfläche in src/ui/game-ui.ts, KI in src/bots/lazy.ts). Jede Weiche nach Spiel fragt
 * im Fall eines solchen Spiels dieses Verzeichnis. Ist das Stück noch nicht da, liefert sie einen neutralen Wert oder
 * lehnt mit `net.loading` ab, die Spiellogik selbst lädt nie etwas.
 */
import type {
  AbortSeat,
  ActResult,
  Action,
  Evening,
  GameKind,
  Momente,
  Player,
  Rng,
  State,
  Table,
  View,
} from './types';

/** Spiele, die nachladen */
export type LazyKind = Extract<
  GameKind,
  'pasch' | 'schocken' | 'romme' | 'maumau' | 'gier' | 'glocke' | 'raus' | 'bunt'
>;

export const isLazy = (g: GameKind): g is LazyKind =>
  g === 'pasch' ||
  g === 'schocken' ||
  g === 'romme' ||
  g === 'maumau' ||
  g === 'gier' ||
  g === 'glocke' ||
  g === 'raus' ||
  g === 'bunt';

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
  /** W37 Fall 12: Stand eines Platzes für die Abbruch-Wertung, mehr ist besser */
  pts(t: Table, id: string): number;
  /** Spiele mit verdeckten Karten: was Platz `pid` vom Stand sehen darf. `st` ist schon eine Kopie (viewFor) */
  view?(st: State, pid: string): Partial<Pick<View, 'ro' | 'mm' | 'bu'>>;
}

const LOGIC: Partial<Record<LazyKind, GameLogic>> = {};

export function registerLogic(g: LazyKind, m: GameLogic): void {
  LOGIC[g] = m;
}

/** Die Spiellogik, wenn ihr Stück schon geladen ist, sonst null */
export const logicOf = (g: LazyKind): GameLogic | null => LOGIC[g] ?? null;

/**
 * Party als Spielshow (src/game/show.ts), lädt nach wie ein Spiel. Der Einstieg kennt nur diese Haken. Der Gastgeber
 * hat das Stück, bevor eine Show beginnt oder weitergeht (src/net/show.ts, hostResume)
 */
export interface ShowLogic {
  /** show, showset, spin und finale */
  act(st: State, me: Player, a: Action, rng?: Rng): ActResult;
  /** „Spiel starten“ in der Lobby treibt die Show immer weiter, auch ohne Oberfläche für sie */
  start(st: State, rng?: Rng): ActResult;
  /** Partie zu Ende: Sterne zählen */
  count(st: State, rk: readonly AbortSeat[]): void;
  /** Zurück in die Lobby (toLobby), `st.phase` ist noch die alte */
  leave(st: State): void;
  /** Ein Mensch hat sich an diesen Platz gesetzt */
  join(st: State, p: Player): void;
  /** Der Gastgeber ist abgestürzt, `v` war die letzte Ansicht (lobbyFromView) */
  lost(st: State, v: View): void;
}

let show: ShowLogic | null = null;

export function registerShow(m: ShowLogic): void {
  show = m;
}

export const showLogic = (): ShowLogic | null => show;

/** Die Logik, wenn an diesem Tisch eine Show läuft */
export const showOf = (st: { evening?: Evening }): ShowLogic | null => (st.evening?.show ? show : null);

/**
 * W123: Das Zählwerk der Momente (src/game/momente.ts) lädt mit PeerJS (src/net/peerlib.ts), also vor jedem Tisch.
 * Später ginge nicht: Wer einen Zug selbst getan hat, weiß nur der Moment des Zugs.
 */
type Zaehlen = (st: State, actor: string | null, vor?: number) => void;
let momente: Zaehlen | null = null;

export function registerMomente(f: Zaehlen): void {
  momente = f;
}

export const countMomente: Zaehlen = (st, actor, vor) => momente?.(st, actor, vor);

/** Eine Partie beginnt (beginGame), `at` ist der Stand des Verlaufs davor */
export const newMomente = (at: number): Momente => ({ at, n: {}, ki: [], m: {} });
