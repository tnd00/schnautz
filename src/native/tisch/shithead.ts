/*
 * W78: Shithead als Szene der Tischsprache v1. Gebaut wie ./durak.ts aus der View und denselben Regeln wie der Web-Tisch
 * (shSrc, shWhyNot, shBarWhy, shQuick, shStatus, shSheet), nie aus dem DOM.
 *
 * Während eines Ablaufs (SEQ.ov) liegt der neue Stand schon in der View, der Tisch zeigt ihn aber erst danach. Die Szene
 * zeigt dann wie der Tisch den Stand davor (SEQ.prev), die Mitte aus SEQ.ov und nur die eigenen Karten schon neu. Tipps
 * und Gründe an Karten fehlen so lange, sie kämen aus dem neuen Stapel und verrieten eine blinde Karte vorab. Die Knöpfe
 * außer der Reihe (4er, Bombe) stehen wie am Web-Tisch sofort da, dort zählt, wer schneller ist.
 */
import { shWinMs } from '../../game/constants';
import { dropOf, type DragKey, type DropKey } from '../../game/drop';
import { shSameAs } from '../../game/drop/shithead';
import { rj } from '../../game/reject';
import { shBombWhy, shCanBomb, shCanThrow, shNeed, shR, shThrowWhy, shTryWhy, shWhyNot } from '../../game/shithead';
import type { Action, Card, LogEntry, Player, View } from '../../game/types';
import { ctxOfView } from '../../content/texts';
import { dragLabel } from '../../content/texts/drag';
import { SH_SHEET, SH_STATUS } from '../../content/texts/status';
import { TABLE } from '../../content/texts/table';
import { SH_TABLE } from '../../content/texts/table-sh';
import { TISCH } from '../../content/texts/tisch';
import { TISCH_SH } from '../../content/texts/tisch-sh';
import { SH_UI } from '../../content/texts/ui-sz-sh';
import { doAct } from '../../net/dispatch';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { decisivePlay, SEQ_CARD_GAP_MS, slowExtraMs } from '../../ui/ceremony-plan';
import { num } from '../../ui/dom';
import { quickLock, shSelectAll, shTap } from '../../ui/events';
import type { CueEvent, Msg } from '../../ui/feedback';
import { myTurn, pById } from '../../ui/helpers';
import { calm, prefs } from '../../ui/prefs';
import { quickHTML, shBarWhy, shMine, shPileInfo, shQuick, shSpec, shSrc, tryGlow } from '../../ui/render/shithead';
import { SEQ } from '../../ui/shithead/sequence';
import { winLeft } from '../../ui/shithead/window';
import { sfx } from '../../ui/sound';
import type { BarButton } from '../../ui/table/types';
import {
  actHit,
  barOf,
  type Built,
  card,
  countWords,
  endWord,
  dropKey,
  faceOf,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  plain,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  symOf,
  type TischGame,
  why,
} from './base';

type Row = 'hand' | 'up';

const count = (x: readonly Card[] | number): number => (typeof x === 'number' ? x : x.length);

/** Ansicht, die der Tisch gerade zeigt: während eines Ablaufs die davor */
const shown = (v: View): View => (SEQ.ov && SEQ.prev?.sh ? SEQ.prev : v);

/** Ablage, wie sie gerade zu sehen ist */
const pileOf = (v: View): readonly Card[] => SEQ.ov?.pile ?? v.sh?.pile ?? [];

/**
 * Karten, die in diesem Ablauf schon auf dem Stapel lagen. Verbrennt er oder nimmt ihn jemand, leert der Ablauf
 * `ov.pile`, die Plätze der anderen zeigen aber noch den Stand davor: Ohne das Merken läge die Karte dort kurz wieder.
 */
const LAG: { ov: typeof SEQ.ov; cards: Set<Card> } = { ov: null, cards: new Set() };
function played(): readonly Card[] {
  if (LAG.ov !== SEQ.ov) Object.assign(LAG, { ov: SEQ.ov, cards: new Set() });
  SEQ.ov?.pile.forEach((c) => LAG.cards.add(c));
  return [...LAG.cards];
}

