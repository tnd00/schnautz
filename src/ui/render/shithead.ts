/*
 * Shithead-Tisch als `NewTable` (Plan 2.8 Runde 3): Gegner, Stapel, Status mit 4er-Fenster und Bombe, eigener Platz,
 * Tauschrunde und Ergebnis als Modelle, die Bausteine in src/ui/table zeichnen. Während eines Ablaufs liest die Mitte
 * den Zwischenstand aus `SEQ.ov`, die eigene Hand vor dem Aufnehmen ebenso.
 */
import { shBetsOn } from '../../game/bets';
import { rankOf } from '../../game/cards';
import { shWinMs } from '../../game/constants';
import { rj, type Reject } from '../../game/reject';
import {
  shAlways,
  shCanBomb,
  shCanPlay,
  shCanThrow,
  shNeed,
  shNextIdx,
  shR,
  shTopRun,
  shTryWhy,
} from '../../game/shithead';
import type { Card, Player, Rank, ShitheadResult, ShPlayerView, View } from '../../game/types';
import { LOSER_MARK, LOSER_NAME, reignOf } from '../../game/games';
import { App } from '../app';
import { cardHTML, HAND_ICON } from '../cards';
import { lateOut, reignHTML } from './marks';
import { $, esc, hashStr, isMobile, num } from '../dom';
import { myTurn, nameOf, onlyBotsPlaying, pById, turnId } from '../helpers';
import { SEQ } from '../shithead/sequence';
import { winLeft, winSecs } from '../shithead/window';
import { taunt } from '../taunts';
import { betActionHTML, betsOnMeSub, betSub } from './bets';
import { betResultHTML, botsOnlyHTML, type Sheet, type SheetRow } from './result';
import { RESULT } from '../../content/texts/ui-docs';
import { STATUS, SH_SHEET, SH_STATUS, offlineWait, offline, playFor, waitWho } from '../../content/texts/status';
import { SH_TABLE } from '../../content/texts/table-sh';
import { SH_UI } from '../../content/texts/ui-sz-sh';
import { TABLE } from '../../content/texts/table';
import { ceremonyOn } from '../ceremony';
import { endMain, turnMain, waitSub, type Status } from '../status';
import { barGuard, twoLabel } from '../table/bar';
import { renderTable } from '../table/index';
import { fitHand, handHTML, whyText } from '../table/hand';
import { cardsMini, deckCards } from '../table/pile';
import { fanHTML, numHTML, THINKING, valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type {
  BarButton,
  BarModel,
  CenterModel,
  HandCard,
  MeModel,
  MeOut,
  SeatModel,
  SeatState,
  TagModel,
} from '../table/types';
import { sign } from '../sign';

type Source = 'hand' | 'up' | 'down';
type OwnCards = { hand: Card[]; up: Card[]; down: Card[] | number };

const count = (x: Card[] | number): number => (typeof x === 'number' ? x : x.length);

/** Wie oft jemand schon Shithead war. Das Mal der gerade beendeten Partie zählt erst nach der Enthüllung. */
export function shcHTML(p: Pick<Player, 'shc' | 'id'>): string {
  const n = num(p.shc) - (App.zerHide === p.id ? 1 : 0);
  return n > 0 ? `<span class="shc" title="${SH_UI.shcTitle}">${sign('💩', LOSER_NAME.shithead)} ${n}</span>` : '';
}

/** Krone für den letzten Sieger, Haufen für den amtierenden Shithead. */
export { reignHTML };

/** Die eigenen Karten (nur in der eigenen Ansicht sind Handkarten sichtbar). */
export function shMine(v: View): OwnCards | null {
  const P = v.sh?.P[App.me];
  return P && Array.isArray(P.hand) ? { hand: P.hand, up: P.up, down: P.down } : null;
}

/** Woher man gerade spielen muss: erst Hand, dann offene, dann verdeckte Tischkarten. */
export function shSrc(v: View): Source | null {
  const P = shMine(v);
  if (!P) return null;
  if (P.hand.length) return 'hand';
  if (P.up.length) return 'up';
  return count(P.down) ? 'down' : null;
}

const RANK_LABEL: Record<string, string> = SH_UI.rank;
export const shRankLabel = (r: Rank): string => RANK_LABEL[r] ?? r;

/** Was nach den Regeln am Tisch immer geht, in der Reihenfolge der Zahlen */
const shFree = (v: View): Rank[] => (['2', '3', '10'] as const).filter((r) => shAlways(v, r));

/** Was als Nächstes auf den Stapel darf. Die Regel dahinter steht in shNeed, dieselbe prüft shWhyNot. */
export function shPileInfo(v: View, pile: Card[]): string {
  const n = shNeed({ rules: v.rules, sh: { pile } });
  switch (n.k) {
    case 'empty':
      return SH_UI.pile.empty;
    case 'threes':
      return SH_UI.pile.threes;
    case 'two':
    case 'max':
    case 'min': {
      const txt =
        n.k === 'two'
          ? SH_UI.pile.two
          : n.k === 'max'
            ? SH_UI.pile.max
            : n.r === 'A'
              ? SH_UI.pile.ace(shFree(v))
              : SH_UI.pile.min(shRankLabel(n.r));
      return txt + (n.through ? ` ${SH_UI.pile.through}` : '');
    }
  }
}

/** Klassen aus Teilen, leere fallen weg */
const cl = (...xs: (string | false | null | undefined)[]): string => xs.filter(Boolean).join(' ');

/** Grund einer ausgegrauten Karte, derselbe Code wie shWhyNot beim Gastgeber (eigener Zug, Karte passt nicht) */
function noFit(v: View, c: Card): Reject {
  const pile = v.sh?.pile ?? [];
  const top = pile[pile.length - 1];
  return rj('sh.noFit', top ? { c, top } : { c });
}

/** Verdeckte und offene Tischkarten einer Person. `focus`: Die Hand ist leer, jetzt sind sie dran. */
function shTableHTML(v: View, P: ShPlayerView, mine: boolean, focus = false): string {
  const down = count(P.down);
  const up = P.up ?? [];
  const slots = Math.max(down, up.length);
  const src = mine ? shSrc(v) : null;
  const playing = mine && myTurn(v) && !v.sh?.win?.lock;
  const meP = pById(v, App.me);
  const swapping = mine && v.phase === 'swap' && !!meP && !meP.ready;
  // Am eigenen Platz sieht man die Hand ohnehin, bei Gegnern steht der Hinweis so hoch wie die Karten
  if (!slots) return mine ? '' : `<div class="tcards"><div class="tnone">${SH_UI.noTable}</div></div>`;
  const deal = App.anim.deal && 'deal';
  // Eine Tabulatorstelle für die eigene Reihe (gefuehl 3.5): die gewählte oder die erste antippbare Karte
  const blindAll = playing && src === 'down';
  const upTap = swapping || (mine && myTurn(v) && src === 'up');
  const upSel = (i: number) =>
    mine && ((swapping && App.sw.u === i) || (App.ss.src === 'up' && App.ss.idx.includes(i)));
  const stopUp = upTap
    ? Math.max(
        0,
        up.findIndex((_, i) => upSel(i)),
      )
    : -1;
  let h = `<div class="tcards${focus ? ' focus' : ''}">`;
  for (let i = 0; i < slots; i++) {
    h += '<div class="tslot">';
    if (i < down) {
      const blind = blindAll;
      h += cardHTML(Array.isArray(P.down) ? P.down[i] : null, {
        key: mine ? `down:${i}` : '',
        ...(blind ? { act: 'shd', i, drag: 'down', backName: SH_TABLE.down(i), tab: i === 0 ? 0 : -1 } : {}),
        cls: cl(blind && 'pick blindc', deal),
        style: `--d:${0.05 + i * 0.05}s`,
      });
    }
    if (i < up.length) {
      const c = up[i];
      const selectable = upTap;
      const selected = upSel(i);
      // Ausgegraut bleibt antippbar, der Tipp nennt dann den Grund (src/ui/shithead/input.ts)
      const dim = playing && src === 'up' && !shCanPlay(v, rankOf(c));
      const card = cardHTML(c, {
        key: mine ? `up:${c}` : '',
        ...(selectable ? { act: 'shu', i, drag: 'up' as const, tab: i === stopUp ? 0 : -1 } : {}),
        // In der Tauschrunde ist die offene Karte auch Ziel für eine Handkarte
        ...(swapping ? { drop: 'up' as const } : {}),
        sel: selected,
        dim,
        why: dim ? whyText(noFit(v, c)) : null,
        cls: cl(selectable && 'pick', deal),
        style: `--d:${0.2 + i * 0.05}s`,
      });
      h += `<div class="upc">${card}</div>`;
    }
    h += '</div>';
  }
  return `${h}</div>`;
}

/**
 * „9 dreht die Richtung“: Wer käme nach der Person am Zug? Sein Etikett „als Nächstes“ zeigt, wie herum es gerade geht.
 * Zu zweit gibt es keine Richtung, ohne die Regel dreht sie sich nie.
 */
function shNextUp(v: View): string | null {
  const S = v.sh;
  if (!S || v.phase !== 'play' || v.turn < 0 || !shR(v).nine) return null;
  if (v.players.filter((p) => !p.out && !S.finished.includes(p.id)).length < 3) return null;
  return v.players[shNextIdx(v, v.turn)].id;
}

const handFits = (v: View): boolean => !!shMine(v)?.hand.some((c) => shCanPlay(v, rankOf(c)));

/** „Vom Stapel probieren“ steht zur Wahl: Ich bin mit Handkarten dran und der Nachziehstapel liegt noch */
export const canTry = (v: View): boolean => shR(v).luck && num(v.sh?.deck) > 0 && myTurn(v) && shSrc(v) === 'hand';

/** Der Nachziehstapel leuchtet nur, wenn keine Handkarte passt, sonst lenkt er in jedem Zug vom Legen ab */
export const tryGlow = (v: View): boolean => canTry(v) && !shTryWhy(v, App.me) && !handFits(v);

/** Etikett an der Kachel: gegangen, Platz, Shithead, Tauschrunde, am Zug, 4er rein, als Nächstes, sonst die Zahl der Tipps */
function shTag(v: View, p: Player): TagModel | null {
  const S = v.sh;
  if (!S) return null;
  const over = v.phase === 'over';
  if (p.out) return { text: TABLE.tag.out, kind: 'plain', cls: 'outt' };
  if (S.finished.includes(p.id))
    return lateOut(v, p.id) ? null : { text: TABLE.tag.place(num(p.place)), kind: 'plain' };
  // Bis zur Enthüllung verrät auch das Etikett den Shithead nicht
  if (over && S.shithead === p.id && App.zerHide !== p.id)
    return { text: 'Shithead', sign: LOSER_MARK.shithead, kind: 'loser', cls: 'outt' };
  if (v.phase === 'swap')
    return p.ready
      ? { text: TABLE.tag.ready, kind: 'done', cls: 'done' }
      : { text: SH_TABLE.tag.swap, kind: 'turn', cls: 'turn', think: true };
  if (v.phase === 'play' && turnId(v) === p.id) return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: true };
  if (v.phase === 'play' && S.win?.by.includes(p.id)) return { text: SH_TABLE.tag.four, kind: 'four', cls: 'four' };
  if (shNextUp(v) === p.id) return { text: TABLE.meTile.next, kind: 'role' };
  const n = v.phase === 'play' ? shBetsOn(v, p.id).length : 0;
  return n ? { text: `🔮 ${n}`, kind: 'bet', cls: 'bet', title: SH_TABLE.tag.bets } : null;
}

