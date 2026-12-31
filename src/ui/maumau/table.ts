/*
 * Mau-Mau am Tisch: Kachel der anderen, Mitte mit Stapel und Ablage, eigener Platz und Knöpfe als Modelle für das
 * Gerüst. Die Szene der App (src/native/tisch/maumau.ts) liest davon nur Klartext.
 */
import { suitOf } from '../../game/cards';
import { SUITS, SUIT_SYM } from '../../game/constants';
import { LOSER_MARK, LOSER_NAME, reignOf } from '../../game/games';
import { mmRules, mmPlayable } from '../../game/maumau';
import type { Card, Player, Suit, View } from '../../game/types';
import { MM_UI } from '../../content/texts/maumau-say';
import { SUIT_NAME, TABLE } from '../../content/texts/table';
import { App } from '../app';
import { cardHTML, cardName } from '../cards';
import { esc, hashStr, num } from '../dom';
import { pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { twoLabel } from '../table/bar';
import { fitHand, handHTML } from '../table/hand';
import { deckCards } from '../table/pile';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import {
  cardWhy,
  drawMove,
  forgot,
  handCount,
  handOf,
  keepMove,
  late,
  mauMove,
  type Move,
  myTurn,
  picked,
  playMove,
  plays,
  shownHand,
  sitMove,
  WISH,
  wishMove,
} from './logic';

/** Etikett: am Ende der Hamster oder der Platz, nach einer Runde, wer fertig war, sonst was gerade an dem Platz passiert */
export function mmTag(v: View, p: Player): TagModel | null {
  const S = v.mm;
  const T = MM_UI.tag;
  if (!S || !plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    const end = v.log.filter((e) => e.k === 'mmend').pop();
    if (end?.k === 'mmend' && end.p === p.id)
      return { text: LOSER_NAME.maumau, sign: LOSER_MARK.maumau, kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase === 'end') return S.res?.by === p.id ? { text: T.out, kind: 'done', cls: 'done' } : null;
  if (S.sat === p.id && turnId(v) !== p.id) return { text: T.sits, kind: 'plain' };
  if (forgot(v, p.id)) return { text: T.forgot, kind: 'take', cls: 'take' };
  if (S.mau.includes(p.id)) return { text: T.mau, sign: '📣', kind: 'call', cls: 'knock' };
  if (turnId(v) === p.id) return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: p.id !== App.me };
  return null;
}

/** So viele offene Karten passen am schmalsten Handy in eine Kachel */
const REST_MAX = 7;

/** Meine Punkte stehen ab der zweiten Runde da, die der anderen erst auf dem Blatt */
export const withPoints = (v: View, id: string): boolean =>
  id === App.me && !late(v) && mmRules(v).rounds > 1 && (v.mm!.r > 1 || v.phase !== 'play');

export const mmBrief = (v: View, id: string): string =>
  MM_UI.brief(handCount(v, id), withPoints(v, id) ? num(v.mm!.sum[id]) : null);

/** Offene Resthand in der Kachel, bei vielen Karten die ersten und eine Zahl */
function restHTML(hand: readonly Card[]): string {
  const n = hand.length > REST_MAX ? REST_MAX - 1 : hand.length;
  const more = hand.length > n ? `<span class="more">+${hand.length - n}</span>` : '';
  const cards = hand.slice(0, n).map((c) => cardHTML(c, { key: '' }));
  return cards.join('') + more;
}

/** Am eigenen Platz mit Wörtern, mit Punkten am schmalsten Handy nur „7 · 45“ (maumau.css) */
function myPill(v: View, id: string): string {
  const long = esc(mmBrief(v, id));
  if (!withPoints(v, id)) return long;
  return `<span class="mmlong">${long}</span><span class="mmshort">${handCount(v, id)} · ${num(v.mm!.sum[id])}</span>`;
}

export function mmSeatSay(v: View, p: Player): string {
  if (!plays(v, p.id)) return MM_UI.notIn;
  return [
    p.bot && p.id !== App.me ? MM_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    mmBrief(v, p.id),
    mmTag(v, p)?.text ?? '',
  ]
    .filter(Boolean)
    .join(', ');
}

export function mmSeat(v: View, p: Player): SeatModel | null {
  if (!v.mm) return null;
  const st: SeatState[] = [];
  if (v.phase === 'play' && turnId(v) === p.id) st.push('turn');
  if (!p.online) st.push('offline');
  const has = plays(v, p.id);
  const open = has ? shownHand(v, p.id) : null;
  return {
    id: p.id,
    name: p.name,
    marks: late(v) ? '' : reignHTML(v, p.id),
    bot: !!p.bot,
    value: has ? valueHTML({ k: 'cards', html: String(handCount(v, p.id)), title: mmBrief(v, p.id) }) : '',
    count: '',
    tag: mmTag(v, p),
    body: !has
      ? `<div class="tnone">${MM_UI.notIn}</div>`
      : open
        ? `<div class="dkshow mmshow">${restHTML(open)}</div>`
        : '',
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'mm'],
    say: mmSeatSay(v, p),
  };
}