/** Lege- und Tauschzüge gehen denselben Weg wie nach dem Ziehen im Web (src/ui/shithead/drag.ts), nur ohne Flüge */
function send(a: Action): void {
  sfx('card');
  if (a.type === 'shswap') App.sw = { h: null, u: null };
  else {
    App.busy = true;
    App.ss = { src: null, idx: [] };
  }
  doAct(a);
}

/** Tipp auf eine eigene Hand- oder offene Tischkarte: wählen oder in der Tauschrunde tauschen (shTap) */
const tapCard =
  (row: Row, c: Card): Hit =>
  (v, t) => {
    const i = shMine(v)?.[row].indexOf(c) ?? -1;
    if (i < 0) return t.fail(v, rj('any.cardGone'));
    if (v.phase === 'swap') {
      if (pById(v, App.me)?.ready) return t.fail(v, rj('any.ready'));
      if ((row === 'hand' ? App.sw.u : App.sw.h) != null) t.mine('shswap');
    } else {
      const r = shWhyNot(v, App.me, { src: row, i });
      // Während der 4er-Sperre darf man vorauswählen, aber nur aus der Reihe, die dran ist
      if (r && (r.e !== 'sh.winLock' || shSrc(v) !== row)) return t.fail(v, r);
    }
    shTap(row === 'hand' ? 'h' : 'u', i);
  };

/** Verdeckte Karte: Der Tipp legt sie sofort */
const tapDown =
  (i: number): Hit =>
  (v, t) => {
    const r = shWhyNot(v, App.me, { src: 'down', i });
    if (r) return t.fail(v, r);
    t.mine('shblind');
    send({ type: 'shblind', i });
  };

/** Knöpfe wie onAction in src/ui/events.ts */
const press =
  (act: string): Hit =>
  (v, t) => {
    switch (act) {
      case 'shplay': {
        const r = shBarWhy(v, 'shplay');
        const { src, idx } = App.ss;
        if (r || !src) return t.fail(v, r);
        t.mine(act);
        return send({ type: 'shplay', from: src, idx: idx.slice() });
      }
      case 'shpickup': {
        const r = shBarWhy(v, 'shpickup');
        if (r) return t.fail(v, r);
        t.mine(act);
        App.busy = true;
        return doAct({ type: 'shpickup' });
      }
      case 'shtry': {
        const r = shBarWhy(v, 'shtry');
        if (r) return t.fail(v, r);
        t.mine(act);
        return send({ type: 'shtry' });
      }
      case 'shselall':
        return shSelectAll();
      case 'shthrow':
        if (!shCanThrow(v, App.me)) return t.fail(v, shThrowWhy(v, App.me));
        if (!quickLock()) return t.fail(v, rj('sh.bombLate'));
        t.mine(act);
        sfx('card');
        return doAct({ type: 'shthrow' });
      case 'shbomb':
        if (!shCanBomb(v, App.me)) return t.fail(v, shBombWhy(v, App.me));
        if (!quickLock()) return t.fail(v, rj('sh.bombLate'));
        t.mine(act);
        return doAct({ type: 'shbomb' });
      case 'shready':
        sfx('ready');
        return actHit('shready')(v, t);
      case 'force':
        return actHit('force')(v, t);
    }
  };

/** Karte mit dem Rücken nach oben */
const back = (id: string, sag: string, more: J = {}): J => ({ id, art: 'karte', bild: null, sag, ...more });

/** Ziele fürs Ziehen, je Ziel geprüft wie im Web (dropOf), mit demselben Etikett. `mit` sind die Karten, die mitgehen */
function drag(
  v: View,
  b: Built,
  id: string,
  key: DragKey,
  to: readonly (readonly [nach: string, dst: DropKey])[],
  mit: readonly string[] = [],
): J {
  b.quellen.set(id, key);
  const ziele = to.flatMap(([nach, dst]) => {
    const r = dropOf(v, App.me, key, dst);
    if (!r.ok) return [];
    b.drops.set(dropKey(id, nach), { key, dst });
    return [{ id: nach, text: dragLabel(r.say, { card: (c) => cardName(c as Card), name: ctxOfView(v).name }) }];
  });
  return ziele.length ? { ziehen: { ziele, ...(mit.length ? { mit } : {}) } } : {};
}

