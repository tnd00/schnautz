/* Drehbuch der Mau-Mau-Zeremonie: Gekrönt wird, wer die wenigsten Punkte hat. Ohne DOM, damit Node-Tests es nutzen */
import { ZER_UI } from '../../content/texts/ui-core';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import mmTaunts from '../../content/taunts/maumau.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, mmTaunts.screen);

/** So lange klingt „Mau-Mau“ höchstens (auf Englisch jout_rm), erst danach kommen Pech oder Enthüllung */
export const MM_OUT_MS = 2240;

export const mmPlan: Stage = {
  kind: 'crown',
  endKind: 'mmend',
  doneKind: 'mmscore',
  mark: '👑',
  what: ZER_UI.what.schnautz,
  tone: 'gold',
  palette: 'party',
  sfx: 'jwin_mm',
  taunts: { self: 'mmWinSelf', other: 'mmWinOther' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.maumau?.wins),
  leadMs: MM_OUT_MS,
};