const suitHTML = (s: Suit): string => `<span class="suit${s === 'H' || s === 'D' ? ' red' : ''}">${SUIT_SYM[s]}</span>`;

/**
 * Knöpfe: links ziehen (behalten, aussetzen), daneben legen, dahinter „Mau!“, wenn es geht. Nach einem Buben stehen dort
 * die vier Farben
 */
/** Ich bin dran, aber keine Karte passt: Rufen brächte jetzt nichts. Mit laufender Frist bleibt der Knopf stehen */
const idle = (v: View): boolean => {
  const S = v.mm!;
  return myTurn(v) && !S.pick && !S.late.includes(App.me) && !mmPlayable(S, mmRules(v), handOf(v)).length;
};

export function mmBtns(v: View): BarButton[] {
  const S = v.mm;
  if (!S) return [];
  const btn = (act: string, label: string, intent: BarButton['intent'], cls: string, m: Move): BarButton => ({
    ...{ act, label, intent, cls, ok: !m.no, why: m.no },
  });
  const mau = mauMove(v);
  const call = mau.no || idle(v) ? [] : [btn('mmmau', MM_UI.mau, 'call', 'primary mmmau', mau)];
  if (myTurn(v) && S.pick) {
    const hand = handOf(v);
    return [
      ...Object.entries(WISH).map(([act, s]) => {
        const n = hand.filter((c) => suitOf(c) === s).length;
        const label = `${suitHTML(s)}<span>${SUIT_NAME[s]}</span>`;
        return { ...btn(act, label, 'alt', 'ghost mmsuit', wishMove(v, s)), aria: MM_UI.suitSay(SUIT_NAME[s], n) };
      }),
      ...call,
    ];
  }
  const mine = myTurn(v);
  const first =
    mine && S.skip
      ? btn('mmsit', MM_UI.sit, 'alt', 'ghost', sitMove(v))
      : mine && S.drew
        ? btn('mmkeep', MM_UI.keep, 'alt', 'ghost', keepMove(v))
        : mine && S.pen
          ? btn('mmdraw', twoLabel(MM_UI.drawN(S.pen), MM_UI.drawShort(S.pen)), 'take', 'ghost', drawMove(v))
          : btn('mmdraw', MM_UI.draw, 'alt', 'ghost', drawMove(v));
  return [first, btn('mmplay', MM_UI.play, 'go', 'primary', playMove(v)), ...call];
}

export function mmBar(v: View): BarModel | null {
  if (v.phase !== 'play') return null;
  const pick = myTurn(v) && !!v.mm?.pick;
  return { btns: mmBtns(v), slots: pick ? 4 : 3, cls: pick ? 'mmpick' : 'mmbar' };
}

/** Meine Karten. Was nicht passt, ist im eigenen Zug blass und nennt beim Tipp seinen Grund */
function hand(v: View): string {
  const cards = handOf(v);
  const play = v.phase === 'play';
  const mine = myTurn(v) && !v.mm!.pick;
  const sel = picked(v);
  return `<div class="shrow" data-drop="hand" data-i="0">${handHTML({
    kind: 'row',
    cls: 'shhand mmhand',
    label: MM_UI.hand(cards.length),
    fit: true,
    cards: cards.map((c, i) => {
      const why = play ? cardWhy(v, c) : null;
      return {
        c,
        i,
        fk: `hand:${c}`,
        sel: c === sel,
        dim: mine && !!why,
        why,
        ...(play ? { act: 'mmcard' } : {}),
        ...(play && !why ? { drag: 'hand' as const } : {}),
      };
    }),
  })}</div>`;
}

