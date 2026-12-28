/* Drehbuch der Zeremonie von Gier: Gekrönt wird, wer am meisten hat. Ohne DOM, damit Node-Tests es nutzen */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import giTaunts from '../../content/taunts/gier.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';
import { giRest, KLANG } from './klang';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, giTaunts.screen);

export const giPlan: Stage = {
  kind: 'crown',
  endKind: 'giend',
  doneKind: 'giscore',
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  sfx: KLANG.sieg,
  rest: giRest,
  taunts: { self: 'giWinSelf', other: 'giWinOther' },
  // Erst liegt die letzte Karte da (giShowMs), dann kurz Luft, dann zieht die Bühne an
  leadMs: 900,
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.gier?.wins),
};
