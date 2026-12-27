/*
 * Gier bedienen: zwei Knöpfe, der Stapel und beim Verteilen die Plätze. Was gerade nicht geht, wackelt und nennt den
 * Grund, ohne einen Zug als Probe zu schicken. Die Vorwahl bleibt auf diesem Gerät und geht erst als Zug hinaus, wenn
 * ich frei dran bin.
 */
import type { GiAction } from '../../game/gier-typen';
import { giOf } from '../../game/gier';
import type { Action, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { noteTap, showReject } from '../feedback';
import { render } from '../render/index';
import { sfx, unlockAudio } from '../sound';
import { barGuard } from '../table/bar';
import { drawMove, GI, type Move, pickMove, preStep, preTap, stopMove } from './logic';

export function giSend(a: GiAction): void {
  unlockAudio();
  App.busy = true;
  doAct(a as unknown as Action);
}

/** Zug schicken oder seinen Grund zeigen, `sels` wackelt dabei. Ein alter Tipp (gi.stale) bleibt still */
export function giGo(m: Move, sels: string[] = []): void {
  if (!m.no) return giSend(m.a);
  if ((m.no.e as string) === 'gi.stale') return;
  noteTap(m.a.type as Action['type'], sels);
  showReject(m.no, m.a.type as Action['type']);
}

export const GI_PRE = { gipredraw: 'gidraw', giprestop: 'gistop' } as const;
export const isPre = (act: string): act is keyof typeof GI_PRE => Object.hasOwn(GI_PRE, act);

/** Vorwahl setzen oder zurücknehmen. Gibt den Grund zurück, wenn es nicht geht */
export function giPre(v: View, act: keyof typeof GI_PRE): ReturnType<typeof preTap> {
  const r = preTap(v, GI_PRE[act]);
  if (r) return r;
  sfx('card', 0.5);
  App.anim = {};
  render();
  return null;
}

/** Nach jeder neuen Ansicht: Steht eine Vorwahl und bin ich frei dran, geht sie jetzt hinaus */
export function giAuto(): void {
  const v = App.view;
  if (!v || (v.game as string) !== 'gier' || GI.show || App.busy) return;
  const m = preStep(v);
  if (m) giSend(m.a);
}

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function giTap(act: string, t: HTMLElement): boolean {
  const v = App.view;
  if (!v || !giOf(v) || (v.game as string) !== 'gier' || !act.startsWith('gi')) return false;
  // Der letzte Zug ist noch unterwegs oder die entscheidende Karte liegt gerade
  if (App.busy || GI.show) return true;
  const at = [`#table [data-act="${CSS.escape(act)}"]`];
  if (isPre(act)) {
    const r = giPre(v, act);
    if (r) {
      noteTap(GI_PRE[act] as Action['type'], at);
      showReject(r, GI_PRE[act] as Action['type']);
    }
  } else if (act === 'gipick') giGo(pickMove(v, t.dataset.to ?? ''), at);
  else if (act === 'gideck') giGo(drawMove(v), ['#center .gideck']);
  else if (barGuard(act)) return true;
  else if (act === 'giself') giGo(pickMove(v, App.me), at);
  else if (act === 'gidraw') giGo(drawMove(v), at);
  else if (act === 'gistop') giGo(stopMove(v), at);
  else return false;
  return true;
}
