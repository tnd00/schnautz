/*
 * Mau-Mau: Lage am Tisch als Daten, ohne DOM. Die Hauptzeile geht an den Vorleser, `quick` in die Knopfleiste, `sub` sagt,
 * was ich tun kann und was sich jemand gewünscht hat.
 */
import type { View } from '../../game/types';
import { MM_LINE } from '../../content/texts/maumau-say';
import { offline, offlineWait, playFor, STATUS } from '../../content/texts/status';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { endMain, turnMain, waitSub, type Status } from '../status';
import { mmNews, mmNote, plays } from './logic';

export function mmStatus(v: View): Status {
  const S = v.mm;
  if (!S) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? MM_LINE.over : '', tone: 'over' };
  }
  if (v.phase === 'end') {
    const open = v.players.filter((p) => !p.ready).map((p) => p.id);
    return { main: MM_LINE.roundOver(S.r), sub: waitSub(v, open), tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const mine = cur === App.me;
  let st: Status = {
    main: mine ? `<em>${STATUS.myTurn}</em>` : turnMain(v, cur),
    sub: esc(mmNote(v) || mmNews(v)),
    tone: mine ? (S.pen ? 'alert' : 'turn') : 'calm',
  };
  let quick = !plays(v, App.me) && onlyBotsPlaying(v) ? botsOnlyHTML(v, true) : '';
  const off = v.players.find((p) => p.id === cur && !p.online && !p.bot && !mine);
  if (off) {
    const nm = esc(off.name);
    st = { ...st, off: off.id };
    if (App.role === 'host' && !quick) {
      st = { ...st, main: offline(`<b>${nm}</b>`) };
      quick = `<button class="btn ghost small" data-act="skip"><span class="qlbl">${playFor(nm, v.rules.turnSecs)}</span></button>`;
    } else st = { ...st, sub: offlineWait(nm, v.rules.turnSecs) };
  }
  return quick ? { ...st, quick } : st;
}
