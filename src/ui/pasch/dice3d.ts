/*
 * Würfel zum Anfassen (Pasch), reine Rechnungen ohne DOM: wo geworfene Würfel liegen bleiben, wie eine Wischgeste zu
 * Richtung und Schwung wird und welche Bahn ein Würfel fliegt. Alle Geräte rechnen aus Lognummer, Würfelindex und
 * `fl` dasselbe, so sehen alle am Tisch dieselbe Lage. Getestet in tests/unit/pasch-wurf.test.ts und pasch-fx.test.ts.
 */
import type { PaFling } from '../../game/types';

/** Wurfzone in Würfelbreiten (CSS: .ptray ist 6,4 mal 3 `--s` groß) */
export const TRAY_W = 6.4;
export const TRAY_H = 3;
/** Abstand der Mitten in Würfelbreiten: über der Diagonale (1,414), so berühren sich auch gedrehte Würfel nie */
export const SPOT_GAP = 1.5;
const TURN = 28;

/** Mitte eines liegenden Würfels in Würfelbreiten ab der Mitte der Wurfzone, `r` Drehung in Grad */
export interface Spot {
  x: number;
  y: number;
  r: number;
}

/** Kleiner Zufall mit festem Startwert (mulberry32), gleich auf allen Geräten */
export function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Wo die fünf Würfel eines Wurfs liegen bleiben: verstreut wie echte, leicht gedreht, nie überlappend und ganz in der
 * Wurfzone. Grundform ist ein Zickzack über zwei Reihen mit zufälligem Abstand, Versatz und Höhe, welcher Würfel wo
 * liegt, ist gemischt. Passt eine Lage nicht, kommt die nächste, zur Not ein festes Zickzack.
 */
export function spotsFor(seed: number, n = 5): Spot[] {
  const r = rng32(Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995);
  const hx = TRAY_W / 2 - 0.75;
  const hy = TRAY_H / 2 - 0.75;
  const turn = (): number => Math.round((r() * 2 - 1) * TURN);
  const ok = (sp: Spot[]): boolean =>
    sp.every(
      (a, i) =>
        Math.abs(a.x) <= hx &&
        Math.abs(a.y) <= hy &&
        sp.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.y - b.y) >= SPOT_GAP),
    );
  for (let round = 0; round < 30; round++) {
    const d = 1.05 + r() * 0.25;
    const off = (r() * 2 - 1) * Math.max(0, hx - ((n - 1) * d) / 2);
    const flip = r() < 0.5 ? 1 : -1;
    const sp = Array.from({ length: n }, (_, k) => ({
      x: off + (k - (n - 1) / 2) * d + (r() * 2 - 1) * 0.15,
      y: flip * (k % 2 ? 1 : -1) * (0.4 + r() * (hy - 0.4)),
      r: turn(),
    }));
    if (!ok(sp)) continue;
    // Mischen: welcher Würfel an welchem Platz liegt
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [sp[i], sp[j]] = [sp[j], sp[i]];
    }
    return sp;
  }
  const flip = r() < 0.5 ? 1 : -1;
  return Array.from({ length: n }, (_, k) => ({
    x: (k - (n - 1) / 2) * 1.2,
    y: (k % 2 ? hy : -hy) * flip,
    r: turn(),
  }));
}

/**
 * Hausregel „Würfel fällt vom Tisch“ (rules.pa.drop): dieselbe Entscheidung wie der Spruch dazu, deshalb aus
 * src/ui/levels.ts (die KI im Einstiegsstück braucht sie auch). Nur Anzeige, aus der Lognummer, bei allen gleich.
 */
export { paDropOf, PA_DROP_EVERY as DROP_EVERY } from '../levels';

/** Kürzester Weg, der als Wischen zählt (px) */
export const SWIPE_MIN = 24;

/**
 * Wischen oder Schnippen aus dem Becher: Weg (dx, dy, y nach unten, die Tischmitte liegt oben) und Tempo in px/ms
 * werden zu Richtung und Schwung. Nach hinten oder zur Seite weg zählt nicht als Wurf (null), so wirft nichts aus
 * Versehen.
 */
export function flingOfSwipe(dx: number, dy: number, speed: number): PaFling | null {
  if (Math.hypot(dx, dy) < SWIPE_MIN) return null;
  const a = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
  if (Math.abs(a) > 75) return null;
  return { a, v: Math.round(Math.min(100, Math.max(15, speed * 45))) };
}

/** Tipp, Enter oder Leertaste: geradeaus mit mittlerem Schwung */
export const TAP_FLING: PaFling = { a: 0, v: 50 };

/** Flugdauer eines Würfels in ms: mehr Schwung fliegt länger, jeder Würfel etwas später. Höchstens 840 (Vorspulen 900). */
export const flightMs = (v: number, k: number): number => Math.round(480 + Math.max(0, Math.min(100, v)) * 2 + k * 40);

