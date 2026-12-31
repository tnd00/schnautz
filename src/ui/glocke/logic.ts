/*
 * Klingelstreich am Gerät: was gerade zu sehen ist. Eine umgedrehte Karte liegt bis `at` mit dem Rücken nach oben auf
 * dem Stapel, bei allen gleich lang. Bis dahin darf nichts sie nennen, auch kein Vorlesesatz. Ohne DOM.
 */
import { GL_BRAKE, GL_FIVE, glCards, glCheck, glIn, glLast, glNew, glRules, glSum } from '../../game/glocke';
import type { GlClaim, GlLog, GlState } from '../../game/glocke-typen';
import { GL_FLIP_MS, GL_GRACE_MS } from '../../game/glocke-zeit';
import type { Reject } from '../../game/reject';
import type { View } from '../../game/types';
import { glAt, glCardName } from '../../content/texts/glocke';
import { GL_FLY_MS, glForget, glLocal, glSinceFive } from '../../net/glocke';
import { App } from '../app';
import { turnId } from '../helpers';

export const GL = {
  /** Tisch und Partie, zu denen der Rest gehört */
  key: '',
  bild: 0,
  /** Wann das Bild zu sehen ist, eigene Uhr (Date.now) */
  at: 0,
  /** Es ist zu sehen (reveal in fx.ts) */
  open: false,
  /** Bis dahin fliegen die Karten nach einem Urteil, niemand dreht um */
  free: 0,
  /** Die Karte, die sich gerade umdreht, bleibt bis zum nächsten Bild stehen */
  neu: null as { p: string; c: string } | null,
  /** Ob in den letzten Bildern eine Fünf lag, die App meldet manche erst später als gesehen */
  five: new Map<number, number | undefined>(),
  /** Wie viele von jedem Motiv in diesem Bild offen liegen und wie viele es davor waren */
  sum: {} as Record<string, number>,
  sumVor: {} as Record<string, number>,
  /** Mein letzter Schlag, solange sein Urteil aussteht. `sum`: was dabei zu sehen war */
  hit: null as { ms: number; five: boolean; sum: Record<string, number> } | null,
};
/** So lange nach einem Urteil heißt ein Schlag auf den leeren Tisch „zu spät“ und nicht „zu früh“ */
const LATE_MS = 2500;

export const glOf = (v: View | null): GlState | null => (v?.game === 'glocke' ? (v.gl ?? null) : null);
const logs = (v: View): GlLog[] => v.log as unknown as GlLog[];

export function glReset(): void {
  Object.assign(GL, { key: '', bild: 0, at: 0, open: false, free: 0, neu: null, sum: {}, sumVor: {}, hit: null });
  GL.five.clear();
  glForget();
}

/** Neue Ansicht: Liegt ein neues Bild da? true: ja */
export function glLook(v: View): boolean {
  const S = glOf(v);
  const key = `${App.code}|${v.games}`;
  if (key !== GL.key) glReset();
  if (!S || (key === GL.key && S.t === GL.bild)) return false;
  const first = !GL.key;
  const now = Date.now();
  const e = glNew(v);
  // Die Uhr des Gastgebers ist ungeprüft und kann falsch gehen: nie länger als das Umdrehen selbst
  GL.at = Math.min(now + GL_FLIP_MS, S.at === undefined || first ? 0 : glLocal(S.at));
  if (!e) GL.at = 0;
  if (!first && S.ab === S.t) GL.free = now + GL_FLY_MS;
  GL.neu = e ? { p: e.p, c: e.c } : null;
  GL.open = false;
  GL.key = key;
  GL.bild = S.t;
  GL.five.set(S.t, S.five);
  GL.five.delete(S.t - 12);
  GL.sumVor = GL.sum;
  GL.sum = glSum(S);
  return true;
}

/** Dreht sich gerade eine Karte um, die noch niemand sehen darf? */
export const turning = (): boolean => !!GL.neu && !GL.open;
/** Fliegen nach einem Urteil noch Karten? */
export const flying = (): boolean => Date.now() < GL.free;

/** Die zwei obersten offenen Karten, die oberste zuletzt */
export const topOf = (S: GlState, id: string): string[] => S.P[id]?.o.slice(-2) ?? [];
/** Welche davon man schon kennt: Solange sich eine umdreht, gilt die darunter */
export function seenCard(S: GlState, id: string): string | undefined {
  const o = S.P[id]?.o ?? [];
  return o.at(turning() && GL.neu?.p === id ? -2 : -1);
}
export const openSay = (S: GlState, id: string): string => {
  const c = seenCard(S, id);
  return c ? glCardName(c) : '';
};

