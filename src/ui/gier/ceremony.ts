/* Drehbuch der Zeremonie von Gier: Wer am wenigsten hat, ist der Krümel. Ohne DOM, damit Node-Tests es nutzen */
import { LOSER_MARK, LOSER_NAME } from '../../game/games';
import { num } from '../dom';
import type { Stage } from '../ceremony-plan';
import giTaunts from '../../content/taunts/gier.json' with { type: 'json' };
import { LAZY_SCREEN } from '../taunts';

// Töpfe für Zeremonie und Meldungen: kommen mit diesem Stück, nicht ins Einstiegsstück
Object.assign(LAZY_SCREEN, giTaunts.screen);

// shortcut: Klänge sind bei Rommé geliehen, bis assets eigene liefert
export const giPlan: Stage = {
  kind: 'shame',
  endKind: 'giend',
  doneKind: 'giscore',
  mark: LOSER_MARK.gier,
  what: LOSER_NAME.gier,
  tone: 'brown',
  palette: 'brown',
  sfx: 'jwin_rm',
  taunts: { self: 'giLoserSelf', other: 'giLoserOther', again: 'giLoserAgain' },
  // Erst liegt die letzte Karte da (giShowMs), dann kurz Luft, dann zieht die Bühne an
  leadMs: 900,
  count: (v, id) => num(v.players.find((p) => p.id === id)?.stats?.gier?.lost),
};
