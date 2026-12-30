/*
 * Schocken am Tisch, ohne DOM: was gerade zu sehen ist, was geht und warum nicht. Web-Tisch (./table.ts) und Szene der
 * App (src/native/tisch/schocken.ts) lesen beide nur von hier, damit keiner mehr verrät als der andere.
 *
 * Lüften: Der Stand ist nach dem letzten Becher sofort in der nächsten Runde (src/game/schocken.ts). `SC.show` hält die
 * Anzeige so lange zurück, `shown` baut dafür die Ansicht der alten Runde: erst alle Becher hoch (`step` 1), dann
 * wandern die Deckel (`step` 2). Die Sperre dazu ist SEQ.busy (GameUI.show in src/ui/game-ui.ts).
 */
import { scShow } from '../../game/clock';
import { DEFAULT_RULES, SC_CAPS, SC_DICE } from '../../game/constants';
import { rj, type Reject } from '../../game/reject';
import { scIn, scLimit, scValue, scWhyNot, type ScKind } from '../../game/schocken';
import type { Action, LogEntry, PaFling, ScCup, ScLift, ScRules, View } from '../../game/types';
import { ffwdAt } from '../../game/view';
import { SC_NAME } from '../../content/texts/common';
import { SC_UI } from '../../content/texts/schocken-say';
import { App } from '../app';
import { turnId } from '../helpers';
import { cupSync } from '../pasch/cup';

/** Spiele ich selbst im Finale: gegen wen */
export const rival = (ids: readonly string[], nm: (id: string) => string): string | undefined =>
  ids.includes(App.me) ? ids.filter((id) => id !== App.me).map(nm)[0] : undefined;

/** Ein laufendes Lüften */
export interface Show {
  L: ScLift;
  /** Ansicht davor: Deckel, Krone und verlorene Hälften bleiben bis zu ihrem Schritt, wie sie waren */
  prev: View;
  step: 1 | 2;
  at: ReturnType<typeof scShow>;
  /** Letzter Becher ist verdeckt und kommt erst noch runter: wer ihn geworfen hat und was dabei draußen lag */
  last?: { p: string; h: number[] };
}

/** Nur auf diesem Gerät, wie PA bei Pasch */
export const SC = {
  /** Gerade angetippte Würfel, bis die Ansicht sie bestätigt */
  pend: new Map<number, boolean>(),
  /** Der neueste offene Wurf liegt noch nicht */
  land: false,
  /** W125: Seit der Landung habe ich etwas rausgelegt oder zurückgenommen, erst dann wirft Schütteln wieder */
  grip: false,
  show: null as Show | null,
};

export const scR = (v: Pick<View, 'rules'>): ScRules => v.rules.sc ?? DEFAULT_RULES.sc;

/** Bringt dieser Schub genau ein Lüften zur Runde davor? Nach Laden oder Verpasstem steht der neue Stand einfach da */
export function liftOf(prev: View, v: View, fresh: readonly LogEntry[]): Show | null {
  const all = fresh.filter((e) => e.k === 'sclift');
  const L = all[0];
  const from = prev.sc;
  if (all.length !== 1 || L.k !== 'sclift' || !from || prev.phase !== 'play' || prev.games !== v.games) return null;
  if (from.half !== L.half || from.r !== L.r) return null;
  const cover = fresh.filter((e) => e.k === 'scthrow').at(-1);
  return {
    L,
    prev,
    step: 1,
    at: scShow(Object.keys(L.w).length, ffwdAt(v.log) >= 0),
    ...(cover?.k === 'scthrow' && cover.u && cover.p ? { last: { p: cover.p, h: cover.h ?? [] } } : {}),
  };
}

/** Deckel nach dem Lüften, ohne den Sprung in die nächste Hälfte */
export function capsAfter(
  P: Readonly<Record<string, number>>,
  pot: number,
  L: ScLift,
): { P: Record<string, number>; pot: number } {
  if (L.all) return { P: Object.fromEntries(Object.keys(P).map((id) => [id, id === L.lo ? SC_CAPS : 0])), pot: 0 };
  const n = { ...P, [L.lo]: (P[L.lo] ?? 0) + L.c };
  if (L.from) n[L.from] -= L.c;
  return { P: n, pot: L.from ? pot : pot - L.c };
}

