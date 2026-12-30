/*
 * Gier am Tisch, ohne DOM: was gerade zu sehen ist (Zwischenbilder aus src/game/gier-show.ts), welche Züge gehen, die
 * Vorwahl und die Zeile am eigenen Platz. Web-Tisch und Szene der App (src/native/tisch/gier.ts) lesen beide von hier.
 * Gründe kommen aus giWhyNot, dem auch der Gastgeber folgt.
 */
import { giDeck, giHeld, giMust, giNums, giOf, giPts, giRules, giWhyNot } from '../../game/gier';
import { GI_ALL, giKey, giKind } from '../../game/gier-karten';
import type { GiFrame } from '../../game/gier-show';
import type { GiAction, GiSeat, GiState } from '../../game/gier-typen';
import { rj, type Reject, type RejectCode } from '../../game/reject';
import type { View } from '../../game/types';
import { giCard, GI_LINE } from '../../content/texts/gier-say';
import { App } from '../app';
import { nameOf, turnId } from '../helpers';

export type PreAct = 'gidraw' | 'gistop';

/** Nur auf diesem Gerät */
export const GI = {
  /** Welches Zwischenbild gerade steht, dazu die Ansicht davor */
  show: null as { frames: readonly GiFrame[]; i: number; prev: View } | null,
  /** Vorwahl: was ich tue, sobald ich dran bin. `key` ist meine Lage beim Tippen */
  pre: null as { a: PreAct; key: string } | null,
  /** Die Vorwahl fiel weg, weil sich vor mir etwas geändert hat */
  gone: false,
  /** Wann meine letzte Karte ankam */
  at: 0,
};
export const giReset = (): void => void Object.assign(GI, { show: null, pre: null, gone: false, at: 0 });

const no = (e: string): Reject => rj(e as RejectCode);

/** Was der Tisch gerade zeigt: ein Zwischenbild mit dem Drumherum von vorher, sonst die Ansicht selbst */
export function shown(v: View): View {
  const s = GI.show;
  if (!s?.frames[s.i]) return v;
  const { reigns: _r, clock: _c, ...rest } = v;
  void _r;
  void _c;
  const gi = s.frames[s.i].gi;
  return {
    ...rest,
    ...(s.prev.reigns ? { reigns: s.prev.reigns } : {}),
    ...{ phase: 'play', turn: -1, winner: null, round: gi.r, gi },
  } as View;
}

export const stateOf = (v: View): GiState | undefined => giOf(v);
export const plays = (v: View, id: string): boolean => id in (giOf(v)?.sum ?? {});
export const mine = (v: View): GiSeat | undefined => giOf(v)?.P[App.me];
export const myTurn = (v: View): boolean => v.phase === 'play' && !GI.show && turnId(v) === App.me;
/** Bis der Krümel feststeht, verrät nichts die neuen Summen */
export const late = (v: View): boolean => v.phase === 'over' && !!App.zerHide;

/** Gesamtstand am Platz. Vor der Enthüllung ohne die letzte Runde */
export function sumOf(v: View, id: string): number {
  const S = giOf(v);
  return (S?.sum[id] ?? 0) - (late(v) ? (S?.res?.pts[id] ?? 0) : 0);
}
export const roundPts = (v: View, id: string): number => {
  const P = giOf(v)?.P[id];
  return P ? giPts(P) : 0;
};
export const numCount = (P: GiSeat): number => giNums(P).length;
/** Sechs verschiedene Zahlen, eine fehlt noch */
export const isFull = (P: GiSeat): boolean => P.s === 'in' && giNums(P).length === GI_ALL - 1;

/** Karten einer Reihe: Zahlen, eine doppelte gleich neben ihrem Zwilling, dahinter Beilagen, zuletzt das Schwein */
export function rowOf(P: GiSeat): string[] {
  const isNum = (c: string): boolean => giKind(c).art === 'zahl';
  const { bad } = P;
  return [
    ...giNums(P).flatMap((c) => (bad && giKey(bad) === giKey(c) ? [c, bad] : [c])),
    ...P.c.filter((c) => !isNum(c)),
    ...(P.pig ? [P.pig] : []),
  ];
}
export const cardSay = (c: string): string => giCard(giKey(c));
export const deckCount = (v: View): number => {
  const S = giOf(v);
  return S ? giDeck(S, giRules(v)).length : 0;
};

/** Die Sonderkarte, um die es gerade geht: zu verteilen oder als Nachschlag in Arbeit */
export function openCard(v: View): { c: string; left?: number; to?: string } | null {
  const S = giOf(v);
  if (!S || v.phase !== 'play') return null;
  if (S.ask) return { c: S.ask.c };
  const must = giMust(S);
  // Welche der drei Karten es war, steht nicht im Stand, für das Bild ist es gleich
  return must ? { c: 'drei:0', left: must.left, to: must.p } : null;
}
/** Sonderkarten, die erst nach dem Nachschlag an die Reihe kommen */
export const waiting = (v: View): string[] => (v.phase === 'play' ? (giOf(v)?.todo ?? []).flatMap(giHeld) : []);
/** Muss ich gerade ein Ziel wählen? */
export const picking = (v: View): boolean => myTurn(v) && !!giOf(v)?.ask;
export const canPick = (v: View, id: string): Reject | null => why(v, { type: 'gipick', to: id });

