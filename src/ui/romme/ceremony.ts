/* Drehbuch der Rommé-Zeremonie: Gekrönt wird, wer die wenigsten Punkte hat. Ohne DOM, damit Node-Tests es nutzen */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import roTaunts from '../../content/taunts/romme.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, roTaunts.screen);

/** So lange klingt „ausgemacht“ (jout_rm), erst danach kommen Pech oder Enthüllung */
export const RO_OUT_MS = 2240;

export const roPlan: Stage = {
  kind: 'crown',
  endKind: 'roend',
  doneKind: 'roscore',
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  sfx: 'jwin_rm',
  taunts: { self: 'roWinSelf', other: 'roWinOther' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.romme?.wins),
  leadMs: RO_OUT_MS,
};
