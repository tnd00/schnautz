/*
 * Gier: Lage am Tisch als Daten, ohne DOM. Die Hauptzeile geht an den Vorleser, `quick` in die Knopfleiste, `sub` sagt,
 * was ich tun kann oder worauf der Tisch wartet.
 */
import type { View } from '../../game/types';
import { GI_LINE } from '../../content/texts/gier-say';
import { offline, offlineWait, playFor, STATUS } from '../../content/texts/status';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { endMain, turnMain, waitSub, type Status } from '../status';
import { GI, giNote, mine, stateOf } from './logic';

export function giStatus(v0: View): Status {
  const S = stateOf(v0);
  if (!S) return { main: '', sub: '', tone: 'calm' };
  // Solange die entscheidende Karte liegt, sagt auch die Zeile nicht mehr
  if (GI.show) return { main: '', sub: '', tone: 'calm' };
  const v = v0;
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? GI_LINE.over : '', tone: 'over' };
  }
  if (v.phase === 'end') {
    const open = v.players.filter((p) => !p.ready).map((p) => p.id);
    return { main: GI_LINE.roundOver(S.r), sub: waitSub(v, open), tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const own = cur === App.me;
  let st: Status = {
    main: own ? `<em>${STATUS.myTurn}</em>` : turnMain(v, cur),
    sub: esc(giNote(v)),
    tone: own ? 'turn' : 'calm',
  };
  let quick = mine(v)?.s !== 'in' && onlyBotsPlaying(v) ? botsOnlyHTML(v, true) : '';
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
