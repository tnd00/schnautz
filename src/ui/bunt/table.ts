/*
 * Bunt am Tisch: Kachel der anderen, Mitte mit Stapel und Ablage, eigener Platz und Knöpfe als Modelle für das
 * Gerüst. Die Szene der App (src/native/tisch/bunt.ts) liest davon nur Klartext.
 */
import { LOSER_MARK, LOSER_NAME, reignOf } from '../../game/games';
import { buRules, buPlayable } from '../../game/bunt';
import { buKind } from '../../game/bunt-karten';
import type { BuColor } from '../../game/bunt-typen';
import type { Card, Player, View } from '../../game/types';
import { BU_UI } from '../../content/texts/bunt-say';
import { BU_COLOR, buColor } from '../../content/texts/bunt-namen';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { cardHTML, cardName } from '../cards';
import { esc, hashStr, num } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { twoLabel } from '../table/bar';
import { fitHand, handHTML } from '../table/hand';
import { deckCards } from '../table/pile';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import { signHTML } from './face';
import {
  callMove,
  catching,
  catchMove,
  caught,
  cardWhy,
  choosing,
  drawMove,
  forgot,
  handCount,
  handOf,
  keepMove,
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
  wishMove,
} from './logic';

/** Etikett: am Ende das Schlusslicht oder der Platz, nach einer Runde, wer fertig war, sonst was gerade an dem Platz passiert */
export function buTag(v: View, p: Player): TagModel | null {
  const S = v.bu;
  const T = BU_UI.tag;
  if (!S || !plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    const end = v.log.filter((e) => e.k === 'buend').pop();
    if (end?.k === 'buend' && end.p === p.id)
      return { text: LOSER_NAME.bunt, sign: LOSER_MARK.bunt, kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase === 'end') return S.res?.by === p.id ? { text: T.out, kind: 'done', cls: 'done' } : null;
  if (S.sat === p.id && turnId(v) !== p.id) return { text: T.sits, kind: 'plain' };
  if (forgot(v, p.id)) return { text: T.forgot, kind: 'take', cls: 'take' };
  if (S.ruf.includes(p.id)) return { text: T.call, sign: '📣', kind: 'call', cls: 'knock' };
  if (turnId(v) === p.id) return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: p.id !== App.me };
  return null;
}

/** So viele offene Karten passen am schmalsten Handy in eine Kachel */
const REST_MAX = 7;

/** Meine Punkte stehen ab der zweiten Runde da, die der anderen erst auf dem Blatt */
export const withPoints = (v: View, id: string): boolean =>
  id === App.me && !late(v) && buRules(v).rounds > 1 && (v.bu!.r > 1 || v.phase !== 'play');

export const buBrief = (v: View, id: string): string =>
  BU_UI.brief(handCount(v, id), withPoints(v, id) ? num(v.bu!.sum[id]) : null);

/** Offene Resthand in der Kachel, bei vielen Karten die ersten und eine Zahl */
function restHTML(hand: readonly Card[]): string {
  const n = hand.length > REST_MAX ? REST_MAX - 1 : hand.length;
  const more = hand.length > n ? `<span class="more">+${hand.length - n}</span>` : '';
  const cards = hand.slice(0, n).map((c) => cardHTML(c, { key: '' }));
  return cards.join('') + more;
}

/** Am eigenen Platz mit Wörtern, mit Punkten am schmalsten Handy nur „7 · 45“ (bunt.css) */
function myPill(v: View, id: string): string {
  const long = esc(buBrief(v, id));
  if (!withPoints(v, id)) return long;
  return `<span class="bulong">${long}</span><span class="bushort">${handCount(v, id)} · ${num(v.bu!.sum[id])}</span>`;
}

export function buSeatSay(v: View, p: Player): string {
  if (!plays(v, p.id)) return BU_UI.notIn;
  return [
    p.bot && p.id !== App.me ? BU_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    buBrief(v, p.id),
    buTag(v, p)?.text ?? '',
    catching(v, p.id) ? BU_UI.canCatch : '',
  ]
    .filter(Boolean)
    .join(', ');
}

