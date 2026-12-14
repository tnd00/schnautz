/*
 * Wächter für offene Tische (2.16): Kurzsprüche, Namensfilter und Sperren liegen im nachgeladenen Stück src/open und
 * melden sich hier an. Solange keiner da ist, lehnt ein offener Tisch freien Text ab und lässt sich nicht einschalten
 * (act). Der Gastgeber wartet beim hello auf das Stück (hostMsg).
 */
import type { Reject } from './reject';
import type { Player, Rules, State } from './types';

/**
 * W66, W70: Solange ein Fremder (`Player.stranger`) als Mensch am offenen Tisch sitzt, bleibt er offen. Abgeleitet,
 * nie gespeichert: Geht der Fremde, wird er entfernt oder spielt als KI weiter, geht zumachen wieder. Für State und
 * View gleich, `viewFor` schreibt es als `rules.locked` in die Ansicht (an die App als `openLocked`).
 */
export const strangerSits = (t: { rules: Rules; players: readonly Player[] }): boolean =>
  !!t.rules.open && t.players.some((p) => p.stranger && !p.bot);

export interface OpenGuard {
  /** Eine Phrase, die dieser Platz hat (W63: frei oder aus seiner Liste)? */
  chat(text: string, p: Player): boolean;
  /** Text eines Kurzspruchs in der Sprache des Gastgebers, undefined für unbekannte Namen */
  phrase(name: string): string | undefined;
  /** Kommen alle Namen am Tisch durch den Filter (vor dem Einschalten)? */
  names(st: State): boolean;
  /** Beitritt an offenem Tisch: Name, gesperrte und blockierte Geräte. null heißt willkommen */
  hello(st: State, name: string, dh: string | undefined): Reject | null;
}

let guard: OpenGuard | null = null;

export const setOpenGuard = (g: OpenGuard | null): void => void (guard = g);
export const openGuard = (): OpenGuard | null => guard;
