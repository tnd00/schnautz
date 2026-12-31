/*
 * Drehbuch der Zeremonie am Partieende, ohne DOM, damit Node-Tests und die KI beim Host es nutzen können.
 * Bei Shithead fliegt die letzte Karte in Zeitlupe, bei Durak die Karten des letzten Angriffs, danach steht kurz die
 * Fertig-Meldung, dann kommt die Enthüllung. Bei Cabo kommt erst die Zählshow, dann zählen die Gesamtstände hoch
 * (Anlauf), dann fällt die Krone. Bei Schnautz (2.11) kommt erst das Aufdecken der letzten Runde, dann versinkt,
 * wer zuletzt unterging, dann wird der Sieger gekrönt. Aussehen, Klang und Sprüche je Spiel stehen in `planOf`, die
 * Wartezeit der KI in `revealDelayOf`.
 */
import { cbShowMs } from '../game/cabo-show';
import { giShowMs, raShowMs, scShowMs } from '../game/clock';
import { SZ_SHOW, szShowMs } from '../game/schnautz-show';
import { LOSER_NAME, unreachable } from '../game/games';
import { ZER_UI } from '../content/texts/ui-core';
import type { Card, GameKind, LogEntry, Result, View } from '../game/types';
import type { PaletteName } from './look';
import { needUI } from './game-ui';
import type { SoundName } from './sound';

/** Zusätzliche Flugzeit der entscheidenden Karte in Zeitlupe */
export const ZER_SLOW_FLIGHT_MS = 1500;
/** Abstand zwischen mehreren Karten eines Zugs */
export const SEQ_CARD_GAP_MS = 110;
/** So kurz steht die Fertig-Meldung direkt vor der Enthüllung */
export const ZER_SHDONE_MS = 1100;
/** So lange läuft die Enthüllung */
export const ZER_REVEAL_MS = 3800;
/** Cabo: Anlauf vor der Krönung, die Gesamtstände zählen so lange hoch und stehen dann kurz */
export const CB_CLIMB_MS = 900;
export const CB_RUN_MS = CB_CLIMB_MS + 500;
/** Vom Ende einer Wartezeit bis die Meldung der Enthüllung steht (annClose, 240 ms, plus Einblenden) */
const ANN_IN_MS = 300;
/** Schnautz: So lange versinkt, wer zuletzt unterging, mit 🫧 und „Blub“, bevor die Krone fällt */
export const SZ_SINK_MS = 1400;
/** Durak: So fliegen die Karten am Ende eines Angriffs (src/ui/durak/flights.ts, dort dieselben Zahlen) */
export const DK_FLY = { lead: 80, dur: 520, gap: 40, pack: 6 } as const;

/** Pasch: So lange steht je Runde Stechen (`pastich`) vor der Krönung, die Würfel rollen und die Summen stehen kurz */
export const PA_STICH_MS = 1800;

/** Logart, mit der eine Partie samt Zeremonie endet */
export type EndKind =
  'shend' | 'dkend' | 'cbend' | 'szend' | 'paend' | 'scend' | 'roend' | 'mmend' | 'giend' | 'glend' | 'raend' | 'buend';

/**
 * Wen die Zeremonie zeigt. Bei Rommé, Mau-Mau, Gier, Klingelstreich und Bunt geht es ums Gewinnen (User, 28.12.2026): `w` hat
 * gewonnen, `p` ist der Letzte und steht nur im Blatt. Überall sonst steht die Hauptperson in `p`
 */
export const heroOf = (e: LogEntry): string | undefined =>
  e.k === 'roend' || e.k === 'mmend' || e.k === 'giend' || e.k === 'glend' || e.k === 'buend' ? e.w : e.p;

type PlayEntry = Extract<LogEntry, { k: 'shplay' | 'shthrow' | 'shbomb' }>;

