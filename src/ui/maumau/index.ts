/*
 * Stück Mau-Mau: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI und Texte in ihre Verzeichnisse ein. Regeln in
 * src/game/maumau.ts, KI in src/bots/maumau.ts. Ziehen (registerDrop) und Tisch (registerUI) fehlen noch, bis dahin
 * lehnt loadGame das Spiel ab. Zu sehen ist es erst ab `since` in games.json.
 */
import { LOG } from '../../content/texts/log';
import { MM_LOG, MM_REJECT } from '../../content/texts/maumau';
import { REJECT_TEXT } from '../../content/texts/reject';
import { registerLogic } from '../../game/lazy-games';
import { mmLogic } from '../../game/maumau';
import { registerBot } from '../../bots/lazy';
import { botMaumau } from '../../bots/maumau';
import { loadLines } from '../../bots/lines';

Object.assign(LOG, MM_LOG);
Object.assign(REJECT_TEXT, MM_REJECT);
registerLogic('maumau', mmLogic);
registerBot('maumau', botMaumau);
void loadLines('maumau').catch(() => {});
