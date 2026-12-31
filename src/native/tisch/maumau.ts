/*
 * Mau-Mau als Szene der Tischsprache v1 (~/Developer/schnautz-swift/docs/tischsprache/v1.md). Gebaut aus der View und
 * derselben Logik wie der Web-Tisch (src/ui/maumau/logic.ts), nie aus dem DOM. Eigen sind hier der Wunsch an der Ablage
 * (`symbol` und `text`), die weitergereichten Karten am Stapel (`dazu`), die Richtung (`drehung`) und „setzt aus“ als
 * Zustand. Bis zur Enthüllung nennt nichts Punkte, Plätze oder die Karten der anderen.
 */
import { suitOf } from '../../game/cards';
import { mmDropOf, type MmDragKey } from '../../game/drop/maumau';
import { mmRules } from '../../game/maumau';
import type { MmAction } from '../../game/maumau-typen';
import type { Player, Suit, View } from '../../game/types';
import { rj } from '../../game/reject';
import { dragLabel } from '../../content/texts/drag';
import { MM_LINE, MM_SHEET, MM_UI } from '../../content/texts/maumau-say';
import { SUIT_NAME } from '../../content/texts/table';
import { App } from '../../ui/app';
import { cardName } from '../../ui/cards';
import { nameOf } from '../../ui/helpers';
import { mmBar, mmGo, mmPick, mmSend } from '../../ui/maumau/input';
import {
  cardWhy,
  drawMove,
  handCount,
  handOf,
  late,
  MM,
  mmHint,
  mmLeft,
  mmNews,
  mmNote,
  type Move,
  myTurn,
  picked,
  playMove,
  plays,
  shownHand,
  WISH,
} from '../../ui/maumau/logic';
import { num } from '../../ui/dom';
import { mmSheet } from '../../ui/maumau/sheet';
import { mmStatus } from '../../ui/maumau/status';
import { mmBrief, mmBtns, mmSays, mmSeatSay, mmSpecBase, turns, withPoints } from '../../ui/maumau/table';
import {
  barOf,
  type Built,
  card,
  dropKey,
  type Hit,
  type J,
  newBuilt,
  own,
  sceneOf,
  seatOf,
  seatsOf,
  sheetOf,
  type TischGame,
  why,
} from './base';

const SYM: Readonly<Record<Suit, string>> = { C: 'kreuz', S: 'pik', H: 'herz', D: 'karo' };

/** Tipp als Zug: beim Tippen neu gerechnet, denn seit der Szene kann sich der Tisch geändert haben */
const hit =
  (of: (v: View) => Move | null): Hit =>
  (v, t) => {
    const m = of(v);
    if (!m) return;
    if (m.no) return t.fail(v, m.no);
    t.mine(m.a.type);
    mmGo(m);
  };

const tapOf = (v: View, m: Move): J => ({ ok: !m.no, ...(m.no ? { grund: why(v, m.no) } : { leuchten: true }) });

function ziehen(v: View, b: Built, id: string, key: MmDragKey, nach: string): J {
  b.quellen.set(id, key);
  const dst = key.from === 'hand' ? { z: 'pile' as const } : { z: 'hand' as const, i: 0 };
  const r = mmDropOf(v, App.me, key, dst);
  if (!r.ok) return {};
  b.drops.set(dropKey(id, nach), { key, dst });
  const text = own(dragLabel(r.say, { card: cardName, name: (x) => nameOf(v, x) }));
  return { ziehen: { ziele: [{ id: nach, text }] } };
}

/** Meine Hand. Was gerade nicht geht, nennt seinen Grund, blass ist es nur im eigenen Zug */
function handCards(v: View, b: Built): J[] {
  const sel = picked(v);
  return handOf(v).map((c) => {
    const id = `hand:${c}`;
    if (v.phase !== 'play') return card(id, c, false);
    b.hits.set(
      id,
      hit((v2) =>
        handOf(v2).includes(c) ? mmPick(v2, c) : { a: { type: 'mmplay', card: c }, no: rj('any.cardGone') },
      ),
    );
    const no = cardWhy(v, c);
    return card(id, c, false, {
      tap: tapOf(v, { a: { type: 'mmplay', card: c }, no }),
      ...(c === sel ? { wahl: true } : {}),
      ...(no && myTurn(v) && !v.mm!.pick ? { blass: true } : {}),
      ...ziehen(v, b, id, { g: 'maumau', from: 'hand', card: c }, 'pile'),
    });
  });
}