export const plays = (v: View, id: string): boolean => !!glOf(v)?.P[id];
export const isOut = (v: View, id: string): boolean => !!glOf(v)?.P[id]?.out;
export const cardsOf = (v: View, id: string): number => (plays(v, id) ? glCards(glOf(v)!, id) : 0);
export const myTurn = (v: View): boolean => v.phase === 'play' && turnId(v) === App.me;
/** Warum ich gerade nicht umdrehen kann, null: geht */
export const glBtnWhy = (v: View): Reject | null =>
  isOut(v, App.me)
    ? { e: 'gl.out' }
    : !myTurn(v)
      ? { e: 'any.notYourTurn', a: { p: turnId(v) ?? '' } }
      : flying()
        ? { e: 'gl.wait' }
        : null;
/** Darf ich klingeln? */
export const canRing = (v: View): boolean => v.phase === 'play' && plays(v, App.me) && !isOut(v, App.me);
export const lastPile = (v: View): boolean => glLast(glOf(v)!, glRules(v));
export const pileNo = (v: View): [number, number] => [glOf(v)!.won + 1, glRules(v).hauls];
/** Hat nichts mehr zum Umdrehen und lebt nur noch von den offenen Karten */
export const bare = (v: View, id: string): boolean => {
  const S = glOf(v);
  return !!S && v.phase === 'play' && glIn(S).includes(id) && !S.P[id].n;
};

/** So viele Karten kommen noch, bis gezählt wird. 0, solange jede Person noch mehr als zweimal umdreht */
export function glLeft(v: View): number {
  const S = glOf(v);
  const left = S && v.phase === 'play' ? GL_BRAKE - S.cnt : 0;
  return left > 0 && left <= 2 * glIn(S!).length ? left : 0;
}

/** Bis wann das Gerät „bis hier nichts“ melden soll: solange eine Fünf liegt oder ein Schlag darauf noch gälte */
export function quietTil(v: View): number {
  const S = glOf(v);
  if (!S || !canRing(v)) return 0;
  if (S.five !== undefined) return Infinity;
  return S.was === undefined ? 0 : GL.at + GL_GRACE_MS + 150;
}

/**
 * Was ein Schlag sicher nicht bewirkt, null: Er zählt, die Antwort kommt als Urteil. Nur aus der eigenen Ansicht: Dass
 * gerade ein Rennen läuft, weiß allein der Gastgeber
 */
export function ringWhy(v: View, c: (GlClaim & { again: boolean }) | null, at: number): Reject | null {
  const S = glOf(v)!;
  const was = c && glCheck(S, App.me, c);
  if (c && was !== 'late' && !c.again) return null;
  // Bild `ab` ist der leere Tisch nach dem letzten Urteil
  if (c && c.bild > S.ab) return { e: 'gl.again' };
  if ((c && c.bild < S.ab) || Date.now() < GL.free - GL_FLY_MS + LATE_MS) {
    const e = verdict(v);
    const da = e?.k === 'glwin' ? [e.p] : e?.k === 'gltie' ? e.ps : [];
    if (da.includes(App.me)) return { e: 'gl.again' };
    if (e?.k !== 'glwin') return { e: 'gl.late' };
    const n = (glSinceFive(at) ?? 0) - e.ms;
    return { e: 'gl.late', a: { p: e.p, ...(n > 0 ? { n } : {}) } };
  }
  return { e: 'gl.none' };
}

/** Merkt sich den Schlag bis zum Urteil */
export function noteHit(v: View, c: GlClaim): void {
  const S = glOf(v)!;
  const jetzt = !turning() && c.bild === (S.five ?? S.t);
  GL.hit = { ms: c.ms, five: glCheck(S, App.me, c) === 'five', sum: jetzt ? GL.sum : GL.sumVor };
}

/** Das Motiv, das der Fünf am nächsten kam, wie es nach „bei“ steht: „vier Paketen“ */
export function nearFive(sum: Readonly<Record<string, number>>): string {
  const [s, n] = Object.entries(sum).sort((a, b) => Math.abs(a[1] - GL_FIVE) - Math.abs(b[1] - GL_FIVE))[0] ?? ['', 0];
  return n ? glAt(s, n) : '';
}

/** Das letzte Urteil dieser Partie, `n` ist seine Lognummer */
export function verdict(v: View): (Extract<GlLog, { k: 'glwin' | 'gltie' | 'glfalse' }> & { n: number }) | null {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'game') return null;
    if (e.k === 'glwin' || e.k === 'gltie' || e.k === 'glfalse') return e;
  }
  return null;
}

/** Partieende, das noch niemand kennen darf: Vor der Enthüllung zeigt der Tisch weder Titel noch Plätze */
export const late = (v: View): boolean => v.phase === 'over' && !!App.zerHide;

export function endOf(v: View): Extract<GlLog, { k: 'glend' }> | undefined {
  return v.phase === 'over'
    ? (logs(v)
        .filter((e) => e.k === 'glend')
        .pop() as Extract<GlLog, { k: 'glend' }>)
    : undefined;
}