/**
 * Gegnerkachel: Tischkarten oder ohne sie ein gehaltener Fächer mit „auf der Hand“ in der Mitte. Ohne die Worte
 * sähen zwei Kartenrücken aus wie verdeckte Tischkarten, die man nur einzeln aufdecken darf. Höchstens vier Karten,
 * damit es auch in schmale Kacheln passt. Am Ende liegen die übrigen Handkarten offen.
 */
function shSeat(v0: View, p0: Player): SeatModel | null {
  // Während eines Ablaufs zeigen die Kacheln noch den Stand davor, sonst verrät die Zahl die blinde Karte vorab
  const old = SEQ.ov && SEQ.prev?.sh?.P[p0.id] ? SEQ.prev : null;
  const v = old ?? v0;
  const p = (old && pById(old, p0.id)) || p0;
  const S = v.sh;
  const P = S?.P[p.id];
  if (!S || !P) return null;
  const over = v.phase === 'over';
  const hn = count(P.hand);
  // Keine Tischkarten mehr: Dann zählen nur noch die Handkarten und die sollen alle sehen
  const handOnly = !over && hn > 0 && !P.up.length && !count(P.down);
  // Bis zur Enthüllung verraten weder Wert noch offene Restkarten noch der Vorlesetext den Shithead
  const hide = over && !!App.zerHide;
  const revealed = Array.isArray(P.hand) && over && !hide ? cardsMini(P.hand) : '';
  const rg = reignOf(v);
  const late = lateOut(v, p.id);
  const reign =
    late || (over && App.zerHide === p.id)
      ? ''
      : rg?.lose === p.id
        ? SH_TABLE.reign
        : rg?.win === p.id
          ? TABLE.crown
          : '';
  const done = S.finished.includes(p.id) && !late;
  const on = v.phase === 'play' && turnId(v) === p.id;
  const tag = shTag(v, p);
  const st: SeatState[] = [];
  if (on) st.push('turn');
  if (done) st.push('done');
  if (p.out || done) st.push('out');
  if (!p.online) st.push('offline');
  const body = handOnly
    ? fanHTML(hn, {
        max: 4,
        deg: 14,
        word: SH_UI.fanWord,
        title: SH_UI.handOnly(TABLE.cards(hn)),
        deal: !!App.anim.deal,
      })
    : shTableHTML(v, P, false);
  // Die Zahl der Handkarten steht als Wert auf der Unterkante, ohne Tischkarten nennt sie schon der Fächer
  // Bis zur Enthüllung hält ein unsichtbarer Wert die Höhe, sonst springt der Tisch (.hold in table.css)
  const value = handOnly
    ? ''
    : valueHTML({
        k: 'cards',
        html: `${hn}${HAND_ICON}`,
        title: hide ? '' : TABLE.cards(hn),
        cls: hide ? 'hold' : '',
      });
  const ohand = revealed ? `<span class="ohand" title="${SH_UI.ohand}">${revealed}</span>` : '';
  return {
    id: p.id,
    name: p.name,
    marks: reignHTML(v, p.id),
    bot: !!p.bot,
    value,
    // Der neue Zähler ohne das neue Mal, während des Ablaufs also derselbe wie davor
    count: ohand + shcHTML(p0),
    tag,
    body,
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: handOnly ? ['sh', 'handonly'] : ['sh'],
    say: SH_TABLE.seat({
      bot: !!p.bot,
      reign,
      hand: hn,
      up: P.up.length,
      down: count(P.down),
      tag: tag?.text ?? '',
      hide,
    }),
  };
}

