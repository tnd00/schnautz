/*
 * Drehbuch der Schocken-Zeremonie: die Person, die verliert, bekommt den Titel wie bei Shithead und Durak. Davor läuft
 * das letzte Lüften (SC_LIFT_MS), revealDelayOf rechnet es über `leadMs` ein. Ohne DOM, damit Node-Tests es nutzen.
 */
import { LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';

/** Lüften mit allen Bechern, Deckel wandern, alles liegt */
export const SC_LIFT_MS = 5200;

export const scPlan: Stage = {
  kind: 'shame',
  endKind: 'scend',
  doneKind: null,
  mark: '🎩',
  what: LOSER_NAME.schocken,
  tone: 'brown',
  palette: 'brown',
  // shortcut: Jingle von Durak, bis die Klänge aus dem Swift-Repo (Zweig klaenge-spiele) hier sind
  sfx: 'jlose_dk',
  taunts: { self: 'scLoserSelf', other: 'scLoserOther', again: 'scLoserAgain' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.schocken?.lost),
  leadMs: SC_LIFT_MS,
};