export function mmMe(v: View): MeModel | MeOut | null {
  const me = pById(v, App.me);
  if (!v.mm) return null;
  if (!me || !plays(v, App.me)) return { out: MM_UI.out, cls: ['shme', 'mmme'] };
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, me.id),
      pill: `<span class="pill" title="${esc(mmBrief(v, me.id))}">${myPill(v, me.id)}</span>`,
    },
    rows: hand(v),
    bar: mmBar(v),
    st: myTurn(v) ? ['turn'] : [],
    cls: ['shme', 'mmme'],
    say: mmSeatSay(v, me),
  };
}

/** Dreht sich die Richtung an diesem Tisch überhaupt? */
export const turns = (v: View): boolean => mmRules(v).nine && Object.keys(v.mm?.sum ?? {}).length > 2;

/** Vorlesesätze der Mitte */
export function mmSays(v: View): { deck: string; pile: string } {
  const S = v.mm!;
  const top = S.pile.at(-1);
  const wish = S.wish ? MM_UI.wished(SUIT_NAME[S.wish]) : S.pick ? MM_UI.picking : '';
  return {
    deck: [MM_UI.deck(S.deck), S.pen ? MM_UI.moreSay(S.pen) : ''].filter(Boolean).join(', '),
    pile: [MM_UI.pile(top ? cardName(top) : ''), wish].filter(Boolean).join(', '),
  };
}

export function mmCenter(v: View): CenterModel | null {
  const S = v.mm;
  if (!S) return null;
  const R = mmRules(v);
  const mine = myTurn(v);
  const say = mmSays(v);
  const round = R.rounds > 1 ? MM_UI.round(S.r, R.rounds) : '';
  const way = turns(v)
    ? `<span class="mmway" role="img" aria-label="${MM_UI.way(!!S.rev)}">${S.rev ? '↺' : '↻'}</span>`
    : '';
  const wish = S.wish ?? null;
  const sign =
    wish && SUITS.includes(wish)
      ? `<span class="mmwish" aria-hidden="true">${suitHTML(wish)} ${SUIT_NAME[wish]}</span>`
      : S.pick
        ? '<span class="mmwish" aria-hidden="true">?</span>'
        : '';
  const draw = mine && !drawMove(v).no;
  // Die unteren Karten liegen schief darunter, jede immer gleich
  const pile = S.pile.map((c, i, all) =>
    i === all.length - 1
      ? cardHTML(c, { key: `pile:${c}` })
      : cardHTML(c, { key: '', mute: true, cls: 'mmold', style: `rotate:${(hashStr(c) % 17) - 8}deg` }),
  );
  const deck = S.deck
    ? deckCards(S.deck - 1).replace(/<div class="emptyslot">.*?<\/div>/, '') +
      cardHTML(null, { key: '', cls: 'mmtop', ...(draw ? { drag: 'deck' as const } : {}) })
    : deckCards(0);
  return {
    cap: [round, way].filter(Boolean).join(' '),
    label: [round, say.pile, say.deck, turns(v) ? MM_UI.way(!!S.rev) : ''].filter(Boolean).join('. '),
    stacks: [
      {
        ...{ k: 'deck', cls: 'deck', title: say.deck, cnt: { text: String(S.deck) } },
        body: deck + (S.pen ? `<span class="mmpen" aria-hidden="true">${MM_UI.more(S.pen)}</span>` : ''),
        ...(mine ? { act: { act: 'mmdeck', label: `${MM_UI.draw}: ${say.deck}` }, can: draw } : {}),
      },
      {
        ...{ k: 'pile', cls: 'deck mmpile', title: say.pile, drop: 'pile', body: pile.join('') + sign },
        ...(mine ? { act: { act: 'mmpile', label: `${MM_UI.play}: ${say.pile}` }, can: !!picked(v) } : {}),
      },
    ],
  };
}

export const mmSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: mmSeat,
  center: mmCenter,
  me: mmMe,
  drag: true,
  after: () => fitHand(),
};