/** Nachziehstapel, Ablagestapel und verbrannte Karten. Während einer Sequenz zeigt sie deren Zwischenstand. */
function shCenter(v: View): CenterModel | null {
  const S = v.sh;
  if (!S) return null;
  const ov = SEQ.ov;
  const pile = ov ? ov.pile : S.pile;
  const burned = ov ? ov.burned : num(S.burned);
  // Nachgezogen wird erst nach dem Ablauf sichtbar, wie bei den Kacheln
  const dn = num((ov && SEQ.prev?.sh ? SEQ.prev.sh : S).deck);
  let pileHTML = '';
  for (let k = Math.max(0, pile.length - 5); k < pile.length; k++) {
    // Jede Karte liegt leicht schief, aber immer gleich (Hash statt Zufall). Nur wenig, sonst ragt sie in den Hinweis darunter
    const hh = hashStr(`${pile[k]}:${k}`);
    const isTop = k === pile.length - 1;
    pileHTML += cardHTML(pile[k], {
      key: '',
      cls: isTop && App.anim.pilePop && !ov ? 'pop' : '',
      style: `--rot:${(hh % 15) - 7}deg; left:${(hh % 7) - 3}px; top:${((hh >> 3) % 5) - 2}px`,
    });
  }
  if (!pile.length) pileHTML = `<div class="emptyslot">${SH_UI.pileEmpty}</div>`;
  const info = shPileInfo(v, pile);
  // 4er-Fenster: Ein Ring um den Stapel zählt die Sperre für alle herunter (Ticker in src/ui/shithead/window.ts).
  // Wer 4er oder eine Bombe hat, liest „Reinwerfen!“ am Stapel, der Knopf dazu steht in der Knopfleiste. Während
  // eines Ablaufs noch nicht
  const lock = !ov && v.phase === 'play' && !!S.win?.lock;
  const wl = lock ? winLeft() : 0;
  const ring = lock
    ? `<span class="wincd" id="wincd" style="--p:${Math.min(1, wl / shWinMs(v.rules)).toFixed(2)}"><b>${winSecs(wl)}</b></span>`
    : '';
  const quick = ov ? null : shQuick(v);
  const luck = !ov && canTry(v);
  return {
    cap: SH_UI.cap,
    label: SH_TABLE.center(pile.length, info),
    stacks: [
      {
        k: 'deck',
        cls: 'deck',
        title: SH_UI.deck,
        // Die Zahl am Stapel reicht als Beschriftung, darunter ist Platz für lange Hinweise zum Ablagestapel
        body: deckCards(dn) + (dn ? numHTML(dn, { cls: 'pcount', title: SH_UI.deckCount }) : ''),
        ...(luck && { act: { act: 'shtry', label: SH_UI.deckTry(dn) }, can: tryGlow(v) }),
      },
      {
        k: 'pile',
        cls: 'pile',
        title: '',
        body: pileHTML + ring,
        cnt: quick
          ? { text: SH_TABLE.throwIn, warn: true }
          : { text: info, warn: shNeed({ rules: v.rules, sh: { pile } }).k === 'max' },
        count: pile.length > 5 ? pile.length : undefined,
        drop: 'pile',
        can: !!quick,
      },
      {
        k: 'counter',
        cls: 'burned',
        title: SH_UI.burned,
        body: `<span class="flame">🔥</span><b>${burned}</b>`,
        cnt: { text: SH_UI.burnedCnt },
      },
    ],
  };
}

