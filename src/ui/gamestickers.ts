/*
 * Spiel-Sticker: Zeichen, Neigung und weitere Namen der vier Spiele. Startseite und Lobby nutzen dieselben Zeichen
 * und Namen, damit ein Spiel überall gleich aussieht. Die Startseite neigt ihre Sticker kräftiger (start.css).
 */
import { GAME_INFO, GAMES, type GameInfo } from '../game/games';
import type { GameKind } from '../game/types';

const pickInfo = <K extends 'mark' | 'aka' | 'tilt'>(k: K): Readonly<Record<GameKind, GameInfo[K]>> =>
  Object.fromEntries(GAMES.map((g) => [g, GAME_INFO[g][k]])) as Record<GameKind, GameInfo[K]>;

/** Zeichen, weitere Namen und Neigung der Lobby-Karten kommen aus den Steckbriefen (src/content/games.json). */
export const MARK = pickInfo('mark');
export const AKA = pickInfo('aka');
export const TILT = pickInfo('tilt');

export const PEOPLE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
  '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0M16 4.8a3.2 3.2 0 0 1 0 6.4M18.2 13.6a6 6 0 0 1 2.8 5.9"/></svg>';
