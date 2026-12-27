/*
 * Stück Mau-Mau: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI, Frist und Oberfläche in ihre Verzeichnisse ein.
 * Regeln in src/game/maumau.ts, KI in src/bots/maumau.ts, die Frist fürs Rufen in src/net/mau.ts.
 */
import '../../styles/table/maumau.css';
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { MM_LOG, MM_REJECT } from '../../content/texts/maumau';
import { registerDrop } from '../../game/drop';
import { mmDrop } from '../../game/drop/maumau';
import { registerLogic } from '../../game/lazy-games';
import { mmLogic } from '../../game/maumau';
import { registerBot } from '../../bots/lazy';
import { botMaumau } from '../../bots/maumau';
import { loadLines } from '../../bots/lines';
import { H, hostCommit } from '../../net/host';
import '../../net/mau';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { isMobile } from '../dom';
import { registerUI } from '../game-ui';
import { renderLog, resetLog } from '../render/log';
import { fitHand } from '../table/hand';
import type { TableSpec } from '../table/spec';
import { mmPlan } from './ceremony';
import { mmFlights, mmSnap, type MmSnap } from './flights';
import { mmAway, mmTap } from './input';
import { mmReset } from './logic';
import { mmSays } from './say';
import { mmSheet } from './sheet';
import { mmStatus } from './status';
import { mmSpecBase } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, MM_LOG);
Object.assign(REJECT_TEXT, MM_REJECT);
registerLogic('maumau', mmLogic);
registerDrop('maumau', mmDrop);
registerBot('maumau', botMaumau);
void loadLines('maumau').catch(() => {});

const spec: TableSpec = { ...mmSpecBase, status: mmStatus, sheet: mmSheet };

registerUI('maumau', {
  spec,
  effect: (c, e) => {
    mmSays(c, e);
    if (e.k === 'mmend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: mmPlan,
  tap: mmTap,
  away: mmAway,
  snap: mmSnap,
  flights: (prev, v, snap, fresh) => mmFlights(prev, v, snap as MmSnap, fresh),
  reset: mmReset,
});

// Drehen oder die Leisten von Safari ändern die Größe ohne neues Zeichnen
if (typeof window !== 'undefined')
  window.addEventListener('resize', () => {
    // Wie in events.ts: Die Tastatur ändert am Handy beim Tippen ständig die Höhe
    if (isMobile() && document.activeElement?.matches('input, textarea')) return;
    if (App.view?.game === 'maumau' && App.view.phase !== 'lobby') fitHand();
  });

// Kam das Stück erst nach dem Tisch (Neuladen, das erste Laden scheiterte): Bis hier ging `mm` an niemanden hinaus
if (H.st?.game === 'maumau') hostCommit();
// Und in der Lobby nach einer Partie fehlten dem Verlauf die Sätze
if (App.view?.phase === 'lobby') {
  resetLog();
  renderLog(App.view);
}