export function buSeat(v: View, p: Player): SeatModel | null {
  if (!v.bu) return null;
  const st: SeatState[] = [];
  if (v.phase === 'play' && turnId(v) === p.id) st.push('turn');
  const swap = seating(v) && p.id !== App.me && !swapMove(v, p.id).no;
  if (swap) st.push('target');
  if (!p.online) st.push('offline');
  const has = plays(v, p.id);
  const open = has ? shownHand(v, p.id) : null;
  return {
    id: p.id,
    name: p.name,
    marks: late(v) ? '' : reignHTML(v, p.id),
    bot: !!p.bot,
    // Beim Erwischen stünde dort immer 1
    value: has
      ? valueHTML({
          k: 'cards',
          html: catching(v, p.id) && !swap ? BU_UI.catch : String(handCount(v, p.id)),
          title: buBrief(v, p.id),
        })
      : '',
    count: '',
    tag: buTag(v, p),
    body: !has
      ? `<div class="tnone">${BU_UI.notIn}</div>`
      : open
        ? `<div class="dkshow bushow">${restHTML(open)}</div>`
        : '',
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'bu'],
    // Deckt die ganze Kachel, solange ich aussuche, mit wem ich tausche, oder jemanden erwischen kann
    badges: swap
      ? `<button type="button" class="bupick" data-act="buseat" data-to="${esc(p.id)}" aria-label="${esc(BU_UI.swapWith(p.name, handCount(v, p.id)))}"></button>`
      : catching(v, p.id)
        ? `<button type="button" class="bupick bucatch" data-act="bucatch" data-to="${esc(p.id)}" aria-label="${esc(BU_UI.catchWho(p.name))}"></button>`
        : undefined,
    say: buSeatSay(v, p),
  };
}

/**
 * Knöpfe: links ziehen (behalten), daneben legen, dahinter der Ruf, wenn er geht. Nach einer Farbwahl stehen dort die
 * vier Farben, und wer eine 7 gelegt hat, tippt auf einen Platz statt auf einen Knopf
 */
/** Ich bin dran, aber keine Karte passt: Rufen brächte jetzt nichts. Mit laufender Frist bleibt der Knopf stehen */
const idle = (v: View): boolean => {
  const S = v.bu!;
  return myTurn(v) && !S.pick && !S.late.includes(App.me) && !buPlayable(S, buRules(v), handOf(v)).length;
};

/** `both`: „Erwischen!“ auch neben dem eigenen Ruf (App). Im Web wäre die Leiste dafür zu schmal, dort bleibt der Platz */
export function buBtns(v: View, both = false): BarButton[] {
  const S = v.bu;
  if (!S) return [];
  const btn = (act: string, label: string, intent: BarButton['intent'], cls: string, m: Move): BarButton => ({
    ...{ act, label, intent, cls, ok: !m.no, why: m.no },
  });
  const ruf = callMove(v);
  const own = !ruf.no && !idle(v);
  const who = own && !both ? null : caught(v);
  const call: BarButton[] = [];
  if (who)
    call.push({
      ...btn('bucatch', BU_UI.catch, 'call', 'primary buruf', catchMove(v, who)),
      aria: BU_UI.catchWho(nameOf(v, who)),
    });
  if (own) call.push(btn('buruf', BU_UI.call, 'call', 'primary buruf', ruf));
  if (myTurn(v) && S.pick) {
    const hand = handOf(v);
    return [
      ...Object.entries(WISH).map(([act, f]) => {
        const n = hand.filter((c) => buKind(c).f === f).length;
        const label = `${signHTML(f)}<span>${BU_COLOR[f]}</span>`;
        return { ...btn(act, label, 'alt', 'ghost bucolor', wishMove(v, f)), aria: BU_UI.colorSay(buColor(f), n) };
      }),
      ...call,
    ];
  }
  const mine = myTurn(v);
  const first =
    mine && S.drew
      ? btn('bukeep', BU_UI.keep, 'alt', 'ghost', keepMove(v))
      : mine && S.pen
        ? btn('budraw', twoLabel(BU_UI.drawN(S.pen), BU_UI.drawShort(S.pen)), 'take', 'ghost', drawMove(v))
        : btn('budraw', BU_UI.draw, 'alt', 'ghost', drawMove(v));
  return [first, btn('buplay', BU_UI.play, 'go', 'primary', playMove(v)), ...call];
}

export function buBar(v: View): BarModel | null {
  if (v.phase !== 'play') return null;
  const pick = myTurn(v) && !!v.bu?.pick;
  return { btns: buBtns(v), slots: pick ? 4 : 3, cls: pick ? 'bucolors' : 'bubar' };
}