/** Knopf zum Reinwerfen der eigenen 4er. Macht die letzte 4 den Stapel voll, ist es eine Bombe. */
function throwBtn(v: View): string {
  const t = shCanThrow(v, App.me);
  if (!t) return '';
  const top = shTopRun(v);
  const have = (top.r === '4' ? top.k : 0) + t.idx.length;
  const n = t.idx.length;
  const label = SH_UI.throwIn(n, t.src === 'up');
  if (have >= 4) return `<button class="btn bomb pulse" data-act="shthrow">${SH_UI.bombThrow(label)}</button>`;
  return `<button class="btn throw pulse" data-act="shthrow">${label}</button>`;
}

/** Was ich gerade außer der Reihe reinwerfen kann: 4er ins offene Fenster oder eine Bombe, sonst null. */
export function shQuick(v: View): 'shthrow' | 'shbomb' | null {
  const S = v.sh;
  if (v.game !== 'shithead' || v.phase !== 'play' || !S || !shMine(v)) return null;
  if (S.win) return shCanThrow(v, App.me) ? 'shthrow' : null;
  return shCanBomb(v, App.me) ? 'shbomb' : null;
}

/** Knopf für eine schnelle Aktion außer der Reihe: 4er reinwerfen oder Bombe einwerfen. */
export function quickHTML(v: View): string {
  const q = shQuick(v);
  if (q === 'shthrow') return throwBtn(v);
  const bm = q && shCanBomb(v, App.me);
  if (!bm) return '';
  const what = `${bm.idx.length > 1 ? `${bm.idx.length}× ` : ''}${esc(shRankLabel(bm.r))}`;
  return `<button class="btn bomb pulse" data-act="shbomb">${SH_UI.bombIn(what)}</button>`;
}

/**
 * Status als Daten: wer dran ist, neuer Stapel mit 4er-Knopf, Bombe-Knopf. Ohne DOM, damit Vitest jede Phase prüfen
 * kann. renderTable liest daraus den Satz für den Vorleser und die Knöpfe für die Knopfleiste (src/ui/status.ts).
 */
