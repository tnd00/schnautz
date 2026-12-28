/*
 * Rommé am Tisch: Kachel der anderen, eigener Platz und die vier festen Knöpfe als Modelle für das Gerüst. Die Szene der
 * App (src/native/tisch/romme.ts) liest davon nur Klartext.
 */
import { LOSER_MARK, LOSER_NAME, reignOf } from '../../game/games';
import { roNeed, roRules } from '../../game/romme';
import type { RoFig } from '../../game/romme-typen';
import type { Player, View } from '../../game/types';
import type { Reject } from '../../game/reject';
import { RO_UI } from '../../content/texts/romme-say';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { sign } from '../sign';
import { fitHand, whyText } from '../table/hand';
import { deckCards } from '../table/pile';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import type { Card } from '../../game/types';
import { fitField, roCard } from './cards';
import {
  backMove,
  bollen,
  deckMove,
  dropMove,
  figMove,
  handCount,
  handOf,
  knockMove,
  late,
  layMove,
  otherOrder,
  picked,
  plays,
  roName,
  shownHand,
  tileMove,
} from './logic';

/** Etikett: am Ende der Packesel oder der Platz, nach einer Runde, wer ausgemacht hat, sonst wer dran ist oder klopft */
export function roTag(v: View, p: Player): TagModel | null {
  const S = v.ro;
  if (!S || !plays(v, p.id) || late(v)) return null;
  const T = p.id === App.me ? RO_UI.meTag : RO_UI.tag;
  if (v.phase === 'over') {
    const end = v.log.filter((e) => e.k === 'roend').pop();
    if (end?.p === p.id) return { text: LOSER_NAME.romme, sign: LOSER_MARK.romme, kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase === 'end') return S.res?.by === p.id ? { text: T.out, kind: 'done', cls: 'done' } : null;
  if (turnId(v) === p.id) return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: p.id !== App.me };
  if (S.knock === p.id) return { text: T.knock, kind: 'knock', cls: 'knock' };
  return handCount(v, p.id) === 1 ? { text: T.one, kind: 'role', cls: 'def' } : null;
}

/** So viele offene Karten passen am schmalsten Handy in eine Kachel */
const REST_MAX = 7;

/** Punkte erst ab der zweiten Runde und nie vor der Enthüllung */
export const withPoints = (v: View): boolean => !late(v) && (v.ro!.r > 1 || v.phase !== 'play');

/** Karten und Punkte in einer Zeile */
export function roBrief(v: View, id: string): string {
  return RO_UI.brief(handCount(v, id), withPoints(v) ? num(v.ro!.sum[id]) : null);
}

/** Dieselbe Zeile mit den Eselsbollen dahinter */
const fullBrief = (v: View, id: string): string => {
  const n = bollen(v, id);
  return roBrief(v, id) + (n ? `, ${RO_UI.bollen(n)}` : '');
};

/** HTML. An Kachel und eigenem Platz ist wenig Platz, dort steht nur das Zeichen. Den ganzen Satz sagen Hinweis und Vorleser */
const dung = (v: View, id: string): string => {
  const n = bollen(v, id);
  return n ? ` · ${sign('🟤')}${num(n)}` : '';
};

/** „7 · 45“ */
const shortBrief = (v: View, id: string): string =>
  `${handCount(v, id)}${withPoints(v) ? ` · ${num(v.ro!.sum[id])}` : ''}`;

/** „7 · 45 · 🟤2“ */
const valueText = (v: View, id: string): string => shortBrief(v, id) + dung(v, id);

/** Am eigenen Platz mit Wörtern, mit Punkten am Handy kurz wie an der Kachel (romme.css). Ein Kasten, sonst staucht Flex das Bild */
function myPill(v: View, id: string): string {
  const long = esc(roBrief(v, id));
  if (!withPoints(v)) return long;
  return `<span><span class="rolong">${long}</span><span class="roshort">${shortBrief(v, id)}</span>${dung(v, id)}</span>`;
}

/** Offene Resthand in der Kachel. Mit Klopfen sind es auch über zwanzig Karten, dann stehen die ersten da und eine Zahl */
function restHTML(hand: readonly Card[]): string {
  const n = hand.length > REST_MAX ? REST_MAX - 1 : hand.length;
  const more = hand.length > n ? `<span class="more">+${hand.length - n}</span>` : '';
  return (
    hand
      .slice(0, n)
      .map((c) => roCard(c, { key: '' }))
      .join('') + more
  );
}

