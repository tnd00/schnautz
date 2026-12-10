/*
 * Blockierte (2.16, seit W34 an jedem Tisch): src/open/blocked.ts setzt den Filter beim Laden der Liste, bis dahin
 * ist niemand stumm. Er gilt für Reaktionen, Würfe, Klänge und Sprüche in Effekten und Verlauf.
 */
import type { LogEntry, View } from '../game/types';

export let muted: (v: View, e: LogEntry) => boolean = () => false;
export const setMuted = (f: typeof muted): void => void (muted = f);
