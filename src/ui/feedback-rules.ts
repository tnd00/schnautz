/*
 * Entscheidungen der Rückmeldungen ohne DOM, damit Vitest sie prüfen kann. `src/ui/feedback.ts` misst den
 * Bildschirm und setzt sie um: welche Stufe im Schub bleibt, welcher Ton spielt, wo eine Meldung steht und
 * ob sich das Verschieben nach dem Zeichnen lohnt.
 */
import type { GameKind, LogEntry } from '../game/types';
import { SEAT } from '../content/texts/seat';
import type { Cue, Level } from './levels';

/**
 * Schübe mit diesen Arten bleiben ungekürzt: Zeremonie, Rundenende, Partiesieg und Revanche-Ergebnis rechnen mit
 * der Länge aller Ansagen (annLeft, revealDelayOf), sonst fällt KI-Spott in die Enthüllung.
 */
const HOLD_KINDS: ReadonlySet<string> = new Set([
  'shend',
  'dkend',
  'cbend',
  'paend',
  'schalf',
  'scend',
  'roscore',
  'roend',
  'mmscore',
  'mmend',
  'giscore',
  'giend',
  'glend',
  'raend',
  'buscore',
  'buend',
  'result',
  'szend',
  'cbround',
  'rematchend',
]);

export const holdsBatch = (fresh: readonly Pick<LogEntry, 'k'>[]): boolean => fresh.some((e) => HOLD_KINDS.has(e.k));

/** Stand eines Schubs: lief schon ein großer Moment, und darf überhaupt gekürzt werden? */
export interface BatchState {
  big: boolean;
  hold: boolean;
}

export const newBatch = (fresh: readonly Pick<LogEntry, 'k'>[] = []): BatchState => ({
  big: false,
  hold: holdsBatch(fresh),
});

/**
 * Pro Zug höchstens ein Großes. Takte (Rundenstart, Rundenende, Revanche, eigene Zeit um) zählen nicht mit,
 * ein zweites Großes wird mittel. Steht ein Ende im Schub, bleibt alles, wie es ist.
 */
export function levelInBatch(cue: Cue, b: BatchState): Level {
  if (cue.level !== 'big' || cue.beat) return cue.level;
  if (b.big && !b.hold) return 'mid';
  b.big = true;
  return 'big';
}

/** Was klingt: der Klang des Ereignisses, sonst der leise Meldeton oder nichts. */
export interface Tone<S extends string = string> {
  sfx?: S;
  calm: boolean;
}

/**
 * Der Klang des Ereignisses (Karte, Tipp, Schnappen, Blindtausch) gehört zum Ereignis, nicht zur Meldung. Er
 * spielt auf jeder Stufe, auch bei klein, und ersetzt dann den leisen Meldeton. Ohne eigenen Klang entscheidet
 * die Stufe: Klein hat keinen Meldeton, außer es geschah automatisch (`cue.sound`). Mittel spielt den leisen
 * Meldeton. Groß spielt den Meldeton in `announce` selbst.
 */