export function roSeatSay(v: View, p: Player): string {
  if (!plays(v, p.id)) return RO_UI.notIn;
  const tag = roTag(v, p);
  return [
    p.bot && p.id !== App.me ? RO_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    fullBrief(v, p.id),
    v.phase === 'play' && v.ro!.open.includes(p.id) ? RO_UI.opened : '',
    // „1 Karte“ sagt schon fullBrief
    tag && tag.kind !== 'role' ? tag.text : '',
  ]
    .filter(Boolean)
    .join(', ');
}

export function roSeat(v: View, p: Player): SeatModel | null {
  if (!v.ro) return null;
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
    value: has ? valueHTML({ k: 'cards', html: valueText(v, p.id), title: fullBrief(v, p.id) }) : '',
    count: '',
    tag: roTag(v, p),
    body: !has
      ? `<div class="tnone">${RO_UI.notIn}</div>`
      : open
        ? `<div class="dkshow roshow">${restHTML(open)}</div>`
        : '',
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'ro'],
    say: roSeatSay(v, p),
  };
}

/** Vier feste Plätze: oben Ordnen und „Alles zurück“, unten Auslegen und Ablegen. Klopfen kommt nur dazu, wenn es geht */
export function roBtns(v: View): BarButton[] {
  const btn = (
    act: string,
    label: string,
    intent: BarButton['intent'],
    cls: string,
    why: Reject | null,
  ): BarButton => ({
    ...{ act, label, intent, cls, ok: !why, why },
  });
  const drop = dropMove(v);
  return [
    btn('rosort', RO_UI.sort[otherOrder()], 'alt', 'ghost', null),
    btn('roback', RO_UI.backAll, 'alt', 'ghost', backMove(v).no),
    btn('rolay', RO_UI.lay, 'alt', 'ghost', layMove(v).no),
    btn('rodrop', handCount(v, App.me) === 1 ? RO_UI.last : RO_UI.drop, 'go', 'primary', drop.no),
    ...(knockMove(v).no || v.ro?.knock === App.me ? [] : [btn('roknock', RO_UI.knock, 'call', 'primary', null)]),
  ];
}

export function roBar(v: View): BarModel | null {
  // Klopfen steht am Web-Tisch bei der Ablage, damit die Leiste ihre vier Plätze behält
  return v.phase === 'play' ? { btns: roBtns(v).filter((b) => b.act !== 'roknock'), slots: 4 } : null;
}

export function roMe(v: View): MeModel | MeOut | null {
  const me = pById(v, App.me);
  if (!v.ro) return null;
  if (!me || !plays(v, App.me)) return { out: RO_UI.out, cls: ['shme', 'rome'] };
  const mine = v.phase === 'play' && turnId(v) === App.me;
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, me.id),
      pill: `<span class="pill" title="${esc(fullBrief(v, me.id))}">${myPill(v, me.id)}</span>`,
    },
    rows: handHTML(v),
    bar: roBar(v),
    st: mine ? ['turn'] : [],
    cls: ['shme', 'rome'],
    say: roSeatSay(v, me),
  };
}

/** Meine Karten in meiner Ordnung, jede einzeln. Wählen geht auch außer der Reihe, zum Planen */
function handHTML(v: View): string {
  const hand = handOf(v);
  const sel = picked(v);
  const play = v.phase === 'play';
  const stop = sel[0] ?? hand[0];
  const cards = hand.map((c, i) =>
    roCard(c, {
      key: `hand:${c}`,
      i,
      sel: sel.includes(c),
      ...(play ? { act: 'rocard', drag: 'hand', tab: c === stop ? 0 : -1 } : {}),
    }),
  );
  return (
    `<div class="shrow"${v.ro!.figs.some((f) => f.neu) ? ' data-drop="hand" data-i="0"' : ''}>` +
    `<div class="shhand rohand tb-hand" data-kind="row" data-fit role="group" aria-label="${RO_UI.hand(hand.length)}">` +
    `${cards.join('')}</div></div>`
  );
}

