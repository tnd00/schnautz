/*
 * Stück Pasch (Plan Hub): lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse
 * ein. Regeln und KI stehen in src/game/pasch.ts und src/bots/pasch.ts (Stufe 1), der Tisch hier bleibt Platzhalter
 * bis Stufe 3. Die Würfel-Labels aller Designs laden mit (table/tokens-dice.css).
 */
import '../../styles/table/tokens-dice.css';
import { registerLogic } from '../../game/lazy-games';
import { paLogic } from '../../game/pasch';
import { registerBot } from '../../bots/lazy';
import { botPasch } from '../../bots/pasch';
import { registerUI } from '../game-ui';

registerLogic('pasch', paLogic);

registerBot('pasch', botPasch);

registerUI('pasch', {
  spec: {
    badge: false,
    actor: () => null,
    seat: () => null,
    center: () => null,
    me: () => null,
    status: () => ({ main: '', sub: '', tone: 'calm' }),
    sheet: () => null,
    drag: null,
  },
  effect: () => {},
  plan: { kind: 'none' },
});