/** Eine Zeremonie: Schande für den Verlierer oder Krönung für den Sieger. */
export interface Stage {
  kind: 'shame' | 'crown';
  endKind: EndKind;
  /** Kurze Fertig-Meldung direkt davor, sie steht dann ZER_SHDONE_MS. Bei Rommé, Mau-Mau und Gier die Punkte der Runde, die verrieten es */
  doneKind: 'shdone' | 'dkout' | 'roscore' | 'mmscore' | 'giscore' | 'buscore' | null;
  /** Was auf den Platz fällt */
  mark: string;
  /** Titel in der Meldung */
  what: string;
  tone: 'brown' | 'red' | 'gold';
  /** Farben des Konfettis, je Look aus paletteOf (src/ui/look.ts) */
  palette: PaletteName;
  /** Jingle der Zeremonie je Spiel: Band mit Posaune beim Verlierer, Krönung beim Sieger (klingt ins Blatt aus) */
  sfx:
    | 'jlose_sh'
    | 'jlose_dk'
    | 'jwin_cb'
    | 'jwin_sz'
    | 'jwin_pa'
    | 'jwin_sc'
    | 'jwin_rm'
    | 'jwin_gi'
    | 'jwin_mm'
    | 'jwin_ra';
  /** So viele ms klingt noch, was davor kam. Der Jingle wartet so lange, die Enthüllung selbst nicht (Gier, Rausschmiss) */
  rest?: () => number;
  /** Folgt `ms` nach dem Beginn des Jingles, nur wo `wer` stimmt und noch dieselbe Partie zu sehen ist (Rausschmiss) */
  nach?: { sfx: SoundName; ms: number; wer: (v: View) => boolean };
  /**
   * Spruchtöpfe, `stays` wenn der Cabo-König die Krone verteidigt, `again` ab dem zweiten Titel an diesem Tisch (mit
   * {name} und {n}, ersetzt dann die Zählerzeile)
   */
  taunts: { self: string; other: string; stays?: string; again?: string };
  /** Wie oft diese Person den Titel schon hat */
  count: (v: View, pid: string) => number;
  /** So lange nach dem Ablauf (und einer Zeitlupe) beginnt ungefähr die Enthüllung */
  leadMs: number;
}

/** So lange steht „Schluss, jetzt wird gezählt!“ nach der Notbremse von Klingelstreich und Rausschmiss */
export const STOP_MS = 2000;
export const stopped = (entries: readonly LogEntry[]): boolean =>
  entries.some((e) => e.k === 'glstop' || e.k === 'rastop');

export type CeremonyPlan = { kind: 'none' } | Stage;

/** Zahl aus unsicherer Quelle, sonst 0 (wie `num` in src/ui/dom.ts) */
const num = (x: unknown): number => {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
};

const seat = (v: View, id: string) => v.players.find((p) => p.id === id);

/** Der Zug, mit dem die vorletzte Person fertig wurde und damit den Shithead festgelegt hat. */
export function decisivePlay(fresh: readonly LogEntry[]): PlayEntry | null {
  let end = -1;
  for (let i = fresh.length - 1; i >= 0; i--)
    if (fresh[i].k === 'shend' && fresh[i].p) {
      end = i;
      break;
    }
  if (end < 1) return null;
  const done = fresh[end - 1];
  if (done.k !== 'shdone') return null;
  for (let i = end - 2; i >= 0; i--) {
    const e = fresh[i];
    if ((e.k === 'shplay' || e.k === 'shthrow' || e.k === 'shbomb') && e.p === done.p) return e;
  }
  return null;
}

export const slowExtraMs = (e: { cards?: Card[] }): number =>
  ZER_SLOW_FLIGHT_MS + Math.max(0, (e.cards?.length ?? 1) - 1) * SEQ_CARD_GAP_MS;

/**
 * Durak (Punkt 13): Endet die Partie mit einem Durak, fliegen die Karten des letzten Angriffs in Zeitlupe zum
 * Bito-Stapel oder zu dem, der aufnimmt. So lange dauert es, bis die letzte gelandet ist. 0 beim Vorspulen.
 */
