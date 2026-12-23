/*
 * Platzwahl der Sprechblasen am Tisch, ohne DOM (bubble.ts). Eine Blase weicht nur seitlich in ihrer eigenen Höhe aus,
 * nie nach unten auf Rundenschild oder Mitte. Ist seitlich kein Platz, wartet sie, bis die Blase im Weg weg ist.
 */

/** Rahmen einer sichtbaren Blase und wann sie weg ist (performance.now) */
export interface Held {
  left: number;
  top: number;
  right: number;
  bottom: number;
  end: number;
}

/** Abstand zwischen zwei Blasen */
const GAP = 4;
/** Der Zipfel bleibt so weit innen, dass er nicht an der Rundung hängt (Radius 14) */
const TAIL = 14;
/** Rand zum Bildschirm wie in bubble.ts */
const EDGE = 8;

/**
 * Mitte einer Blase der Breite `w` mit Oberkante `y0` und Höhe `h`: Wunschmitte `x`, Zipfel zeigt auf `cx`, die Blase
 * bleibt in der Spielfläche `area` (am PC ohne Seitenleiste). `ok` prüft jede verschobene Mitte noch einmal, denn die
 * Höhe wurde für die Wunschmitte gewählt, daneben hängen andere Schilder.
 * Ergebnis `x` (frei, notfalls seitlich verschoben, der Zipfel bleibt in der Blase) oder `until`: dann ist seitlich
 * kein Platz und die Blase wartet, bis alle Blasen im Weg weg sind.
 */
export function sideSpot(
  x: number,
  cx: number,
  w: number,
  y0: number,
  h: number,
  held: readonly Held[],
  area: { left: number; right: number },
  ok: (x: number) => boolean = () => true,
): { x: number } | { until: number } {
  const half = w / 2;
  const hits = (nx: number): Held[] =>
    held.filter(
      (q) => nx - half < q.right + GAP && nx + half > q.left - GAP && y0 < q.bottom + GAP && y0 + h > q.top - GAP,
    );
  const now = hits(x);
  if (!now.length) return { x };
  const lo = Math.max(area.left + EDGE + half, Math.min(x, cx - half + TAIL));
  const hi = Math.min(area.right - EDGE - half, Math.max(x, cx + half - TAIL));
  const free = held
    // Ein Hauch Luft, sonst scheitert eine Kandidatin mit Kommastellen an ihrer eigenen Kante
    .flatMap((q) => [q.left - GAP - half - 0.01, q.right + GAP + half + 0.01])
    .filter((nx) => nx >= lo && nx <= hi && !hits(nx).length && ok(nx))
    .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
  return free === undefined ? { until: Math.max(...now.map((q) => q.end)) } : { x: free };
}

/** Abstand unter der Kachel: 12 px, im Notfall 3, dann berührt nur der Zipfel die Pille */
const AIR = 12;
const AIR_MIN = 3;

/**
 * Oberkante einer Blase der Höhe `h` unter ihrer Kachel: `low` ist die tiefste Kante von Kacheln und Pillen über ihr,
 * `lim` die Grenze nach unten (Mitte, nächste Reihe, eigener Platz). `null`: Dazwischen ist zu wenig Platz.
 */
export function underTop(low: number, h: number, lim: number): number | null {
  const t = Math.min(low + AIR, lim - h);
  return t < low + AIR_MIN ? null : t;
}

/** Standzeit einer Blase und Dauer des Ausblendens (feedback.css, .bubble.out) */
export const BUBBLE_STAND = 2800;
export const BUBBLE_FADE = 300;
/** Höchstens so lange wartet eine Blase (Standzeit samt Ausblenden), danach verfällt sie */
export const BUBBLE_WAIT_MAX = BUBBLE_STAND + BUBBLE_FADE;
/** Gewartete Blasen kommen einzeln nach, mindestens so weit auseinander */
export const BUBBLE_RELEASE_GAP = 400;

/**
 * Wann eine wartende Blase es wieder versucht: wenn die Blasen im Weg weg sind (`until`), nie vor `last` plus Abstand
 * (der zuletzt vergebene Termin einer wartenden Blase). `null`: Die Blase im Weg geht erst nach `deadline`, oder vor
 * ihr warten schon drei andere, dann verfällt sie.
 */
export function releaseAt(until: number, last: number, deadline: number): number | null {
  const t = Math.max(until, last + BUBBLE_RELEASE_GAP);
  return until > deadline || t > deadline + 3 * BUBBLE_RELEASE_GAP ? null : t;
}
