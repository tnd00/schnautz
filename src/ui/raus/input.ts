/*
 * Rausschmiss bedienen: würfeln (Tipp, Wischen, Schütteln) und eine Figur ziehen. Was gerade nicht geht, wackelt und
 * nennt den Grund, ohne einen Zug als Probe zu schicken.
 */
import { raOf, raWhyNot } from '../../game/raus';
import type { RaAction } from '../../game/raus-typen';
import type { Reject } from '../../game/reject';
import type { PaFling, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { cupAte, registerCup, throwCup } from '../pasch/cup';
import { TAP_FLING } from '../pasch/dice3d';
import { unlockAudio } from '../sound';
import { laeuft } from './logic';

export interface Move {
  a: RaAction;
  no: Reject | null;
}
/** Der Stand trägt eine Nummer: Ein alter Tipp trifft nie den nächsten Wurf (ra.stale) */
const mit = (v: View, a: RaAction): Move => ({ a, no: raWhyNot(v, App.me, a) });
export const wurf = (v: View, fl?: PaFling): Move =>
  mit(v, { type: 'raroll', t: raOf(v)?.t ?? 0, ...(fl ? { fl } : {}) });
export const zug = (v: View, i: number): Move => mit(v, { type: 'ramove', i, t: raOf(v)?.t ?? 0 });

export function raSend(a: RaAction): void {
  unlockAudio();
  App.busy = true;
  doAct(a);
}

/** Zug schicken oder seinen Grund zeigen, `sels` wackelt dabei */
export function raGo(m: Move, sels: string[] = []): void {
  if (!m.no) return raSend(m.a);
  if (m.no.e === 'ra.stale') return;
  noteTap(m.a.type, sels);
  showReject(m.no, m.a.type);
}

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function raTap(act: string, el: HTMLElement): boolean {
  const v = App.view;
  if (!v || !raOf(v) || (act !== 'raroll' && act !== 'ramove')) return false;
  // Solange der Würfel rollt oder Figuren laufen, wartet der nächste Zug
  if (App.busy || laeuft()) return true;
  const i = Number(el.dataset.i);
  if (act === 'raroll') {
    // Ein Klick direkt nach einer Geste am Becher hat schon geworfen
    if (!cupAte()) throwCup(v, TAP_FLING);
  } else raGo(zug(v, i), [`#table [data-act="ramove"][data-i="${i}"]`]);
  return true;
}

/** Becher auf dem Brett: halten, wischen und schütteln wie bei Pasch (../pasch/cup.ts) */
registerCup('raus', {
  act: (v, fl) => wurf(v, fl).a,
  why: (v, a) => raWhyNot(v, App.me, a as RaAction),
  lock: () => '',
  rattle: (v) => (!raOf(v)?.shk && !raWhyNot(v, App.me, { type: 'rashake' }) ? { type: 'rashake' } : null),
  flying: laeuft,
  landing: laeuft,
  key: (v) => String(raOf(v)?.t),
  launch: () => undefined,
});