function seat(v: View, p: Player, b: Built): J {
  const mine = p.id === App.me;
  const has = plays(v, p.id);
  const n = handCount(v, p.id);
  const id = `${p.id}:hand`;
  const open = has ? shownHand(v, p.id) : null;
  const zonen: J[] = !has
    ? []
    : mine
      ? [
          {
            id,
            art: 'hand',
            sag: MM_UI.hand(n),
            teile: handCards(v, b),
            anzahl: n,
            ...(drawMove(v).no ? {} : { ziel: true }),
          },
        ]
      : open
        ? [
            {
              ...{ id, art: 'hand', sag: MM_UI.rest(open.map(cardName).join(', ')), anzahl: n },
              teile: open.map((c) => card(`${id}:${c}`, c, false)),
            },
          ]
        : [{ id, art: 'hand', sag: MM_UI.handOf(n), teile: [], anzahl: n }];
  const sum = num(v.mm?.sum[p.id]);
  return seatOf(v, p, mmSpecBase.seat(v, p), {
    lose: 'hamster',
    wert:
      has &&
      (withPoints(v, p.id)
        ? { art: 'punkte', zahl: sum, text: MM_UI.points(sum) }
        : { art: 'karten', zahl: n, text: MM_UI.cards(n) }),
    wieOft: MM_SHEET.count,
    st: [...(has ? [] : ['zuschauer']), ...(v.phase === 'play' && v.mm?.sat === p.id ? ['setztAus'] : [])],
    zonen,
    kurz: !mine && has && mmBrief(v, p.id),
    hinweis: mine && !has && MM_UI.out,
    late: late(v),
    sag: mmSeatSay(v, p),
  });
}

function middle(v: View, b: Built): J {
  const S = v.mm;
  if (!S) return { sag: '', zonen: [] };
  const rounds = mmRules(v).rounds;
  const mine = myTurn(v);
  const say = mmSays(v);
  if (mine) {
    b.hits.set('deck', hit(drawMove));
    b.hits.set('pile', hit(playMove));
  }
  const titel = rounds > 1 ? MM_UI.round(S.r, rounds) : '';
  return {
    ...(titel ? { titel } : {}),
    sag: [titel, say.pile, turns(v) ? MM_UI.way(!!S.rev) : ''].filter(Boolean).join('. '),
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
        teile: S.pile.map((c) => card(`pile:${c}`, c, false)),
        ...(S.wish ? { symbol: SYM[S.wish], text: SUIT_NAME[S.wish] } : S.pick ? { text: '?' } : {}),
        ...(mine ? { ziel: true, tap: tapOf(v, playMove(v)) } : {}),
      },
    ],
  };
}

const press = (act: string): Hit => (Object.hasOwn(mmBar, act) ? hit(mmBar[act]) : (v, t) => t.fail(v, null));

/** Außer der Reihe steht nur „Mau!“ da, wenn es noch hilft */
function bar(v: View, b: Built): J | undefined {
  const btns = v.phase === 'play' && plays(v, App.me) ? mmBtns(v) : [];
  const hand = handOf(v);
  return barOf(v, b, myTurn(v) ? btns : btns.filter((k) => k.act === 'mmmau'), press, {
    quick: mmStatus(v).quick,
    more: (k) => {
      if (k.act === 'mmmau') return { ausserReihe: true, symbol: 'megafon' };
      if (!Object.hasOwn(WISH, k.act)) return {};
      const s = WISH[k.act];
      return {
        text: SUIT_NAME[s],
        symbol: SYM[s],
        unter: MM_UI.suitHave(hand.filter((c) => suitOf(c) === s).length),
      };
    },
  });
}

function build(v: View): Built {
  const b = newBuilt();
  const plaetze = seatsOf(v).map((p) => seat(v, p, b));
  const spec = { ...mmSpecBase, status: mmStatus, sheet: mmSheet };
  const hint = mmHint(v);
  // Kurz vor der Notbremse zählt der freie Hinweis mit, was passt, steht weiter in status.unter
  const left = plays(v, App.me) ? mmLeft(v) : 0;
  const last = left ? MM_LINE.last(left) : '';
  const sheet = mmSheet(v);
  b.szene = sceneOf(v, spec, plaetze, {
    mitte: middle(v, b),
    leiste: bar(v, b),
    hinweis: hint || last ? { text: hint || last } : undefined,
    ergebnis: sheetOf(v, b, sheet, {
      kopf: v.phase === 'end' ? 'karten' : sheet?.key ? 'krone' : 'handschlag',
      zeile: (r) => (r.tone === 'lose' ? 'hamster' : v.phase === 'over' && r.tone === 'win' ? 'krone' : undefined),
    }),
  });
  if (turns(v)) b.szene.drehung = v.mm!.rev ? -1 : 1;
  // Unter dem Farbschild steht, wer sich was wünscht, sonst im gewöhnlichen Zug, was passt. Besonderes steht im Hinweis,
  // auch im Zug der anderen, und wer aussetzt, sagt schon das Etikett am Platz
  if (v.phase === 'play' && (myTurn(v) || hint)) {
    const st = { ...(b.szene.status as J) };
    delete st.unter;
    const unter = v.mm!.wish ? mmNews(v) : hint ? '' : mmNote(v);
    b.szene.status = unter ? { ...st, unter } : st;
  }
  return b;
}

export const maumau: TischGame = {
  build,
  commit(_v, a) {
    mmSend(a as MmAction);
  },
  ort: (_v, nach) => (nach === 'pile' ? { z: 'pile' } : nach === `${App.me}:hand` ? { z: 'hand', i: 0 } : undefined),
  away() {
    if (!MM.sel) return false;
    MM.sel = null;
    return true;
  },
};
