/*
 * Stück Rausschmiss: lädt nach (src/ui/game-ui.ts) und trägt Spiellogik, KI, Netz und Texte in ihre Verzeichnisse ein.
 * Regeln in src/game/raus.ts, die drei Sekunden bis zum einzigen Zug in src/net/raus.ts.
 */
import { LOG } from '../../content/texts/log';
import { REJECT_TEXT } from '../../content/texts/reject';
import { RA_LOG, RA_REJECT } from '../../content/texts/raus';
import { registerLogic } from '../../game/lazy-games';
import { raLogic, raWhyNot } from '../../game/raus';
import { registerBot } from '../../bots/lazy';
import { loadLines } from '../../bots/lines';
import { botRaus } from '../../bots/raus';
import '../../net/raus';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { registerUI } from '../game-ui';
import { doAct } from '../../net/dispatch';
import { noteTap, showReject } from '../feedback';
import { unlockAudio } from '../sound';
import { raPlan } from './ceremony';
import { raSheet } from './sheet';
import { raOfView, raSpecBase, raStatus } from './table';

// Vor registerUI: Danach zeichnet der Tisch schon mit diesen Sätzen
Object.assign(LOG, RA_LOG);
Object.assign(REJECT_TEXT, RA_REJECT);
registerLogic('raus', raLogic);
registerBot('raus', botRaus);
void loadLines('raus').catch(() => {});

/** Tipp auf ein `[data-act]` am Tisch. true: erledigt */
function tap(act: string, el: HTMLElement): boolean {
  const v = App.view;
  const S = v && raOfView(v);
  if (!v || !S || (act !== 'raroll' && act !== 'ramove')) return false;
  if (App.busy) return true;
  const a =
    act === 'raroll' ? ({ type: act, t: S.t } as const) : ({ type: act, i: Number(el.dataset.i), t: S.t } as const);
  const no = raWhyNot(v, App.me, a);
  if (no) {
    noteTap(act, [
      `#table [data-act="${act}"]${act === 'ramove' ? `[data-i="${a.type === 'ramove' ? a.i : 0}"]` : ''}`,
    ]);
    showReject(no, act);
    return true;
  }
  unlockAudio();
  App.busy = true;
  doAct(a);
  return true;
}

registerUI('raus', {
  spec: { ...raSpecBase, status: raStatus, sheet: raSheet },
  effect: (c, e) => {
    if (e.k === 'raend' && c.prev.phase !== 'over' && c.v.phase === 'over' && e.p) shitheadCeremony(c.v, e);
  },
  plan: raPlan,
  tap,
});
