/*
 * Stück Pasch (Plan Hub): lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse
 * ein. Stand Stufe 0: nur das Gerüst, Pasch lässt sich in der Lobby wählen, aber noch nicht spielen. Regeln und KI kommen
 * in Stufe 1, der Tisch in Stufe 3. Die Würfel-Labels aller Designs laden mit (table/tokens-dice.css).
 */
import '../../styles/table/tokens-dice.css';
import { registerLogic } from '../../game/lazy-games';
import { rj } from '../../game/reject';
import { registerBot } from '../../bots/lazy';
import { registerUI } from '../game-ui';

registerLogic('pasch', {
  begin: () => rj('any.unknown'),
  nextRound: () => {},
  move: () => rj('any.unknown'),
  auto: () => null,
  waiting: () => [],
  live: () => [],
  resetRules: () => ({}),
  duel: () => 'tie',
});

registerBot('pasch', () => null);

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
