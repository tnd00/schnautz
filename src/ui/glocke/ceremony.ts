/* Drehbuch der Zeremonie von Klingelstreich: Gekrönt wird, wer am meisten hat. Ohne DOM */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import glTaunts from '../../content/taunts/glocke.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, glTaunts.screen);

export const glPlan: Stage = {
  kind: 'crown',
  endKind: 'glend',
  // Vor `glend` steht nur der letzte Haufen, und der ist längst zu sehen
  doneKind: null,
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  // shortcut: geliehen von Rommé, für den Sieg gab es noch keine Auswahl
  sfx: 'jwin_rm',
  taunts: { self: 'glWinSelf', other: 'glWinOther' },
  leadMs: 1400,
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.glocke?.wins),
};
