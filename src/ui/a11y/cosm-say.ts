/*
 * Ansagen für VoiceOver, wenn andere am Tisch Reaktionen, Klänge oder Würfe schicken (Kosmetik eingeschlossen). Leise
 * wie der Chat (Rang info). Lädt beim ersten solchen Ereignis nach (toss.ts, effects.ts, soundboard.ts), damit im
 * Einstiegsstück Platz bleibt. Auf den Knöpfen liest VoiceOver die Emojis selbst, nur das Feuerwerk (ein Bild) hat dort
 * einen Namen (emoteName in toss.ts).
 */
import type { TossItem } from '../../game/types';
import { App } from '../app';
import { SOUND_META } from '../soundboard';
import { TOSS_TEXT } from '../toss';
import { say } from './say';

export const COSM_SAY = {
  emote: (name: string, what: string) => `${name} reagiert mit ${what}`,
  firework: (name: string) => `${name} zündet ein Feuerwerk`,
  sound: (name: string, what: string) => `${name} spielt ${what}`,
} as const;

/** Sprechende Namen der Emotes (EMOTES_ALL) für die Ansage, „reagiert mit Lachtränen“ statt eines Zeichens */
export const EMOTE_NAME: Readonly<Record<string, string>> = {
  '😂': 'Lachtränen',
  '🫵': 'Fingerzeig',
  '🤡': 'Clown',
  '💩': 'Kackhaufen',
  '🔥': 'Feuer',
  '😭': 'Heulen',
  '👏': 'Applaus',
  '🙈': 'Nicht hinsehen',
  '🤝': 'Handschlag',
  '🙏': 'Bitte',
  '🥳': 'Party',
  '😎': 'Cool',
  '🫠': 'Dahinschmelzen',
  '🤯': 'Kopf explodiert',
  '🦄': 'Einhorn',
  feuerwerk: 'Feuerwerk',
};

export const emoteSay = (e: string): string => EMOTE_NAME[e] ?? e;

const nameOf = (pid: string): string => App.view?.players.find((p) => p.id === pid)?.name ?? '';

/** Treffer-Satz für jemand anderen: „wirft eine Tomate auf dich“ wird „wirft eine Tomate auf Kalle“. Der Name als
 * Funktion, sonst läse replace ein $& oder $' im Namen als Ersatzmuster */
export const tossHitOn = (item: TossItem, name: string): string =>
  TOSS_TEXT[item].hit.replace(/\b(dich|dir)\b/, () => name);

/** Reaktion eines anderen (eigene hat man selbst getippt) */
export function sayEmote(x: { p?: string; e: string }): void {
  const who = x.p && x.p !== App.me ? nameOf(x.p) : '';
  if (who) say(x.e === 'feuerwerk' ? COSM_SAY.firework(who) : COSM_SAY.emote(who, emoteSay(x.e)), 'info');
}

/** Wurf zwischen anderen. Treffer auf mich sagt toss.ts selbst (Rang mine), eigene Würfe hat man selbst getippt */
export function sayToss(x: { p?: string; item: TossItem; to: string }): void {
  if (!x.p || x.p === App.me || x.to === App.me) return;
  const [who, target] = [nameOf(x.p), nameOf(x.to)];
  if (who && target) say(`${who} ${tossHitOn(x.item, target)}`, 'info');
}

export function saySounds(list: readonly { p?: string; s: string }[]): void {
  for (const e of list) {
    // Eigene Klänge nicht ansagen, die hat man gerade selbst getippt
    const who = e.p && e.p !== App.me ? nameOf(e.p) : '';
    if (who && SOUND_META[e.s]) say(COSM_SAY.sound(who, SOUND_META[e.s].label), 'info');
  }
}
