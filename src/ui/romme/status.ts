/*
 * Rommé: Lage am Tisch als Daten, ohne DOM. Die Hauptzeile geht an den Vorleser, `quick` in die Knopfleiste, `note` ist
 * die Zeile am eigenen Platz.
 */
import { roNeed, roOpened, roRules } from '../../game/romme';
import type { View } from '../../game/types';
import { RO_LINE, RO_UI } from '../../content/texts/romme-say';
import { offline, offlineWait, playFor, STATUS } from '../../content/texts/status';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc } from '../dom';
import { nameOf, onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { endMain, turnMain, waitSub, type Status } from '../status';
import { handOf, knockMove, plays } from './logic';

/**
 * Nur was gerade besonders ist: Klopfen, ein getauschter Joker, die letzte Karte. Die App zeigt es immer über der Hand,
 * die übliche Erklärung zum Zug (roNote) nur in den ersten Partien (Wahl des Users 26.12.2026)
 */
export function roSpecial(v: View): string {
  const S = v.ro;
  if (!S || v.phase !== 'play' || !plays(v, App.me)) return '';
  const cur = turnId(v);
  if (cur !== App.me) {
    if (S.knock === App.me) return RO_LINE.knocked(nameOf(v, cur));
    return knockMove(v).no ? '' : RO_LINE.mayKnock;
  }
  if (!S.drew) return '';
  if (handOf(v).length === 1) return RO_LINE.last;
  return S.owe > 0 ? RO_LINE.joker : '';
}

/** Was ich gerade tun kann oder worauf ich achten muss. Klartext, Namen unmaskiert */
export function roNote(v: View): string {
  const S = v.ro;
  const special = roSpecial(v);
  if (special || !S || v.phase !== 'play' || turnId(v) !== App.me || !plays(v, App.me)) return special;
  const R = roRules(v);
  if (!S.drew) return R.late && !S.open.includes(App.me) ? RO_LINE.drawLate : RO_LINE.draw;
  if (S.open.includes(App.me)) return RO_LINE.add;
  if (!S.pts) return RO_LINE.lay;
  return roOpened(S, App.me, R) ? RO_LINE.enough(S.pts) : RO_UI.progress(S.pts, roNeed(R));
}

export function roStatus(v: View): Status {
  const S = v.ro;
  if (!S) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? RO_LINE.over : '', tone: 'over' };
  }
  if (v.phase === 'end') {
    const open = v.players.filter((p) => !p.ready).map((p) => p.id);
    return { main: RO_LINE.roundOver(S.r), sub: waitSub(v, open), tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const mine = cur === App.me;
  let st: Status = {
    main: mine ? `<em>${STATUS.myTurn}</em>` : turnMain(v, cur),
    sub: esc(roNote(v)),
    tone: mine ? 'turn' : S.knock === App.me ? 'knock' : 'calm',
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
