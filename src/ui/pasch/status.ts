/*
 * Pasch: Lage am Tisch als Daten (wie cbStatus in src/ui/render/cabo.ts), ohne DOM, damit Vitest die Sätze prüfen
 * kann. Die Hauptzeile geht an den Vorleser, `quick` in die Knopfleiste. Texte in src/content/texts/status-pasch.ts.
 */
import { PA_FIELDS, PA_ROLLS, PA_SHORT } from '../../game/constants';
import { paTotal } from '../../game/pasch';
import type { View } from '../../game/types';
import { OFFLINE_WAIT, offline, playFor, STATUS, waitWho } from '../../content/texts/status';
import {
  PA_STATUS,
  paOtherRolls,
  paRollOf,
  paRound,
  paStichOf,
  paStichSoFar,
  paStichSum,
  paStichSub,
  paStichTie,
  paStichWon,
} from '../../content/texts/status-pasch';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc, listJoin, num } from '../dom';
import { nameOf, onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { endMain, turnMain, whoHTML, type Status } from '../status';

/** Wer am Ende dieser Partie gestochen hat (erster `pastich` nach dem letzten Partiestart), sonst leer */
function stichIds(v: View): string[] {
  const e = v.log.slice(v.log.map((x) => x.k).lastIndexOf('game') + 1).find((x) => x.k === 'pastich');
  return e?.k === 'pastich' ? Object.keys(e.d ?? {}) : [];
}

export function paStatus(v: View): Status {
  const P = v.pa;
  if (!P) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    const stich = stichIds(v);
    if (stich.length) {
      // Mich zuerst, dann die anderen: „Du und Lena liegen gleichauf …“
      const ids = [...stich.filter((id) => id === App.me), ...stich.filter((id) => id !== App.me)];
      const sub = revealing
        ? paStichSub(waitWho(ids.map((id) => whoHTML(v, id))))
        : v.winner
          ? paStichWon(whoHTML(v, v.winner), v.winner === App.me)
          : '';
      return { main: revealing ? `<em>${PA_STATUS.stich}</em>` : STATUS.gameOver, sub, tone: 'over' };
    }
    return { main: endMain(v, revealing), sub: revealing ? PA_STATUS.overSub : '', tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const cur = turnId(v);
  if (P.s) {
    // Stechen: Wer dran ist, würfelt selbst alle fünf, alle anderen sehen die Summen dieser Runde
    const S = P.s;
    const done = S.ids.filter((id) => Array.isArray(S.d[id]));
    const sub = done.length
      ? paStichSoFar(
          listJoin(
            done.map((id) =>
              paStichSum(
                whoHTML(v, id),
                S.d[id].reduce((a, b) => a + num(b), 0),
              ),
            ),
          ),
        )
      : paStichTie(paTotal(P.P[S.top[0]] ?? {}, num(P.x[S.top[0]])));
    const mine = cur === App.me;
    return {
      main: mine ? `<em>${PA_STATUS.stichMe}</em>` : paStichOf(whoHTML(v, cur)),
      sub,
      tone: mine ? 'turn' : 'calm',
    };
  }
  const fields = (v.rules.pa?.short ? PA_SHORT : PA_FIELDS).length;
  let st: Status;
  let quick = '';
  if (!P.P[App.me]) {
    // Erst ab der nächsten Partie dabei: zusehen, bei reinen KI-Partien abkürzen
    st = { main: turnMain(v, cur), sub: PA_STATUS.watch, tone: 'calm' };
    if (onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
  } else if (cur === App.me) {
    if (P.roll === 0) st = { main: `<em>${STATUS.myTurn}</em>`, sub: PA_STATUS.roll, tone: 'turn' };
    else if (P.roll < PA_ROLLS)
      st = { main: `<em>${paRollOf(P.roll, PA_ROLLS)}</em>`, sub: PA_STATUS.keep, tone: 'turn' };
    else st = { main: `<em>${PA_STATUS.last}</em>`, sub: PA_STATUS.lastSub, tone: 'alert' };
  } else {
    const sub = P.roll ? paOtherRolls(esc(nameOf(v, cur)), P.roll, PA_ROLLS) : paRound(P.r, fields);
    st = { main: turnMain(v, cur), sub, tone: 'calm' };
  }
  // Wer gerade aufhält und offline ist: Der Gastgeber kann für die Person spielen
  const off = v.players.find((p) => p.id === cur && !p.online && !p.bot && p.id !== App.me);
  if (off) {
    const nm = esc(off.name);
    if (App.role === 'host' && !quick) {
      st = { ...st, main: offline(`<b>${nm}</b>`) };
      quick = `<button class="btn ghost small" data-act="skip"><span class="qlbl">${playFor(nm)}</span></button>`;
    } else st = { ...st, sub: `${offline(nm)} ${OFFLINE_WAIT}` };
  }
  return quick ? { ...st, quick } : st;
}
