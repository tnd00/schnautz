/*
 * Englisch am Tisch: Chattext in der Sprache dieses Baus. Kurzsprüche (`ph`) und KI-Sprüche (`line`) reisen als
 * Kennung, der mitgeschickte Text gilt nur, solange die Texte hier noch fehlen. Freitext von Menschen bleibt, wie er ist.
 */
import { botLineText } from '../bots/lines';
import type { LogEntry } from '../game/types';

type Chat = Pick<Extract<LogEntry, { k: 'chat' }>, 'text' | 'ph' | 'line'>;

/** Texte der Kurzsprüche, nachgeladen (src/content/texts/quick.ts ist nicht im Einstieg) */
let phr: Readonly<Record<string, string>> | null = null;
let asked = false;

export function chatText(e: Chat): string {
  if (e.ph) {
    if (!phr && !asked) {
      asked = true;
      void import('./texts/quick').then(
        (m) => (phr = m.PHRASES),
        () => (asked = false),
      );
    }
    return phr && Object.hasOwn(phr, e.ph) ? phr[e.ph] : e.text;
  }
  return botLineText(e.line) ?? e.text;
}