export function shStatus(v: View): Status {
  const S = v.sh;
  const me = pById(v, App.me);
  const mine = shMine(v);
  const src = shSrc(v);
  const tId = turnId(v);
  if (!S) return { main: '', sub: '', tone: 'calm' };
  if (v.phase === 'swap') {
    const wait = v.players.filter((p) => !p.ready && !p.out).map((p) => p.id);
    return me && !me.ready
      ? { main: `<em>${SH_STATUS.swap}</em>`, sub: SH_STATUS.swapSub, tone: 'turn' }
      : { main: SH_STATUS.swap, sub: waitSub(v, wait), tone: 'calm' };
  }
  if (v.phase === 'over') {
    const revealing = !!App.zerHide || ceremonyOn();
    return { main: endMain(v, revealing), sub: revealing ? SH_STATUS.overSub : '', tone: 'over' };
  }
  if (v.phase !== 'play') return { main: '', sub: '', tone: 'calm' };
  const canAny = !!mine && (src === 'hand' || src === 'up') && mine[src].some((c) => shCanPlay(v, rankOf(c)));
  const meDone = S.finished.includes(App.me);
  let st: Status = { main: '', sub: '', tone: 'calm' };
  let quick = '';
  if (meDone && me) {
    st = {
      main: STATUS.done,
      sub: betSub(v, num(me.place)) ?? SH_STATUS.doneSub(num(me.place)),
      tone: 'calm',
    };
    // Nur noch KIs am Spielen: abkürzen statt zuschauen
    if (onlyBotsPlaying(v)) quick = botsOnlyHTML(v, true);
  }
  if (myTurn(v) && S.win?.lock) {
    // Die Restzeit zeigt der Ring am Stapel (shCenter)
    st = { main: `<em>${STATUS.soon}</em>`, sub: SH_STATUS.winMine, tone: 'alert' };
  } else if (myTurn(v)) {
    const sub =
      src === 'down'
        ? SH_STATUS.blindSub
        : !canAny
          ? canTry(v)
            ? SH_STATUS.noFitTry
            : SH_STATUS.noFit
          : src === 'up'
            ? SH_STATUS.upNow
            : SH_STATUS.pick;
    st = { main: `<em>${src === 'down' ? SH_STATUS.blind : STATUS.myTurn}</em>`, sub, tone: 'turn' };
  } else if (!meDone) {
    // Mit eigener 4 steht der Knopf statt der Unterzeile (quickHTML), ohne bleibt nur der Tipp-Hinweis
    const four = !!shCanThrow(v, App.me);
    st = { main: turnMain(v, tId), sub: betsOnMeSub(v) ?? '', tone: S.win && four ? 'alert' : 'calm' };
  }
  if (mine && !quick) quick = quickHTML(v);

  const actor = tId ? pById(v, tId) : null;
  if (actor && actor.id !== App.me && !actor.online) {
    const nm = esc(actor.name);
    st = { ...st, off: actor.id };
    // Ein schneller Knopf (4er, Bombe, Vorspulen) hat Vorrang, sonst hätte der Gastgeber gar keine Aktion mehr
    if (App.role === 'host' && !quick) {
      if (!meDone) st = { ...st, main: offline(`<b>${nm}</b>`) };
      // Während der 4er-Sperre gesperrt, der Tipp nennt den Grund (src/ui/events.ts)
      const lock = S.win?.lock
        ? ` aria-disabled="true" aria-description="${esc(whyText(rj('sh.winLock')) ?? '')}"`
        : '';
      quick = `<button class="btn ghost small" data-act="skip"${lock}><span class="qlbl">${playFor(nm, v.rules.turnSecs)}</span></button>`;
    } else st = { ...st, sub: offlineWait(nm, v.rules.turnSecs) };
  }
  // Schnelle Knöpfe ersetzen den Hinweis, die Zeile behält ihre Höhe
  return quick ? { ...st, quick } : st;
}

/** Tauschrunde: eigene Tisch- und Handkarten groß über dem Spielfeld, das noch nicht gebraucht wird. */
function swapModel(v: View, me: Player, mine: OwnCards): MeModel {
  const ready = me.ready;
  let head: string;
  let btns: BarButton[];
  if (!ready) {
    head = `<b>${SH_UI.swapTitle}</b><span>${SH_UI.swapTip(shFree(v))}</span>`;
    btns = [{ act: 'shready', label: SH_UI.ready, intent: 'go', cls: 'primary', ok: true }];
  } else {
    const wn = v.players.filter((p) => !p.ready && !p.out).map((p) => p.name);
    head = wn.length
      ? `<b>${SH_UI.readyBang}</b><span>${SH_UI.waitFor(waitWho(wn.map(esc)))}${THINKING}</span>`
      : `<b>${SH_UI.readyBang}</b><span>${SH_UI.soon}</span>`;
    btns =
      wn.length && App.role === 'host'
        ? [{ act: 'force', label: SH_UI.force, intent: 'alt', cls: 'ghost', ok: true }]
        : [];
  }
  const deal = App.anim.deal && 'deal';
  const cards: HandCard[] = mine.hand.map((c, i) => ({
    c,
    i,
    ...(ready ? {} : { act: 'shh', drag: 'hand' as const, drop: 'hand' as const }),
    sel: !ready && App.sw.h === i,
    cls: cl(!ready && 'pick', deal),
    delay: 0.3 + i * 0.06,
  }));
  return {
    head: null,
    lead: `<div class="swhead">${head}</div>`,
    rows:
      `<div class="swrow"><span class="swlbl">${SH_UI.onTable}</span>` +
      shTableHTML(v, mine, true) +
      `</div><div class="swrow"><span class="swlbl">${SH_UI.inHand}</span>` +
      handHTML({ kind: 'row', cls: 'shhand', label: SH_TABLE.hand(cards.length), cards, fit: true }) +
      '</div>',
    bar: { btns },
    st: ready ? ['swapping'] : ['swapping', 'turn'],
    cls: ['shme'],
    say: SH_TABLE.meSwap(ready),
  };
}

/**
 * Grund, warum Ausspielen, Aufnehmen oder Probieren gerade nicht geht, mit demselben Code, den der Gastgeber senden würde.
 * `null` heißt, der Knopf geht. Liest dieselbe Auswahl wie die Knopfleiste, src/ui/events.ts zeigt ihn beim Tipp.
 */
