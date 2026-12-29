/* Drehbuch der Bunt-Zeremonie: Gekrönt wird, wer die wenigsten Punkte hat. Ohne DOM, damit Node-Tests es nutzen */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import buTaunts from '../../content/taunts/bunt.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, buTaunts.screen);

/** So lange klingt „Alles weg“ höchstens, erst danach kommen Pech oder Enthüllung */
export const BU_OUT_MS = 2240;

export const buPlan: Stage = {
  kind: 'crown',
  endKind: 'buend',
  doneKind: 'buscore',
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  sfx: 'jwin_rm',
  taunts: { self: 'buWinSelf', other: 'buWinOther' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.bunt?.wins),
  leadMs: BU_OUT_MS,
};