/** Ein Zug mit dem Grund, falls er gerade nicht geht. `t` gegen Doppeltipp und alte Vorwahl */
export interface Move {
  a: GiAction;
  no: Reject | null;
}
const why = (v: View, a: GiAction): Reject | null => giWhyNot(v, App.me, a);
export const move = (v: View, a: GiAction): Move => ({ a: { ...a, t: giOf(v)?.t }, no: why(v, a) });
export const drawMove = (v: View): Move => move(v, { type: 'gidraw' });
export const stopMove = (v: View): Move => move(v, { type: 'gistop' });
export const pickMove = (v: View, to: string): Move => move(v, { type: 'gipick', to });

/** Meine Lage: Ändert sich daran etwas, gilt eine Vorwahl nicht mehr */
function keyOf(v: View): string {
  const P = mine(v);
  return P ? [v.games, giOf(v)!.r, P.s, P.pig ?? '', ...P.c].join('|') : '';
}
/** Kann ich jetzt schon wählen, was ich gleich tue? */
export const canPre = (v: View): boolean =>
  v.phase === 'play' && !GI.show && mine(v)?.s === 'in' && turnId(v) !== App.me;

/** Warum diese Vorwahl nicht geht */
export function preWhy(v: View, a: PreAct): Reject | null {
  const P = mine(v);
  if (!canPre(v) || !P) return rj('any.notYourTurn');
  return a === 'gistop' && !P.c.length ? no(P.pig ? 'gi.onlyPig' : 'gi.empty') : null;
}
/** Vorwählen, noch einmal tippen nimmt es zurück */
export function preTap(v: View, a: PreAct): Reject | null {
  const r = preWhy(v, a);
  if (r) return r;
  GI.gone = false;
  GI.pre = GI.pre?.a === a ? null : { a, key: keyOf(v) };
  return null;
}

/**
 * Bei jeder neuen Ansicht: Die Vorwahl prüfen. Sie fällt weg, wenn sich vor mir etwas geändert hat, wenn ich nicht mehr
 * drin bin, bei Pflichtkarten und wenn ich ein Ziel wählen muss. Bin ich frei dran, kommt sie als Zug zurück und ist
 * damit verbraucht.
 */
export function preStep(v: View): Move | null {
  const { pre } = GI;
  const S = giOf(v);
  const own = v.phase === 'play' && turnId(v) === App.me;
  if (!pre) {
    if (own) GI.gone = false;
    return null;
  }
  if (!S || v.phase !== 'play' || pre.key !== keyOf(v) || (own && (S.ask || giMust(S)))) {
    GI.pre = null;
    GI.gone = canPre(v);
    return null;
  }
  if (!own) return null;
  GI.pre = null;
  const m = move(v, { type: pre.a });
  return m.no ? null : m;
}

/**
 * Nur was gerade besonders ist: ein Ziel wählen, Pflichtkarten, randvoll, Vorwahl weg. Die App zeigt es immer an meinem
 * Platz, die übliche Erklärung zum Zug (giNote) nur in den ersten Partien (Wahl des Users 26.12.2026)
 */
export function giSpecial(v: View): string {
  const S = giOf(v);
  const P = mine(v);
  if (!S || !P || v.phase !== 'play') return '';
  if (!myTurn(v)) return GI.gone && canPre(v) ? GI_LINE.cleared : '';
  if (S.ask) return GI_LINE[giKind(S.ask.c).tut ?? 'heim'];
  const must = giMust(S);
  if (must) return GI_LINE.must(null, must.left);
  return isFull(P) ? GI_LINE.full : '';
}

/** Was ich gerade tun kann oder worauf der Tisch wartet. Klartext, Namen unmaskiert */
export function giNote(v: View): string {
  const S = giOf(v);
  const P = mine(v);
  const special = giSpecial(v);
  if (special || !S || !P || v.phase !== 'play') return special;
  if (myTurn(v)) {
    if (!P.c.length) return P.pig ? GI_LINE.onlyPig : GI_LINE.first;
    return P.pig ? GI_LINE.pig(giPts(P)) : GI_LINE.turn(giPts(P));
  }
  const cur = turnId(v);
  const must = giMust(S);
  if (P.s === 'bust') return GI_LINE.bust;
  if (cur && S.ask) return GI_LINE.picks(nameOf(v, cur));
  if (cur && must) return GI_LINE.must(nameOf(v, cur), must.left);
  if (P.s === 'done') return GI_LINE.safe(giPts(P));
  return canPre(v) ? GI_LINE.wait : '';
}
