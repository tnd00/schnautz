/*
 * Stück Bunt: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI, Frist und Oberfläche in ihre Verzeichnisse ein.
 * Regeln in src/game/bunt.ts, KI in src/bots/bunt.ts, die Frist fürs Rufen in src/net/bunt.ts.
 */
import '../../styles/table/bunt.css';
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { BU_LOG, BU_REJECT } from '../../content/texts/bunt';
import { registerDrop } from '../../game/drop';
import { buDrop } from '../../game/drop/bunt';
import { registerLogic } from '../../game/lazy-games';
import { buLogic } from '../../game/bunt';
import { registerBot } from '../../bots/lazy';
import { botBunt } from '../../bots/bunt';
import { loadLines } from '../../bots/lines';
import { H, hostCommit } from '../../net/host';
import '../../net/bunt';
import { App } from '../app';
import { OWN } from '../cards';
import { shitheadCeremony } from '../ceremony';
import { isMobile } from '../dom';
import { registerUI } from '../game-ui';
import { renderLog, resetLog } from '../render/log';
import { fitHand } from '../table/hand';
import type { TableSpec } from '../table/spec';
import { buPlan } from './ceremony';
import { buFace } from './face';
import { buFlights, buSnap, type BuSnap } from './flights';
import { buAway, buTap } from './input';
import { buReset } from './logic';
import { buSays } from './say';
import { buSheet } from './sheet';
import { buStatus } from './status';
import { buSpecBase } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Karten und Sätzen
OWN.face = buFace;
Object.assign(LOG, BU_LOG);
Object.assign(REJECT_TEXT, BU_REJECT);
registerLogic('bunt', buLogic);
registerDrop('bunt', buDrop);
registerBot('bunt', botBunt);
void loadLines('bunt').catch(() => {});

const spec: TableSpec = { ...buSpecBase, status: buStatus, sheet: buSheet };

registerUI('bunt', {
  spec,
  effect: (c, e) => {
    buSays(c, e);
    if (e.k === 'buend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.w) shitheadCeremony(c.v, e);
  },
  plan: buPlan,
  tap: buTap,
  away: buAway,
  snap: buSnap,
  flights: (prev, v, snap, fresh) => buFlights(prev, v, snap as BuSnap, fresh),
  reset: buReset,
});

// Drehen oder die Leisten von Safari ändern die Größe ohne neues Zeichnen
if (typeof window !== 'undefined')
  window.addEventListener('resize', () => {
    // Wie in events.ts: Die Tastatur ändert am Handy beim Tippen ständig die Höhe
    if (isMobile() && document.activeElement?.matches('input, textarea')) return;
    if (App.view?.game === 'bunt' && App.view.phase !== 'lobby') fitHand();
  });

// Kam das Stück erst nach dem Tisch (Neuladen, das erste Laden scheiterte): Bis hier ging `bu` an niemanden hinaus
if (H.st?.game === 'bunt') hostCommit();
// Und in der Lobby nach einer Partie fehlten dem Verlauf die Sätze
if (App.view?.phase === 'lobby') {
  resetLog();
  renderLog(App.view);
}
