/*
 * Gier am Tisch: eine Zeile je Person (Tisch B), Mitte mit Stapel und Sonderkarte, eigene Reihe und Knöpfe als
 * Modelle für das Gerüst. Die Szene der App (src/native/tisch/gier.ts) liest davon nur Klartext. Alles liest `shown(v)`,
 * also auch die Zwischenbilder.
 */
import schwein from '../../assets/symbole/schwein.webp';
import { giOf, giRules, giMust, giNums } from '../../game/gier';
import { giKey, giKind } from '../../game/gier-karten';
import { reignOf } from '../../game/games';
import type { GiSeat } from '../../game/gier-typen';
import type { Player, View } from '../../game/types';
import { GI_UI } from '../../content/texts/gier-say';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { esc } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import {
  canPick,
  canPre,
  cardSay,
  deckCount,
  drawMove,
  GI,
  giSpecial,
  isFull,
  late,
  mine,
  myTurn,
  numCount,
  openCard,
  picking,
  plays,
  preWhy,
  roundPts,
  rowOf,
  shown,
  stopMove,
  sumOf,
  waiting,
  type Move,
} from './logic';
import { endOf } from './sheet';

/** Aufschrift auf der Karte im Web. Aussehen je Art über `data-art` und `data-k` (src/styles/table/gier.css) */
const face = (c: string): string => {
  const x = giKind(c);
  if (x.art === 'zahl') return String(x.v);
  if (x.art === 'bonus') return x.mal ? `×${x.mal}` : `+${x.v}`;
  // Als Bild steht 🐷 nicht in symbols-map.ts, denn dort hinge auch das Spielzeichen daran
  return { heim: '🪑', drei: '🍿', schwein: `<img src="${schwein}" alt="" draggable="false">` }[x.tut!];
};

export function giCardHTML(c: string, o: { bad?: boolean; twin?: boolean; drag?: boolean } = {}): string {
  const k = giKey(c);
  const cls = ['gic', o.bad ? 'bad' : '', o.twin ? 'twin' : ''].filter(Boolean).join(' ');
  return (
    `<span class="${cls}" data-fk="gi:${esc(c)}" data-k="${esc(k)}" data-art="${giKind(c).art}"${o.drag ? ' data-drag="pile"' : ''} role="img"` +
    ` aria-label="${esc(cardSay(c))}">${face(c)}</span>`
  );
}

/** Mehrere Pluskarten liegen als eine Summe da, der Vorleser nennt sie einzeln. Neue fliegen als letzte Karte ein */
function plusHTML(cs: string[]): string {
  if (cs.length < 2) return cs.map((c) => giCardHTML(c)).join('');
  const sum = cs.reduce((n, c) => n + (giKind(c).v ?? 0), 0);
  return (
    `<span class="gic" data-fk="gi:${esc(cs[cs.length - 1])}" data-k="plus" data-art="bonus" role="img"` +
    ` aria-label="${esc(cs.map(cardSay).join(', '))}">+${sum}</span>`
  );
}

/** Ab so vielen Karten liegen Plus und ×2 halbhoch übereinander und das Schwein wird klein (Maße von design) */
const TIGHT = 6;
const SMALL = 0.6;

/** Karten einer Reihe, sie überdecken sich nie. `--n` sind ihre Breiten zusammen, `--g` die Lücken (gier.css) */
export function rowHTML(P: GiSeat, cls = '', attr = ''): string {
  const bad = P.bad ? giKey(P.bad) : null;
  const all = rowOf(P);
  const of = (f: (c: string) => boolean): string[] => all.filter(f);
  const nums = of((c) => giKind(c).art === 'zahl');
  const plus = of((c) => giKind(c).art === 'bonus' && !giKind(c).mal);
  const mal = of((c) => !!giKind(c).mal);
  const pig = P.pig ? 1 : 0;
  const bonus = (plus.length ? 1 : 0) + mal.length;
  const tight = nums.length + bonus + pig >= TIGHT;
  const stack = tight && bonus > 1;
  const cols = nums.length + (stack ? 1 : bonus);
  const extra = plusHTML(plus) + mal.map((c) => giCardHTML(c)).join('');
  return (
    `<div class="girow${cls}${tight ? ' tight' : ''}"${P.s === 'in' ? '' : ` data-s="${P.s}"`}${attr}` +
    ` style="--n:${Math.max(1, cols + pig * (tight ? SMALL : 1))};--g:${Math.max(0, cols + pig - 1)}">` +
    nums.map((c) => giCardHTML(c, { bad: c === P.bad, twin: c !== P.bad && giKey(c) === bad })).join('') +
    (stack ? `<span class="gistk">${extra}</span>` : extra) +
    `${P.pig ? giCardHTML(P.pig) : ''}</div>`
  );
}

