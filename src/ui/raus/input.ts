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
import type { GameUI } from '../game-ui';
import { prefs } from '../prefs';
import { unlockAudio } from '../sound';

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
  if (App.busy) return true;
  const i = Number(el.dataset.i);
  if (act === 'raroll') raGo(wurf(v), [`#table [data-act="raroll"]`]);
  else raGo(zug(v, i), [`#table [data-act="ramove"][data-i="${i}"]`]);
  return true;
}

/** Die Hand am Becher: Nur wer ihn aufgenommen hat, wirft am Ende */
let haelt = false;
/** Schütteln (GameUI.shake): Alle hören den Becher einmal je Wurf, geworfen wird erst am Ende */
export const raShake: NonNullable<GameUI['shake']> = (phase, finger) => {
  const hielt = haelt;
  haelt = false;
  if (phase === 'stop') return true;
  const v = App.view;
  if (!v || App.busy || (phase === 'start' ? !finger && !prefs().shake : !hielt)) return false;
  const m = phase === 'start' ? mit(v, { type: 'rashake' }) : wurf(v);
  if (m.no) return false;
  if (phase === 'end') raSend(m.a);
  else {
    haelt = true;
    if (!raOf(v)?.shk) doAct(m.a);
  }
  return true;
};
