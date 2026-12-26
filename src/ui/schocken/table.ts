/*
 * Schocken-Tisch als `NewTable`: Gegner mit ihrem Becher und ihren Deckeln, in der Mitte die Schale der Person, die
 * wirft, die rausgelegten Würfel und der Haufen Deckel, unten der eigene Becher und die Knöpfe. Alles liest `shown(v)`
 * (./logic.ts), solange die Becher hochgehen also noch die alte Runde. Die Szene der App (src/native/tisch/schocken.ts)
 * nimmt dieselben Modelle. Tipps in ./input.ts, Wurf und Lüften in ./fx.ts.
 */
import { SC_CAPS, SC_DICE, SC_ROLLS } from '../../game/constants';
import type { Player, View } from '../../game/types';
import { scCaps } from '../../content/texts/common';
import { SC_STATUS, SC_UI, scCupSay } from '../../content/texts/schocken-say';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { cupSvg } from '../pasch/cup';
import { pipsHTML } from '../pasch/dice3d';
import { skinAttr, skinOf } from '../pasch/skin';
import { reignHTML } from '../render/marks';
import { whyText } from '../table/hand';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import {
  canTurn,
  cupAt,
  cupName,
  cupWhy,
  isOut,
  liftMark,
  lostHalves,
  openCup,
  rollsOf,
  SC,
  scWhy,
  seatOf,
  shown,
  underAt,
} from './logic';

const ALL = Array.from({ length: SC_DICE }, (_, i) => i);

/** Deckel einer Person als Klartext */
export const capsText = (v: View, pid: string): string => scCaps(num(v.sc?.P[pid]));

/** Drei liegende Würfel eines fertigen Bechers mit seinem Namen darunter. Verdeckte liegen unter dem Becher */
function cupHTML(v: View, pid: string): string {
  const cup = cupAt(v, pid);
  const s = SC.show;
  if (!cup)
    return `<div class="scbox" aria-hidden="true"><div class="scrow">${'<span class="scslot"></span>'.repeat(SC_DICE)}</div><small class="sccall"></small></div>`;
  const w = skinOf(v, pid);
  // Rausgelegte Würfel liegen offen daneben. Beim Lüften geht nur hoch, was noch drunter lag, der Name kommt bei allen
  // erst, wenn sie dran sind
  const under = underAt(v, pid);
  const k = s?.step === 1 ? Object.keys(s.L.w).indexOf(pid) : -1;
  const die = (i: number): string =>
    `<span class="pdie${cup.d[i] ? '' : ' blank'}"${skinAttr(w, cup.d[i])}>${pipsHTML(cup.d[i])}</span>`;
  const row = (is: number[]): string => is.map(die).join('');
  return (
    `<div class="scbox" aria-hidden="true"${k >= 0 && s ? ` style="--d:${s.at.lead + k * s.at.cup}ms"` : ''}>` +
    `<div class="scrow">${row(ALL.filter((i) => !under.includes(i)))}` +
    (under.length
      ? `<span class="scunder${k >= 0 ? ' up' : ''}">${row(under)}<span class="sclid">${cupSvg(w)}</span></span>`
      : '') +
    `</div><small class="sccall${k >= 0 ? ' late' : ''}">${esc(cupName(v, cup)) || SC_UI.under}</small></div>`
  );
}

/** Etikett: wer dran ist, wer fein raus ist, am Ende der Platz. Der Name des Wurfs steht unter seinen Würfeln */
export function tagOf(v: View, p: Player): TagModel | null {
  if (v.phase === 'over') return App.zerHide || !p.place ? null : { text: TABLE.tag.place(p.place), kind: 'plain' };
  const at = seatOf(v, p.id);
  if (at === 'turn') return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: true };
  return at === 'safe' ? { text: SC_UI.safe, kind: 'done', cls: 'done' } : null;
}

/** Satz zu einem Becher für den Vorleser. Beim Lüften nennt erst der zweite Schritt den Wurf */
export function cupSay(v: View, pid: string): string {
  const cup = cupAt(v, pid);
  if (!cup) return '';
  const name = SC.show?.step === 1 ? '' : cupName(v, cup);
  return name ? scCupSay(name, cup.d) : SC_UI.under;
}