/** Eigene Hand- oder offene Tischkarte mit Tipp, Grund, Auswahl und Zielen. Kennung wie `data-fk` am Web-Tisch */
function ownCard(v: View, b: Built, row: Row, c: Card): J {
  const id = `${row}:${c}`;
  const P = shMine(v);
  const arr = P?.[row] ?? [];
  const i = arr.indexOf(c);
  if (!P || i < 0 || SEQ.ov) return card(id, c, false);
  if (v.phase === 'swap') {
    b.hits.set(id, tapCard(row, c));
    if (pById(v, App.me)?.ready) return card(id, c, false, { tap: { ok: false, grund: why(v, rj('any.ready')) } });
    const other = row === 'hand' ? 'up' : 'hand';
    const to = P[other].map((o, k) => [`${other}:${o}`, { z: other, i: k }] as const);
    return card(id, c, false, {
      tap: { ok: true, leuchten: true },
      ...((row === 'hand' ? App.sw.h : App.sw.u) === i ? { wahl: true } : {}),
      ziel: true,
      ...drag(v, b, id, { g: 'shithead', from: row, cards: [c] }, to),
    });
  }
  if (v.phase !== 'play') return card(id, c, false);
  b.hits.set(id, tapCard(row, c));
  const r = shWhyNot(v, App.me, { src: row, i });
  // Anders als am Web-Tisch nennt jede Karte den Grund, auch wenn ich nicht dran bin oder erst die Hand weg muss
  if (!myTurn(v) || shSrc(v) !== row) return card(id, c, false, { tap: { ok: false, grund: why(v, r) } });
  const lock = r?.e === 'sh.winLock';
  const sel = App.ss.src === row && App.ss.idx.includes(i);
  // Wie der Adapter beim Ziehen: alle gewählten zusammen, sonst mit „Gleiche Karten mitziehen“ alle gleichen Werts
  const idx = sel ? App.ss.idx : prefs().dragSame ? shSameAs(arr, i) : [i];
  const key: DragKey = { g: 'shithead', from: row, cards: idx.map((k) => arr[k]) };
  return card(id, c, false, {
    tap: r && !lock ? { ok: false, grund: why(v, r) } : { ok: true, ...(lock ? {} : { leuchten: true }) },
    ...(sel ? { wahl: true } : {}),
    ...(r && !lock ? { blass: true } : {}),
    ...drag(
      v,
      b,
      id,
      key,
      [['pile', { z: 'pile' }]],
      idx.flatMap((k) => (k === i ? [] : [`${row}:${arr[k]}`])),
    ),
  });
}

/**
 * Eigene verdeckte Tischkarte. Bis Hand und offene Karten weg sind oder solange ein 4er-Fenster sperrt, nennt sie den
 * Grund, unter einer offenen Karte (`under`) nennt ihn die.
 */
function ownDown(v: View, b: Built, i: number, under: boolean): J {
  const id = `down:${i}`;
  if (SEQ.ov || under || v.phase !== 'play') return back(id, SH_TABLE.down(i));
  b.hits.set(id, tapDown(i));
  const r = shWhyNot(v, App.me, { src: 'down', i });
  if (r) return back(id, SH_TABLE.down(i), { tap: { ok: false, grund: why(v, r) } });
  return back(id, SH_TABLE.down(i), {
    tap: { ok: true, leuchten: true },
    ...drag(v, b, id, { g: 'shithead', from: 'down', i }, [['pile', { z: 'pile' }]]),
  });
}

