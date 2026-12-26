/*
 * Stück Schocken: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse ein.
 * Regeln in src/game/schocken.ts, KI in src/bots/schocken.ts, der Tisch in ./table.ts, was er zeigt und erlaubt in
 * ./logic.ts, Eingabe in ./input.ts, Wurf und Lüften in ./fx.ts, Ansagen in ./say.ts, dazu Lage, Ergebnisblatt und
 * Zeremonie. Becher und Würfel teilt es sich mit Pasch (../pasch/cup.ts, dice3d.ts, skin.ts, table/dice.css).
 */
import '../../styles/table/tokens-dice.css';
import '../../styles/table/dice.css';
import '../../styles/table/schocken.css';
import { registerDrop } from '../../game/drop';
import { scDrop } from '../../game/drop/schocken';
import { registerLogic } from '../../game/lazy-games';
import { scLogic } from '../../game/schocken';
import { registerBot } from '../../bots/lazy';
import { botSchocken } from '../../bots/schocken';
import { loadLines } from '../../bots/lines';
import { registerUI } from '../game-ui';
import { cupShake, initCup, resetCup } from '../pasch/cup';
import { skinStop } from '../pasch/skin';
import { scPlan } from './ceremony';
import { scEffect, scFlights, scShow } from './fx';
import { scTap } from './input';
import { scReset, scSync } from './logic';
import { sayReset, scMotionEarly, scSays, scTurnHint } from './say';
import { scSheet } from './sheet';
import { scStatus } from './status';
import { scSpecBase } from './table';

registerLogic('schocken', scLogic);
registerDrop('schocken', scDrop);
registerBot('schocken', botSchocken);
void loadLines('schocken').catch(() => {});
initCup();
scMotionEarly();

registerUI('schocken', {
  spec: { ...scSpecBase, status: scStatus, sheet: scSheet },
  effect: (c, e) => {
    if (!scSays(c, e)) scEffect(c, e);
  },
  plan: scPlan,
  tap: scTap,
  sync: scSync,
  show: scShow,
  flights: (prev, v, _snap, fresh) => {
    scFlights(prev, v, fresh);
    scTurnHint(v);
  },
  reset: () => {
    scReset();
    sayReset();
    resetCup();
    skinStop();
  },
  shake: cupShake,
});
