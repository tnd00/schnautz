/*
 * Schnittstelle zwischen äußerem Rahmen und Kern (Plan Hub, Weg zu Variante B). Der äußere Rahmen (Hub, offene Tische,
 * später Lobby, Menü und Bögen) spricht mit Netz und Gastgeber nur hierüber: Befehle hinein, ein Stand heraus, beides
 * reines JSON. In einer Swift-Hülle wird daraus eine Brücke über WKScriptMessageHandler, ohne dass sich Kern oder Spiele
 * ändern. Neue Ordner für den Rahmen (src/frame) dürfen src/net und src/ui/app nicht direkt importieren (eslint.config.js).
 *
 * Bewusst schmal: nur, was es schon gibt. Wer mehr braucht, ergänzt hier einen Befehl, statt am Kern vorbei zu greifen.
 */
import type { Action, GameKind, View } from '../game/types';
import { dirAllowed, listTables, type OpenRow } from '../net/directory';
import { doAct } from '../net/dispatch';
import { guestStart } from '../net/guest';
import { hostNew, hostNewVsBots } from '../net/host';
import { App, type NetState, type Role } from '../ui/app';

/** Was der Rahmen tun lässt */
export type FrameCommand =
  /** Eigener Zug oder Lobby-Aktion, geprüft vom Gastgeber wie jeder andere Zug */
  | { t: 'act'; a: Action }
  /** Tisch aufmachen, auf Wunsch gleich mit KI-Plätzen für ein Spiel */
  | { t: 'host'; name: string; vsBots?: GameKind }
  /** Einem Tisch per Code beitreten */
  | { t: 'join'; code: string; name: string; pid: string; key?: string };

/** Was der Rahmen über den Tisch wissen darf */
export interface FrameState {
  role: Role;
  me: string;
  name: string;
  code: string;
  net: NetState;
  /** Ansicht des Tisches, wie sie der Gastgeber für diesen Platz schickt */
  view: View | null;
}

export function send(c: FrameCommand): void {
  switch (c.t) {
    case 'act':
      return doAct(c.a);
    case 'host':
      return c.vsBots ? hostNewVsBots(c.name, c.vsBots) : hostNew(c.name);
    case 'join':
      return guestStart(c.code, c.name, c.pid, c.key);
  }
}

export const frameState = (): FrameState => ({
  role: App.role,
  me: App.me,
  name: App.name,
  code: App.code,
  net: App.net,
  view: App.view,
});

export type { OpenRow };

/**
 * Offene Tische aus dem Verzeichnis, für die Vorschau auf der Startseite (src/frame/preview.ts). Fehler heißen leere
 * Liste. Gefiltert wird im Rahmen (visibleTables), denn Blockieren ist Sache des Geräts.
 */
export const openTables = (): Promise<OpenRow[]> => listTables();

/** Darf dieses Gerät das Verzeichnis fragen? Live-Seite und App, lokal nur mit `schnautz:dirtest` */
export const openTablesAllowed = (): boolean => dirAllowed();
