/* Drehbuch der Zeremonie von Rausschmiss: Gekrönt wird, wer zuerst zu Hause ist. Ohne DOM */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import raTaunts from '../../content/taunts/raus.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, raTaunts.screen);

export const raPlan: Stage = {
  kind: 'crown',
  endKind: 'raend',
  doneKind: null,
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  // shortcut: geliehen von Rommé, bis der User einen Jingle gewählt hat
  sfx: 'jwin_rm',
  taunts: { self: 'raWinSelf', other: 'raWinOther' },
  leadMs: 1400,
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.raus?.wins),
};
