/*
 * Englisch am Tisch: Chattext in der Sprache dieses Baus. Kurzsprüche (`ph`) und KI-Sprüche (`line`) reisen als
 * Kennung, der mitgeschickte Text gilt nur, solange die Texte hier noch fehlen. Freitext von Menschen bleibt, wie er ist.
 * Kommen die Texte nach, meldet `onChatTexts` das, damit der Verlauf sich neu zeichnet (Befund F1).
 */
import { botLineText, linesGame, loadLines } from '../bots/lines';
import { loadTaunts } from './taunt-pots';
import { phraseTier } from '../game/cosmetics';
import type { LogEntry } from '../game/types';

type Chat = Pick<Extract<LogEntry, { k: 'chat' }>, 'text' | 'ph' | 'line'>;

/** Texte der Kurzsprüche, nachgeladen (src/content/texts/quick.ts ist nicht im Einstieg) */
let phr: Readonly<Record<string, string>> | null = null;
let wait: Promise<void> | null = null;
let ready: (() => void) | null = null;
const potsAsked = new Set<string>();

/** Rückruf, sobald nachgeladene Chattexte da sind (die Oberfläche zeichnet dann den Verlauf neu) */
export const onChatTexts = (fn: () => void): void => void (ready = fn);

/** Lädt die Kurzspruch-Texte höchstens einmal, ein Fehler gibt den nächsten Versuch frei */
export function loadChatTexts(): Promise<void> {
  wait ??= import('./texts/quick').then(
    (m) => {
      phr = m.PHRASES;
      ready?.();
    },
    (e: unknown) => {
      wait = null;
      throw e;
    },
  );
  return wait;
}

export function chatText(e: Chat): string {
  if (e.ph) {
    if (!phr) void loadChatTexts().catch(() => {});
    return phr && Object.hasOwn(phr, e.ph) ? phr[e.ph] : e.text;
  }
  const t = botLineText(e.line);
  const g = linesGame(e.line ?? '');
  if (e.line && t === undefined && !potsAsked.has(g)) {
    potsAsked.add(g);
    // Töpfe und Sprüche nachgeladener Spiele laden getrennt nach: gemeldet wird, wenn beide durch sind. Gescheitertes lädt erst beim
    // nächsten Zeichnen neu, deshalb erst melden, dann freigeben (sonst stößt das Neuzeichnen sofort wieder an)
    void Promise.allSettled([loadTaunts(), loadLines(g)]).then((r) => {
      ready?.();
      if (r.some((x) => x.status === 'rejected')) potsAsked.delete(g);
    });
  }
  return t ?? e.text;
}

/**
 * Chattext für den Verlauf, schon maskiert: Ein Kurzspruch mit Seltenheit trägt sie gleich als Attribut, die Farbe
 * kommt mit dem CSS nach (table/phrase.css im Stück cosm-pics), ohne dass der Verlauf neu zeichnen muss
 */
export function chatHTML(e: Chat, esc: (s: string) => string): string {
  const r = phraseTier(e.ph);
  const html = esc(chatText(e));
  return r ? `<span class="ph" data-r="${r}">${html}</span>` : html;
}