export function scSeat(v0: View, p: Player): SeatModel | null {
  const v = shown(v0);
  if (!v.sc) return null;
  const has = p.id in v.sc.P;
  const at = seatOf(v, p.id);
  const mark = liftMark(v, p.id);
  const st: SeatState[] = [];
  if (at === 'turn') st.push('turn');
  if (at === 'safe') st.push('done');
  if (mark) st.push(mark);
  if (!p.online) st.push('offline');
  const tag = tagOf(v, p);
  const marks = reignHTML(v, p.id);
  const lost = lostHalves(v, p.id);
  const caps = capsText(v, p.id);
  return {
    id: p.id,
    name: p.name,
    marks,
    bot: !!p.bot,
    value: has ? valueHTML({ k: 'points', html: esc(caps), title: caps }) : '',
    count: lost && v.phase !== 'over' ? `<span class="schalf" title="${SC_UI.lostHalf}">½</span>` : '',
    tag,
    body: has ? cupHTML(v, p.id) : `<div class="tnone">${SC_UI.notIn}</div>`,
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'sc'],
    say: [
      p.bot ? SC_UI.ai : '',
      marks ? TABLE.crown : '',
      has ? caps : SC_UI.notIn,
      lost ? SC_UI.lostHalf : '',
      at === 'turn' || at === 'safe' ? (tag?.text ?? '') : cupSay(v, p.id),
    ]
      .filter(Boolean)
      .join(', '),
  };
}

/** Ein Würfel der Schale. Antippbar nur in meinem Zug, gesperrt mit Grund */
function dieHTML(v: View, i: number): string {
  const S = v.sc!;
  const n = num(S.dice[i]);
  const out = isOut(v, i);
  const cls = `pdie${out ? ' held' : ''}${n ? '' : ' blank'}${SC.land && !S.fix.includes(i) ? ' roll' : ''}`;
  const attr = `class="${cls}" data-i="${i}" style="--i:${i}"${skinAttr(skinOf(v, turnId(v)), n)}`;
  // Solange der Wurf fliegt, nennt auch der Vorleser seine Augen nicht
  const name = SC_UI.die(SC.land && !S.fix.includes(i) ? 0 : n, out);
  if (turnId(v) !== App.me || !S.roll) return `<span ${attr} role="img" aria-label="${name}">${pipsHTML(n)}</span>`;
  const why = whyText(scWhy(v, { type: 'schold', i }));
  return (
    `<button type="button" ${attr} data-act="scdie"${why ? '' : ` data-drag="${out ? 'bank' : 'tray'}"`}` +
    ` data-fk="mid:sc${i}" aria-pressed="${out}" aria-label="${name}"` +
    `${why ? ` aria-disabled="true" aria-description="${esc(why)}"` : ''}>${pipsHTML(n)}</button>`
  );
}

/** Deckel in der Mitte als Haufen, die Zahl daneben */
const potHTML = (n: number): string =>
  `<div class="scpot" title="${SC_UI.pot(n)}"><span class="sccaps" aria-hidden="true">` +
  `${Array.from({ length: Math.min(n, SC_CAPS) }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span><b>${scCaps(n)}</b></div>`;

export function centerCap(v: View): string {
  const S = v.sc!;
  return SC.show ? SC_UI.lift : `${SC_UI.cap(S.half, S.r)}${S.max ? ` · ${SC_UI.limit(S.max)}` : ''}`;
}

/** Satz zur Mitte: Lage der Runde, was gerade liegt, Deckel in der Mitte */
export function centerSay(v: View): string {
  const S = v.sc!;
  const cup = openCup(v);
  const who = turnId(v);
  return [
    centerCap(v),
    who && S.roll ? `${nameOf(v, who)}, ${SC_STATUS.rollOf(S.roll, rollsOf(v).max)}` : '',
    cup ? scCupSay(cupName(v, cup), cup.d) : '',
    SC_UI.pot(S.pot),
  ]
    .filter(Boolean)
    .join('. ')
    .replace('!.', '!');
}

