/*
 * Klingelstreich: Lage am Tisch als Daten, ohne DOM. Dass eine Fünf liegt, sagt hier nie jemand, auch nicht dem Vorleser.
 */
import type { View } from '../../game/types';
import { GL_LINE, GL_UI } from '../../content/texts/glocke-say';
import { offline, offlineWait, playFor, STATUS } from '../../content/texts/status';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { endMain, turnMain, type Status } from '../status';
import { bare, glOf, isOut, plays } from './logic';

/** Was ich gerade tun kann, Klartext */
export function glNote(v: View): string {
  if (v.phase !== 'play' || !plays(v, App.me)) return '';
  if (isOut(v, App.me)) return GL_UI.out;
  if (bare(v, App.me)) return GL_LINE.bare;
  return turnId(v) === App.me ? GL_LINE.turn : GL_LINE.hint;
}

export function glStatus(v: View): Status {
  if (!glOf(v)) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? GL_LINE.over : '', tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const own = cur === App.me;
  let st: Status = {
    main: own ? `<em>${STATUS.myTurn}</em>` : turnMain(v, cur),
    sub: esc(glNote(v)),
    tone: own ? 'turn' : 'calm',
  };
  let quick = (!plays(v, App.me) || isOut(v, App.me)) && onlyBotsPlaying(v) ? botsOnlyHTML(v, true) : '';
  const off = v.players.find((p) => p.id === cur && !p.online && !p.bot && !own);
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
