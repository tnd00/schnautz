/*
 * Vibration nach Stufe (Plan 2.8 Abschnitt 8, gefuehl.md 3.9): drei Muster statt freier navigator.vibrate-Stellen,
 * nur bei eigenen Ereignissen (das entscheidet der Aufrufer), nur auf Android oder in der App, nur mit Schalter, immer
 * im try. In der App spielt der Motor des Geräts über Capacitor, das Stück dafür lädt erst beim ersten Stoß nach.
 */
import type { Level } from '../levels';
import { prefs } from '../prefs';
import { isApp } from '../native';

const PATTERN: Record<Level, number | number[]> = { small: 8, mid: 20, big: [30, 40, 60] };

/** Gibt es hier echte Vibration? iPhones kennen navigator.vibrate nicht, Rechner haben keinen Motor. */
export const canVibrate = (): boolean =>
  isApp() ||
  (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && /Android/i.test(navigator.userAgent));

/** Kurzer Stoß zur Stufe einer Meldung. */
export function haptic(tier: Level): void {
  if (!canVibrate() || !prefs().haptic) return;
  if (isApp()) {
    import('../../native/haptics').then((m) => m.nativeBuzz(tier)).catch(() => {});
    return;
  }
  try {
    navigator.vibrate(PATTERN[tier]);
  } catch {
    // Manche Browser verbieten Vibration ohne vorherige Geste
  }
}
