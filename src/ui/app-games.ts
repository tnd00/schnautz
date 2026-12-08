/*
 * Spielauswahl in der App: Neue Spiele kommen nur mit einem Update aus dem App Store, ihr Code darf vorher schon
 * nachgeladen sein. Eigenes Modul, damit die nachgeladenen App-Stücke (src/native) Spielregister und Speicher nicht
 * mitziehen, sonst legt Vite sie in ein eigenes, vorab geladenes Stück.
 */
import { APP_VERSION, cmpVersion } from '../content/version';
import { GAME_SINCE, GAMES } from '../game/games';
import type { GameKind } from '../game/types';
import { isApp } from './native';
import { LS } from './storage';

/**
 * Spiele, die eine App mit der nativen Version `native` anbieten darf: nur die, die es damals schon gab (GAME_SINCE).
 * Neue Spiele kommen so nur mit einem Update aus dem App Store, ihr Code darf vorher schon nachgeladen sein.
 */
export const gamesFor = (native: string): readonly GameKind[] =>
  native ? GAMES.filter((g) => cmpVersion(GAME_SINCE[g], native) <= 0) : GAMES;

/** Native Version der installierten App, gemerkt für den ersten Aufbau. Beim ersten Start läuft der eingebaute Stand. */
let nativeVer = '';
export function setNativeVersion(v: string): void {
  nativeVer = v;
  LS.set('native', v);
}

/**
 * Spiele zur Auswahl auf Startseite, in der Lobby und in der Liste offener Tische: im Browser die, die es in dieser
 * Version schon gibt (ein Spiel im Bau hat ein späteres GAME_SINCE und bleibt versteckt), in der App nach ihrer nativen
 * Version. Der Dev-Schalter `schnautz:allgames` zeigt alle, auch Spiele im Bau.
 */
export const offeredGames = (): readonly GameKind[] =>
  LS.get('allgames', false)
    ? GAMES
    : gamesFor(isApp() ? nativeVer || LS.get('native', '') || APP_VERSION : APP_VERSION);
