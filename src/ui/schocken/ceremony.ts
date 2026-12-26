/*
 * Drehbuch der Schocken-Zeremonie: die Person, die verliert, bekommt den Titel wie bei Shithead und Durak. Davor läuft
 * das letzte Lüften, revealDelayOf rechnet es mit scShowMs ein. Ohne DOM, damit Node-Tests es nutzen.
 */
import { LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';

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
  // Nach dem Lüften kurz Luft, dann zieht die Bühne an
  leadMs: 900,
};
