/*
 * Vorspulen: Spielen nur noch KIs, drückt der Gastgeber „⏩ Vorspulen“ und die KIs spielen die Partie zügig aus.
 * Hier stehen die Takte als reine Funktionen ohne DOM, `src/net/bots.ts` setzt sie ein. Die Abläufe am Tisch
 * dürfen nicht abreißen, deshalb wartet jeder Zug mindestens, bis der letzte zu sehen war (Animationsboden).
 * Dazu der Wächter, damit so eine Partie auch endet (`isLoop`).
 */
import { giShowMs } from '../game/clock';
import { SC_SHOW } from '../game/constants';
import { livePlayers, onlyBotsPlaying, unreachable } from '../game/games';
import type { GameKind, LogEntry, State } from '../game/types';
import { ffwdAt } from '../game/view';
import type { Timer } from '../ui/dom';

/** Takte beim Vorspulen in Millisekunden */
export const FAST = {
  /** Pause vor jedem regulären Zug, dazu kommt der Animationsboden */
  turn: 300,
  /** Schnautz: Das Rundenergebnis steht mindestens so lange, und so lange nach den Meldungen */
  readyMin: 800,
  readyAfterHold: 500,
  /** 4er reinwerfen und Bombe: so schnell bemerkt es die KI, plus Animationsboden */
  reactMin: 100,
  reactSpan: 200,
  /** Tauschrunde und Ansehen bei Cabo: Streuung über den kurzen Takt */
  swapSpan: 300,
  /** Tipps fertiger KIs */
  betMin: 300,
  betSpan: 600,
  /** 4er-Sperre bei einem neuen Stapel statt SH_WIN_MS */
  win: 500,
  /** Durak: ein Zug fliegt so lange, nach Bito oder Aufnehmen fliegt das Nachziehen erst verzögert */
  dkMove: 450,
  dkClear: 1200,
  /** Schnautz: Tausch und Klopfen */
  szMove: 600,
  /** Cabo: Ziehen, Tauschen, Ablegen */
  cbMove: 700,
  /** Pasch: Die Würfel rollen so lange, Eintragen geht schneller */
  paRoll: 900,
  paMove: 500,
  /** Rommé: Ziehen, Legen und Ablegen, je Schritt */
  roMove: 500,
  /** Mau-Mau und Bunt: Legen und Ziehen */
  mmMove: 450,
  /** Gier: eine Karte */
  giMove: 450,
  /** Klingelstreich: eine Karte umdrehen */
  glMove: 600,
  /** Rausschmiss: ein Wurf oder ein Zug, Figuren hüpfen hier nicht Feld für Feld */
  raMove: 450,
} as const;

/** Nur Chat, Reaktionen, Würfe, Klänge und Einträge drumherum: daran läuft keine Spielanimation. */
const QUIET: ReadonlySet<string> = new Set(['chat', 'emote', 'toss', 'sound', 'dev', 'ffwd', 'shbet']);

/**
 * Wie lange die Seiten noch an den neuen Einträgen zeigen. Bei Shithead die Länge der Abläufe (`seqNew` aus
 * `seqMsOf`, nicht `seqLeft`, das ist bei verdecktem Tab des Gastgebers null), sonst feste Böden je Spiel.
 */
export function animFloor(game: GameKind, fresh: readonly LogEntry[], seqNew: number): number {
  const moved = fresh.some((e) => !QUIET.has(e.k));
  switch (game) {
    case 'shithead':
      return Math.max(0, seqNew);
    case 'durak':
      if (fresh.some((e) => e.k === 'dkbito' || e.k === 'dkpickup')) return FAST.dkClear;
      return moved ? FAST.dkMove : 0;
    case 'schnautz':
      return moved ? FAST.szMove : 0;
    case 'cabo':
      return moved ? FAST.cbMove : 0;
    case 'pasch':
      if (fresh.some((e) => e.k === 'paroll')) return FAST.paRoll;
      return moved ? FAST.paMove : 0;
    case 'schocken':
      if (fresh.some((e) => e.k === 'sclift')) return SC_SHOW.fast;
      if (fresh.some((e) => e.k === 'scthrow')) return FAST.paRoll;
      return moved ? FAST.paMove : 0;
    case 'romme':
      return moved ? FAST.roMove : 0;
    case 'maumau':
    case 'bunt':
      return moved ? FAST.mmMove : 0;
    case 'gier':
      return moved ? FAST.giMove + giShowMs(fresh) : 0;
    case 'glocke':
      return moved ? FAST.glMove : 0;
    case 'raus':
      return moved ? FAST.raMove : 0;
    default:
      return unreachable(game);
  }
}

export type PaceKind = 'turn' | 'ready' | 'react' | 'swap' | 'bet';

export interface PaceIn {
  kind: PaceKind;
  /** Zufall zwischen 0 und 1 */
  r: number;
  /** So lange läuft der Animationsboden noch (ab jetzt) */
  floor: number;
  /** So lange laufen beim Gastgeber noch Meldungen (`App.holdUntil` minus jetzt) */
  hold?: number;
}