export function toneOf<S extends string>(cue: Cue, level: Level, sfx?: S): Tone<S> {
  switch (level) {
    case 'small':
      return sfx ? { sfx, calm: false } : { calm: !!cue.sound };
    case 'mid':
      return sfx ? { sfx, calm: false } : { calm: true };
    case 'big':
      return sfx ? { sfx, calm: false } : { calm: false };
  }
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** So hoch muss der Platz neben Grund und Automatischem mindestens sein, damit die große Meldung dorthin ausweicht */
export const AROUND_MIN = 60;

/**
 * Grund und Automatisches liegen in der Spielfläche über der großen Meldung, sie weicht ihnen aus wie im Band: Die
 * große bekommt den größeren Teil der Spielfläche `f` über oder unter den kleinen (`spans`, senkrecht). Ist der zu
 * klein, bleibt die ganze Spielfläche.
 */
export function fieldAround(f: Box, spans: readonly { top: number; bottom: number }[], min = AROUND_MIN): Box {
  const bottom = f.top + f.height;
  const cut = spans.filter((s) => s.bottom > f.top && s.top < bottom);
  if (!cut.length) return f;
  const hi = Math.min(...cut.map((s) => s.top)) - 4;
  const lo = Math.max(...cut.map((s) => s.bottom)) + 4;
  const [top, end] = hi - f.top >= bottom - lo ? [f.top, hi] : [lo, bottom];
  return end - top >= min ? { ...f, top, height: end - top } : f;
}

/** Nach dem Zeichnen nur verschieben, wenn sich die Lage um mehr als ein paar Pixel ändert (kein Flackern). */
export const MOVE_TOL = 4;
export const movedEnough = (a: Partial<Box>, b: Partial<Box>, tol = MOVE_TOL): boolean =>
  (['left', 'top', 'width', 'height'] as const).some((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > tol);

type SeatEntry = Extract<LogEntry, { k: 'takeover' | 'back' | 'tobot' }>;
const isSeat = (e: LogEntry): e is SeatEntry => e.k === 'takeover' || e.k === 'back' || e.k === 'tobot';

/**
 * So viele Einträge dürfen nach dem eigenen Sitz-Eintrag stehen, damit er noch als frisch gilt. Der Gastgeber
 * schickt die erste Ansicht gleich nach der Übernahme, dazwischen liegen höchstens ein paar Einträge.
 */
export const SEAT_FRESH = 6;

/**
 * Neuer Anfang (Partie, Runde, Lobby, Abbruch), wie ihn src/game loggt. Was davor geschah, gehört zu einer
 * früheren Partie oder zur Lobby: Eine Übernahme in der Lobby kam ohne Karten und heißt am Tisch nie „samt Karten“.
 */
const RESTART: ReadonlySet<string> = new Set(['game', 'lobby', 'abort', 'round', 'shdeal', 'dkdeal', 'cbdeal']);

/** Was auch die KI am Platz tut, ohne zu spielen */
const IDLE: ReadonlySet<string> = new Set([
  ...['chat', 'emote', 'toss', 'sound', 'tobot', 'back', 'here', 'join', 'leave', 'host', 'takeover', 'rematch'],
]);

/**
 * Hat die KI für mich gespielt, während ich weg war? `saw` ist die letzte Lognummer, die dieses Gerät gesehen hat, -1
 * unbekannt. Eine abgelaufene Uhr sagt es selbst, sonst zählen Züge an meinem Platz zwischen Gehen und Rückkehr.
 */
export function playedFor(log: readonly LogEntry[], me: string, saw: number): number {
  const mine = log.filter((e) => e.p === me);
  const back = mine.filter((e) => e.k === 'back').at(-1)?.n ?? 0;
  const gone = Math.max(saw, mine.filter((e) => e.k === 'tobot' && e.n < back).at(-1)?.n ?? -1);
  if (gone < 0) return 0;
  const out = mine.filter((e) => e.n > gone && (e.k === 'timeout' || e.k === 'away' || (e.n < back && !IDLE.has(e.k))));
  return out.at(-1)?.n ?? 0;
}

/**
 * Eigene Übernahme oder Rückkehr nach der ersten Ansicht (dort laufen keine Effekte). Zählt nur der letzte
 * Sitz-Eintrag für mich und nur, solange er frisch ist: höchstens `SEAT_FRESH` Einträge danach und kein neuer
 * Anfang dazwischen. Sonst käme die Meldung in einem neuen Tab oder Browser noch einmal, solange der alte Eintrag
 * im Verlauf der Ansicht steht. `seen` ist die gemerkte Lognummer aus sessionStorage, damit Neuladen nichts
 * wiederholt. `saw` wie in playedFor: Damit meldet sich auch, wer nur kurz ohne Netz war und den Platz behielt.
 */
export function ownSeatNote(
  log: readonly LogEntry[],
  me: string,
  seen: number,
  game: GameKind = 'schnautz',
  saw = -1,
): { n: number; text: string } | null {
  let last: SeatEntry | null = null;
  for (const e of log) if (isSeat(e) && e.p === me && (!last || e.n > last.n)) last = e;
  const played = playedFor(log, me, saw);
  if (saw >= 0 && played > Math.max(saw, seen) && !(last?.k === 'takeover' && last.n > saw))
    return { n: Math.max(played, last?.n ?? 0), text: SEAT.backPlayed };
  if (!last || last.n === seen) return null;
  const at = last.n;
  const after = log.filter((e) => e.n > at);
  if (after.length > SEAT_FRESH || after.some((e) => RESTART.has(e.k))) return null;
  if (last.k === 'takeover') return { n: last.n, text: SEAT.takeoverSelf(last.from, game) };
  if (last.k === 'back') return { n: last.n, text: played ? SEAT.backPlayed : SEAT.backSelf };
  return null;
}
