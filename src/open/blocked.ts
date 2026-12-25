/*
 * Blockierte Geräte (2.16), gemerkt nur auf diesem Gerät. Ihre Reaktionen, Würfe, Klänge und Sprüche erscheinen hier
 * nicht mehr (muted in src/ui/blocked.ts, seit W34 an jedem Tisch), als Gastgeber eines offenen Tisches kommen sie
 * nicht mehr an den Tisch, ihre Tische fehlen in der Liste.
 * W18: Zu jeder Kennung steht der zuletzt gesehene Name in einem eigenen Schlüssel, die Liste bleibt wie in 2.16.
 */
import type { LogEntry, View } from '../game/types';
import { setMuted } from '../ui/blocked';
import { LS } from '../ui/storage';

const MAX = 200;

let list: string[] | null = null;
const read = (): string[] =>
  (list ??= [LS.get<unknown>('blocked', [])].flat().filter((x): x is string => typeof x === 'string'));

let names: Record<string, string> | null = null;
function readNames(): Record<string, string> {
  if (names) return names;
  const o = LS.get<unknown>('blockednames', {});
  const ok = o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : [];
  return (names = Object.fromEntries(ok.filter((e): e is [string, string] => typeof e[1] === 'string')));
}

/** Namen nur zu Kennungen, die noch in der Liste stehen */
function saveNames(): void {
  const keep = new Set(read());
  names = Object.fromEntries(Object.entries(readNames()).filter(([dh]) => keep.has(dh)));
  LS.set('blockednames', names);
}

export const isBlocked = (dh: string | undefined): boolean => !!dh && read().includes(dh);

/** `name`: so hieß die Person beim Blockieren. Ohne Namen bleibt ein schon gemerkter stehen */
export function blockDh(dh: string, name?: string): void {
  list = [...read().filter((x) => x !== dh), dh].slice(-MAX);
  LS.set('blocked', list);
  if (name) readNames()[dh] = name.slice(0, 40);
  saveNames();
}

/** Wieder freigeben (W9, nur über die Brücke zur App, src/native/bridge.ts) */
export function unblockDh(dh: string): void {
  list = read().filter((x) => x !== dh);
  LS.set('blocked', list);
  saveNames();
}

/** W18: Blockierte mit dem zuletzt gesehenen Namen, alte Einträge ohne Namen mit '' */
export const blockedList = (): { dh: string; name: string }[] =>
  read().map((dh) => ({ dh, name: readNames()[dh] ?? '' }));

/** Eine blockierte Kennung taucht unter neuem Namen auf: den merken */
function seen(dh: string, name: string): void {
  if (!name || readNames()[dh] === name) return;
  readNames()[dh] = name.slice(0, 40);
  saveNames();
}

const QUIET = new Set(['chat', 'emote', 'toss', 'sound']);

/** Stammt der Eintrag von jemandem, den ich blockiert habe? Nur Chat und Spaß, seit W34 an jedem Tisch. */
export function mutedEntry(v: View, e: LogEntry): boolean {
  if (!QUIET.has(e.k) || !e.p) return false;
  const p = v.players.find((x) => x.id === e.p);
  if (!p?.dh || !isBlocked(p.dh)) return false;
  seen(p.dh, p.name);
  return true;
}

// Der Filter gilt, sobald die Liste geladen ist (Startseite, Brücke, offene Tische), nicht erst am offenen Tisch
setMuted(mutedEntry);
