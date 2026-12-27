/* Drehbuch der Zeremonie von Klingelstreich: Wer am wenigsten hat, ist der Fußabtreter. Ohne DOM */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import glTaunts from '../../content/taunts/glocke.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, glTaunts.screen);

export const glPlan: Stage = {
  kind: 'shame',
  endKind: 'glend',
  // Vor `glend` steht nur der letzte Haufen, und der ist längst zu sehen
  doneKind: null,
  mark: LOSER_MARK.glocke,
  what: LOSER_NAME.glocke,
  tone: 'brown',
  palette: 'brown',
  // shortcut: geliehen von Rommé, für den Sieg gab es noch keine Auswahl
  sfx: 'jwin_rm',
  taunts: { self: 'glLoserSelf', other: 'glLoserOther', again: 'glLoserAgain' },
  leadMs: 1400,
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.glocke?.lost),
};