export function dkSlowMs(fresh: readonly LogEntry[], ffwd: boolean): number {
  if (ffwd || !fresh.some((e) => e.k === 'dkend' && e.p)) return 0;
  const end = fresh.find((e) => e.k === 'dkbito' || e.k === 'dkpickup');
  if (!end) return 0;
  const n = Math.max(1, num(end.cnt));
  const gap = end.k === 'dkpickup' && n >= 6 ? DK_FLY.pack : DK_FLY.gap;
  return DK_FLY.lead + (n - 1) * gap + DK_FLY.dur + ZER_SLOW_FLIGHT_MS;
}

/** Fertig-Meldung, kurze Pause und Anlauf der Bühne bis zur Enthüllung */
const DONE_LEAD_MS = ZER_SHDONE_MS + 240 + 600;
/** Lief im letzten Zug die Uhr ab, steht vorher noch „Zeit um!“ da (src/ui/effects.ts, 2000 ms plus Pause) */
const TIMEOUT_LEAD_MS = 2240;

/** Wie die Zeremonie in diesem Spiel aussieht und klingt. */
export function planOf(game: GameKind): CeremonyPlan {
  switch (game) {
    case 'shithead':
      return {
        kind: 'shame',
        endKind: 'shend',
        doneKind: 'shdone',
        mark: '💩',
        what: LOSER_NAME.shithead,
        tone: 'brown',
        palette: 'brown',
        sfx: 'jlose_sh',
        taunts: { self: 'shLoserSelf', other: 'shLoserOther', again: 'shAgain' },
        count: (v, id) => num(seat(v, id)?.shc),
        leadMs: DONE_LEAD_MS,
      };
    case 'durak':
      return {
        kind: 'shame',
        endKind: 'dkend',
        doneKind: 'dkout',
        mark: '🤡',
        what: LOSER_NAME.durak,
        tone: 'red',
        palette: 'jester',
        sfx: 'jlose_dk',
        taunts: { self: 'dkLoserSelf', other: 'dkLoserOther', again: 'dkDurakAgain' },
        count: (v, id) => num(seat(v, id)?.dkc),
        // Wer zuletzt rausgeht, steht wie bei Shithead kurz als Fertig-Meldung da
        leadMs: DONE_LEAD_MS,
      };
    case 'cabo':
      return {
        kind: 'crown',
        endKind: 'cbend',
        doneKind: null,
        mark: '👑',
        what: ZER_UI.what.cabo,
        tone: 'gold',
        palette: 'gold',
        sfx: 'jwin_cb',
        taunts: { self: 'cbKingSelf', other: 'cbKingOther', stays: 'cbKingStays', again: 'cbKingAgain' },
        count: (v, id) => num(seat(v, id)?.stats?.cabo?.wins),
        // Ohne Zählshow (Vorspulen) steht vor der Krönung die Rundenmeldung (1600 ms plus Pause)
        leadMs: DONE_LEAD_MS,
      };
    case 'schnautz':
      return {
        kind: 'crown',
        endKind: 'szend',
        doneKind: null,
        mark: '👑',
        what: ZER_UI.what.schnautz,
        tone: 'gold',
        // Die goldene Palette ist unter Sticker Limette, und die gehört Cabo
        palette: 'party',
        sfx: 'jwin_sz',
        taunts: { self: 'gameWinSelf', other: 'gameLoseSelf' },
        count: (v, id) => num(seat(v, id)?.stats?.schnautz?.wins),
        // Ohne Aufdecken (Vorspulen) steht vor der Krönung das Banner der letzten Runde
        leadMs: SZ_SHOW.banner + 240 + ANN_IN_MS,
      };
    case 'pasch':
    case 'schocken':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return needUI(game).plan;
    default:
      return unreachable(game);
  }
}

/** Was der Gastgeber zusätzlich weiß: Vorspulen (`ffwdInLog`) und das Ergebnis für die Cabo-Zählshow */
export interface RevealCtx {
  ffwd?: boolean;
  /** Der Ablauf des Spiels (GameUI.show, Lüften und Zwischenbilder) lief an diesem Gerät schon, er zählt nicht noch einmal */
  shown?: boolean;
  result?: Result | null;
}

