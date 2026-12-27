/*
 * Legende neben dem Tisch. Was darin steht (render/legend.ts), lädt im Leerlauf (lazy.ts) oder spätestens am Tisch
 * nach, bis dahin bleibt der Platz leer.
 */
import type { View } from '../game/types';
import { App } from './app';
import { $, isMobile } from './dom';
import { fitDesktop } from './fit';
import { LS } from './storage';

type Legend = typeof import('./render/legend');
let L: Legend | null = null;
let loading: Promise<void> | null = null;
let failedAt = 0;
/** Nach einem Fehler so lange kein neuer Versuch, wie in pics.ts */
const RETRY_MS = 30_000;
let lastKey: string | null = null;

/** Lädt das Stück gerade still? Dann lädt ein Fehler die Seite nicht neu (vite:preloadError in main.ts) */
export const legendLoading = (): boolean => !!loading && !L;

export function loadLegend(): Promise<void> {
  if (L || Date.now() - failedAt < RETRY_MS) return Promise.resolve();
  loading ??= import('./render/legend').then(
    (m) => {
      L = m;
      const v = App.view;
      if (!v || v.phase === 'lobby') return;
      renderLegend(v);
      fitDesktop();
    },
    () => {
      loading = null;
      failedAt = Date.now();
    },
  );
  return loading;
}

/** Am Desktop standardmäßig an, mobil standardmäßig zu. */
export function legendOn(mobile: boolean): boolean {
  const x = LS.get<boolean | null>(mobile ? 'legendM' : 'legend', null);
  return x == null ? !mobile : x;
}

/** Zeichnet die Legende nur neu, wenn sich Spiel, Regeln, Schalter oder Bildschirmbreite geändert haben. */
export function renderLegend(v: View, force = false): void {
  if (!L) {
    // Der Verlauf steht darunter und rutschte beim Nachladen weg, deshalb kommen beide zusammen
    const side = $('#legend').parentElement!;
    side.style.visibility = 'hidden';
    void loadLegend().then(() => (side.style.visibility = ''));
    return;
  }
  const mobile = isMobile();
  // Die Legende hängt nur vom Spiel und seinen Regeln ab
  const key = v.game + JSON.stringify(v.rules) + legendOn(mobile) + mobile;
  if (!force && lastKey === key) return;
  lastKey = key;
  $('#legend').innerHTML = L.legendHTML(v, mobile, legendOn(mobile));
}

export function resetLegend(): void {
  lastKey = null;
}
