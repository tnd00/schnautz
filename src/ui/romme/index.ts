/*
 * Stück Rommé: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein. Regeln in
 * src/game/romme.ts, KI in src/bots/romme.ts.
 */
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { RO_LOG, RO_REJECT } from '../../content/texts/romme';
import { registerLogic } from '../../game/lazy-games';
import { GAME_NAME } from '../../game/games';
import { roLogic } from '../../game/romme';
import type { View } from '../../game/types';
import { registerBot } from '../../bots/lazy';
import { botRomme } from '../../bots/romme';
import { loadLines } from '../../bots/lines';
import { H, hostCommit } from '../../net/host';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import { turnId } from '../helpers';
import '../render/legend-romme';
import { renderLog, resetLog } from '../render/log';
import { endMain, turnMain, type Status } from '../status';
import type { TableSpec } from '../table/spec';
import { roPlan } from './ceremony';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, RO_LOG);
Object.assign(REJECT_TEXT, RO_REJECT);
registerLogic('romme', roLogic);
registerBot('romme', botRomme);
void loadLines('romme').catch(() => {});

function status(v: View): Status {
  if (v.phase === 'over') return { main: endMain(v, !!App.zerHide), sub: '', tone: 'over' };
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  return { main: turnMain(v, cur), sub: '', tone: cur === App.me ? 'turn' : 'calm' };
}

/**
 * shortcut: Platzhalter ohne Karten, Knöpfe und Ergebnisblatt, bis der Entwurf für die Fläche gewählt ist. Bis dahin
 * bietet keine Version das Spiel an (`since` in games.json)
 */
const spec: TableSpec = {
  badge: false,
  actor: turnId,
  seat: (_v, p) => ({
    ...{ id: p.id, name: p.name, marks: '', bot: !!p.bot, value: '', count: '', body: '' },
    ...{ tag: null, st: p.online ? [] : ['offline'], aim: true, cls: ['sh'], say: '' },
  }),
  center: () => ({ cap: GAME_NAME.romme, label: GAME_NAME.romme, stacks: [] }),
  me: () => ({ out: '', cls: ['shme'] }),
  status,
  sheet: () => null,
  drag: null,
};

registerUI('romme', {
  spec,
  effect: (c, e) => {
    if (e.k === 'roend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: roPlan,
});

// Kam das Stück erst nach dem Tisch (Neuladen, das erste Laden scheiterte): Bis hier ging `ro` an niemanden hinaus
if (H.st?.game === 'romme') hostCommit();
// Und in der Lobby nach einer Partie fehlten dem Verlauf die Sätze
if (App.view?.phase === 'lobby') {
  resetLog();
  renderLog(App.view);
}