/** Anteil der Flugzeit, zu dem ein Würfel aufschlägt (Klang, Vibration), und der kleine Hüpfer danach */
export const IMPACT = 0.62;
export const HOP = 0.82;

export interface Pt {
  x: number;
  y: number;
}

/** Punkt der Bahn: `o` Anteil der Zeit, `x` und `y` Mitte am Bildschirm, `s` Größe (über 1 heißt in der Luft) */
export interface PathPt extends Pt {
  o: number;
  s: number;
}

/**
 * Bahn eines Würfels von `from` nach `to`: Er startet in Wurfrichtung (`fwd` zeigt vom Werfer zur Tischmitte, um
 * `fl.a` Grad nach rechts gedreht), biegt dann auf seinen Platz ein, steigt in die Luft (mehr Schwung, höher), schlägt
 * bei IMPACT auf und hüpft bei HOP noch einmal. `s0` ist die Größe am Start (klein, wenn der Becher weit weg steht).
 */
export function flightPath(from: Pt, to: Pt, fwd: Pt, fl: PaFling, s0 = 0.6): PathPt[] {
  const len = Math.hypot(fwd.x, fwd.y) || 1;
  const f = { x: fwd.x / len, y: fwd.y / len };
  // rechts vom Werfer aus gesehen (y nach unten): vorwärts (0, -1) hat rechts (1, 0)
  const rt = { x: -f.y, y: f.x };
  const a = (fl.a * Math.PI) / 180;
  const dir = { x: f.x * Math.cos(a) + rt.x * Math.sin(a), y: f.y * Math.cos(a) + rt.y * Math.sin(a) };
  const L = Math.hypot(to.x - from.x, to.y - from.y);
  const k = 0.35 + Math.max(0, Math.min(100, fl.v)) / 250;
  const c = { x: from.x + dir.x * L * k, y: from.y + dir.y * L * k };
  const lift = 0.18 + fl.v / 400;
  const at = (u: number): Pt => ({
    x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * c.x + u ** 2 * to.x,
    y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * c.y + u ** 2 * to.y,
  });
  // Zeit zu Weg: schnell aus dem Becher, beim Aufschlag fast da, danach rollt er aus
  const prog = (o: number): number =>
    o <= IMPACT
      ? 0.9 * (1 - (1 - o / IMPACT) ** 1.6)
      : 0.9 + 0.1 * Math.sin(((o - IMPACT) / (1 - IMPACT)) * (Math.PI / 2));
  const high = (o: number): number => {
    if (o <= IMPACT) return Math.sin((o / IMPACT) * Math.PI) * lift + (1 - o / IMPACT) * (s0 - 1);
    if (o <= HOP) return Math.sin(((o - IMPACT) / (HOP - IMPACT)) * Math.PI) * lift * 0.22;
    return 0;
  };
  return [0, 0.15, 0.3, 0.45, IMPACT, 0.72, HOP, 0.92, 1].map((o) => ({ o, ...at(prog(o)), s: 1 + high(o) }));
}

/** Drehung des Würfels, bei der Augenzahl `n` nach oben zeigt (Seiten wie im CSS: 1 vorn, 6 hinten, 3 rechts, 4 links, 2 oben, 5 unten) */
export const FACE: Readonly<Record<number, readonly [number, number]>> = {
  1: [0, 0],
  2: [-90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [90, 0],
  6: [0, 180],
};

/** CSS-Drehung eines Würfels: erst die Seite nach oben, dann um `z` Grad in der Tischebene */
export const cubeTurn = (n: number, z: number, ex = 0, ey = 0): string => {
  const [x, y] = FACE[n] ?? FACE[1];
  return `rotateZ(${z}deg) rotateX(${x + ex}deg) rotateY(${y + ey}deg)`;
};

/**
 * Wann mein Wurf in den Becher zurückrollt, solange die Antwort fehlt: nach `limit` ms, wenn die neue Ansicht den Wurf
 * nicht mehr zulässt, oder wenn die Sperre ohne neue Ansicht fällt (Ablehnung). Fällt sie mit einer neuen Ansicht ohne
 * meinen Wurf (Antwort auf Halten oder Schütteln, die noch unterwegs war), fliegen die Würfel weiter, sonst flögen sie
 * beim Eintreffen des Wurfs ein zweites Mal.
 */
export function rollbackDue(
  s: { age: number; busy: boolean; moved: boolean; blocked: boolean },
  limit = 3500,
): boolean {
  if (s.age > limit) return true;
  return s.moved ? s.blocked : !s.busy && s.age > 150;
}

/** Augen als Raster 3x3, Felder 1 bis 9 */
const PIPS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/** Augen eines Würfels, 0 ist ein leerer Würfel vor dem ersten Wurf */
export const pipsHTML = (n: number): string => (PIPS[n] ?? []).map((p) => `<i class="q${p}"></i>`).join('');
