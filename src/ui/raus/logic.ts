/*
 * Rausschmiss: was Web-Tisch und Szene gemeinsam über das Brett wissen. Ohne DOM. Gedreht wird hier: `ring:0` ist immer
 * mein Tor. Schaut jemand nur zu, ist es das Tor der ersten Person.
 */
import { raFeld, raMoves, raOf, raRules, raTries } from '../../game/raus';
import type { RaMove, RaState } from '../../game/raus-typen';
import type { View } from '../../game/types';
import { App } from '../app';
import { turnId } from '../helpers';

/** Zeichen auf den Figuren, der Reihe nach je Person, damit niemand nur an der Farbe hängt */
export const RA_ZEICHEN = ['stern', 'herz', 'blitz', 'mond', 'tropfen', 'dreieck', 'quadrat', 'plus'] as const;
export const zeichenOf = (S: RaState, id: string): (typeof RA_ZEICHEN)[number] => RA_ZEICHEN[S.ids.indexOf(id)];

export const ringOf = (S: RaState): number => S.ids.length * S.L;
const unten = (S: RaState): number => Math.max(0, S.ids.indexOf(App.me)) * S.L;
/** Feld im Ring, von meinem Tor aus gezählt */
export const gedreht = (S: RaState, feld: number): number => (feld - unten(S) + ringOf(S)) % ringOf(S);

/** Wo Figur `i` von `id` steht, wenn sie `x` Schritte hat: `ring:12`, `p2:ziel:0` oder `p2:warte:1` */
export function ortOf(S: RaState, id: string, i: number, x: number): string {
  if (x < 0) return `${id}:warte:${i}`;
  return x >= S.W ? `${id}:ziel:${x - S.W}` : `ring:${gedreht(S, raFeld(S, id, x))}`;
}
/** Feld für Feld bis zum Ziel. Eine wartende Figur kommt in einem Schritt aufs Tor */
export const wegOf = (S: RaState, id: string, m: Pick<RaMove, 'i' | 'v' | 'z'>): string[] =>
  m.v < 0 ? [ortOf(S, id, m.i, m.z)] : Array.from({ length: m.z - m.v }, (_, k) => ortOf(S, id, m.i, m.v + k + 1));

export const figId = (id: string, i: number): string => `${id}:f${i}`;

/** Ich habe gewürfelt und muss jetzt ziehen */
export const waehlt = (v: View): boolean => v.phase === 'play' && !!raOf(v)?.pick && turnId(v) === App.me;
/** Meine Züge mit diesem Wurf, sonst leer */
export function zuege(v: View): RaMove[] {
  const S = raOf(v);
  return S && waehlt(v) ? raMoves(S, raRules(v), App.me, S.d) : [];
}
/** Der Zug von Figur `i`. Mit einer Sechs ist jede wartende recht, raMoves nennt nur die erste */
export function zugOf(v: View, i: number): RaMove | undefined {
  const x = raOf(v)?.P[App.me]?.[i];
  const m = zuege(v).find((z) => z.i === i || (z.v < 0 && x === -1));
  return m && { ...m, i };
}

/** Wievielter Wurf von wie vielen, für den Becher. Beim Anwürfeln zählt niemand */
export function wuerfe(v: View): { nr: number; max: number } {
  const S = raOf(v);
  const id = turnId(v);
  if (!S || S.s || v.phase !== 'play' || !S.P[id]) return { nr: 0, max: 1 };
  const max = Math.max(S.left, raTries(S, raRules(v), id));
  return { nr: Math.min(max, max - S.left + (S.pick ? 1 : 0)), max };
}

/** Wo der Würfel liegen bleibt, aus der Nummer des Wurfs, damit alle dasselbe sehen. Anteile der Schale und Grad */
export function lageOf(S: RaState): { x: number; y: number; r: number } {
  const h = Math.imul(S.t + 7, 2654435761) >>> 0;
  return { x: 0.35 + ((h & 255) / 255) * 0.3, y: 0.35 + (((h >>> 8) & 255) / 255) * 0.3, r: ((h >>> 16) % 80) - 40 };
}