export function shBarWhy(v: View, act: 'shplay' | 'shpickup' | 'shtry'): Reject | null {
  if (act === 'shtry') return shTryWhy(v, App.me);
  const S = v.sh;
  const mine = shMine(v);
  const src = shSrc(v);
  if (!S || !mine || v.phase !== 'play' || !myTurn(v) || (src !== 'hand' && src !== 'up')) return rj('any.notYourTurn');
  if (S.win?.lock) return rj('sh.winLock');
  if (act === 'shpickup') return S.pile.length ? null : rj('sh.pileEmpty');
  const idx = App.ss.src === src ? App.ss.idx : [];
  const c = mine[src][idx[0]];
  if (!c) return rj('any.pickCard');
  return shCanPlay(v, rankOf(c)) ? null : noFit(v, c);
}

/**
 * Tipp oder Taste auf einen Shithead-Knopf (src/ui/events.ts): `true` heißt Zug schicken, ein Code heißt Grund zeigen,
 * `false` heißt still nichts tun. `shown` sagt, ob der Knopf gesperrt gezeichnet ist (aria-disabled). Gilt der Tipp
 * wohl dem vorigen Knopf (barGuard) oder zeigt der Tisch noch den alten Stand (SEQ.busy), wird nichts begründet,
 * wie bei ausgegrauten Karten (shDimWhy). „Für X spielen“ (`skip`) ist nur während der 4er-Sperre gesperrt.
 */
export function shBtnTap(
  v: View | null,
  act: 'shplay' | 'shpickup' | 'shtry' | 'skip',
  shown: boolean,
): boolean | Reject {
  if (act === 'skip') {
    if (!shown) return true;
    return !SEQ.busy && v?.game === 'shithead' && v.sh?.win?.lock ? rj('sh.winLock') : false;
  }
  if (!v || App.busy || barGuard(act)) return false;
  const why = shBarWhy(v, act);
  if (!why) return true;
  return shown && !SEQ.busy ? why : false;
}

/**
 * Knöpfe am eigenen Platz im Spiel. Feste Plätze: Aufnehmen links und Ausspielen rechts (User 28.11.2026) stehen im ganzen eigenen Zug
 * an derselben Stelle und sind nur gesperrt (aria-disabled mit Grund). „Alle n wählen“ (oder 4er und Bombe) kommt bei
 * Bedarf auf den mittleren Platz, der sonst frei bleibt, damit niemand dort aus Versehen aufnimmt. Mit „Vom Stapel
 * probieren“ steht dort sonst „Probieren“, der Nachziehstapel selbst geht immer. Wer fertig ist, bekommt den Tipp-Knopf.
 */
function shBar(v: View, mine: OwnCards, src: Source | null, canAny: boolean): BarModel {
  const S = v.sh;
  const locked = myTurn(v) && !!S?.win?.lock;
  if (S && myTurn(v) && (src === 'hand' || src === 'up')) {
    const arr = mine[src];
    const selIdx = App.ss.src === src ? App.ss.idx : [];
    const selRank = selIdx.length ? rankOf(arr[selIdx[0]]) : null;
    const label = selRank ? SH_UI.play(selIdx.length, shRankLabel(selRank)) : SH_UI.playBare;
    const sameN = selRank && !shQuick(v) ? arr.filter((c) => rankOf(c) === selRank).length : 0;
    const all = sameN > selIdx.length;
    const playWhy = shBarWhy(v, 'shplay');
    const pickWhy = shBarWhy(v, 'shpickup');
    const calm = canAny || !!pickWhy;
    const luck = !all && !shQuick(v) && canTry(v);
    const luckWhy = luck ? shBarWhy(v, 'shtry') : null;
    const btns: BarButton[] = [
      {
        act: 'shpickup',
        // Die Zahl fällt bei leerem Stapel und neben einem mittleren Knopf weg, sonst bricht die Beschriftung um
        label: S.pile.length && !all && !luck ? SH_UI.pickupN(S.pile.length) : SH_UI.pickup,
        intent: 'take',
        cls: calm || luck ? 'ghost' : 'wood',
        ok: !pickWhy,
        pulse: !calm && !luck,
        why: pickWhy,
      },
      {
        act: 'shplay',
        label: esc(locked ? SH_UI.moment : label),
        intent: 'go',
        cls: 'primary',
        ok: !playWhy,
        pulse: !playWhy,
        why: playWhy,
      },
    ];
    // Den mittleren Platz nimmt sonst der 4er- oder Bombe-Knopf aus dem Status (shQuick, barHTML setzt ihn dorthin)
    if (all)
      btns.splice(1, 0, {
        act: 'shselall',
        // Schmale Handys: „Alle 3“, sonst bricht der Knopf zweizeilig um (shithead-flow.css)
        label: twoLabel(SH_UI.selAll(sameN), SH_UI.selAllShort(sameN)),
        intent: 'alt',
        cls: 'ghost',
        ok: true,
      });
    // Passt keine Handkarte, ist Probieren der bessere Versuch und zieht den Blick auf sich
    if (luck)
      btns.splice(1, 0, {
        act: 'shtry',
        label: SH_UI.tryLuck,
        title: SH_UI.tryLuckTitle,
        intent: 'alt',
        cls: calm ? 'ghost' : 'wood',
        ok: !luckWhy,
        pulse: !calm && !luckWhy,
        why: luckWhy,
      });
    // Der mittlere Platz bleibt frei, bis „Alle n wählen“ kommt, sonst rutschen Aufnehmen und Ausspielen
    return { btns, slots: 3, hole: 1 };
  }
  return { btns: [], extra: S?.finished.includes(App.me) ? betActionHTML(v) : '' };
}

