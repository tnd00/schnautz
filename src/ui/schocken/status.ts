/*
 * Schocken: Lage am Tisch als Daten (wie paStatus), ohne DOM. Die Hauptzeile geht an den Vorleser, `quick` in die
 * Knopfleiste. Texte in src/content/texts/schocken-say.ts.
 */
import { scIn, scLimit, scValue } from '../../game/schocken';
import type { View } from '../../game/types';
import { offlineWait, offline, playFor, STATUS } from '../../content/texts/status';
import { SC_STATUS, SC_UI, scOther } from '../../content/texts/schocken-say';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc, listJoin } from '../dom';
import { nameOf, onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { cupName, openCup, SC, scR } from './logic';
import { endMain, turnMain, waitSub, whoHTML, type Status } from '../status';

const finale = (v: View): string =>
  v.sc?.half === 3
    ? SC_STATUS.final(listJoin(v.sc.lost.map((id) => (id === App.me ? SC_STATUS.finalMe : whoHTML(v, id)))))
    : '';

/**
 * Nur was gerade besonders ist, als HTML: was mein Wurf wert ist, gedrehte Sechsen, ein einziger Wurf, das Finale, schon
 * fein raus. Die App
 * zeigt es immer an meinem Platz, die übliche Erklärung zum Zug (`sub`) nur in den ersten Partien (Wahl des Users
 * 26.12.2026)
 */
export function scSpecial(v: View): string {
  const S = v.sc;
  if (!S || SC.show || v.phase !== 'play' || !(App.me in S.P)) return '';
  if (turnId(v) === App.me) {
    if (!S.roll) return S.max === 1 ? SC_STATUS.only : '';
    if (S.must) return SC_STATUS.must;
    const cup = openCup(v);
    return cup ? SC_STATUS.worth(cupName(v, cup), scValue(cup, scR(v)).c) : '';
  }
  // Spielen nur noch KIs, zeigt die App dort, dass der Gastgeber vorspulen kann (RH2)
  if (onlyBotsPlaying(v)) return '';
  return finale(v) || (scIn(v).includes(App.me) ? '' : SC_STATUS.safe);
}

export function scStatus(v: View): Status {
  const S = v.sc;
  if (!S) return { main: '', sub: '', tone: 'calm' };
  // Solange die Becher hochgehen, ist niemand dran und nichts verraten
  if (SC.show) return { main: SC_UI.lift, sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? SC_STATUS.overSub : '', tone: 'over' };
  }
  if (v.phase === 'end')
    return {
      main: SC_STATUS.halfOver(S.half),
      sub: waitSub(
        v,
        v.players.filter((p) => !p.ready).map((p) => p.id),
      ),
      tone: 'over',
    };
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  const max = scLimit(S);
  const final = finale(v);
  let st: Status;
  let quick = '';
  if (!(App.me in S.P)) {
    st = { main: turnMain(v, cur), sub: SC_STATUS.watch, tone: 'calm' };
    if (onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
  } else if (cur === App.me) {
    if (S.roll === 0)
      st = {
        main: `<em>${STATUS.myTurn}</em>`,
        sub: S.max === 0 ? SC_STATUS.first : S.max === 1 ? SC_STATUS.only : SC_STATUS.roll(S.max),
        tone: 'turn',
      };
    else
      st = {
        main: `<em>${SC_STATUS.rollOf(S.roll, max)}</em>`,
        sub: S.must ? SC_STATUS.must : SC_STATUS.keep(S.roll + 1 === max),
        tone: 'turn',
      };
  } else {
    // Fertig mit dem Wurf, im Finale nicht dabei oder ohne Deckel: Was jetzt gilt, steht in der Unterzeile
    const safe = !scIn(v).includes(App.me);
    const sub = S.roll ? scOther(esc(nameOf(v, cur)), S.roll, max) : safe ? final || SC_STATUS.safe : '';
    st = { main: turnMain(v, cur), sub: sub || (S.max ? SC_STATUS.max(S.max) : final), tone: 'calm' };
    if (safe && onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
  }
  // Wer gerade aufhält und offline ist: Der Gastgeber kann für die Person spielen
  const off = v.players.find((p) => p.id === cur && !p.online && !p.bot && p.id !== App.me);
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