/** Ein Platz: Tischkarten als Felder (verdeckte unten, offene darauf), Hand, Zahl der Handkarten */
function seat(v0: View, p: Player, b: Built): J {
  const mine = p.id === App.me;
  // Eigene Karten sind wie am Web-Tisch schon neu, alle anderen erst nach dem Ablauf
  const v = mine ? v0 : shown(v0);
  const S = v.sh;
  const P = S?.P[p.id];
  const over = v.phase === 'over';
  const hide = over && !!App.zerHide;
  // Am Ende liegen alle Karten offen, bis zur Enthüllung aber nur die eigenen
  const open = over && (mine || !hide);
  const own = mine ? '' : `${p.id}:`;
  const done = !!S?.finished.includes(p.id);
  const zonen: J[] = [];
  let hn = 0;
  let handOnly = false;
  if (P) {
    // Eine Karte, die schon zum Stapel fliegt oder dort liegt, gibt es nur dort
    const lag = played();
    const pile = !mine ? lag : SEQ.ov ? pileOf(v0) : [];
    const hand = (mine && SEQ.ov?.myHand) || P.hand;
    const cards = Array.isArray(hand) ? hand.filter((c) => !pile.includes(c)) : [];
    hn = Array.isArray(hand) ? cards.length : hand;
    const down = count(P.down);
    const slots = Math.max(down, P.up.length);
    handOnly = !over && hn > 0 && !slots;
    const felder = Array.from({ length: slots }, (_, i) => {
      const u = P.up[i];
      const d = open && Array.isArray(P.down) ? P.down[i] : null;
      const under = mine ? ownDown(v, b, i, !!u) : back(`${own}down:${i}`, TABLE.back);
      return {
        id: `${p.id}:feld:${i}`,
        teile: [
          ...(i < down ? [d ? card(`${own}down:${i}`, d, false) : under] : []),
          ...(u && !pile.includes(u) ? [mine ? ownCard(v, b, 'up', u) : card(`${own}up:${u}`, u, false)] : []),
        ],
      };
    });
    if (slots)
      zonen.push({
        id: `${p.id}:auslage`,
        art: 'auslage',
        sag: mine ? TISCH_SH.tableMe : TISCH_SH.table(p.name),
        felder,
      });
    if (hn && (mine || !hide)) {
      const teile = mine
        ? cards.map((c) => ownCard(v, b, 'hand', c))
        : open
          ? cards.map((c) => card(`${own}hand:${c}`, c, false))
          : [];
      const sag = mine
        ? SH_TABLE.hand(hn)
        : teile.length
          ? TISCH.rest(cards.map(cardName).join(', '))
          : TABLE.cards(hn);
      zonen.push({
        id: `${p.id}:hand`,
        art: 'hand',
        sag,
        teile,
        anzahl: hn,
        // Wie die Stapelhand am Web-Tisch ab 10 Karten
        ...(mine && hn >= 10 ? { gruppieren: 'wert' } : {}),
      });
    }
  }
  const m = P ? shSpec.seat(v0, p) : null;
  // Am eigenen Platz sagen Rahmen und Status, dass ich dran bin
  if (m && mine && m.tag?.kind === 'turn') m.tag = null;
  const me = mine ? shSpec.me(v0) : null;
  const zahl = !!P && !hide && !done;
  // Zeichen und Zustand kommen wie die Kachel aus dem Stand davor, solange der Ablauf läuft
  return seatOf(v, p, m, {
    zonen,
    lose: 'haufen',
    wieOft: SH_SHEET.count,
    wert: zahl && !handOnly && { art: 'karten', zahl: hn, text: TABLE.cards(hn) },
    kurz: zahl && !mine && TABLE.cards(hn),
    st: [
      ...(P ? [] : ['zuschauer']),
      // In der Tauschrunde sind alle gefragt, die noch nicht bereit sind (clockTurn)
      ...(P && v.phase === 'swap' && !p.ready ? ['dran'] : []),
      ...(over && S?.shithead === p.id && !hide ? ['getroffen'] : []),
    ],
    hinweis: !!me && 'out' in me && me.out,
    sag: me ? ('out' in me ? me.out : me.say) : (m?.say ?? ''),
  });
}