/** Eigener Platz: Kopf, Tischkarten und Hand, Knöpfe. Wer nicht mitspielt, bekommt einen Satz. */
function shMe(v: View): MeModel | MeOut | null {
  const S = v.sh;
  if (!S) return null;
  const me = pById(v, App.me);
  const mine = shMine(v);
  const swap = v.phase === 'swap';
  // Auch ohne eigenen Platz bleiben die alten Klassen, .shme gibt die Breite vor
  if (!me || !mine) return { out: SH_UI.notIn, cls: swap ? ['shme', 'swapping'] : ['shme'] };
  if (swap) return swapModel(v, me, mine);
  const src = shSrc(v);
  const canAny = (src === 'hand' || src === 'up') && mine[src].some((c) => shCanPlay(v, rankOf(c)));
  const playing = myTurn(v) && !S.win?.lock;
  const meDone = S.finished.includes(App.me) && !lateOut(v, App.me);
  const hand = SEQ.ov?.myHand ?? mine.hand;
  // Ist die Hand leer, rücken die Tischkarten groß in den Fokus
  const focus = !hand.length && (src === 'up' || src === 'down');
  const deal = App.anim.deal && 'deal';
  const cards: HandCard[] = hand.map((c, i) => {
    // Während der kurzen Sperre darf man schon auswählen, nur noch nicht legen
    const selectable = myTurn(v) && src === 'hand';
    const dim = playing && src === 'hand' && !shCanPlay(v, rankOf(c));
    return {
      c,
      i,
      ...(selectable ? { act: 'shh', drag: 'hand' as const } : {}),
      sel: App.ss.src === 'hand' && App.ss.idx.includes(i),
      // Ausgegraut mit Grund (aria-disabled), der Tipp nennt ihn am Stapel (shWhyTap)
      dim,
      why: dim ? noFit(v, c) : null,
      cls: cl(selectable && 'pick', deal),
      delay: 0.3 + Math.min(i, 8) * 0.06,
    };
  });
  const rows =
    `<div class="shrow${focus ? ' focus' : ''}">${shTableHTML(v, mine, true, focus)}` +
    // Ab 10 Handkarten stapeln sich gleiche Werte (Stapelhand in src/ui/table/hand.ts)
    (hand.length
      ? handHTML({
          kind: 'row',
          cls: 'shhand',
          label: SH_TABLE.hand(hand.length),
          cards,
          fit: true,
          ...(hand.length >= 10 ? { group: 'rank' as const } : {}),
        })
      : '') +
    '</div>';
  const pill = hand.length
    ? `${hand.length}${HAND_ICON}<span class="hw">${TABLE.handWord(hand.length)}</span>`
    : `${HAND_ICON}${SH_UI.handEmpty}`;
  // Bis zur Enthüllung verrät auch der eigene Wert nicht, wer übrig blieb. Unsichtbar hält er Platz (.hold)
  const hide = v.phase === 'over' && !!App.zerHide;
  // Während eines Ablaufs wie die Kacheln der anderen noch der Stand davor
  const next = shNextUp(SEQ.ov && SEQ.prev?.sh ? SEQ.prev : v) === App.me ? TABLE.meTile.next : '';
  const tag = meDone ? TABLE.tag.place(num(me.place)) : next;
  return {
    head: {
      marks: reignHTML(v, me.id),
      count: shcHTML(me),
      tags: tag && `<span class="tag">${tag}</span>`,
      pill: `<span class="pill${hide ? ' hold' : ''}">${pill}</span>`,
    },
    rows,
    bar: shBar(v, mine, src, canAny),
    st: playing ? ['turn'] : [],
    cls: ['shme'],
    say: SH_TABLE.me({
      turn: playing,
      place: meDone ? num(me.place) : 0,
      hand: hand.length,
      up: mine.up.length,
      down: count(mine.down),
      hide,
      tag: next,
    }),
  };
}

/** Zeichnet den ganzen Tisch neu (Auswahl, Ende eines Aufnehmens im Ablauf). */
export function renderSh(v: View): void {
  renderTable(v);
}

/** Abstände zwischen den Gegnerkacheln in der Tauschrunde, wie in fit.css. Die Reihen lassen Wert und Etikett Platz. */
const SWAP_GAP_X = 8;
const SWAP_GAP_Y = 22;
/** Kleiner dürfen Kacheln nicht werden, sonst übernimmt das Karussell. */
const SWAP_MIN_W = 92;
const SWAP_MIN_H = 80;
/** Kleinste Kartenbreite der Kacheln, wie clamp in fit-shithead.css. Darunter würde das CSS größer zeichnen als geplant. */
const SWAP_MIN_TW = 26;
/** Platz für den Uhrbalken unter dem Namen, wenn ein Zeitlimit läuft: 3 px Balken und je 4 px Rand (shithead-flow.css) */
const SWAP_CLK = 11;

/** Raster der Tauschrunde weg, damit andere Spiele wieder das Karussell bekommen. */
export function clearSwapGrid(): void {
  const el = $('#opps');
  delete el.dataset.grid;
  el.style.removeProperty('--cols');
  el.style.removeProperty('--rowh');
}

/**
 * Tauschrunde am Handy: Die Mitte wird noch nicht gebraucht, also füllen die Gegner den Platz.
 * Alle Kacheln sind gleich groß. Gewählt wird die Aufteilung in eine bis drei Reihen mit den größten Karten,
 * bei drei Gegnern auf einem langen Handy also zwei oben und einer darunter.
 */
