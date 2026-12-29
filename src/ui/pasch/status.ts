/*
 * Pasch: Lage am Tisch als Daten (wie cbStatus in src/ui/render/cabo.ts), ohne DOM, damit Vitest die Sätze prüfen
 * kann. Die Hauptzeile geht an den Vorleser, `quick` in die Knopfleiste. Texte in src/content/texts/status-pasch.ts.
 */
import { paRollsOf } from '../../game/clock';
import { PA_FIELDS, PA_SHORT } from '../../game/constants';
import { paTotal } from '../../game/pasch';
import type { PaField, View } from '../../game/types';
import { offlineWait, offline, playFor, STATUS, waitWho } from '../../content/texts/status';
import { PA_FIELD_NAME } from '../../content/texts/common';
import {
  PA_STATUS,
  paCalled,
  paCalledBy,
  paOpenAgain,
  paOpenOf,
  paOpenSoFar,
  paOrderNow,
  paOtherRolls,
  paRollOf,
  paRound,
  paSavedNow,
  paStichOf,
  paStichSoFar,
  paStichSub,
  paStichTie,
  paStichWon,
} from '../../content/texts/status-pasch';
import { App } from '../app';
import { ceremonyOn } from '../ceremony';
import { esc, num } from '../dom';
import { nameOf, onlyBotsPlaying, turnId } from '../helpers';
import { botsOnlyHTML } from '../render/result';
import { paSaved } from './logic';
import { endMain, turnMain, whoHTML, type Status } from '../status';

/** Wer am Ende dieser Partie gestochen hat (erster `pastich` nach dem letzten Partiestart), sonst leer */
function stichIds(v: View): string[] {
  const e = v.log.slice(v.log.map((x) => x.k).lastIndexOf('game') + 1).find((x) => x.k === 'pastich');
  return e?.k === 'pastich' ? Object.keys(e.d ?? {}) : [];
}

/** Mich zuerst, dann die anderen in ihrer Reihenfolge */
const mineFirst = (ids: readonly string[]): string[] => [
  ...ids.filter((id) => id === App.me),
  ...ids.filter((id) => id !== App.me),
];

export function paStatus(v: View): Status {
  const P = v.pa;
  if (!P) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    const stich = stichIds(v);
    if (stich.length) {
      // Mich zuerst, dann die anderen: „Du und Lena liegen gleichauf …“
      const ids = mineFirst(stich);
      const sub = revealing
        ? paStichSub(waitWho(ids.map((id) => whoHTML(v, id))), ids[0] === App.me)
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
    // Anwürfeln zu Beginn und Stechen am Ende: Wer dran ist, würfelt selbst alle fünf, alle anderen sehen die
    // Summen dieser Runde
    const S = P.s;
    const open = S.k === 'open';
    const done = S.ids.filter((id) => Array.isArray(S.d[id]));
    const sum = (id: string): number => S.d[id].reduce((a, b) => a + num(b), 0);
    // Nur der höchste Wurf: Mit allen wäre die Zeile zu acht über 200 Zeichen lang (satzlaenge.test.ts)
    const max = Math.max(0, ...done.map(sum));
    const names = (ids: readonly string[]): string => waitWho(mineFirst(ids).map((id) => whoHTML(v, id)));
    const top = done.filter((id) => sum(id) === max);
    const vorn = [names(top), top.length, top.includes(App.me), max] as const;
    // Anwürfeln: Werfen nicht mehr alle, lagen die Besten gleichauf und werfen nochmal
    const again = open && S.ids.length < S.top.length;
    const sub = done.length
      ? open
        ? paOpenSoFar(...vorn)
        : paStichSoFar(...vorn)
      : open
        ? again
          ? paOpenAgain(names(S.ids), S.ids.includes(App.me))
          : PA_STATUS.openSub
        : paStichTie(paTotal(P.P[S.top[0]] ?? {}, num(P.x[S.top[0]])));
    const mine = cur === App.me;
    const main = open
      ? mine
        ? `<em>${PA_STATUS.openMe}</em>`
        : paOpenOf(whoHTML(v, cur))
      : mine
        ? `<em>${PA_STATUS.stichMe}</em>`
        : paStichOf(whoHTML(v, cur));
    return withOffline(v, cur, { main, sub, tone: mine ? 'turn' : 'calm' }, '');
  }
  const R = v.rules.pa;
  const fname = (f: PaField | undefined): string => (f ? PA_FIELD_NAME[f] : '');
  // Von oben nach unten: das oberste freie Feld der Person am Zug
  const card = cur ? P.P[cur] : undefined;
  const order = R?.order && card ? fname((R.short ? PA_SHORT : PA_FIELDS).find((f) => card[f] === undefined)) : '';
  const called = P.c ? fname(P.c) : '';
  const fields = (v.rules.pa?.short ? PA_SHORT : PA_FIELDS).length;
  const max = paRollsOf(v, cur);
  let st: Status;
  let quick = '';
  if (!P.P[App.me]) {
    // Erst ab der nächsten Partie dabei: zusehen, bei reinen KI-Partien abkürzen
    st = { main: turnMain(v, cur), sub: PA_STATUS.watch, tone: 'calm' };
    if (onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
  } else if (cur === App.me) {
    const saved = paSaved(v, App.me);
    if (P.roll === 0)
      st = {
        main: `<em>${STATUS.myTurn}</em>`,
        sub: saved ? `${PA_STATUS.roll} ${paSavedNow(saved)}` : PA_STATUS.roll,
        tone: 'turn',
      };
    else if (P.roll < max)
      st = {
        main: `<em>${paRollOf(P.roll, max)}</em>`,
        sub: called
          ? `${paCalled(called)} ${PA_STATUS.keepShort}`
          : R?.call
            ? PA_STATUS.callSub
            : order
              ? PA_STATUS.keepShort
              : PA_STATUS.keep,
        tone: 'turn',
      };
    else
      st = {
        main: `<em>${PA_STATUS.last}</em>`,
        sub: called ? `${paCalled(called)} ${PA_STATUS.lastSub}` : PA_STATUS.lastSub,
        tone: 'alert',
      };
    if (order && !called) st = { ...st, sub: `${st.sub} ${paOrderNow(order)}` };
  } else {
    const nm = esc(nameOf(v, cur));
    let sub = P.roll ? paOtherRolls(nm, P.roll, max) : paRound(P.r, fields);
    // „Runde 4 von 13“ steht ohne Punkt
    const and = (a: string, b: string): string => (/[.!?]$/.test(a) ? `${a} ${b}` : `${a}. ${b}`);
    if (called) sub = and(sub, paCalledBy(nm, called));
    else if (order) sub = and(sub, paOrderNow(order));
    st = { main: turnMain(v, cur), sub, tone: 'calm' };
  }
  return withOffline(v, cur, st, quick);
}

function withOffline(v: View, cur: string | null, st: Status, quick: string): Status {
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
