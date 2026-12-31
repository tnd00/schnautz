/*
 * Bunt als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View und
 * derselben Logik wie der Web-Tisch (src/ui/bunt/logic.ts), nie aus dem DOM. Vorbild ist Mau-Mau. Eigen sind die Karten
 * (`bild` ist ihre Kennung ohne Nummer), die Farben `farbe1` bis `farbe4` und nach einer 7 die Wahl eines Platzes per
 * `tap`. Eine fremde Hand nennt während der Runde nur ihre Anzahl, auch beim Tauschen und Weitergeben.
 */
import { buAfter, buRules } from '../../game/bunt';
import { buKind } from '../../game/bunt-karten';
import type { BuAction, BuColor } from '../../game/bunt-typen';
import { buDropOf, type BuDragKey } from '../../game/drop/bunt';
import { rj } from '../../game/reject';
import type { Card, LogEntry, Player, View } from '../../game/types';
import { BU_COLOR, buName } from '../../content/texts/bunt-namen';
import { BU_LINE, BU_SHEET, BU_UI } from '../../content/texts/bunt-say';
import { dragLabel } from '../../content/texts/drag';
import { App } from '../../ui/app';
import { buBar, buGo, buPick, buSend } from '../../ui/bunt/input';
import {
  BU,
  buHint,
  buLeft,
  buMatch,
  buNews,
  cardWhy,
  catching,
  catchMove,
  caught,
  choosing,
  drawMove,
  handCount,
  handOf,
  late,
  type Move,
  myTurn,
  picked,
  playMove,
  plays,
  seating,
  shownHand,
  swapMove,
  WISH,
} from '../../ui/bunt/logic';
import { buSheet } from '../../ui/bunt/sheet';
import { buStatus } from '../../ui/bunt/status';
import { buBrief, buBtns, buSays, buSeatSay, buSpecBase, turns, withPoints } from '../../ui/bunt/table';
import { num } from '../../ui/dom';
import { nameOf } from '../../ui/helpers';
import { calm } from '../../ui/prefs';
import {
  barOf,
  type Built,
  dropKey,
  type Hit,
  type J,
  type Kino,
  newBuilt,
  own,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

/** Neutrale Namen: Welche Farbe und welches Bild das sind, legt die App in ihrer Tabelle fest */
const symOf = (f: BuColor): string => `farbe${f}`;

const karte = (id: string, c: Card, more: J = {}): J => ({
  id,
  art: 'karte',
  bild: buKind(c).k,
  sag: buName(c),
  ...more,
});

/** Tipp als Zug: beim Tippen neu gerechnet, denn seit der Szene kann sich der Tisch geändert haben */
const hit =
  (of: (v: View) => Move | null): Hit =>
  (v, t) => {
    const m = of(v);
    if (!m) return;
    if (m.no) return t.fail(v, m.no);
    t.mine(m.a.type);
    buGo(m);
  };

const tapOf = (v: View, m: Move): J => ({ ok: !m.no, ...(m.no ? { grund: why(v, m.no) } : { leuchten: true }) });

function ziehen(v: View, b: Built, id: string, key: BuDragKey, nach: string): J {
  b.quellen.set(id, key);
  const dst = { z: 'pile' as const };
  const r = buDropOf(v, App.me, key, dst);
  if (!r.ok) return {};
  b.drops.set(dropKey(id, nach), { key, dst });
  const text = own(dragLabel(r.say, { card: buName, name: (x) => nameOf(v, x) }));
  return { ziehen: { ziele: [{ id: nach, text }] } };
}

/** Meine Hand. Was gerade nicht geht, nennt seinen Grund, blass ist es nur im eigenen Zug */
function handCards(v: View, b: Built): J[] {
  const sel = picked(v);
  return handOf(v).map((c) => {
    const id = `hand:${c}`;
    if (v.phase !== 'play') return karte(id, c);
    b.hits.set(
      id,
      hit((v2) =>
        handOf(v2).includes(c) ? buPick(v2, c) : { a: { type: 'buplay', card: c }, no: rj('any.cardGone') },
      ),
    );
    const no = cardWhy(v, c);
    return karte(id, c, {
      tap: tapOf(v, { a: { type: 'buplay', card: c }, no }),
      ...(c === sel ? { wahl: true } : {}),
      ...(no && myTurn(v) && !choosing(v) ? { blass: true } : {}),
      ...ziehen(v, b, id, { g: 'bunt', from: 'hand', card: c }, 'pile'),
    });
  });
}

/** Längeres schneidet die App mitten in einer Karte ab (v1.md, Grenzen). Jede Karte nennt sich auch selbst */
const SAG_MAX = 200;

function seat(v: View, p: Player, b: Built): J {
  const mine = p.id === App.me;
  const has = plays(v, p.id);
  const n = handCount(v, p.id);
  const id = `${p.id}:hand`;
  const open = has ? shownHand(v, p.id) : null;
  const rest = open ? BU_UI.rest(open.map(buName).join(', ')) : '';
  const swap = !mine && has && seating(v);
  if (swap)
    b.hits.set(
      p.id,
      hit((v2) => swapMove(v2, p.id)),
    );
  const faengt = !swap && catching(v, p.id);
  if (faengt)
    b.hits.set(
      p.id,
      hit((v2) => catchMove(v2, p.id)),
    );
  const zonen: J[] = !has
    ? []
    : mine
      ? [
          {
            id,
            art: 'hand',
            sag: BU_UI.hand(n),
            teile: handCards(v, b),
            anzahl: n,
            ...(drawMove(v).no ? {} : { ziel: true }),
          },
        ]
      : open
        ? [
            {
              ...{ id, art: 'hand', sag: rest.length > SAG_MAX ? BU_UI.handOf(n) : rest, anzahl: n },
              teile: open.map((c) => karte(`${id}:${c}`, c)),
            },
          ]
        : [{ id, art: 'hand', sag: BU_UI.handOf(n), teile: [], anzahl: n }];
  const sum = num(v.bu?.sum[p.id]);
  return seatOf(v, p, buSpecBase.seat(v, p), {
    lose: 'schlusslicht',
    wert:
      has &&
      (withPoints(v, p.id)
        ? { art: 'punkte', zahl: sum, text: BU_UI.points(sum) }
        : { art: 'karten', zahl: n, text: BU_UI.cards(n) }),
    wieOft: BU_SHEET.count,
    st: [...(has ? [] : ['zuschauer']), ...(v.phase === 'play' && v.bu?.sat === p.id ? ['setztAus'] : [])],
    zonen,
    kurz: !mine && has && buBrief(v, p.id),
    hinweis: mine && !has && BU_UI.out,
    ...(swap ? { tap: tapOf(v, swapMove(v, p.id)) } : {}),
    ...(faengt ? { tap: { ok: true, leuchten: true, text: BU_UI.catch } } : {}),
    late: late(v),
    sag: buSeatSay(v, p),
  });
}

function middle(v: View, b: Built): J {
  const S = v.bu;
  if (!S) return { sag: '', zonen: [] };
  const rounds = buRules(v).rounds;
  const mine = myTurn(v);
  const say = buSays(v);
  if (mine) {
    b.hits.set('deck', hit(drawMove));
    b.hits.set('pile', hit(playMove));
  }
  const titel = rounds > 1 ? BU_UI.round(S.r, rounds) : '';
  return {
    ...(titel ? { titel } : {}),
    sag: [titel, say.pile, turns(v) ? BU_UI.way(!!S.rev) : ''].filter(Boolean).join('. '),
    zonen: [
      {
        ...{ id: 'deck', art: 'stapel', sag: say.deck, teile: [], anzahl: S.deck },
        ...(S.deck ? { verdeckt: true } : {}),
        ...(S.pen ? { dazu: S.pen } : {}),
        // Ziehen kann die Tischsprache nur einzelne Karten, der Stapel nimmt den Tipp
        ...(mine ? { tap: tapOf(v, drawMove(v)) } : {}),
      },
      {
        ...{ id: 'pile', art: 'stapel', sag: say.pile, anzahl: S.piles },
        teile: S.pile.map((c) => karte(`pile:${c}`, c)),
        ...(S.wish ? { symbol: symOf(S.wish), text: BU_COLOR[S.wish] } : S.pick ? { text: '?' } : {}),
        ...(mine ? { ziel: true, tap: tapOf(v, playMove(v)) } : {}),
      },
    ],
  };
}

const press = (act: string): Hit => (Object.hasOwn(buBar, act) ? hit(buBar[act]) : (v, t) => t.fail(v, null));

/** Außer der Reihe stehen nur der Ruf, wenn er noch hilft, und „Erwischen!“ da */
function bar(v: View, b: Built): J | undefined {
  const btns = v.phase === 'play' && plays(v, App.me) ? buBtns(v, true) : [];
  const hand = handOf(v);
  // Der Knopf meint die Person dieser Szene, auch wenn seitdem noch jemand vergessen hat
  const who = caught(v) ?? '';
  const tipp = (act: string): Hit => (act === 'bucatch' ? hit((v2) => catchMove(v2, who)) : press(act));
  return barOf(v, b, myTurn(v) ? btns : btns.filter((k) => /^bu(ruf|catch)$/.test(k.act)), tipp, {
    quick: buStatus(v).quick,
    more: (k) => {
      if (k.act === 'buruf') return { ausserReihe: true, symbol: 'megafon' };
      if (k.act === 'bucatch') return { ausserReihe: true };
      if (!Object.hasOwn(WISH, k.act)) return {};
      const f = WISH[k.act];
      return {
        text: BU_COLOR[f],
        symbol: symOf(f),
        unter: BU_UI.colorHave(hand.filter((c) => buKind(c).f === f).length),
      };
    },
  });
}

function build(v: View): Built {
  const b = newBuilt();
  const plaetze = seatsOf(v).map((p) => seat(v, p, b));
  const spec = { ...buSpecBase, status: buStatus, sheet: buSheet };
  const hint = buHint(v);
  // Kurz vor der Notbremse zählt der freie Hinweis mit, was passt, steht weiter in status.unter
  const left = plays(v, App.me) ? buLeft(v) : 0;
  const last = left ? BU_LINE.last(left) : '';
  const sheet = buSheet(v);
  b.szene = sceneOf(v, spec, plaetze, {
    mitte: middle(v, b),
    leiste: bar(v, b),
    hinweis: hint || last ? { text: hint || last } : undefined,
    ergebnis: sheetOf(v, b, sheet, {
      kopf: v.phase === 'end' ? 'karten' : sheet?.key ? 'krone' : 'handschlag',
      zeile: (r) => (r.tone === 'lose' ? 'schlusslicht' : v.phase === 'over' && r.tone === 'win' ? 'krone' : undefined),
    }),
  });
  if (turns(v)) b.szene.drehung = v.bu!.rev ? -1 : 1;
  // Unter dem Farbschild steht, wer sich was wünscht, sonst im gewöhnlichen Zug, was passt. Besonderes steht im Hinweis,
  // auch im Zug der anderen, und wer aussetzt, sagt schon das Etikett am Platz. Die Pflicht um Coins ist kein
  // besonderer Zug, dort steht beides
  if (v.phase === 'play' && (myTurn(v) || hint)) {
    const st = { ...(b.szene.status as J) };
    delete st.unter;
    const unter = v.bu!.wish ? buNews(v) : hint && hint !== BU_LINE.must ? '' : buMatch(v);
    b.szene.status = unter ? { ...st, unter } : st;
  }
  return b;
}

/** Flug der gelegten 7 oder 0, danach der Hände. tisch zeichnet nach denselben Zahlen */
const LAY_MS = 340;
const HANDS_MS = 700;
/** Wie am Web-Tisch (src/ui/bunt/flights.ts) */
const OFF_GAP = 70;
const OFF_ALL = 700;

/** „Alles weg“ fliegt zuerst, danach einzeln, was unter sie geht. Die Karten liegen in dieser Szene offen im Stapel */
function alleWeg(p: string, pile: readonly Card[], off: number): Kino {
  const gap = Math.floor(Math.min(OFF_GAP, OFF_ALL / off));
  const flug = (cards: readonly Card[], beiMs: number): Kino['schritte'][number] => ({
    ...{ art: 'bewegen', beiMs, dauerMs: LAY_MS + (cards.length - 1) * gap },
    ...{ teile: cards.map((c) => `pile:${c}`), bild: cards.map((c) => buKind(c).k) },
    ...{ von: `${p}:hand`, nach: 'pile', ...(cards.length > 1 ? { abstandMs: gap } : {}) },
  });
  return {
    dauerMs: gap + LAY_MS + (off - 1) * gap,
    schritte: [flug(pile.slice(-1), 0), flug(pile.slice(-off - 1, -1), gap)],
  };
}

/**
 * Nach einer 7 oder 0 wandern ganze Hände, bei gleich vielen Karten sähe man es der Szene sonst nicht an. Ein Schritt je
 * Hand, ohne Karten: Wie viele fliegen, zählt die App. Ging es im selben Schub schon weiter, stimmen weder Anzahl noch
 * Richtung, dann zeigt die Szene nur das Ende.
 */
function kino(prev: View, v: View, fresh: readonly LogEntry[]): Kino | undefined {
  const S = v.bu;
  if (!S || !prev.bu || prev.games !== v.games || prev.bu.r !== S.r || calm()) return undefined;
  const weg = fresh.filter((x) => x.k === 'buplay').at(-1);
  // Neu gemischt liegt nur noch „Alles weg“ da, was unter sie ging, ist schon im Stapel
  if (weg?.k === 'buplay' && weg.off && weg.c === S.pile.at(-1) && S.pile.length > weg.off && v.phase !== 'over')
    return alleWeg(weg.p, S.pile, weg.off);
  const i = fresh.findIndex((x) => x.k === 'buswap' || x.k === 'bugive');
  const e = fresh[i];
  if (e?.k !== 'buswap' && e?.k !== 'bugive') return undefined;
  if (fresh.slice(i + 1).some((x) => /^bu(play|draw|forgot|swap|give)$/.test(x.k))) return undefined;
  const wege =
    e.k === 'buswap'
      ? [
          [e.p, e.to],
          [e.to, e.p],
        ]
      : v.players.filter((p) => plays(v, p.id)).map((p) => [p.id, buAfter(v, S, p.id)]);
  const lay = fresh
    .slice(0, i)
    .flatMap((x) => (x.k === 'buplay' && x.p === e.p ? [x.c] : []))
    .at(-1);
  const beiMs = lay ? LAY_MS : 0;
  return {
    dauerMs: beiMs + HANDS_MS,
    schritte: [
      ...(lay
        ? [
            {
              ...{ art: 'bewegen', beiMs: 0, dauerMs: LAY_MS, teile: [`pile:${lay}`], bild: [buKind(lay).k] },
              ...{ von: `${e.p}:hand`, nach: 'pile' },
            },
          ]
        : []),
      ...wege.map(([von, nach]) => {
        return { art: 'bewegen', beiMs, dauerMs: HANDS_MS, teile: [], von: `${von}:hand`, nach: `${nach}:hand` };
      }),
    ],
  };
}

export const bunt: TischGame = {
  build,
  kino,
  commit(_v, a) {
    buSend(a as BuAction);
  },
  ort: (_v, nach) => (nach === 'pile' ? { z: 'pile' } : nach === `${App.me}:hand` ? { z: 'hand', i: 0 } : undefined),
  away() {
    if (!BU.sel) return false;
    BU.sel = null;
    return true;
  },
};
