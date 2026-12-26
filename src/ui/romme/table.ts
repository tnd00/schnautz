/*
 * Rommé am Tisch: Kachel der anderen, eigener Platz und die vier festen Knöpfe als Modelle für das Gerüst. Die Szene der
 * App (src/native/tisch/romme.ts) liest davon nur Klartext.
 */
import { LOSER_MARK, LOSER_NAME, reignOf } from '../../game/games';
import type { Player, View } from '../../game/types';
import type { Reject } from '../../game/reject';
import { RO_UI } from '../../content/texts/romme-say';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { esc, num } from '../dom';
import { pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import { backMove, dropMove, handCount, knockMove, late, layMove, otherOrder, plays } from './logic';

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

/** Karten und Punkte in einer Zeile. Punkte erst ab der zweiten Runde und nie vor der Enthüllung */
export function roBrief(v: View, id: string): string {
  const S = v.ro!;
  const points = !late(v) && (S.r > 1 || v.phase !== 'play') ? num(S.sum[id]) : null;
  return RO_UI.brief(handCount(v, id), points);
}

export function roSeatSay(v: View, p: Player): string {
  if (!plays(v, p.id)) return RO_UI.notIn;
  return [
    p.bot && p.id !== App.me ? RO_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    roBrief(v, p.id),
    v.phase === 'play' && v.ro!.open.includes(p.id) ? RO_UI.opened : '',
    roTag(v, p)?.text ?? '',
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
  return {
    id: p.id,
    name: p.name,
    marks: late(v) ? '' : reignHTML(v, p.id),
    bot: !!p.bot,
    value: has ? esc(roBrief(v, p.id)) : '',
    count: '',
    tag: roTag(v, p),
    body: has ? '' : `<div class="tnone">${RO_UI.notIn}</div>`,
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
  return v.phase === 'play' ? { btns: roBtns(v), slots: 4 } : null;
}

export function roMe(v: View): MeModel | MeOut | null {
  const me = pById(v, App.me);
  if (!v.ro) return null;
  if (!me || !plays(v, App.me)) return { out: RO_UI.out, cls: ['shme', 'rome'] };
  const mine = v.phase === 'play' && turnId(v) === App.me;
  return {
    head: { marks: late(v) ? '' : reignHTML(v, me.id), pill: `<span class="pill">${esc(roBrief(v, me.id))}</span>` },
    rows: '',
    bar: roBar(v),
    st: mine ? ['turn'] : [],
    cls: ['shme', 'rome'],
    say: roSeatSay(v, me),
  };
}

export const roSpecBase: Omit<NewTable, 'status' | 'sheet' | 'center'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: roSeat,
  me: roMe,
  drag: null,
};