function figHTML(v: View, f: RoFig): string {
  const mine = v.phase === 'play' && turnId(v) === App.me;
  const neu = f.neu?.length === f.c.length;
  const m = figMove(v, f.id);
  const say = RO_UI.fig(f.k === 'run', f.by === App.me ? null : nameOf(v, f.by), f.c.length, neu);
  const cards = f.c.map((c) => {
    const fresh = !!f.neu?.includes(c);
    const t = tileMove(v, f, c);
    return roCard(
      c,
      {
        key: `fig:${c}`,
        cls: fresh ? 'neu' : '',
        ...(t ? { act: 'rotile', i: f.id } : {}),
        ...(mine && fresh ? { drag: 'up' } : {}),
      },
      f,
    );
  });
  // Eine Reihe hat zwei Enden, jedes nimmt beim Ziehen seine Hälfte
  const ends = f.k === 'run' && mine;
  const end = (lo: boolean): string =>
    `<i class="roend ${lo ? 'lo' : 'hi'}" data-drop="fig" data-i="${f.id}"${lo ? ' data-o="lo"' : ''}></i>`;
  const act = m
    ? ` data-act="rofig" role="button" tabindex="0"${m.no ? ` aria-disabled="true" aria-description="${esc(whyText(m.no) ?? '')}"` : ''}`
    : ' role="group"';
  return (
    `<div class="rofig${neu ? ' neu' : ''}${m && !m.no && picked(v).length ? ' can' : ''}" data-f="${f.id}" data-fk="figur:${f.id}" data-n="${f.c.length}"` +
    `${f.k === 'set' && mine ? ` data-drop="fig" data-i="${f.id}"` : ''}${act}` +
    ` aria-label="${esc(m && !picked(v).length ? `${RO_UI.back}: ${say}` : say)}" title="${esc(nameOf(v, f.by))}">` +
    `${cards.join('')}${ends ? end(true) + end(false) : ''}</div>`
  );
}

export function roCenter(v: View): CenterModel | null {
  const S = v.ro;
  if (!S) return null;
  const R = roRules(v);
  const live = v.phase === 'play' && plays(v, App.me);
  const mine = live && turnId(v) === App.me;
  const knock = live && !mine && !knockMove(v).no;
  const top = S.pile.at(-1);
  const round = R.rounds > 1 ? RO_UI.round(S.r, R.rounds) : '';
  const points = mine && S.pts && !S.open.includes(App.me) ? RO_UI.progress(S.pts, roNeed(R)) : '';
  const deckSay = RO_UI.deck(S.deck);
  const pileSay = RO_UI.pile(top ? roName(top) : '', S.piles);
  return {
    // Bei nur einer Runde sagt das Logo schon alles
    cap: points || round,
    label: [round, RO_UI.figs(S.figs.length), points].filter(Boolean).join('. '),
    stacks: [
      {
        ...{ k: 'deck', cls: 'deck', title: deckSay, body: deckCards(S.deck), cnt: { text: String(S.deck) } },
        ...(mine ? { act: { act: 'rodeck', label: `${RO_UI.draw}: ${deckSay}` }, can: !deckMove(v).no } : {}),
      },
      {
        ...{ k: 'pile', cls: 'deck ropile', title: pileSay, drop: 'pile' },
        body:
          (top
            ? roCard(top, { key: `pile:${top}`, ...((mine && !S.drew) || knock ? { drag: 'pile' as const } : {}) })
            : `<div class="emptyslot">${TABLE.empty}</div>`) +
          (knock ? `<button class="btn primary small roknock" data-act="roknock">${RO_UI.knock}</button>` : ''),
        ...(S.piles ? { cnt: { text: String(S.piles) } } : {}),
        ...(mine
          ? { act: { act: 'ropile', label: `${S.drew ? RO_UI.drop : RO_UI.take}: ${pileSay}` }, can: !S.drew }
          : {}),
      },
      {
        ...{ k: 'table', cls: `rofigs${S.figs.length ? '' : ' none'}`, title: '', drop: 'table' },
        body: S.figs.map((f) => figHTML(v, f)).join(''),
      },
    ],
  };
}

export const roSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: roSeat,
  center: roCenter,
  me: roMe,
  drag: true,
  after: () => {
    fitHand();
    fitField();
  },
};