/** Pause vor dem nächsten KI-Schritt beim Vorspulen. */
export function fastDelay({ kind, r, floor, hold = 0 }: PaceIn): number {
  const f = Math.max(0, floor);
  switch (kind) {
    case 'turn':
      return FAST.turn + f;
    case 'ready':
      return Math.max(FAST.readyMin, hold + FAST.readyAfterHold, f);
    case 'react':
      return FAST.reactMin + r * FAST.reactSpan + f;
    case 'swap':
      return FAST.turn + r * FAST.swapSpan;
    case 'bet':
      return FAST.betMin + r * FAST.betSpan;
  }
}

/**
 * Steht im Verlauf, dass der Gastgeber diese Partie vorspult? Der jüngste `ffwd` zählt, solange danach keine neue
 * Partie, keine Lobby und keine Übernahme durch einen Menschen kam (`ffwdAt`). So lesen es Gäste, und der Gastgeber
 * nach dem Neuladen, denn `BOTS.fast` lebt nur im Speicher.
 */
export const ffwdInLog = (log: readonly LogEntry[]): boolean => ffwdAt(log) >= 0;

/**
 * Darf das Vorspulen für diese Partie weiterlaufen? Dieselbe Partie, sie läuft noch (bei Schnautz auch zwischen
 * zwei Runden) und es spielen nur KIs. Übernimmt ein Mensch einen Platz, ist es vorbei.
 */
export function fastOk(st: State, fast: number | null): boolean {
  if (fast === null || fast !== st.games) return false;
  if (onlyBotsPlaying(st)) return true;
  if (st.phase !== 'end') return false;
  const live = livePlayers(st);
  return live.length > 0 && live.every((p) => p.bot);
}

/** Je Partie: wie oft die KIs in jeder Lage schon am Zug waren */
const seen = new WeakMap<State, { games: number; laps: Map<string, number> }>();

/**
 * Vor jedem Zug einer KI einmal fragen. Bei leerem Stapel ziehen Durak- und Shithead-KIs fast ohne Zufall, ganz selten
 * drehte sich ihr Endspiel deshalb ohne Ende im Kreis. Ab dem dritten Mal derselben Lage fällt die Karte per Los.
 * Gezählt wird nur, solange kein Mensch mehr mitspielt.
 */
export function isLoop(st: State): boolean {
  const { sh, dk } = st;
  const S = st.game === 'shithead' ? sh : st.game === 'durak' ? dk : null;
  if (!S || S.deck.length || !onlyBotsPlaying(st)) return false;
  let s = seen.get(st);
  if (s?.games !== st.games) seen.set(st, (s = { games: st.games, laps: new Map() }));
  const lap = JSON.stringify(
    st.game === 'shithead'
      ? [st.turn, sh?.P, sh?.pile, sh?.rev]
      : [dk?.P, dk?.table, dk?.att, dk?.def, dk?.take, dk?.done],
  );
  const n = (s.laps.get(lap) ?? 0) + 1;
  s.laps.set(lap, n);
  return n > 2;
}

/** Was der Einstieg von ./bots.ts ruft. Leer, bis das Stück mit PeerJS da ist, vorher ist kein Tisch offen */
export const botNet: {
  on?: {
    awayMs(st: State, id: string): number;
    botChatter(): void;
    botTick(): void;
    fastForward(): void;
    resetBots(): void;
  };
} = {};

export interface Reaction {
  key: string;
  t: Timer | null;
}

export const BOTS = {
  timer: null as Timer | null,
  key: null as string | null,
  chatAt: 0,
  scanN: -1,
  recent: [] as string[],
  react: {} as Record<string, Reaction>,
  /** Tauschrunde: eine Denkpause pro KI, alle tauschen gleichzeitig */
  swap: {} as Record<string, Timer>,
  tossAt: {} as Record<string, number>,
  tossAll: 0,
  sndAt: 0,
  /** Geplante Tipps fertiger KIs */
  bet: {} as Record<string, Timer>,
  /** Geplante Revanche-Forderung einer KI */
  rematch: null as Timer | null,
  rematchKey: '',
  /** Dev-Menü: Bis der gemerkte letzte Zug gespielt ist, planen die KIs nichts */
  hold: false,
  /** Vorspulen: Partienummer (`st.games`), für die die KIs zügig ausspielen. Bleibt beim Host, reist nicht in der View */
  fast: null as number | null,
  /** Vorspulen: bis hierhin gelesene Einträge und bis wann der letzte Zug noch zu sehen ist */
  paceN: -1,
  floorAt: 0,
  /**
   * Nur für Tests (über window.__schnautz): Die KIs ziehen in der Vorspul-Taktung, auch wenn Menschen mitspielen.
   * Lange E2E-Partien laufen so in einem Bruchteil der Zeit. Die 4er-Sperre bleibt normal (hostWin fragt fastOn).
   */
  quick: false,
};

/** Spulen die KIs gerade vor? Dieselbe Prüfung wie in botTick, nicht das rohe Feld (siehe hostWin). */
export const fastOn = (st: State): boolean => fastOk(st, BOTS.fast);