/** Was der Tisch gerade zeigt: beim Lüften die alte Runde, sonst die Ansicht selbst */
export function shown(v: View): View {
  const s = SC.show;
  const from = s?.prev.sc;
  if (!s || !from || !v.sc) return v;
  const { L, prev } = s;
  const caps = s.step === 2 ? capsAfter(from.P, from.pot, L) : { P: from.P, pot: from.pot };
  const { reigns: _r, clock: _c, ...rest } = v;
  void _r;
  void _c;
  return {
    ...rest,
    ...(prev.reigns ? { reigns: prev.reigns } : {}),
    phase: 'play',
    turn: -1,
    winner: null,
    sc: {
      half: L.half,
      r: L.r,
      t: from.t,
      ...caps,
      order: from.order,
      max: L.m,
      dice: Array<number>(SC_DICE).fill(0),
      held: Array<boolean>(SC_DICE).fill(false),
      fix: [],
      roll: 0,
      cups: L.w,
      lift: L,
      lost: from.lost,
      had: from.had,
      got: from.got,
      top: from.top,
      best: from.best,
    },
  };
}

/** Der fertige Becher einer Person: dieser Runde oder, bis zum ersten Wurf der neuen, der gelüfteten davor */
export function cupAt(v: View, pid: string): ScCup | null {
  const S = v.sc;
  if (!S) return null;
  if (S.cups[pid]) return S.cups[pid];
  if (S.roll || Object.keys(S.cups).length || turnId(v) === pid) return null;
  return S.lift?.w[pid] ?? null;
}

/**
 * Welche Würfel dieses Bechers verdeckt sind oder beim Lüften gerade erst aufgehen. Rausgelegte liegen immer offen, und
 * wer stehen ließ, dessen Wurf sah man schon
 */
export function underAt(v: View, pid: string): number[] {
  const zero = (d: readonly number[]): number[] => d.flatMap((x, i) => (x ? [] : [i]));
  const now = zero(cupAt(v, pid)?.d ?? []);
  const s = SC.show;
  if (now.length || s?.step !== 1 || !s.L.w[pid]) return now;
  const from = s.prev.sc?.cups[pid];
  if (from) return zero(from.d);
  return s.last?.p === pid ? s.L.w[pid].d.flatMap((_, i) => (s.last?.h.includes(i) ? [] : [i])) : [];
}

/** Name eines Wurfs, wie man ihn am Tisch ruft: „Schock 4“, „Sechser-General“, sonst die Augen. Verdeckt leer */
export function cupName(v: Pick<View, 'rules'>, cup: Pick<ScCup, 'd' | 'one'>): string {
  if (cup.d.length !== SC_DICE || cup.d.some((x) => !x)) return '';
  const hi = Math.max(...cup.d);
  const k: ScKind = scValue(cup, scR(v)).k;
  switch (k) {
    case 'schock':
      return SC_NAME.schock(hi);
    case 'general':
      return SC_NAME.generalOf(hi);
    case 'plain':
      return [...cup.d].sort((a, b) => b - a).join('-');
    default:
      return SC_NAME[k];
  }
}

/** Mein Wurf, der gerade offen liegt, als Becher. null, solange er fliegt oder keiner liegt */
export function openCup(v: View): ScCup | null {
  const S = v.sc;
  if (!S || !S.roll || SC.land || S.dice.some((d) => !d)) return null;
  return { d: S.dice, n: S.roll, ...(S.fix.length ? {} : { one: true as const }) };
}

/** Liegt dieser Würfel draußen? Mein eigener Tipp gilt, bis die Ansicht ihn bestätigt */
export const isOut = (v: View, i: number): boolean =>
  turnId(v) === App.me && SC.pend.has(i) && !v.sc?.fix.includes(i) ? !!SC.pend.get(i) : !!v.sc?.held[i];

