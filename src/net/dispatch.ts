import { act } from '../game/actions';
import { rj, type Reject } from '../game/reject';
import { between } from '../game/seats';
import type { Action, View } from '../game/types';
import { App, watch } from '../ui/app';
import { showReject, toast } from '../ui/feedback';
import { unlockAudio } from '../ui/sound';
import { skipTurn } from './clock';
import { sendToHost } from './guest';
import { gateAct, H, hostCommit } from './host';
import { dlog } from '../ui/devlog';
import { ctxOfState, rejectLog, rejectText } from '../content/texts';
import { NET_TEXT } from '../content/texts/ui-core';

/** W93: Der Zug ging nicht hinaus. Die App bekommt es als error, unter ihrem Tisch sähe die Meldung niemand */
function noConn(a: Action): void {
  App.busy = false;
  watch.rej?.('net.noConn', a.type, NET_TEXT.noConn);
  if (!App.view || !watch.scene?.(App.view.game)) toast(NET_TEXT.noConn);
}

/** Womit jemand für die nächste Partie setzt */
export const SETS: readonly string[] = ['ready', 'rematch', 'start', 'restart', 'force'];
/** W100: Kann dieses Konto gerade nicht setzen (canStake), wird es um Coins nicht bereit. Rundenenden zählen nicht */
export const stakeNo = (v: Pick<View, 'rules' | 'phase'> | null, a: Action): Reject | null =>
  App.noStake && v?.rules.stake && between(v) && SETS.includes(a.type) && !(a.type === 'ready' && a.off)
    ? rj(App.noStake)
    : null;

/** Eigene Aktion ausführen: Der Gastgeber rechnet selbst, Gäste schicken sie an den Gastgeber. */
export function doAct(a: Action): void {
  unlockAudio();
  const no = stakeNo(App.view, a);
  if (no) {
    App.busy = false;
    return showReject(no, a.type);
  }
  watch.act?.(a);
  if (App.role === 'host' && H.st) {
    const g = gateAct(H.st, App.me, a);
    if (!g) return;
    // Mit Zugzeit zieht die KI wie nach Ablauf der Uhr, nicht der einfache Ersatzzug aus dem Kern
    const e = g.type === 'skip' && H.st.rules.turnSecs ? skipTurn(H.st) : act(H.st, App.me, g);
    if (e === false) App.busy = false;
    else if (e) {
      const ctx = ctxOfState(H.st, App.me);
      dlog('game', `${a.type} abgelehnt, ${rejectLog(e, ctx)}`);
      showReject(e, a.type, rejectText(e, ctx));
      App.busy = false;
    } else hostCommit();
  } else if (App.role === 'guest') {
    if (!sendToHost({ t: 'act', a })) noConn(a);
  } else noConn(a);
  setTimeout(() => {
    App.busy = false;
  }, 2500);
}
