/*
 * Bunt: die 108 Karten. `u`, dann Farbe 1 bis 4 und Zeichen: `u17` (Farbe 1, Wert 7), `u1s` Aussetzen, `u1r` Richtung,
 * `u1p` +2, `u1a` „Alles weg“ (nur Wild), dazu `uw` Farbwahl und `uw4` Farbwahl +4. Eine einzelne Karte trägt eine Nummer (`u17:1`), so ist jede für
 * Flug und Szene eindeutig, sonst heißt die Nummer nichts. Welche Kennungen es gibt, prüft BU_CARD (constants.ts) auch
 * beim Gast. `rankOf` und `suitOf` gelten hier nicht.
 */
import { BU_CARD } from './constants';
import type { BuColor } from './bunt-typen';
import type { Card } from './types';

export const BU_COLORS: readonly BuColor[] = [1, 2, 3, 4];

export interface BuKind {
  /** Kennung ohne Nummer, so steht sie auch in der Szene als `bild` */
  k: string;
  /** Fehlt bei Farbwahl und +4 */
  f?: BuColor;
  art: 'zahl' | 'aus' | 'dreh' | 'zieh' | 'alles' | 'wahl';
  /** Punkte, wenn sie am Ende auf der Hand bleibt. Bei einer Zahl ihr Wert */
  pts: number;
  /** So viele Karten zieht die nächste Person */
  pen: number;
}

const SIGN = { s: 'aus', r: 'dreh', p: 'zieh', a: 'alles' } as const;

/** Nur mit einer Karte fragen, die isBuCard kennt */
export function buKind(c: Card): BuKind {
  const k = c.slice(0, c.indexOf(':'));
  if (k[1] === 'w') return { k, art: 'wahl', pts: 50, pen: k === 'uw4' ? 4 : 0 };
  const f = Number(k[1]) as BuColor;
  const z = k[2];
  if (z === 's' || z === 'r' || z === 'p' || z === 'a') return { k, f, art: SIGN[z], pts: 20, pen: z === 'p' ? 2 : 0 };
  return { k, f, art: 'zahl', pts: Number(z), pen: 0 };
}

export const isBuCard = (x: unknown): x is Card => typeof x === 'string' && BU_CARD.test(x);

/**
 * Alle Karten, ungemischt: je Farbe eine 0 und alles andere zweimal, dazu je vier Farbwahl und +4, zusammen 108.
 * Mit „Wild“ zwei Sätze und vier „Alles weg“ je Farbe, zusammen 232
 */
export function buCards(wild = false): Card[] {
  const m = wild ? 2 : 1;
  const x = (k: string, n: number): Card[] => Array.from({ length: n }, (_, i) => `${k}:${i}`);
  return [
    ...BU_COLORS.flatMap((f) => [
      ...x(`u${f}0`, m),
      ...[...'123456789srp'].flatMap((z) => x(`u${f}${z}`, 2 * m)),
      ...(wild ? x(`u${f}a`, 4) : []),
    ]),
    ...['uw', 'uw4'].flatMap((k) => x(k, 4 * m)),
  ];
}
/** Was von einer Hand bleibt, wenn man `c` legt: „Alles weg“ nimmt alle Karten ihrer Farbe mit */
export function buRest(hand: readonly Card[], c: Card): Card[] {
  const { art, f } = buKind(c);
  return hand.filter((x) => x !== c && !(art === 'alles' && buKind(x).f === f));
}
