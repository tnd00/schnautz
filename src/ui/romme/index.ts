/*
 * Stück Rommé: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein. Regeln in
 * src/game/romme.ts, KI in src/bots/romme.ts.
 */
import '../../styles/table/romme.css';
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { RO_LOG, RO_REJECT } from '../../content/texts/romme';
import { registerDrop } from '../../game/drop';
import { roDrop } from '../../game/drop/romme';
import { registerLogic } from '../../game/lazy-games';
import { roLogic } from '../../game/romme';
import { registerBot } from '../../bots/lazy';
import { botRomme } from '../../bots/romme';
import { loadLines } from '../../bots/lines';
import { H, hostCommit } from '../../net/host';
import { App } from '../app';
import { isMobile } from '../dom';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import '../render/legend-romme';
import { renderLog, resetLog } from '../render/log';
import type { TableSpec } from '../table/spec';
import { roPlan } from './ceremony';
import { roFlights, roSnap, type RoSnap } from './flights';
import { roAway, roTap } from './input';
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

const spec: TableSpec = { ...roSpecBase, status: roStatus, sheet: roSheet };

registerUI('romme', {
  spec,
  effect: (c, e) => {
    roSays(c, e);
    if (e.k === 'roend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: roPlan,
  tap: roTap,
  away: roAway,
  snap: roSnap,
  flights: (prev, v, snap, fresh) => roFlights(prev, v, snap as RoSnap, fresh),
  reset: roReset,
});

// Drehen oder die Leisten von Safari ändern die Größe ohne neues Zeichnen
if (typeof window !== 'undefined')
  window.addEventListener('resize', () => {
    // Wie in events.ts: Die Tastatur ändert am Handy beim Tippen ständig die Höhe
    if (isMobile() && document.activeElement?.matches('input, textarea')) return;
    if (App.view?.game === 'romme' && App.view.phase !== 'lobby') spec.after?.(App.view);
  });

// Kam das Stück erst nach dem Tisch (Neuladen, das erste Laden scheiterte): Bis hier ging `ro` an niemanden hinaus
if (H.st?.game === 'romme') hostCommit();
// Und in der Lobby nach einer Partie fehlten dem Verlauf die Sätze
if (App.view?.phase === 'lobby') {
  resetLog();
  renderLog(App.view);
}