/** Grund, warum ein Zug gerade nicht geht, mit demselben Code wie beim Gastgeber. Beim Lüften geht nichts */
export const scWhy = (v: View, a: Action): Reject | null => (SC.show ? rj('sc.lift') : scWhyNot(v, App.me, a));

/** Wurf mit dem, was nach meinem Stand draußen liegt, in einem Schritt */
export function throwAct(v: View, fl?: PaFling): Action {
  const keep = Array.from({ length: SC_DICE }, (_, i) => i).filter((i) => isOut(v, i));
  return { type: 'scthrow', ...(v.sc?.roll ? { keep } : {}), ...(fl ? { fl } : {}) };
}

export const cupWhy = (v: View): Reject | null => scWhy(v, throwAct(v));

/** Dreht man gerade Sechsen? Der Knopf dafür steht nur dann da */
export const canTurn = (v: View): boolean => !SC.land && !scWhy(v, { type: 'scturn' });

/**
 * W125: Warum der Wurf beim Schütteln liegen bleibt. Wer sich über einen guten Wurf freut und das Handy bewegt, soll
 * nichts verlieren: Erst rauslegen, zurücknehmen oder Sechsen drehen, dann wirft Schütteln wieder. Tippen, Wischen und
 * Rühren fragen hier nicht. '' heißt, dass Schütteln wirft
 */
export const shakeLock = (v: View): string => (!v.sc?.roll || v.sc.must || SC.grip ? '' : SC_UI.shakeLock);

/** Wie es um einen Platz steht */
export type ScSeat = 'watch' | 'turn' | 'cup' | 'wait' | 'safe';
export function seatOf(v: View, pid: string): ScSeat {
  const S = v.sc;
  if (!S || !(pid in S.P)) return 'watch';
  if (v.phase !== 'play') return 'wait';
  if (turnId(v) === pid) return 'turn';
  if (S.cups[pid]) return 'cup';
  return scIn(v).includes(pid) ? 'wait' : 'safe';
}

/** Vorn und hinten, erst wenn die Deckel wandern, danach bis zum ersten Wurf der nächsten Runde nicht mehr */
export function liftMark(v: View, pid: string): 'win' | 'lose' | null {
  const L = SC.show ? (SC.show.step === 2 ? SC.show.L : null) : v.phase === 'end' ? (v.sc?.lift ?? null) : null;
  return !L ? null : L.lo === pid ? 'lose' : L.hi === pid ? 'win' : null;
}

/** Wurf und Zahl der Würfe dieses Zugs */
export const rollsOf = (v: View): { nr: number; max: number } => ({
  nr: v.sc?.roll ?? 0,
  max: v.sc ? scLimit(v.sc) : 0,
});

/** Verlorene Hälften einer Person in dieser Partie */
export const lostHalves = (v: View, pid: string): number => (v.sc?.lost ?? []).filter((id) => id === pid).length;

/** Vor dem Zeichnen einer neuen Ansicht (GameUI.sync) */
export function scSync(prev: View | null, v: View): void {
  const S = v.sc;
  const Q = prev?.sc;
  const same = !!S && !!Q && prev?.games === v.games && S.t === Q.t;
  const moved = !same || S.roll !== Q.roll || S.fix.length !== Q.fix.length;
  cupSync(v);
  if (moved) SC.pend.clear();
  else for (const [i, h] of SC.pend) if (!!S.held[i] === h) SC.pend.delete(i);
  if (moved) SC.grip = false;
  else if (!SC.land && S.held.some((h, i) => h !== Q.held[i])) SC.grip = true;
  // Ein neuer offener Wurf muss erst landen. Nach Laden (prev fehlt) liegt er schon, ein verdeckter beendet den Zug
  if (!same) SC.land = !!S && !!Q && prev?.games === v.games && S.roll > 0 && v.phase === 'play';
  else if (S.roll !== Q.roll) SC.land = true;
}

/** Tisch verlassen, neuer Tisch oder Zeremonie vorbei */
export function scReset(): void {
  SC.pend.clear();
  SC.land = false;
  SC.grip = false;
  SC.show = null;
}
