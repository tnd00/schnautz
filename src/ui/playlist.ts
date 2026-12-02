/*
 * Rechnung der Musik-Playlist (music.ts), ohne DOM und Audio, damit sie sich testen lässt. Eine Playlist ist eine
 * Folge von Abschnitten (Stück × Durchgänge) in Sekunden. Die Stelle in der Playlist läuft durch alle Abschnitte und
 * beginnt danach von vorn.
 */

/** Rundungsfehler der Audio-Uhr, darunter gilt eine Stelle als Abschnittsende */
const EPS = 1e-6;

/** Welcher Abschnitt an Playlist-Stelle `pos` läuft und wie weit er ist */
export function where(spans: readonly number[], pos: number): { i: number; off: number } {
  const cycle = spans.reduce((s, x) => s + x, 0);
  let x = ((pos % cycle) + cycle) % cycle;
  for (let i = 0; i < spans.length; i++) {
    if (x < spans[i] - EPS) return { i, off: Math.max(0, x) };
    x -= spans[i];
  }
  return { i: 0, off: 0 };
}

/**
 * Nächster Wechsel einer laufenden Playlist: Die Stelle `from` erklang zur Audio-Zeit `at` (sie darf in der Zukunft
 * liegen, wenn ein Wechsel gerade geplant ist). Gerechnet wird vom Anker aus, nicht von jetzt, sonst wandert jeder
 * weitere Wechsel um die Planungszeit nach vorn. `end` ist das Ende des laufenden Abschnitts, das nächste Stück setzt
 * `xf` Sekunden davor ein (`when`) und läuft ab dort mit der Playlist-Stelle `next` (Anfang seines Abschnitts).
 */
export function nextSwitch(
  spans: readonly number[],
  now: number,
  at: number,
  from: number,
  xf: number,
): { i: number; ni: number; end: number; when: number; next: number } {
  const base = Math.max(now, at);
  const { i, off } = where(spans, from + (base - at));
  const left = spans[i] - off;
  const end = base + left;
  return { i, ni: (i + 1) % spans.length, end, when: end - xf, next: from + (base - at) + left };
}
