/*
 * Gier: Zwischenbilder für den Tisch, ohne DOM. Der Kern macht eine doppelte Zahl und ihre Folge in einem Schritt. Am
 * Tisch soll die Karte aber erst neben ihrem Zwilling liegen, bevor jemand futsch ist, das Schwein geht oder die Runde
 * endet. Dafür spielt `giFrames` den Verlauf vom alten Stand aus nach.
 *
 * Alle drei Ausgänge halten gleich lange, sonst verriete die Pause das Ergebnis. Gehen Karten weg und kommen im selben
 * Schub neue, liegt ein Bild dazwischen: Die App paart Karten über ihr Bild, eine flöge sonst von Reihe zu Reihe.
 */
import { giHeld, giOf, giSeen } from './gier';
import type { GiLog, GiSeat, GiState } from './gier-typen';
import type { LogEntry, Table } from './types';

/** Die entscheidende Karte liegt da, noch ohne Folge */
export const GI_HOLD_MS = 1100;
/** Karten sind weg, neue noch nicht da */
export const GI_GONE_MS = 450;
/** Eine Sonderkarte, die niemand verteilen muss, liegt kurz offen in der Mitte */
export const GI_CARD_MS = 800;
/** Wer mehr verpasst hat, sieht gleich den neuen Stand */
const FRAMES_MAX = 6;

export interface GiFrame {
  gi: GiState;
  ms: number;
}

const isGi = (e: LogEntry): boolean => String(e.k).startsWith('gi');
const giLog = (fresh: readonly LogEntry[]): GiLog[] => fresh.filter(isGi) as unknown as GiLog[];
const copy = (S: GiState): GiState => ({
  ...S,
  P: Object.fromEntries(Object.entries(S.P).map(([id, P]) => [id, { ...P, c: [...P.c] }])),
  sum: { ...S.sum },
  used: [...S.used],
  todo: S.todo.map((d) => (d.k === 'take' ? { ...d, held: [...d.held] } : d)),
});

/** Was der nächste Eintrag nach einer Karte daraus macht */
const turns = (e: GiLog | undefined): boolean => e?.k === 'gibust' || e?.k === 'gisave' || e?.k === 'giall';

/** Die Karte `c` liegt bei `P`, noch ohne Folge. Eine doppelte steht in `bad`, gezählt wird sie nicht */
function lay(P: GiSeat, c: string, double: boolean): void {
  if (double) P.bad = c;
  else P.c.push(c);
}

/** Eine der Pflichtkarten ist genommen, `c` wartet, wenn es eine Sonderkarte ist. Danach wie im Kern: verteilen */
function took(S: GiState, p: string, c: string): void {
  const d = S.todo[0];
  if (d?.k !== 'take' || d.p !== p) return;
  d.left--;
  if (/^[hd]/.test(c)) d.held.push(c);
  if (d.left < 1) S.todo.splice(0, 1, ...d.held.map((x) => ({ k: 'give' as const, p, c: x })));
}

/** Die Karte liegt offen in der Mitte, zu wählen gibt es nichts. Sie wartet damit nicht mehr (GZ5) */
function flash(S: GiState, c: string, see: (ms: number) => void): void {
  S.todo = S.todo.filter((d) => d.k !== 'give' || d.c !== c);
  S.ask = { c, to: [] };
  see(GI_CARD_MS);
  delete S.ask;
}

/** Spielt die Einträge auf `S` nach und meldet jedes Zwischenbild. Nur was vor jemandem liegt, der Rest bleibt alt */
function replay(S: GiState, all: readonly GiLog[], see: (ms: number) => void): void {
  // Wer einmal aus dem Stapel ist, kommt erst mit dem Mischen zurück, sonst spränge die Zahl am Stapel hoch
  const open = [...S.todo.flatMap(giHeld), ...(S.ask ? [S.ask.c] : [])];
  S.used.push(...giSeen(S));
  delete S.ask;
  all.forEach((e, i) => {
    const P = 'p' in e && e.p ? S.P[e.p] : undefined;
    const next = all[i + 1];
    const more = all.slice(i + 1).some((x) => x.k === 'gicard');
    switch (e.k) {
      case 'giround': {
        const lag = Object.values(S.P).some((x) => x.c.length || x.pig || x.bad);
        S.P = Object.fromEntries(Object.keys(S.P).map((id) => [id, { c: [], s: 'in' }]));
        S.r = e.r;
        S.start = e.start;
        S.todo = [];
        delete S.res;
        if (lag) see(GI_GONE_MS);
        return;
      }
      case 'gimix':
        S.used = [...open];
        return;
      case 'gicard':
        S.used.push(e.c);
        if (!P) return;
        took(S, e.p, e.c);
        // Sonderkarten liegen nicht in der Reihe, das erste Schwein behält man ohne eigenen Eintrag
        if (/^[zpm]/.test(e.c)) lay(P, e.c, next?.k === 'gibust' || next?.k === 'gisave');
        else if (e.c.startsWith('schwein') && !P.pig) P.pig = e.c;
        if (turns(next)) see(GI_HOLD_MS);
        return;
      case 'gibust':
        if (P) P.s = 'bust';
        S.todo = S.todo.filter((d) => d.p !== e.p);
        return;
      case 'gisave':
        if (!P) return;
        delete P.bad;
        delete P.pig;
        if (more) see(GI_GONE_MS);
        return;
      case 'gigive': {
        const to = S.P[e.to];
        if (e.only) flash(S, e.c, see);
        if (to && e.c.startsWith('heim')) to.s = 'done';
        if (to && e.c.startsWith('schwein')) to.pig = e.c;
        return;
      }
      case 'gistop':
        if (P) P.s = 'done';
        return;
      case 'gilost':
        flash(S, e.c, see);
        return;
      case 'giscore':
        S.sum = { ...e.sum };
    }
  });
}

const seen = (S: GiState): string =>
  JSON.stringify(Object.entries(S.P).map(([id, P]) => [id, P.c, P.pig ?? '', P.bad ?? '', P.s]));

/** Die Zwischenbilder von `prev` nach `v`, leer: gleich den neuen Stand zeigen */
export function giFrames(prev: Table, v: Table, fresh: readonly LogEntry[]): GiFrame[] {
  const from = giOf(prev);
  const to = giOf(v);
  if (!from || !to || prev.games !== v.games || (prev.phase !== 'play' && prev.phase !== 'end')) return [];
  const S = copy(from);
  S.deal = [];
  const out: GiFrame[] = [];
  replay(S, giLog(fresh), (ms) => out.push({ gi: copy(S), ms }));
  // Fehlt im Verlauf etwas (gekürzt, verpasst), passt das Ende nicht zum neuen Stand
  return out.length > FRAMES_MAX || seen(S) !== seen(to) ? [] : out;
}

/** So lange halten die Zwischenbilder den neuen Stand zurück, für Takt und Uhr beim Gastgeber */
export function giShowMs(fresh: readonly LogEntry[]): number {
  const all = giLog(fresh);
  return all.reduce((ms, e) => {
    if (turns(e)) return ms + GI_HOLD_MS;
    if (e.k === 'giround' && e.r > 1) return ms + GI_GONE_MS;
    return ms + (e.k === 'gilost' || (e.k === 'gigive' && e.only) ? GI_CARD_MS : 0);
  }, 0);
}