export function swapGrid(
  w0: number,
  h0: number,
  n: number,
  clk = 0,
): { tw: number; cols: number; rowh: number } | null {
  let best: { tw: number; cols: number; rowh: number } | null = null;
  for (let rows = 1; rows <= Math.min(3, n); rows++) {
    const cols = Math.ceil(n / rows);
    const w = (w0 - (cols - 1) * SWAP_GAP_X) / cols;
    const h = (h0 - (rows - 1) * SWAP_GAP_Y) / rows;
    // Zu schmale oder zu flache Kacheln überlappen, dann lieber das Karussell
    if (w < SWAP_MIN_W || h < SWAP_MIN_H) continue;
    // Kartenbreite wie in fit.css: drei Stapel nebeneinander, darunter Name und Anzahl
    // `clk`: Läuft ein Zeitlimit, hält jede Kachel Platz für den Uhrbalken frei (data-clock), sonst rückt er an die Pille
    const tw = Math.min((w - 18) / 3.25, (h - 54 - clk) / 1.5, 78);
    // Unter der Mindestbreite rückt die Pille an Name und Etikett der nächsten Reihe (Englisch 430x740)
    if (tw < SWAP_MIN_TW) continue;
    // Mehr Reihen nur, wenn die Karten dadurch spürbar größer werden
    if (!best || tw > best.tw + 2) best = { tw, cols, rowh: Math.min(h, tw * 1.5 + 54 + clk) };
  }
  return best;
}

/** Raster aus swapGrid an #opps, ohne passende Aufteilung bleibt das Karussell */
export function layoutSwapOpps(v: View): void {
  const el = $('#opps');
  const n = el.children.length;
  if (v.phase !== 'swap' || !isMobile() || !n) {
    clearSwapGrid();
    return;
  }
  // Als Raster ausmessen: Das Karussell gibt den Platz frei, den das Raster füllen würde
  el.classList.remove('car');
  el.style.removeProperty('height');
  el.dataset.grid = '1';
  const clk = $('#table').hasAttribute('data-clock') ? SWAP_CLK : 0;
  const best = swapGrid(el.clientWidth, el.clientHeight - parseFloat(getComputedStyle(el).paddingTop || '0'), n, clk);
  if (!best) {
    clearSwapGrid();
    return;
  }
  el.style.setProperty('--cols', String(best.cols));
  el.style.setProperty('--rowh', `${Math.floor(best.rowh)}px`);
}

function shitheadResult(v: View): ShitheadResult | null {
  return v.result?.reason === 'shithead' ? v.result : null;
}

/**
 * Ergebnisblatt am Ende als Daten: Shithead mit übrigen Karten als Schlüsselzeile, Spruch oder Duell, Tipps,
 * eigene Zeile und die übrigen in Reihenfolge. `null` außerhalb des Partieendes.
 */
export function shSheet(v: View): Sheet | null {
  const r = shitheadResult(v);
  if (v.phase !== 'over' || !r) return null;
  const loser = r.shithead;
  const names = r.names ?? {};
  const nm = (id: string) => esc(nameOf(v, id, names[id]));
  const title = loser === App.me ? SH_UI.titleMe : loser ? SH_UI.titleOther(nm(loser)) : SH_UI.over;
  // Meist, wer zuerst fertig war. Niemand, wenn sich jemand erst danach auf den Platz gesetzt hat
  const first = v.winner;
  let tt: Sheet['taunt'] = null;
  if (loser) {
    const seed = `o${v.games}`;
    if (loser === App.me) tt = { text: taunt('shLoserSelf', null, seed), good: false };
    else if (first === App.me) tt = { text: taunt('shWinSelf', null, seed), good: true };
    else tt = { text: taunt('shLoserOther', { name: nameOf(v, loser, names[loser]) }, seed), good: false };
  }
  const order = loser ? [...r.ranking, loser] : r.ranking;
  const rows: SheetRow[] = order.map((id, i) => {
    const p = pById(v, id);
    const isL = id === loser;
    const P = v.sh?.P[id];
    const left: Card[] =
      isL && P
        ? [...(Array.isArray(P.hand) ? P.hand : []), ...(P.up ?? []), ...(Array.isArray(P.down) ? P.down : [])]
        : [];
    const what = isL ? SH_SHEET.left(left.length) : id === first ? SH_SHEET.first : SH_SHEET.done;
    const n = num(p?.shc);
    return {
      id,
      place: i + 1,
      name: nm(id),
      hat: isL ? sign(LOSER_MARK.shithead, LOSER_NAME.shithead) : id === first ? sign('👑') : undefined,
      core: n ? `${what} · ${SH_SHEET.count(n)}` : what,
      // Kurzform für lange Namen am Handy: Platz und Krone sagen „fertig“ und „zuerst“ schon, der Zähler wie am Tisch
      short: n ? SH_SHEET.countShort(n) : id === first ? SH_SHEET.firstShort : undefined,
      cards: isL ? left : undefined,
      tone: isL ? 'lose' : id === first ? 'win' : undefined,
    };
  });
  return {
    icon: sign(loser === App.me ? LOSER_MARK.shithead : loser ? '🏆' : '👋'),
    title,
    // Groß steht der Shithead, mein eigener Sieg klein darunter (User, 28.12.2026)
    lead: loser && first === App.me ? RESULT.youWin : '',
    key: loser,
    taunt: tt,
    bets: betResultHTML(v, r.bets, r.shithead, 'Shithead'),
    rows,
    next: 'game',
  };
}

export const shSpec: NewTable = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: shSeat,
  center: shCenter,
  me: shMe,
  status: shStatus,
  sheet: shSheet,
  drag: true,
  after(v) {
    fitHand();
    layoutSwapOpps(v);
  },
};
