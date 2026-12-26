/*
 * Pasch: Lage-Momente nach einem Eintrag, ohne DOM (Test tests/unit/pasch-say.test.ts). Wie das „Finale!“ bei
 * Shithead oder die Rundenansagen bei Cabo: Stechen beginnt, letzte Runde, Führungswechsel, Halbzeit. Je Eintrag
 * höchstens einer, beim Vorspulen und nach dem Laden keiner (mehr als ein Eintrag im Schub).
 */
import { PA_FIELDS, PA_SHORT } from '../../game/constants';
import { paTotal } from '../../game/pasch';
import type { LogEntry, View } from '../../game/types';
import { ffwdAt } from '../../game/view';
import { paPechOf, type Cue, type PaPech } from '../levels';

/**
 * Wer vorn liegt: `ids` (mehrere bei Gleichstand), ihre Punkte, Abstand zum Nächsten und wer das ist. Mit „Wenigste
 * Punkte gewinnen“ liegt vorn, wer am wenigsten hat
 */
export interface PaLead {
  ids: string[];
  pts: number;
  gap: number;
  next: string | null;
}

export type PaMoment =
  | { k: 'stich'; ids: string[]; pts: number }
  | { k: 'last'; lead: PaLead }
  | { k: 'half'; lead: PaLead }
  | { k: 'lead'; p: string; pts: number; chase: boolean };

/** Stechen und letzte Runde sind Takte wie ein Rundenstart, Führung mittel mit Spruch, Halbzeit klein */
export const PA_MOMENT_CUE: Readonly<Record<PaMoment['k'], Cue>> = {
  stich: { level: 'big', beat: true },
  last: { level: 'big', beat: true },
  lead: { level: 'mid', taunt: true },
  half: { level: 'small' },
};

/** Ab dieser Runde zählt ein Führungswechsel, davor wechselt sie dauernd */
export const PA_LEAD_FROM = 3;
/** Wer so weit zurücklag und jetzt führt, hat aufgeholt */
export const PA_CHASE = 25;

const totals = (v: View): Map<string, number> => {
  const P = v.pa;
  const m = new Map<string, number>();
  if (!P) return m;
  for (const p of v.players) if (P.P[p.id]) m.set(p.id, paTotal(P.P[p.id], Number(P.x[p.id]) || 0));
  return m;
};

/** Wer vorn liegt, in Sitzreihenfolge, null ohne Block */
export function paLeadOf(v: View): PaLead | null {
  const t = totals(v);
  if (!t.size) return null;
  const dir = v.rules.pa?.low ? -1 : 1;
  const pts = dir * Math.max(...[...t.values()].map((n) => dir * n));
  const ids = [...t.keys()].filter((id) => t.get(id) === pts);
  const rest = [...t.entries()].filter(([, n]) => n !== pts).sort((a, b) => dir * (b[1] - a[1]));
  return ids.length > 1
    ? { ids, pts, gap: 0, next: null }
    : { ids, pts, gap: rest.length ? Math.abs(pts - rest[0][1]) : 0, next: rest[0]?.[0] ?? null };
}

/** Moment nach dem Eintrag `e` von `prev` zu `v`, sonst null */
export function paMoment(
  prev: View,
  v: View,
  e: Extract<LogEntry, { k: 'pascore' }>,
  fresh: readonly LogEntry[],
): PaMoment | null {
  const A = prev.pa;
  const B = v.pa;
  if (!A || !B || v.game !== 'pasch' || prev.games !== v.games) return null;
  if (fresh.filter((x) => x.k === 'pascore').length !== 1 || fresh.some((x) => x.k === 'paend') || ffwdAt(v.log) >= 0)
    return null;
  // Das Anwürfeln (k 'open') beginnt mit der Partie, nie nach einem Eintrag. Sicher ist sicher
  if (B.s && !A.s && B.s.k !== 'open') return { k: 'stich', ids: [...B.s.ids], pts: paLeadOf(v)?.pts ?? 0 };
  if (v.phase !== 'play' || B.s) return null;
  const lead = paLeadOf(v);
  const before = paLeadOf(prev);
  if (!lead || !before || lead.ids.length + (lead.next ? 1 : 0) < 2) return null;
  const fields = (v.rules.pa?.short ? PA_SHORT : PA_FIELDS).length;
  if (B.r === fields && A.r < fields) return { k: 'last', lead };
  const p = e.p ?? '';
  // Mit „Wenigste Punkte gewinnen“ macht Eintragen nie besser: Die Führung wechselte dann jede Runde hin und her, nur
  // weil jemand schon eingetragen hat. Wer vorn liegt, sagen Halbzeit und letzte Runde, dort sind alle Blöcke gleich voll
  if (
    !v.rules.pa?.low &&
    B.r >= PA_LEAD_FROM &&
    lead.ids.length === 1 &&
    lead.ids[0] === p &&
    !(before.ids.length === 1 && before.ids[0] === p)
  ) {
    const was = totals(prev);
    const chase = before.pts - (was.get(p) ?? 0) >= PA_CHASE;
    return { k: 'lead', p, pts: lead.pts, chase };
  }
  const half = Math.ceil(fields / 2) + 1;
  if (B.r === half && A.r < half) return { k: 'half', lead };
  return null;
}

/** Pech-Momente (paPechOf in src/ui/levels.ts) sind mittel mit Spruch, das Große gehört dem Pasch */
export const PA_PECH_CUE: Cue = { level: 'mid', taunt: true };
/** Würfel fällt vom Tisch (paDropOf in src/ui/levels.ts): frecher Spruch, aber klein, nie ein Großes */
export const PA_DROP_CUE: Cue = { level: 'small', taunt: true };
/** Pech-Jingle höchstens einmal in dieser Zeit (KI-Schübe, mehrere Streichungen hintereinander) */
export const PA_PECH_GAP_MS = 15000;

/**
 * Pech-Moment am Tisch: bei mir immer, bei anderen jedes zweite Mal (wie der Streichen-Spruch). Nie beim Vorspulen,
 * in Schüben mit mehreren Zügen (KI-Schub, Laden) und wenn die Partie im selben Schub endet.
 */
export function paPech(e: LogEntry, me: string, v: View, fresh: readonly LogEntry[]): PaPech | null {
  if (e.p !== me && e.n % 2) return null;
  if (fresh.filter((x) => x.k === 'paroll' || x.k === 'pascore').length > 1) return null;
  if (fresh.some((x) => x.k === 'paend') || ffwdAt(v.log) >= 0) return null;
  return paPechOf(e, v);
}

/** Pech-Jingle: höchstens einmal je Zug und je PA_PECH_GAP_MS. `last` der Stand davor, gibt den neuen zurück. */
export function paPechJingle(
  turn: string,
  now: number,
  last: { turn: string; at: number },
): { turn: string; at: number } | null {
  return turn === last.turn || now - last.at < PA_PECH_GAP_MS ? null : { turn, at: now };
}
