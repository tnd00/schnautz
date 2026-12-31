import { botNet } from '../net/pace';
import { stopHostClocks } from '../net/host';
import { App } from './app';
import { resetAnnouncements } from './feedback';
import { resetLegend } from './legend';
import { resetLog } from './render/log';
import { resetSeq } from './shithead/sequence';
import { resetWin } from './shithead/window';
import { resetClockUI } from './clock';
import { CAR } from './carousel';
import { resetToss } from './toss';
import { resetBetUI } from './render/bets';
import { resetCeremony } from './ceremony';
import { resetGameUIs } from './game-ui';

/** Alles zurücksetzen, was zu einem Tisch gehört (Verlassen, neuer Tisch, Fortsetzen). */
export function resetTableUI(): void {
  App.flownN = 0;
  App.holdUntil = 0;
  App.unread = 0;
  App.peek = false;
  App.lastSig = null;
  App.playRects = null;
  resetSeq();
  resetWin();
  resetClockUI();
  resetLegend();
  resetLog();
  stopHostClocks();
  botNet.on?.resetBots();
  resetAnnouncements();
  resetToss();
  resetBetUI();
  resetCeremony();
  resetGameUIs();
  CAR.hold = 0;
  App.fxSync = true;
  App.aim = null;
  App.tossBlock = false;
}
