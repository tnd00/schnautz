/*
 * Stück Pasch (Plan Hub): lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse
 * ein. Regeln und KI stehen in src/game/pasch.ts und src/bots/pasch.ts, der Tisch in ./table.ts, Eingabe in
 * ./input.ts, Würfe und Stechen in ./fx.ts, Lage in ./status.ts, Ergebnisblatt in ./sheet.ts, Zeremonie in
 * ./ceremony.ts. Die Würfel-Labels aller Designs (table/tokens-dice.css) und das Tisch-CSS (table/pasch.css) laden mit.
 */
import '../../styles/table/tokens-dice.css';
import '../../styles/table/pasch.css';
import { registerLogic } from '../../game/lazy-games';
import { paLogic } from '../../game/pasch';
import { registerBot } from '../../bots/lazy';
import { botPasch } from '../../bots/pasch';
import { registerUI } from '../game-ui';
import { paPlan } from './ceremony';
import { paEffect, paFlights, paSnap } from './fx';
import { paReset, paSync, paTap } from './input';
import { paSheet } from './sheet';
import { paStatus } from './status';
import { paSpecBase } from './table';

registerLogic('pasch', paLogic);

registerBot('pasch', botPasch);

registerUI('pasch', {
  spec: {
    ...paSpecBase,
    status: paStatus,
    sheet: paSheet,
  },
  effect: paEffect,
  plan: paPlan,
  tap: paTap,
  sync: paSync,
  snap: paSnap,
  flights: paFlights,
  reset: paReset,
});
