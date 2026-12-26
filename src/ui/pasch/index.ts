/*
 * Stück Pasch (Plan Hub): lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Oberfläche in ihre Verzeichnisse
 * ein. Regeln und KI stehen in src/game/pasch.ts und src/bots/pasch.ts, der Tisch in ./table.ts, Eingabe in
 * ./input.ts, Becher und Würfelflug in ./throw.ts, Würfe und Stechen in ./fx.ts, Lage in ./status.ts, Ergebnisblatt in ./sheet.ts, Zeremonie in
 * ./ceremony.ts, Ziehen in ./drag.ts, fremder Block in ./peek.ts, Ansagen und Hinweise in ./say.ts. Die Würfel-Labels aller Designs (table/tokens-dice.css), Würfel und Becher (table/dice.css) und das Tisch-CSS (table/pasch.css) laden mit.
 */
import '../../styles/table/tokens-dice.css';
import '../../styles/table/dice.css';
import '../../styles/table/pasch.css';
import { registerDrop } from '../../game/drop';
import { paDrop } from '../../game/drop/pasch';
import { registerLogic } from '../../game/lazy-games';
import { paLogic } from '../../game/pasch';
import { registerBot } from '../../bots/lazy';
import { botPasch } from '../../bots/pasch';
import { loadLines } from '../../bots/lines';
import { registerUI } from '../game-ui';
import { paPlan } from './ceremony';
import { paEffect, paFlights, paSnap } from './fx';
import { paReset, paSync, paTap } from './input';
import { paMotionEarly, paSayReset, paSays, paTurnHint } from './say';
import { paSheet } from './sheet';
import { paStatus } from './status';
import { paSpecBase } from './table';
import { initThrow, paShake } from './throw';
import { skinStop } from './skin';
// Fremder Block (aimAt in src/ui/events.ts holt ihn per import()), lädt so mit diesem Stück statt als eigenes
import './peek';

registerLogic('pasch', paLogic);
// Würfel ziehen zwischen Wurf und Bank (src/game/drop/pasch.ts)
registerDrop('pasch', paDrop);

// Becher halten, wischen und Handy schütteln (./throw.ts), die Erlaubnis dafür schon beim ersten Tipp (./say.ts)
initThrow();
paMotionEarly();

registerBot('pasch', botPasch);
// KI-Sprüche gleich eintragen (die Datei lädt ohnehin mit sheet.ts), damit schon das erste Zeichnen beim Gast passt
void loadLines('pasch').catch(() => {});

registerUI('pasch', {
  spec: {
    ...paSpecBase,
    status: paStatus,
    sheet: paSheet,
  },
  // Wurf, Eintragen und Stechen sagt ./say.ts an, den Rest (Becher, Krönung) ./fx.ts
  effect: (c, e) => {
    if (!paSays(c, e)) paEffect(c, e);
  },
  plan: paPlan,
  tap: paTap,
  sync: paSync,
  snap: paSnap,
  flights: (prev, v, snap, fresh) => {
    paFlights(prev, v, snap, fresh);
    paTurnHint(v);
  },
  reset: () => {
    paReset();
    paSayReset();
    skinStop();
  },
  shake: paShake,
});
