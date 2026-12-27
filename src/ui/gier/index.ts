/*
 * Stück Gier: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Texte in ihre Verzeichnisse ein. Regeln in
 * src/game/gier.ts, Karten in src/game/gier-karten.ts, KI in src/bots/gier.ts. Der Tisch kommt mit registerUI dazu.
 */
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { GI_LOG, GI_REJECT } from '../../content/texts/gier';
import { registerLogic } from '../../game/lazy-games';
import { giLogic } from '../../game/gier';
import { registerBot } from '../../bots/lazy';
import { botGier } from '../../bots/gier';
import { loadLines } from '../../bots/lines';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, GI_LOG);
Object.assign(REJECT_TEXT, GI_REJECT);
registerLogic('gier', giLogic);
registerBot('gier', botGier);
void loadLines('gier').catch(() => {});
