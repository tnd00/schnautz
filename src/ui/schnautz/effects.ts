import type { LogEntry } from '../../game/types';
import { App } from '../app';
import { shitheadCeremony } from '../ceremony';
import { esc } from '../dom';
import { emit, shakePanel } from '../feedback';
import { cueOf, type LevelCtx } from '../levels';
import { nameOf } from '../helpers';
import { SZK } from '../render/schnautz';
import { SZ_FX } from '../../content/texts/ui-sz-sh';
import { sfx, sfxCalm } from '../sound';

/** Schnautz: Klopfen, Schieben, Behalten, Tauschen, neue Mitte, Rundenansage, Rundenergebnis und Partiesieg. */
export function schnautzEffect(c: LevelCtx, e: LogEntry): void {
  const { v } = c;
  const cue = cueOf(e, c);
  const RN = (id: string | null | undefined, fb?: string) => nameOf(v, id, fb);
  const N = (id: string | null | undefined, fb?: string) => esc(RN(id, fb));
  const mine = e.p === App.me;
  if (e.k === 'knock') {
    emit(cue, {
      pid: e.p,
      text: SZ_FX.knock,
      mine: SZ_FX.knockMine,
      icon: '✊',
      tone: 'wood',
      title: mine ? SZ_FX.knockTitleMine : SZ_FX.knockTitle,
      sub: mine ? SZ_FX.knockSubMine : SZ_FX.knockSub(N(e.p, e.name)),
      sfx: 'knock',
    });
    if (!mine) shakePanel(e.p);
  }
  // Eigene Züge klingen schon beim Tippen (src/ui/events.ts, drag.ts)
  if ((e.k === 'swap' || e.k === 'swapAll') && !mine) sfx('swap');
  if (e.k === 'swapAll') emit(cue, { pid: e.p, text: SZ_FX.swapAll, mine: SZ_FX.swapAllMine });
  if (e.k === 'renew') emit(cue, { text: SZ_FX.renew, sfx: 'shuffle' });
  // Schieben und Behalten nur leise, sie kommen oft
  if ((e.k === 'pass' || e.k === 'keep') && !mine) sfxCalm('msg', 300, 0.7);
  if (e.k === 'pass') emit(cue, { pid: e.p, text: SZ_FX.pass, mine: SZ_FX.passMine });
  if (e.k === 'keep') emit(cue, { pid: e.p, text: SZ_FX.keep, mine: SZ_FX.keepMine });
  if (e.k === 'take' && !mine) sfx('draw');
  if (e.k === 'take') emit(cue, { pid: e.p, text: SZ_FX.take, mine: SZ_FX.takeMine });
  // Rundenende und Rundenansage spielt das Kino (src/ui/schnautz/kino.ts), es lädt mit dem ersten Tisch
  if (e.k === 'result' || e.k === 'round') {
    const run = () => (e.k === 'result' ? SZK.result?.(c, e) : SZK.round?.(c, e));
    if (SZK.result) run();
    else import('./kino').then(run, () => undefined);
  }
  // Partieende mit Zeremonie (src/ui/ceremony.ts): Sie wartet selbst auf das Aufdecken der letzten Runde und steht
  // so vor der Revanche-Ansage
  if (e.k === 'szend' && e.p && c.prev.phase !== 'over' && v.phase === 'over') shitheadCeremony(v, e);
}
