/* Drehbuch der Rommé-Zeremonie: Wer die meisten Punkte hat, bekommt den Titel. Ohne DOM, damit Node-Tests es nutzen */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import roTaunts from '../../content/taunts/romme.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, roTaunts.screen);

export const roPlan: Stage = {
  kind: 'shame',
  endKind: 'roend',
  doneKind: 'roscore',
  mark: LOSER_MARK.romme,
  what: LOSER_NAME.romme,
  tone: 'brown',
  palette: 'brown',
  // shortcut: Jingle von Durak, bis Rommé einen eigenen hat
  sfx: 'jlose_dk',
  taunts: { self: 'roLoserSelf', other: 'roLoserOther', again: 'roLoserAgain' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.romme?.lost),
  leadMs: 900,
};