/** Meine Karten. Was nicht passt, ist im eigenen Zug blass und nennt beim Tipp seinen Grund */
function hand(v: View): string {
  const cards = handOf(v);
  const play = v.phase === 'play';
  const mine = myTurn(v) && !choosing(v);
  const sel = picked(v);
  return `<div class="shrow" data-drop="hand" data-i="0">${handHTML({
    kind: 'row',
    cls: 'shhand buhand',
    label: BU_UI.hand(cards.length),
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
        ...(play ? { act: 'bucard' } : {}),
        ...(play && !why ? { drag: 'hand' as const } : {}),
      };
    }),
  })}</div>`;
}

export function buMe(v: View): MeModel | MeOut | null {
  const me = pById(v, App.me);
  if (!v.bu) return null;
  if (!me || !plays(v, App.me)) return { out: BU_UI.out, cls: ['shme', 'bume'] };
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, me.id),
      pill: `<span class="pill" title="${esc(buBrief(v, me.id))}">${myPill(v, me.id)}</span>`,
    },
    rows: hand(v),
    bar: buBar(v),
    st: myTurn(v) ? ['turn'] : [],
    cls: ['shme', 'bume'],
    say: buSeatSay(v, me),
  };
}

/** Zu zweit gibt es keine Richtung, da ist man nur noch einmal dran */
export const turns = (v: View): boolean => Object.keys(v.bu?.sum ?? {}).length > 2;

/** Vorlesesätze der Mitte */
export function buSays(v: View): { deck: string; pile: string } {
  const S = v.bu!;
  const top = S.pile.at(-1);
  const wish = S.wish ? BU_UI.wished(buColor(S.wish)) : S.pick ? BU_UI.picking : '';
  return {
    deck: [BU_UI.deck(S.deck), S.pen ? BU_UI.moreSay(S.pen) : ''].filter(Boolean).join(', '),
    pile: [BU_UI.pile(top ? cardName(top) : ''), wish].filter(Boolean).join(', '),
  };
}

export function buCenter(v: View): CenterModel | null {
  const S = v.bu;
  if (!S) return null;
  const R = buRules(v);
  const mine = myTurn(v);
  const say = buSays(v);
  const round = R.rounds > 1 ? BU_UI.round(S.r, R.rounds) : '';
  const way = turns(v)
    ? `<span class="buway" role="img" aria-label="${BU_UI.way(!!S.rev)}">${S.rev ? '↺' : '↻'}</span>`
    : '';
  const wish: BuColor | undefined = S.wish;
  const sign =
    wish && Object.hasOwn(BU_COLOR, wish)
      ? `<span class="buwish" aria-hidden="true">${signHTML(wish)} ${BU_COLOR[wish]}</span>`
      : S.pick
        ? '<span class="buwish" aria-hidden="true">?</span>'
        : '';
  const draw = mine && !drawMove(v).no;
  // Die unteren Karten liegen schief darunter, jede immer gleich. Den Namen bräuchte nur der Flug
  const pile = S.pile.map((c, i, all) =>
    i === all.length - 1
      ? cardHTML(c, { key: `pile:${c}` })
      : cardHTML(c, { key: `pile:${c}`, mute: true, cls: 'buold', style: `rotate:${(hashStr(c) % 17) - 8}deg` }),
  );
  const deck = S.deck
    ? deckCards(S.deck - 1).replace(/<div class="emptyslot">.*?<\/div>/, '') +
      cardHTML(null, { key: '', cls: 'butop', ...(draw ? { drag: 'deck' as const } : {}) })
    : deckCards(0);
  return {
    cap: [round, way].filter(Boolean).join(' '),
    label: [round, say.pile, say.deck, turns(v) ? BU_UI.way(!!S.rev) : ''].filter(Boolean).join('. '),
    stacks: [
      {
        ...{ k: 'deck', cls: 'deck', title: say.deck, cnt: { text: String(S.deck) } },
        body: deck + (S.pen ? `<span class="bupen" aria-hidden="true">${BU_UI.more(S.pen)}</span>` : ''),
        ...(mine ? { act: { act: 'budeck', label: `${BU_UI.draw}: ${say.deck}` }, can: draw } : {}),
      },
      {
        ...{ k: 'pile', cls: 'deck bupile', title: say.pile, drop: 'pile', body: pile.join('') + sign },
        ...(mine ? { act: { act: 'bupile', label: `${BU_UI.play}: ${say.pile}` }, can: !!picked(v) } : {}),
      },
    ],
  };
}

export const buSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: buSeat,
  center: buCenter,
  me: buMe,
  drag: true,
  after: () => fitHand(),
};
