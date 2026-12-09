/*
 * Blockierte Geräte (2.16, offene Tische), gemerkt nur auf diesem Gerät. Ihre Reaktionen, Würfe, Klänge und Sprüche
 * erscheinen hier nicht mehr (muted in src/ui/blocked.ts), als Gastgeber kommen sie nicht mehr an den Tisch, ihre
 * Tische fehlen in der Liste.
 */
import type { LogEntry, View } from '../game/types';
import { LS } from '../ui/storage';

let list: string[] | null = null;
const read = (): string[] =>
  (list ??= LS.get<unknown[]>('blocked', []).filter((x): x is string => typeof x === 'string'));

export const isBlocked = (dh: string | undefined): boolean => !!dh && read().includes(dh);

export function blockDh(dh: string): void {
  list = [...read().filter((x) => x !== dh), dh].slice(-200);
  LS.set('blocked', list);
}

/** Wieder freigeben (W9, nur über die Brücke zur App, src/native/bridge.ts) */
export function unblockDh(dh: string): void {
  list = read().filter((x) => x !== dh);
  LS.set('blocked', list);
}

export const blockedList = (): string[] => [...read()];

const QUIET = new Set(['chat', 'emote', 'toss', 'sound']);

/** Stammt der Eintrag von jemandem, den ich blockiert habe? Nur an offenen Tischen, nur Chat und Spaß. */
export const mutedEntry = (v: View, e: LogEntry): boolean =>
  !!v.rules.open && QUIET.has(e.k) && !!e.p && isBlocked(v.players.find((p) => p.id === e.p)?.dh);