/** Nachziehstapel, Ablage mit Regelhinweis und 4er-Fenster, verbrannte Karten */
function middle(v: View, b: Built): J {
  const S = v.sh;
  if (!S) return { sag: '', zonen: [] };
  const pile = pileOf(v);
  const burned = SEQ.ov ? SEQ.ov.burned : num(S.burned);
  const dn = num((shown(v).sh ?? S).deck);
  const quick = SEQ.ov ? null : shQuick(v);
  const lock = !SEQ.ov && v.phase === 'play' && !!S.win?.lock;
  // „Vom Stapel probieren“: Tipp auf den Nachziehstapel, wie bei den Karten nennt er sonst seinen Grund
  const luck = !SEQ.ov && v.phase === 'play' && dn > 0 && shR(v).luck && !!shMine(v)?.hand.length;
  const luckWhy = luck ? shTryWhy(v, App.me) : null;
  if (luck) b.hits.set('deck', press('shtry'));
  return {
    sag: plain(shSpec.center(v)?.label ?? ''),
    zonen: [
      {
        id: 'deck',
        art: 'stapel',
        sag: luck && !luckWhy ? SH_UI.deckTry(dn) : TISCH_SH.deck(dn),
        teile: [],
        anzahl: dn,
        ...(dn ? { verdeckt: true } : { leer: SH_UI.pileEmpty }),
        ...(luck && {
          tap: luckWhy ? { ok: false, grund: why(v, luckWhy) } : { ok: true, ...(tryGlow(v) && { leuchten: true }) },
        }),
      },
      {
        id: 'pile',
        art: 'stapel',
        sag: TISCH_SH.pile(pile.length, pile.length ? cardName(pile[pile.length - 1]) : ''),
        teile: pile.slice(-5).map((c) => card(`pile:${c}`, c, false)),
        anzahl: pile.length,
        text: quick ? SH_TABLE.throwIn : shPileInfo(v, [...pile]),
        ...(quick || shNeed({ rules: v.rules, sh: { pile: [...pile] } }).k === 'max' ? { warn: true } : {}),
        ...(pile.length ? {} : { leer: SH_UI.pileEmpty }),
        ...([...b.drops.values()].some((d) => d.dst.z === 'pile') ? { ziel: true } : {}),
        ...(lock
          ? { uhr: { restMs: Math.round(Math.min(winLeft(), shWinMs(v.rules))), vollMs: shWinMs(v.rules) } }
          : {}),
      },
      {
        id: 'counter',
        art: 'stapel',
        sag: TISCH_SH.burned(burned),
        teile: [],
        anzahl: burned,
        symbol: 'flamme',
        text: SH_UI.burnedCnt,
      },
    ],
  };
}

/**
 * Knöpfe des eigenen Platzes, während eines Ablaufs die davor. 4er und Bombe außer der Reihe sind immer aktuell und
 * stehen wie am Web-Tisch auf dem freien mittleren Platz (barHTML), Ausspielen bleibt rechts
 */
function bar(v: View, b: Built): J | undefined {
  const m = shSpec.me(shown(v));
  const own = m && !('out' in m) ? m.bar : null;
  const btns: BarButton[] = [...(own?.btns ?? [])];
  const q = shQuick(v);
  const html = q ? quickHTML(v) : '';
  const free = (own?.slots ?? 0) > btns.length;
  if (q)
    btns.splice((free ? own?.hole : null) ?? btns.length, 0, {
      act: q,
      label: html,
      intent: 'go',
      cls: '',
      ok: true,
      pulse: true,
    });
  return barOf(shown(v), b, btns, press, {
    quick: shSpec.status(v).quick,
    more: (k) =>
      k.act === q ? { ausserReihe: true, rein: true, ...(html.includes('btn bomb') ? { symbol: 'bombe' } : {}) } : {},
  });
}

/** W128: Was am eigenen Zug besonders ist, als kurzer Hinweis */
const NOTE: Readonly<Record<string, string>> = {
  [SH_STATUS.blindSub]: TISCH_SH.blind,
  [SH_STATUS.noFit]: TISCH_SH.noFit,
  [SH_STATUS.noFitTry]: TISCH_SH.noFitTry,
  [SH_STATUS.upNow]: TISCH_SH.upNow,
};

/** Anleitung in der Tauschrunde, der Kopf aus dem Modell des eigenen Platzes, in der Partie das Besondere am Zug */
function hint(v: View): J | undefined {
  // Läuft mein Zug noch und habe ich danach nichts mehr von diesen Karten, ist der Hinweis schon überholt
  const note = v.phase === 'play' && shSrc(v) === shSrc(shown(v)) && NOTE[shSpec.status(shown(v)).sub];
  if (note) return { text: note };
  const m = v.phase === 'swap' ? shSpec.me(v) : null;
  const [, titel, text] = /<b>(.*?)<\/b><span>(.*)<\/span>/s.exec((m && !('out' in m) && m.lead) || '') ?? [];
  return text ? { titel: plain(titel), text: plain(text) } : undefined;
}

