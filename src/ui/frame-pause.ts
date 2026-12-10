/*
 * Rahmen offen (W11): Liegt ein Menü oder Bogen der App über dem Tisch, pausiert nur Lokales. Keine Gesten (Ziehen,
 * Becher, Schütteln, Halten bei Spicker) und keine Hinweise am Tisch (Würfel-, Passen- und Spicker-Hinweise, Ticken
 * der eigenen Uhr). Die Uhr selbst läuft weiter, Meldungen aus dem Verlauf auch. Beim Schließen wird nichts
 * nachgeholt: Wer pausiert, prüft `frameOpen()` erst im Moment, in dem er etwas zeigen würde. Laufende Gesten brechen
 * beim Öffnen über `onFrame` ab. Gesetzt nur von der Brücke (`{t:'frame', open}`).
 */
const F = { open: false };
const fns = new Set<(open: boolean) => void>();

/** Liegt gerade ein Rahmen der App über dem Tisch? */
export const frameOpen = (): boolean => F.open;

/** Brücke: Rahmen auf oder zu. Hörer laufen nur bei einem Wechsel. */
export function setFrameOpen(open: boolean): void {
  if (open === F.open) return;
  F.open = open;
  for (const fn of fns) fn(open);
}

/** Bei jedem Wechsel benachrichtigen (Gesten brechen beim Öffnen ab). Gibt das Abmelden zurück. */
export function onFrame(fn: (open: boolean) => void): () => void {
  fns.add(fn);
  return () => fns.delete(fn);
}
