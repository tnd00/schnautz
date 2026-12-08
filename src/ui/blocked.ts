/*
 * Blockierte an offenen Tischen (2.16): Das Stück src/open setzt den Filter (Liste in src/open/blocked.ts), bis dahin
 * ist niemand stumm. Er gilt für Reaktionen, Würfe, Klänge und Sprüche in Effekten und Verlauf.
 */
import type { LogEntry, View } from '../game/types';

export let muted: (v: View, e: LogEntry) => boolean = () => false;
export const setMuted = (f: typeof muted): void => void (muted = f);
