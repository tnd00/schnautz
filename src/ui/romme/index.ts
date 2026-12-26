/*
 * Stück Rommé: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein. Regeln in
 * src/game/romme.ts, KI in src/bots/romme.ts.
 */
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { RO_LOG, RO_REJECT } from '../../content/texts/romme';
import { registerDrop } from '../../game/drop';
import { roDrop } from '../../game/drop/romme';
import { registerLogic } from '../../game/lazy-games';
import { GAME_NAME } from '../../game/games';
import { roLogic } from '../../game/romme';
import { registerBot } from '../../bots/lazy';
import { botRomme } from '../../bots/romme';
import { loadLines } from '../../bots/lines';
import { H, hostCommit } from '../../net/host';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import '../render/legend-romme';
import { renderLog, resetLog } from '../render/log';
import type { TableSpec } from '../table/spec';
import { roPlan } from './ceremony';
import { roReset } from './logic';
import { roSays } from './say';
import { roSheet } from './sheet';
import { roStatus } from './status';
import { roSpecBase } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, RO_LOG);
Object.assign(REJECT_TEXT, RO_REJECT);
registerLogic('romme', roLogic);
registerDrop('romme', roDrop);
registerBot('romme', botRomme);
void loadLines('romme').catch(() => {});

// shortcut: Mitte und eigene Hand zeichnet der Web-Tisch noch nicht, bis dahin bietet keine Version das Spiel an
const spec: TableSpec = {
  ...roSpecBase,
  center: () => ({ cap: GAME_NAME.romme, label: GAME_NAME.romme, stacks: [] }),
  status: roStatus,
  sheet: roSheet,
};

registerUI('romme', {
  spec,
  effect: (c, e) => {
    roSays(c, e);
    if (e.k === 'roend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: roPlan,
  reset: roReset,
});

// Kam das Stück erst nach dem Tisch (Neuladen, das erste Laden scheiterte): Bis hier ging `ro` an niemanden hinaus
if (H.st?.game === 'romme') hostCommit();
// Und in der Lobby nach einer Partie fehlten dem Verlauf die Sätze
if (App.view?.phase === 'lobby') {
  resetLog();
  renderLog(App.view);
}
