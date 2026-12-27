/* Drehbuch der Mau-Mau-Zeremonie: Wer die meisten Punkte hat, ist der Hamster. Ohne DOM, damit Node-Tests es nutzen */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import mmTaunts from '../../content/taunts/maumau.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, mmTaunts.screen);

// shortcut: Klänge sind bei Rommé geliehen, bis assets eigene liefert. Dann auch diese Länge anpassen
/** So lange klingt „Mau-Mau“ (jout_rm), erst danach kommen Pech oder Enthüllung */
export const MM_OUT_MS = 2240;

export const mmPlan: Stage = {
  kind: 'shame',
  endKind: 'mmend',
  doneKind: 'mmscore',
  mark: LOSER_MARK.maumau,
  what: LOSER_NAME.maumau,
  tone: 'brown',
  palette: 'brown',
  sfx: 'jwin_rm',
  taunts: { self: 'mmLoserSelf', other: 'mmLoserOther', again: 'mmLoserAgain' },
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.maumau?.lost),
  leadMs: MM_OUT_MS,
};
