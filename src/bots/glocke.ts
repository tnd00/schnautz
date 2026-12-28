/*
 * KI für die Glocke. Sie sieht nur die offenen Karten und braucht so lange wie ein Mensch: erst hinsehen, dann zählen, dann
 * hauen. Manchmal übersieht sie eine Fünf, manchmal haut sie daneben, wenn vier oder sechs daliegen.
 *
 * Die Zeiten sind geschätzt, nicht gemessen (docs/spiele/glocke-recherche.md): Schon für einen einzelnen Punkt brauchen
 * Menschen in einer Studie 0,46 s, schneller haut hier niemand. `normal` ist so gewählt, dass jemand mit 1,4 s gegen
 * eine bis sieben KIs etwa so oft gewinnt wie jede von ihnen.
 */
import { GL_FIVE, glSum } from '../game/glocke';
import type { GlState } from '../game/glocke-typen';
import { rnd } from '../game/cards';
import type { Rng } from '../game/types';
import type { BotLevel } from './config';

interface Hand {
  /** Mitte der Reaktionszeit einer einzelnen KI bei bis zu vier offenen Karten */
  ms: number;
  /** So oft übersieht sie eine Fünf */
  miss: number;
  /** So oft haut sie bei vier oder sechs daneben */
  slip: number;
}
/**
 * Tempo der normalen KI. `spread`: mal schneller, mal langsamer. `more`: Von mehreren KIs zählt immer die schnellste,
 * deshalb ist jede mit jeder Verdopplung etwas langsamer. Bis 2.38 stand hier { ms: 1150, spread: 0.2, more: 0 }
 */
const TEMPO = { ms: 1330, spread: 0.26, more: 0.038 };
const HAND: Readonly<Record<BotLevel, Hand>> = {
  weak: { ms: 1500, miss: 0.25, slip: 0.03 },
  normal: { ms: TEMPO.ms, miss: 0.12, slip: 0.012 },
  strong: { ms: 900, miss: 0.04, slip: 0.003 },
};
/** Schneller geht es nicht */
export const GL_BOT_MIN = 460;
/** Jede offene Karte über vier kostet Zeit zum Hinsehen */
const LOOK = 45;

/** Normalverteilt um 0 */
const gauss = (rng?: Rng): number => Math.sqrt(-2 * Math.log(1 - rnd(rng))) * Math.cos(2 * Math.PI * rnd(rng));

/** Nach jedem neuen Bild: Wann haut sie, in ms ab diesem Bild? null: gar nicht. `bots`: so viele KIs sind noch dabei */
export function botGlHit(v: Pick<GlState, 'P'>, lvl: BotLevel, rng?: Rng, bots = 1): number | null {
  const H = HAND[lvl];
  const sums = Object.values(glSum(v));
  const five = sums.includes(GL_FIVE);
  const near = sums.some((n) => Math.abs(n - GL_FIVE) === 1);
  if (five ? rnd(rng) < H.miss : !near || rnd(rng) >= H.slip) return null;
  const offen = Object.values(v.P).filter((P) => P.o.length).length;
  const ms = H.ms * (1 + TEMPO.more * Math.log2(bots)) + LOOK * Math.max(0, offen - 4);
  return Math.max(GL_BOT_MIN, Math.round(ms * Math.exp(TEMPO.spread * gauss(rng))));
}

/** Wie lange sie wartet, bis sie selbst umdreht. Nie so schnell, dass niemand die vorige Karte zählen kann */
export const botGlFlip = (rng?: Rng): number => Math.round(1300 + 900 * rnd(rng));
