/*
 * Stück Rausschmiss: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI, Netz und Texte in ihre Verzeichnisse ein.
 * Regeln in src/game/raus.ts, die drei Sekunden bis zum einzigen Zug in src/net/raus.ts.
 */
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { RA_LOG, RA_REJECT } from '../../content/texts/raus';
import { registerDrop } from '../../game/drop';
import { raDrop } from '../../game/drop/raus';
import { registerLogic } from '../../game/lazy-games';
import { raLogic } from '../../game/raus';
import { registerBot } from '../../bots/lazy';
import { loadLines } from '../../bots/lines';
import { botRaus } from '../../bots/raus';
import '../../net/raus';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import { raPlan } from './ceremony';
import { raShake, raTap } from './input';
import { raKlang, raSays } from './say';
import { raSheet } from './sheet';
import { raSpecBase, raStatus } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, RA_LOG);
Object.assign(REJECT_TEXT, RA_REJECT);
registerLogic('raus', raLogic);
registerBot('raus', botRaus);
registerDrop('raus', raDrop);
void loadLines('raus').catch(() => {});

registerUI('raus', {
  spec: { ...raSpecBase, status: raStatus, sheet: raSheet },
  effect: (c, e) => {
    raKlang(c, e);
    raSays(c, e);
    if (e.k === 'raend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: raPlan,
  tap: raTap,
  shake: raShake,
});
