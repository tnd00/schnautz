/*
 * Was jedes Spiel am Tisch zeichnet (Plan 2.8 Abschnitt 8, geruest.md 3.3). Jedes Spiel ist seit Runde 4a ein
 * `NewTable` und liefert nur Modelle, die gemeinsamen Bausteine zeichnen.
 */
import { unreachable } from '../../game/games';
import type { GameKind, Player, View } from '../../game/types';
import { TABLE } from '../../content/texts/table';
import { dkSpec } from '../render/durak';
import type { Sheet } from '../render/result';
import { szSpec } from '../render/schnautz';
import { shSpec } from '../render/shithead';
import type { Status } from '../status';
import type { CenterModel, MeModel, MeOut, SeatModel } from './types';
import { App } from '../app';
import { esc, listJoin } from '../dom';
import { needUI } from '../game-ui';

/** Ein Spiel auf dem gemeinsamen Gerüst. Es gibt keine Punkteleiste mehr, Werte stehen in `SeatModel.value`. */
export interface NewTable {
  /** Abzeichen am Namen in der Kopfzeile */
  badge: boolean;
  /** Wer ins Karussell geholt wird. layoutOpps liest das statt actorOf, Kino P7 setzt bei Durak den Verteidiger */
  actor(v: View): string | null;
  /**
   * Hält das Spiel die Anzeige gerade zurück (Schocken beim Lüften), dann die Ansicht, die zu sehen ist. Sonst nichts.
   * Uhr, Kachel „Du“ und Hinweis im Chat verrieten sonst vorher, wer als Nächstes dran ist
   */
  held?(v: View): View | null;
  /** Kachel eines Gegners, null lässt den Platz weg */
  seat(v: View, p: Player): SeatModel | null;
  center(v: View): CenterModel | null;
  /** Gleich nach dem Schreiben der Mitte, bevor irgendwer Maße liest */
  wrote?(center: HTMLElement): void;
  me(v: View): MeModel | MeOut | null;
  /** aus src/ui/status.ts, renderTable liest daraus Vorlesetext (sayStatus) und Knöpfe außer der Reihe (quick) */
  status(v: View): Status;
  /** aus src/ui/render/result.ts, render() ruft renderResult(v, spec.sheet(v)) */
  sheet(v: View): Sheet | null;
  /**
   * Ziehen an: true, sobald src/ui/<spiel>/drag.ts den Adapter exportiert. Der Adapter lädt mit dem Motor nach
   * (Muster oben in ./drag.ts), die Spec importiert ihn nie, sonst landet er im Einstieg.
   */
  drag: true | null;
  /** Nach dem Schreiben: fitHand, layoutSwapOpps */
  after?(v: View): void;
}

export type TableSpec = NewTable;

/** Hat dieser Platz schon gesetzt? Die KI setzt nie, auf sie wartet niemand */
const paidIn = (p: Player): boolean => p.ready || !!p.bot;

/** W124: Auf wen der Tisch noch wartet, wenn es nur noch einer oder zwei sind, sonst was gerade läuft. Klartext */
export function potText(v: View): string {
  const weg = v.players.filter((p) => !paidIn(p));
  if (!weg.length || weg.length > 2 || !v.players.some((p) => p.ready)) return TABLE.pot.sub;
  if (weg.some((p) => p.id === App.me)) return TABLE.pot.waitMe;
  return TABLE.pot.wait(listJoin(weg.map((p) => p.name)), weg.length);
}
export const potSay = (p: Player): string => (paidIn(p) ? TABLE.pot.done : TABLE.pot.seat);

/** W124: Tisch um Coins, bevor gegeben ist. Kein Spiel hat einen Stand, alle Plätze stehen leer da */
export const potSpec: NewTable = {
  badge: false,
  actor: () => null,
  seat: (_v, p) => ({
    ...{ id: p.id, name: p.name, marks: '', bot: !!p.bot, value: '', count: '', body: '' },
    tag: paidIn(p) && !p.bot ? { text: TABLE.pot.done, kind: 'done' } : null,
    ...{ st: p.online ? [] : ['offline'], aim: true, cls: ['sh'], say: p.bot ? '' : potSay(p) },
  }),
  center: () => ({ cap: TABLE.pot.cap, label: TABLE.pot.cap, stacks: [] }),
  me: (v) => ({ out: potText(v), cls: ['shme'] }),
  status: (v) => ({ main: TABLE.pot.cap, sub: esc(potText(v)), tone: 'calm' }),
  sheet: () => null,
  drag: null,
};

export const specFor = (v: Pick<View, 'game' | 'phase'>): TableSpec => (v.phase === 'pot' ? potSpec : specOf(v.game));

/** Spec je Spiel, liefert shSpec, dkSpec, cbSpec und szSpec aus den Render-Dateien. */
export function specOf(game: GameKind): TableSpec {
  switch (game) {
    case 'shithead':
      return shSpec;
    case 'durak':
      return dkSpec;
    case 'cabo':
      return needUI('cabo').spec;
    case 'schnautz':
      return szSpec;
    case 'pasch':
    case 'schocken':
    case 'romme':
      return needUI(game).spec;
    default:
      return unreachable(game);
  }
}
