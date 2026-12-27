/*
 * Stück Klingelstreich: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI, Netz und Texte in ihre Verzeichnisse ein.
 * Regeln in src/game/glocke.ts, Zeitmessung in src/game/glocke-zeit.ts, Rennen in src/net/glocke.ts.
 */
import '../../styles/table/glocke.css';
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { GL_LOG, GL_REJECT } from '../../content/texts/glocke';
import { registerLogic } from '../../game/lazy-games';
import { glLogic } from '../../game/glocke';
import { registerBot } from '../../bots/lazy';
import { loadLines } from '../../bots/lines';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import type { TableSpec } from '../table/spec';
import { glPlan } from './ceremony';
import { glFlights, glSnap, type GlSnap, glSync } from './fx';
import { bell, glTap } from './input';
import { glOf, glReset } from './logic';
import { preload } from './pics';
import { glSays } from './say';
import { glSheet } from './sheet';
import { glStatus } from './status';
import { glSpecBase } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, GL_LOG);
Object.assign(REJECT_TEXT, GL_REJECT);
registerLogic('glocke', glLogic);
// Geklingelt wird nie über botDecide, den Schlag plant der Gastgeber (src/net/glocke.ts)
registerBot('glocke', (v) => (v.phase === 'play' && glOf(v)?.turn === v.me ? { type: 'glflip' } : null));
void loadLines('glocke').catch(() => {});
preload();

const spec: TableSpec = { ...glSpecBase, status: glStatus, sheet: glSheet };

registerUI('glocke', {
  spec,
  effect: (c, e) => {
    // Wer selbst geklingelt hat, hat es schon gehört
    if (e.k === 'gltie' || ((e.k === 'glwin' || e.k === 'glfalse') && e.p !== App.me)) bell(0.7);
    glSays(c, e);
    if (e.k === 'glend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: glPlan,
  tap: glTap,
  sync: (_prev, v) => glSync(v),
  snap: glSnap,
  flights: (prev, v, snap, fresh) => glFlights(prev, v, snap as GlSnap, fresh),
  reset: glReset,
});