/**
 * Ab wann ungefähr die Enthüllung läuft, 0 ohne Partieende dieses Spiels im Schub. Ohne View, weil der Gastgeber
 * mit State rechnet. Die KI wartet so lange mit Sprüchen, Würfen und Klängen, der Countdown zur nächsten Runde
 * ebenso. `seqMs` ist die Dauer des Shithead-Ablauf. Shithead hat darin seine Zeitlupe, Durak die Zeitlupe des
 * letzten Angriffs (läuft neben „Zeit um!“), Cabo die Zählshow samt Anlauf, Schnautz das Aufdecken der letzten
 * Runde (src/game/schnautz-show.ts) samt Versinken. Am Rundenende (`end`) ist sie 0, die Show zählt nie doppelt.
 */
export function revealDelayOf(game: GameKind, entries: readonly LogEntry[], seqMs: number, o: RevealCtx = {}): number {
  const plan = planOf(game);
  if (plan.kind === 'none' || !entries.some((e) => e.k === plan.endKind)) return 0;
  const late = entries.some((e) => e.k === 'timeout') ? TIMEOUT_LEAD_MS : 0;
  const ffwd = !!o.ffwd;
  switch (plan.endKind) {
    case 'shend': {
      const d = seqMs > 0 ? decisivePlay(entries) : null;
      return seqMs + (d ? slowExtraMs(d) : 0) + late + plan.leadMs;
    }
    case 'dkend':
      return seqMs + Math.max(late, dkSlowMs(entries, ffwd)) + plan.leadMs;
    case 'cbend': {
      const show = cbShowMs(entries, o.result, ffwd);
      if (!show) return seqMs + late + plan.leadMs;
      return seqMs + Math.max(late, show) + CB_RUN_MS + ANN_IN_MS;
    }
    case 'szend': {
      const show = szShowMs(entries, o.result, ffwd);
      if (!show) return seqMs + late + plan.leadMs;
      return seqMs + Math.max(late, show) + szSinkMs(entries) + ANN_IN_MS;
    }
    case 'scend':
      return seqMs + late + (o.shown ? 0 : scShowMs(entries, ffwd)) + plan.leadMs;
    case 'roend':
    case 'mmend':
    case 'buend':
      return seqMs + late + plan.leadMs;
    case 'glend':
      return seqMs + late + (stopped(entries) ? STOP_MS + ANN_IN_MS : plan.leadMs);
    case 'raend': {
      // Nach der Notbremse läuft erst die letzte Figur, dann steht der Grund da
      const show = ffwd ? 0 : raShowMs(entries);
      return seqMs + late + (stopped(entries) ? show + STOP_MS + ANN_IN_MS : Math.max(plan.leadMs, show + ANN_IN_MS));
    }
    case 'giend':
      return seqMs + late + (o.shown ? 0 : giShowMs(entries)) + plan.leadMs;
    case 'paend':
      // Das Stechen bei Gleichstand vorn läuft vor der Krönung, beim Vorspulen nicht
      return seqMs + late + (ffwd ? 0 : paStichMs(entries)) + plan.leadMs;
    default:
      return unreachable(plan.endKind);
  }
}

/** Pasch: Dauer des Stechens vor der Krönung, 0 ohne Gleichstand vorn */
export const paStichMs = (entries: readonly LogEntry[]): number =>
  entries.filter((e) => e.k === 'pastich').length * PA_STICH_MS;

/** Schnautz: Dauer des Versinkens vor der Krönung, 0 wenn in der letzten Runde niemand unterging */
export const szSinkMs = (entries: readonly LogEntry[]): number => {
  const e = entries.find((x) => x.k === 'szend');
  return e?.k === 'szend' && e.p && Array.isArray(e.down) && e.down.length ? SZ_SINK_MS : 0;
};