function build(v: View): Built {
  const b = newBuilt();
  const busy = !!SEQ.ov;
  const plaetze = seatsOf(v).map((p) => seat(v, p, b));
  const mitte = middle(v, b);
  const sheet = busy ? null : countWords(v, shSpec.sheet(v), SH_SHEET);
  b.szene = sceneOf(shown(v), shSpec, plaetze, {
    mitte,
    leiste: bar(v, b),
    hinweis: hint(v),
    ergebnis: sheetOf(v, b, sheet, {
      kopf: sheet?.key === App.me ? 'haufen' : sheet?.key ? 'pokal' : 'winken',
      zeile: (r) => (r.id === sheet?.key ? 'haufen' : r.tone === 'win' ? 'krone' : undefined),
      kurz: endWord(SH_SHEET),
    }),
    ...(busy ? { uhr: false as const } : {}),
  });
  return b;
}

/**
 * Die Ablage geht in Flammen auf oder die Bombe platzt. `emit` meldet beides am Beginn des Schritts, nach `BURN_MS` ist
 * die Ablage leer (runStep in src/ui/shithead/sequence.ts), diese Szene wartet dann auf das Ende des Kinos.
 */
const BURN_MS = 700;
const moment = (c: CueEvent, m: Msg): Kino | undefined =>
  c.kind !== 'shburn'
    ? undefined
    : {
        dauerMs: BURN_MS,
        schritte: [
          {
            art: 'effekt',
            beiMs: 0,
            dauerMs: BURN_MS,
            vorlage: symOf(m.icon) === 'bombe' ? 'bombe' : 'verbrennen',
            ort: 'pile',
          },
        ],
      };

/**
 * Die Karte, die den Shithead festlegt, fliegt wie am Web-Tisch in Zeitlupe (Schritt `slow` in shPlan). Nur wenn der
 * Ablauf mit ihr beginnt, sonst liegt sie in dieser Szene noch gar nicht auf der Ablage. Der Klang dazu hängt im Web am
 * Flug, den es unter der Szene nicht gibt, deshalb hier
 */
function kino(_prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const d = SEQ.ov && !calm() ? decisivePlay(fresh) : null;
  const pile = pileOf(v).slice(-5);
  const cards = d?.cards.filter((c) => pile.includes(c)) ?? [];
  if (!d?.p || !cards.length) return tried(pile, fresh);
  const dauerMs = FLUG_MS + slowExtraMs(d);
  setTimeout(() => sfx('slowmo'), FLUG_MS / 2);
  return {
    dauerMs,
    schritte: [
      {
        art: 'bewegen',
        beiMs: 0,
        dauerMs,
        teile: cards.map((c) => `pile:${c}`),
        bild: cards.map(faceOf),
        von: d.p,
        nach: 'pile',
        abstandMs: SEQ_CARD_GAP_MS,
        zeitlupe: true,
      },
    ],
  };
}
/**
 * Vom Nachziehstapel probiert: Seine Zahl ändert sich erst nach dem Ablauf, ohne diesen Schritt käme die Karte in der
 * App aus dem Nichts
 */
function tried(pile: readonly Card[], fresh: readonly LogEntry[]): Kino | undefined {
  const c = fresh.flatMap((e) =>
    (e.k === 'shplay' || e.k === 'shblindfail') && e.src === 'deck' ? (e.k === 'shplay' ? e.cards : [e.card]) : [],
  )[0];
  if (!SEQ.ov || !c || !pile.includes(c)) return undefined;
  return {
    dauerMs: FLUG_MS,
    schritte: [{ art: 'bewegen', beiMs: 0, dauerMs: FLUG_MS, teile: [`pile:${c}`], von: 'deck', nach: 'pile' }],
  };
}
/** Flug einer Karte zur Ablage ohne Zeitlupe (runStep, Schritt `play`) */
const FLUG_MS = 560;

export const shithead: TischGame = {
  build,
  ort: (_v, nach) => (nach === 'pile' ? { z: 'pile' } : undefined),
  kino,
  moment,
  commit: (_v, a) => send(a),
  away() {
    if (!App.ss.idx.length && App.sw.h == null && App.sw.u == null) return false;
    App.ss = { src: null, idx: [] };
    App.sw = { h: null, u: null };
    return true;
  },
};
