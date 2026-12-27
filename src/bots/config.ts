/*
 * KI-Mitspieler: Die KI bekommt nur die Ansicht, die auch ein Mensch an ihrem Platz hätte (viewFor).
 * Stufen: 'weak' und 'strong' dienen nur zum Kalibrieren, am Tisch spielt 'normal'.
 */
import type { Rng } from '../game/types';

export type BotLevel = 'weak' | 'normal' | 'strong';

export interface BotConfig {
  /** Wahrscheinlichkeit für einen menschlichen Fehler. */
  mistake: number;
  /** Ab diesem Blattwert wird geklopft (plus Rauschen). */
  knockBase: number;
  knockNoise: number;
  /** Bonus für zwei Karten derselben Farbe (Potenzial). */
  pot: number;
  /** Geber behält das erste Blatt ab diesem Wert. */
  keepBase: number;
  keepNoise: number;
  smart: boolean;
  /** Schwache KI macht auch grobe Fehler. */
  sloppy?: boolean;
}

export const BOT_CFG: Readonly<Record<BotLevel, BotConfig>> = {
  weak: { mistake: 0.45, knockBase: 23, knockNoise: 4, pot: 0, keepBase: 17, keepNoise: 5, smart: false, sloppy: true },
  normal: { mistake: 0.2, knockBase: 26, knockNoise: 3, pot: 0.5, keepBase: 20, keepNoise: 2, smart: false },
  strong: { mistake: 0.02, knockBase: 24, knockNoise: 0, pot: 0.8, keepBase: 19, keepNoise: 0, smart: true },
};

export const botRand = (rng?: Rng): number => (rng ? rng() : Math.random());

/** Ganzzahliges Rauschen im Bereich [-n, n]. */
export const botNoise = (rng: Rng | undefined, n: number): number => (n ? Math.round((botRand(rng) * 2 - 1) * n) : 0);

/** Stabiler Zufall aus einem Text, damit dieselbe Frage im selben Zug dieselbe Antwort gibt. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Endmischung (murmur3), sonst ändert ein anderes letztes Zeichen das Ergebnis kaum
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