/** Schild am Platz: am Ende Krümel oder Platz, sonst satt, futsch, randvoll oder pappsatt */
export function giTag(v: View, p: Player): TagModel | null {
  const P = giOf(v)?.P[p.id];
  const T = GI_UI.tag;
  if (!P || !plays(v, p.id) || late(v)) return null;
  if (v.phase === 'over') {
    if (endOf(v)?.p === p.id) return { text: GI_UI.loser, sign: '🍪', kind: 'loser', cls: 'outt' };
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  const dran = v.phase === 'play' && turnId(v) === p.id;
  const think = dran && p.id !== App.me ? { think: true } : {};
  if (P.s === 'bust') return { text: T.bust, kind: 'take', cls: 'take', ...think };
  if (giOf(v)?.res?.all === p.id || numCount(P) > 6) return { text: T.all, kind: 'king', cls: 'king' };
  if (P.s === 'done') return { text: T.done, kind: 'done', cls: 'done', ...think };
  if (isFull(P)) return { text: T.full, kind: 'call', cls: 'knock', ...think };
  return dran ? { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', ...think } : null;
}

export const totalText = (v: View, id: string): string => GI_UI.total(sumOf(v, id), giRules(v).goal);

export function giSeatSay(v: View, p: Player): string {
  const P = giOf(v)?.P[p.id];
  if (!P || !plays(v, p.id)) return GI_UI.notIn;
  return [
    p.bot && p.id !== App.me ? GI_UI.ai : '',
    !late(v) && reignOf(v)?.win === p.id ? TABLE.crown : '',
    GI_UI.row(rowOf(P).map(cardSay).join(', ')),
    GI_UI.roundPts(roundPts(v, p.id)),
    giTag(v, p)?.text ?? '',
    totalText(v, p.id),
  ]
    .filter(Boolean)
    .join(', ');
}

function states(v: View, p: Player): SeatState[] {
  const P = giOf(v)?.P[p.id];
  const st: SeatState[] = [];
  if (v.phase === 'play' && turnId(v) === p.id) st.push('turn');
  if (P && v.phase !== 'over') {
    if (P.s === 'bust') st.push('out');
    if (P.s === 'done') st.push('done');
  }
  if (!p.online) st.push('offline');
  return st;
}

/** Deckt die ganze Kachel, solange ich ein Ziel wähle */
function pickHTML(v: View, id: string, name: string): string {
  if (!picking(v)) return '';
  const r = canPick(v, id);
  const label = `${GI_UI.who} ${name}, ${GI_UI.seatInfo(roundPts(v, id), giNums(giOf(v)!.P[id]).length)}`;
  return (
    `<button type="button" class="gipick" data-act="gipick" data-to="${esc(id)}"` +
    `${r ? ' aria-disabled="true"' : ''} aria-label="${esc(label)}"></button>`
  );
}

export function giSeat(v0: View, p: Player): SeatModel | null {
  const v = shown(v0);
  const P = giOf(v)?.P[p.id];
  if (!giOf(v)) return null;
  const st = states(v, p);
  if (P && picking(v)) st.push('target');
  return {
    id: p.id,
    name: p.name,
    marks: late(v) ? '' : reignHTML(v, p.id),
    bot: !!p.bot,
    value: P ? valueHTML({ k: 'points', html: String(sumOf(v, p.id)), title: totalText(v, p.id) }) : '',
    count: '',
    tag: giTag(v, p),
    body: P
      ? `${rowHTML(P)}<b class="gipts" aria-hidden="true">${roundPts(v, p.id)}</b>${pickHTML(v, p.id, p.name)}`
      : `<div class="tnone">${GI_UI.notIn}</div>`,
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'gi'],
    say: giSeatSay(v, p),
  };
}

const small = (text: string, sub: string): string => `<span class="blab">${text}</span><small>${sub}</small>`;

/**
 * Knöpfe: links aufhören, rechts nehmen, immer am selben Platz. Bin ich nicht dran, merken beide nur vor (`gipre…`),
 * eine andere Kennung, damit ein später Tipp auf die Vorwahl nie eine Karte nimmt
 */
export function giBtns(v: View): BarButton[] {
  const S = giOf(v);
  const P = mine(v);
  if (!S || !P || v.phase !== 'play') return [];
  if (canPre(v)) {
    return (['gistop', 'gidraw'] as const).map((a) => {
      const why = preWhy(v, a);
      const on = GI.pre?.a === a;
      const text = a === 'gidraw' ? GI_UI.draw : GI_UI.stop;
      return {
        ...{ act: a === 'gidraw' ? 'gipredraw' : 'giprestop', intent: 'toggle', cls: 'ghost gipre', on, ok: !why, why },
        label: on ? small(text, GI_UI.queued) : text,
      };
    });
  }
  if (!myTurn(v)) return [];
  if (S.ask) {
    const r = canPick(v, App.me);
    return r
      ? []
      : [{ act: 'giself', label: GI_UI.self, intent: 'alt', cls: 'ghost', ok: true, why: null, aria: GI_UI.self }];
  }
  const btn = (act: string, label: string, intent: BarButton['intent'], cls: string, m: Move): BarButton => ({
    ...{ act, label, intent, cls, ok: !m.no, why: m.no },
  });
  const must = giMust(S);
  const stop = stopMove(v);
  return [
    btn('gistop', stop.no ? GI_UI.stop : small(GI_UI.stop, GI_UI.keep(roundPts(v, App.me))), 'alt', 'ghost', stop),
    btn('gidraw', must ? small(GI_UI.draw, GI_UI.left(must.left)) : GI_UI.draw, 'go', 'primary', drawMove(v)),
  ];
}

export function giBar(v: View): BarModel | null {
  const btns = giBtns(v);
  if (v.phase !== 'play') return null;
  // Bei der Zielwahl steht auf den freien Plätzen, was zu tun ist. Der Vorleser hat den Satz schon aus dem Status
  if (!GI.show && picking(v))
    return { btns, cls: 'gibar slots', extra: `<p class="hint" aria-hidden="true">${esc(giSpecial(v))}</p>` };
  return { btns, slots: 2, cls: 'gibar' };
}

export function giMe(v0: View): MeModel | MeOut | null {
  const v = shown(v0);
  const me = pById(v, App.me);
  const P = mine(v);
  if (!giOf(v)) return null;
  if (!me || !P) return { out: GI_UI.out, cls: ['shme', 'gime'] };
  const n = roundPts(v, me.id);
  return {
    head: {
      marks: late(v) ? '' : reignHTML(v, me.id),
      // „Punkten“ fällt bei 320 px weg (gier.css)
      pill: `<span class="pill">${esc(totalText(v, me.id)).replace(/ (\S+)$/, ' <span class="giwort">$1</span>')}</span>`,
    },
    rows:
      `<div class="giown">${rowHTML(P, ' gimine', ` role="group" aria-label="${esc(GI_UI.row(''))}"`)}` +
      `<b class="gipts" title="${esc(GI_UI.roundPts(n))}">${n}</b></div>`,
    bar: giBar(v0),
    st: myTurn(v) ? ['turn'] : [],
    cls: ['shme', 'gime'],
    say: giSeatSay(v, me),
  };
}

/** Vorlesesätze der Mitte */
export function giSays(v: View): { deck: string; card: string; later: string } {
  const o = openCard(v);
  const w = waiting(v);
  const who = o?.to ? (o.to === App.me ? '' : nameOf(v, o.to)) : '';
  return {
    deck: GI_UI.deck(deckCount(v)),
    later: w.length ? `${GI_UI.later}: ${w.map(cardSay).join(', ')}` : '',
    card: o ? [cardSay(o.c), who, o.left === undefined ? '' : GI_UI.left(o.left)].filter(Boolean).join(', ') : '',
  };
}

export function giCenter(v0: View): CenterModel | null {
  const v = shown(v0);
  const S = giOf(v);
  if (!S) return null;
  const say = giSays(v);
  const o = openCard(v);
  const draw = myTurn(v) && !drawMove(v).no;
  const n = deckCount(v);
  return {
    cap: GI_UI.round(S.r),
    label: [GI_UI.round(S.r), say.deck, say.card, say.later].filter(Boolean).join('. '),
    stacks: [
      {
        ...{ k: 'deck', cls: 'deck gideck', title: say.deck, cnt: { text: String(n) } },
        body: `<span class="gic back"${draw ? ' data-drag="deck"' : ''} aria-hidden="true"></span>`,
        ...(draw ? { act: { act: 'gideck', label: `${GI_UI.draw} ${say.deck}` }, can: true } : {}),
      },
      ...(o
        ? [
            {
              ...{
                k: 'pile' as const,
                cls: 'deck giopen',
                title: say.card,
                body: giCardHTML(o.c, { drag: picking(v) }),
              },
              ...(o.left === undefined ? {} : { cnt: { text: GI_UI.left(o.left) } }),
            },
          ]
        : []),
      ...(say.later
        ? [
            {
              ...{ k: 'pile' as const, cls: 'deck gilater', title: say.later, cnt: { text: GI_UI.later } },
              body: waiting(v)
                .map((c) => giCardHTML(c))
                .join(''),
            },
          ]
        : []),
    ],
  };
}

export const giSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (GI.show || v.phase !== 'play' ? null : turnId(v)),
  held: (v) => (GI.show ? shown(v) : null),
  seat: giSeat,
  center: giCenter,
  me: giMe,
  drag: true,
};
