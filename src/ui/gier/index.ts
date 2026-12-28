/*
 * Stück Gier: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Texte in ihre Verzeichnisse ein. Regeln in
 * src/game/gier.ts, Karten in src/game/gier-karten.ts, KI in src/bots/gier.ts. Der Tisch steht in den Dateien daneben.
 */
import '../../styles/table/tokens-rows.css';
import '../../styles/table/gier.css';
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { GI_LOG, GI_REJECT } from '../../content/texts/gier';
import { registerDrop } from '../../game/drop';
import { giDrop } from '../../game/drop/gier';
import { registerLogic } from '../../game/lazy-games';
import { giLogic } from '../../game/gier';
import { registerBot } from '../../bots/lazy';
import { botGier } from '../../bots/gier';
import { loadLines } from '../../bots/lines';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import type { TableSpec } from '../table/spec';
import { giPlan } from './ceremony';
import { giFlights, giMusic, giShow, giSnap, type GiSnap, giSync } from './fx';
import { giTap } from './input';
import { giReset } from './logic';
import { giSays } from './say';
import { giSheet } from './sheet';
import { giStatus } from './status';
import { giSpecBase } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, GI_LOG);
Object.assign(REJECT_TEXT, GI_REJECT);
registerLogic('gier', giLogic);
registerDrop('gier', giDrop);
registerBot('gier', botGier);
void loadLines('gier').catch(() => {});

const spec: TableSpec = { ...giSpecBase, status: giStatus, sheet: giSheet };

registerUI('gier', {
  spec,
  effect: (c, e) => {
    giSays(c, e);
    if (e.k === 'giend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.w) shitheadCeremony(c.v, e, c.seqd);
  },
  plan: giPlan,
  tap: giTap,
  sync: (_prev, v) => giSync(v),
  show: giShow,
  music: giMusic,
  snap: giSnap,
  flights: (prev, v, snap) => giFlights(prev, v, snap as GiSnap),
  reset: giReset,
});
