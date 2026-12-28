/*
 * Klingelstreich am Tisch: alle offenen Karten zugleich zu sehen, in der Mitte die Klingel, vorn der eigene Stapel. Die
 * Szene der App (src/native/tisch/glocke.ts) liest davon nur Klartext. Karten im DOM tragen ihr Motiv schon, solange sie
 * sich umdrehen, liegt nur der Rücken darüber (`.zu`, src/ui/glocke/fx.ts nimmt ihn im richtigen Moment weg).
 */
import type { Player, View } from '../../game/types';
import { glCardName } from '../../content/texts/glocke';
import { GL_LINE, GL_UI } from '../../content/texts/glocke-say';
import { TABLE } from '../../content/texts/table';
import { reignOf } from '../../game/games';
import { App } from '../app';
import { esc } from '../dom';
import { pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import {
  bare,
  canRing,
  endOf,
  GL,
  glBtnWhy,
  glOf,
  isOut,
  lastPile,
  late,
  myTurn,
  openSay,
  pileNo,
  plays,
  topOf,
  turning,
} from './logic';
import { BELL, cardPic } from './pics';

const back = (cls = ''): string => `<span class="glc zu${cls}" aria-hidden="true"></span>`;

/** Der offene Stapel einer Person. `data-say` nennt die neue Karte, sobald sie liegt */
export function openHTML(v: View, id: string): string {
  const S = glOf(v)!;
  const zu = turning() && GL.neu?.p === id;
  const o = topOf(S, id);
  const say = GL_UI.open(openSay(S, id));
  return (
    `<div class="glopen" data-gl="${esc(id)}" role="img" aria-label="${esc(say)}"` +
    `${zu ? ` data-say="${esc(GL_UI.open(glCardName(o[o.length - 1])))}"` : ''}>` +
    o
      .map(
        (c, i) =>
          `<span class="glc${zu && i === o.length - 1 ? ' zu' : ''}" data-fk="gl:${esc(c)}" style="--pic:url('${cardPic(c)}')"></span>`,
      )
      .join('') +
    '</div>'
  );
}

export function glTag(v: View, p: Player): TagModel | null {
  if (!plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    if (endOf(v)?.p === p.id) return { text: GL_UI.loser, sign: '🚪', kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (isOut(v, p.id)) return { text: GL_UI.tag.out, kind: 'plain' };
  const dran = v.phase === 'play' && turnId(v) === p.id;
  const think = dran && p.id !== App.me ? { think: true } : {};
  if (bare(v, p.id)) return { text: GL_UI.tag.bare, kind: 'call', cls: 'knock', ...think };
  return dran ? { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', ...think } : null;
}

export function glSeatSay(v: View, p: Player): string {
  const S = glOf(v);
  if (!S || !plays(v, p.id)) return GL_UI.notIn;
  return [
    p.bot && p.id !== App.me ? GL_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    isOut(v, p.id) && !S.P[p.id].o.length ? '' : GL_UI.open(openSay(S, p.id)),
    isOut(v, p.id) ? '' : GL_UI.down(S.P[p.id].n),
    glTag(v, p)?.text ?? '',
  ]
    .filter(Boolean)
    .join(', ');
}

function states(v: View, p: Player): SeatState[] {
  const st: SeatState[] = [];
  if (v.phase === 'play' && turnId(v) === p.id) st.push('turn');
  if (v.phase === 'play' && isOut(v, p.id)) st.push('out');
  if (!p.online) st.push('offline');
  return st;
}

export function glSeat(v: View, p: Player): SeatModel | null {
  const S = glOf(v);
  if (!S) return null;
  const P = S.P[p.id];
  return {
    id: p.id,
    name: p.name,
    marks: late(v) ? '' : reignHTML(v, p.id),
    bot: !!p.bot,
    value: P && !P.out ? valueHTML({ k: 'cards', html: String(P.n), title: GL_UI.down(P.n) }) : '',
    count: '',
    tag: glTag(v, p),
    body: P ? openHTML(v, p.id) : `<div class="tnone">${GL_UI.notIn}</div>`,
    st: states(v, p),
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'gl'],
    say: glSeatSay(v, p),
  };
}

export function glBtns(v: View): BarButton[] {
  if (!canRing(v)) return [];
  const why = glBtnWhy(v);
  return [
    {
      ...{ act: 'glflip', label: GL_UI.flip, intent: 'go', cls: 'primary', ok: !why, why },
    },
  ];
}

const glBar = (v: View): BarModel | null => (v.phase === 'play' ? { btns: glBtns(v), slots: 1, cls: 'glbar' } : null);

export function glMe(v: View): MeModel | MeOut | null {
  const S = glOf(v);
  if (!S) return null;
  const me = pById(v, App.me);
  const P = S.P[App.me];
  if (!me || !P) return { out: GL_UI.off, cls: ['shme', 'glme'] };
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, me.id),
      pill: P.out ? '' : `<span class="pill">${esc(GL_UI.cards(P.n))}</span>`,
    },
    rows: P.out
      ? `<p class="hint">${esc(GL_UI.out)}</p>`
      : `<div class="glown"><button type="button" class="gldeck" data-act="gldeck" aria-label="${esc(GL_UI.deck(P.n))}"` +
        `${myTurn(v) && P.n ? '' : ' aria-disabled="true"'}>${P.n ? back() : ''}</button>${openHTML(v, App.me)}</div>` +
        (bare(v, App.me) ? `<p class="hint">${esc(GL_LINE.bare)}</p>` : ''),
    bar: glBar(v),
    st: myTurn(v) ? ['turn'] : [],
    cls: ['shme', 'glme'],
    say: glSeatSay(v, me),
  };
}

/** Höchstens so viele Rücken liegen in der Mitte, auch wenn es mehr Karten sind (assets) */
const POT = [-14, 9, -5, 16, -10, 4];

export const pileText = (v: View): string => (lastPile(v) ? GL_UI.last : GL_UI.pile(...pileNo(v)));

export function glCenter(v: View): CenterModel | null {
  const S = glOf(v);
  if (!S) return null;
  const n = S.pot.length;
  const cap = v.phase === 'play' ? pileText(v) : '';
  const pot = POT.slice(0, n)
    .map((r, i) => `<span class="glc zu" style="--r:${r}deg;--o:${i * 2}px"></span>`)
    .join('');
  return {
    cap,
    label: [cap, GL_UI.middle(n)].filter(Boolean).join('. '),
    stacks: [
      {
        ...{ k: 'pile', cls: 'pile glmid', title: GL_UI.middle(n) },
        body:
          `<span class="glpot" aria-hidden="true">${pot}</span>` +
          `<button type="button" id="glbell" class="glbell" data-act="glring" aria-label="${GL_UI.ring}"${canRing(v) ? '' : ' aria-disabled="true"'}>` +
          `<img src="${BELL.ruhe}" alt="" draggable="false"><img src="${BELL.gedrueckt}" alt="" draggable="false"></button>`,
        ...(n ? { cnt: { text: GL_UI.cards(n) } } : {}),
      },
    ],
  };
}

export const glSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: glSeat,
  center: glCenter,
  me: glMe,
  drag: null,
};