export function scCenter(v0: View): CenterModel | null {
  const v = shown(v0);
  const S = v.sc;
  if (!S) return null;
  const out = S.roll ? ALL.filter((i) => isOut(v, i)) : [];
  const cup = openCup(v);
  const tray =
    v.phase === 'play' && turnId(v)
      ? S.roll
        ? ALL.filter((i) => !out.includes(i))
            .map((i) => dieHTML(v, i))
            .join('')
        : `<span class="sccupbig${S.shk ? ' wig' : ''}" aria-hidden="true">${cupSvg(skinOf(v, turnId(v)))}</span>`
      : '';
  return {
    cap: centerCap(v),
    label: centerSay(v),
    stacks: [
      {
        k: 'middle',
        cls: 'scmid',
        title: '',
        body:
          `<div class="sctray" data-tray>${tray}</div>` +
          `<div class="scname">${cup ? esc(cupName(v, cup)) : '&nbsp;'}</div>` +
          `<div class="scbank" data-drop="hold">${out.map((i) => dieHTML(v, i)).join('')}` +
          `${'<span class="scslot" aria-hidden="true"></span>'.repeat(SC_DICE - out.length)}</div>` +
          potHTML(S.pot),
      },
    ],
  };
}

/** Knöpfe: Stehen lassen, wenn es geht Sechsen drehen, rechts der Becher mit den Würfen des Zugs */
export function scBar(v0: View): BarModel {
  const v = shown(v0);
  const S = v.sc!;
  const { nr, max } = rollsOf(v);
  const who = turnId(v);
  const mine = who === App.me;
  const why = cupWhy(v0);
  const stand = scWhy(v0, { type: 'scstand' });
  const next = mine ? SC_STATUS.rollOf(Math.min(nr + 1, max), max) : who ? `${nameOf(v, who)} ${SC_UI.throws}` : '';
  const small = mine
    ? `<small>${next}</small>`
    : who
      ? `<small class="pwho"><span>${esc(nameOf(v, who))}</span> ${SC_UI.throws}</small>`
      : '';
  const dots = mine
    ? Array.from({ length: Math.min(max, SC_ROLLS) }, (_, i) => `<i${i < nr ? ' class="on"' : ''}></i>`).join('')
    : '';
  // Wer beginnt, gibt mit dem Stehenlassen vor, wie oft alle dürfen
  const gives = mine && nr > 0 && !S.max ? `<small>${SC_UI.gives(nr)}</small>` : '';
  const btns: BarButton[] = [
    {
      act: 'scstand',
      intent: 'alt',
      cls: 'ghost',
      label: `<span>${SC_UI.stand}${gives}</span>`,
      ok: !stand,
      why: stand,
    },
    ...(mine && canTurn(v0)
      ? [{ act: 'scturn', intent: 'alt' as const, cls: 'ghost', label: SC_UI.turn, ok: true, pulse: true }]
      : []),
    {
      act: 'scthrow',
      intent: 'go',
      cls: 'primary paroll pacup',
      label: `${cupSvg(skinOf(v, App.me))}<span>${SC_UI.roll}<span class="pthrow" aria-hidden="true">${dots}${small}</span></span>`,
      ok: !why,
      why,
      aria: SC_UI.cup(SC_UI.roll, next),
    },
  ];
  return { btns };
}

export function scMe(v0: View): MeModel | MeOut | null {
  const v = shown(v0);
  const S = v.sc;
  if (!S) return null;
  const me = pById(v, App.me);
  if (!me || !(App.me in S.P)) return { out: SC_UI.out, cls: ['shme', 'scme'] };
  const at = seatOf(v, App.me);
  const over = v.phase === 'over';
  const caps = capsText(v, App.me);
  const mark = liftMark(v, App.me);
  const tag = at === 'turn' ? null : tagOf(v, me);
  const lost = lostHalves(v, App.me);
  return {
    head: {
      marks: reignHTML(v, me.id),
      ...(lost && !over ? { count: `<span class="schalf" title="${SC_UI.lostHalf}">½</span>` } : {}),
      ...(tag && !over ? { tags: `<span class="tag">${esc(tag.text)}</span>` } : {}),
      pill: `<span class="pill">${esc(caps)}</span>`,
    },
    rows: over || at === 'turn' ? '' : cupHTML(v, App.me),
    bar: over || v.phase === 'end' ? null : scBar(v0),
    st: [...(at === 'turn' ? (['turn'] as const) : []), ...(mark ? [mark] : [])],
    cls: ['shme', 'scme'],
    say: [SC_UI.meSay(at === 'turn', caps), at === 'turn' ? '' : at === 'safe' ? SC_UI.safe : cupSay(v, App.me)]
      .filter(Boolean)
      .join(', '),
  };
}

export const scSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (SC.show || v.phase !== 'play' ? null : turnId(v)),
  held: (v) => (SC.show ? shown(v) : null),
  seat: scSeat,
  center: scCenter,
  me: scMe,
  drag: true,
};
