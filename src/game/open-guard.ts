/*
 * Wächter für offene Tische (2.16): Kurzsprüche, Namensfilter und Sperren liegen im nachgeladenen Stück src/open und
 * melden sich hier an. Solange keiner da ist, lehnt ein offener Tisch freien Text ab und lässt sich nicht einschalten
 * (act). Der Gastgeber wartet beim hello auf das Stück (hostMsg).
 */
import type { Reject } from './reject';
import type { Player, State } from './types';

export interface OpenGuard {
  /** Eine Phrase, die dieser Platz hat (W63: frei oder aus seiner Liste)? */
  chat(text: string, p: Player): boolean;
  /** Kommen alle Namen am Tisch durch den Filter (vor dem Einschalten)? */
  names(st: State): boolean;
  /** Beitritt an offenem Tisch: Name, gesperrte und blockierte Geräte. null heißt willkommen */
  hello(st: State, name: string, dh: string | undefined): Reject | null;
}

let guard: OpenGuard | null = null;

export const setOpenGuard = (g: OpenGuard | null): void => void (guard = g);
export const openGuard = (): OpenGuard | null => guard;
