/*
 * Pasch-Tisch als `NewTable` (Hub Stufe 3, Entwurf hub-varianten/tisch): Gegner als Kachel mit Mini-Block und
 * Punkten, in der Mitte die geworfenen Würfel und darunter die Bank mit fünf festen Plätzen für gehaltene, unten der
 * eigene Platz mit den drei besten freien Feldern oder dem offenen Block und den Knöpfen „Block“ und „Würfeln“.
 * Tipps verarbeitet ./input.ts, Würfe und Stechen ./fx.ts. Was nur dieses Gerät betrifft (Block offen, gerade
 * angetippte Würfel bis zur Antwort), steht in `PA`.
 */
import { PA_BONUS, PA_BONUS_AT, PA_DICE, PA_LOWER, PA_ROLLS, PA_UPPER } from '../../game/constants';
import { paScore, paWhyNot } from '../../game/pasch';
import type { Action, PaField, Player, View } from '../../game/types';
import type { Reject } from '../../game/reject';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { TABLE } from '../../content/texts/table';
import { App } from '../app';
import { esc } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { whyText } from '../table/hand';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import { diceSum, paBonusState, paDone, paFields, paPicks, paPoints, paRules, paStich } from './logic';

/** Nur auf diesem Gerät: Block offen, Würfel, die ich gerade umgeschaltet habe, bis die Ansicht sie bestätigt */
export const PA = { open: false, pend: new Map<number, boolean>() };

export const ptsText = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

/** Augen als Raster 3x3, Felder 1 bis 9 */
const PIPS: Record<number, number[]> = {
  1: [5],
  2: [3, 7],
  3: [3, 5, 7],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
};

/** Augen eines Würfels, 0 ist ein leerer Würfel vor dem ersten Wurf */
export const pipsHTML = (n: number): string => (PIPS[n] ?? []).map((p) => `<i class="q${p}"></i>`).join('');

/** Ist dieser Würfel gerade gehalten? Mein eigener Tipp gilt, bis die Ansicht ihn bestätigt */
export function isHeld(v: View, i: number): boolean {
  const P = v.pa;
  if (!P) return false;
  return turnId(v) === App.me && PA.pend.has(i) ? !!PA.pend.get(i) : !!P.held[i];
}

/** Gehaltene Würfel nach meinem Stand, für `paroll` mit `keep` */
export const heldIdx = (v: View): number[] => Array.from({ length: PA_DICE }, (_, i) => i).filter((i) => isHeld(v, i));

const mine = (v: View): boolean => !!v.pa?.P[App.me];

/** Grund, warum ein Zug gerade nicht geht, mit demselben Code wie beim Gastgeber */
export const paWhy = (v: View, a: Action): Reject | null => paWhyNot(v, App.me, a);

/** Ein Würfel. Antippbar nur für Leute mit Block, gesperrt mit Grund (aria-disabled). */
function dieHTML(v: View, i: number, held: boolean): string {
  const P = v.pa;
  const n = P?.dice[i] ?? 0;
  const name = n ? `Würfel ${n}${held ? ', gehalten' : ''}` : 'Würfel, noch nicht geworfen';
  const cls = `pdie${held ? ' held' : ''}${n ? '' : ' blank'}`;
  if (!mine(v)) return `<span class="${cls}" data-i="${i}" role="img" aria-label="${name}">${pipsHTML(n)}</span>`;
  const why = whyText(paWhy(v, { type: 'pahold', i }));
  return (
    `<button type="button" class="${cls}" data-act="padie" data-i="${i}" data-fk="mid:pa${i}" aria-pressed="${held}"` +
    ` aria-label="${name}"${why ? ` aria-disabled="true" aria-description="${esc(why)}"` : ''}>${pipsHTML(n)}</button>`
  );
}

/** Mitte: Stechen am Partieende, sonst geworfene Würfel oben und die Bank mit fünf festen Plätzen darunter */
function paCenter(v: View): CenterModel | null {
  const P = v.pa;
  if (!P) return null;
  if (v.phase === 'over') {
    const st = paStich(v.log);
    if (st.length) {
      const rows = st
        .flatMap((e) =>
          Object.entries(e.d).map(([id, d]) => {
            const win = st[st.length - 1] === e && v.winner === id;
            return (
              `<div class="pstich${win ? ' win' : ''}" data-pid="${esc(id)}">` +
              `<span class="nm">${esc(nameOf(v, id))}</span>` +
              `<span class="pmini" aria-hidden="true">${d.map((x) => `<span class="pdie">${pipsHTML(x)}</span>`).join('')}</span>` +
              `<b>${diceSum(d)}</b></div>`
            );
          }),
        )
        .join('');
      const say = st.flatMap((e) => Object.entries(e.d).map(([id, d]) => `${nameOf(v, id)} ${diceSum(d)}`)).join(', ');
      return {
        cap: 'Stechen um den Sieg',
        label: `Stechen um den Sieg: ${say}`,
        stacks: [{ k: 'middle', cls: 'pamid pastich', title: '', body: rows }],
      };
    }
  }
  const all = Array.from({ length: PA_DICE }, (_, i) => i);
  const held = all.filter((i) => P.roll > 0 && isHeld(v, i));
  const tray = all.filter((i) => !held.includes(i)).map((i) => dieHTML(v, i, false));
  const bank = held.map((i) => dieHTML(v, i, true));
  const slots = '<span class="pslot" aria-hidden="true"></span>'.repeat(PA_DICE - held.length);
  const n = paFields(v).length;
  const cap = v.phase === 'over' ? 'Partie vorbei' : `Runde ${Math.min(P.r, n)} von ${n}`;
  const who = turnId(v);
  const say =
    P.roll > 0
      ? `${cap}. ${nameOf(v, who)}, Wurf ${P.roll} von ${PA_ROLLS}: ${all.map((i) => P.dice[i]).join(', ')}`
      : cap;
  return {
    cap,
    label: say,
    stacks: [
      {
        k: 'middle',
        cls: 'pamid',
        title: '',
        body:
          `<div class="ptray" role="group" aria-label="Geworfen">${tray.join('')}</div>` +
          `<div class="pbank" role="group" aria-label="Gehalten"><span class="plbl">gehalten</span>` +
          `<div class="prow">${bank.join('')}${slots}</div></div>`,
      },
    ],
  };
}

/** Zuletzt eingetragenes Feld einer Person in dieser Partie, für die Kachel */
function lastEntry(v: View, pid: string): string {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'game') break;
    if (e.k === 'pascore' && e.p === pid)
      return e.pts > 0 ? `${PA_FIELD_NAME[e.f]} ${e.pts}` : `${PA_FIELD_NAME[e.f]} gestrichen`;
  }
  return '';
}

/** Mini-Block: ein Strich je Feld, oben und unten getrennt */
function miniHTML(v: View, pid: string): string {
  const card = v.pa?.P[pid] ?? {};
  const fs = paFields(v);
  return fs
    .map((f, i) => {
      const gap = i > 0 && PA_UPPER.includes(fs[i - 1]) && !PA_UPPER.includes(f);
      return `<i class="${card[f] !== undefined ? 'on' : ''}${gap ? ' gap' : ''}"></i>`;
    })
    .join('');
}

function paTag(v: View, p: Player): TagModel | null {
  if (v.phase === 'over') {
    if (App.zerHide) return null;
    return p.place ? { text: TABLE.tag.place(p.place), kind: 'plain' } : null;
  }
  if (v.phase === 'play' && turnId(v) === p.id) return { text: TABLE.tag.turn, kind: 'turn', cls: 'turn', think: true };
  return null;
}

/** Gegnerkachel: Mini-Block und letzter Eintrag, im Karussell nur „6/13“, Punkte als Wert auf der Unterkante */
function paSeat(v: View, p: Player): SeatModel | null {
  if (!v.pa) return null;
  const has = !!v.pa.P[p.id];
  const pts = paPoints(v, p.id);
  const { done, all } = paDone(v, p.id);
  const last = has ? lastEntry(v, p.id) : '';
  const st: SeatState[] = [];
  if (v.phase === 'play' && turnId(v) === p.id) st.push('turn');
  if (!p.online) st.push('offline');
  const tag = paTag(v, p);
  const marks = reignHTML(v, p.id);
  return {
    id: p.id,
    name: p.name,
    marks,
    bot: !!p.bot,
    value: has ? valueHTML({ k: 'points', html: ptsText(pts), title: ptsText(pts) }) : '',
    count: '',
    tag,
    body: has
      ? `<div class="pamini" aria-hidden="true">${miniHTML(v, p.id)}</div>` +
        `<span class="pacnt" aria-hidden="true">${done}/${all}</span>` +
        `<span class="palast" aria-hidden="true">${esc(last) || '&nbsp;'}</span>`
      : '<div class="tnone">spielt nicht mit</div>',
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'pa'],
    say:
      [
        p.bot ? 'KI' : '',
        marks ? TABLE.crown : '',
        has ? `${ptsText(pts)}, ${done} von ${all} Feldern` : '',
        tag?.text ?? '',
      ]
        .filter(Boolean)
        .join(', ') + (last ? `, zuletzt ${last}` : ''),
  };
}

/** Ein Feld im Block oder als großer Vorschlag. Antippbar trägt es ein, gesperrt nennt es seinen Grund. */
function fieldHTML(v: View, f: PaField, big = false): string {
  const P = v.pa;
  const card = P?.P[App.me] ?? {};
  const set = card[f];
  const name = PA_FIELD_NAME[f];
  const why = paWhy(v, { type: 'pascore', f });
  const live = !!P && P.roll > 0 && set === undefined;
  const pts = live && P ? paScore(P.dice, f, card, paRules(v)) : null;
  const shown = set !== undefined ? String(set) : pts != null ? String(pts) : '–';
  const cls = [
    'prw',
    big && 'pick',
    set !== undefined ? 'set' : 'free',
    !why && 'can',
    (set === 0 || pts === 0) && 'zero',
  ]
    .filter(Boolean)
    .join(' ');
  const say =
    set !== undefined ? `${name}, eingetragen ${set}` : pts != null ? `${name}, möglich ${pts}` : `${name}, frei`;
  const w = whyText(why);
  return (
    `<button type="button" class="${cls}" data-act="pafield" data-f="${f}" data-fk="zone:pa-${f}"` +
    ` aria-label="${esc(say)}"` +
    `${w ? ` aria-disabled="true" aria-description="${esc(w)}"` : ''}><span>${name}</span><b>${shown}</b></button>`
  );
}

/** Würfel klein im Kopf des Bogens (kurze Handys), damit man beim Eintragen sieht, was liegt */
const headDice = (v: View): string =>
  v.pa && v.pa.roll > 0
    ? `<div class="pbdice" aria-hidden="true">${v.pa.dice.map((d, i) => `<span class="pdie${isHeld(v, i) ? ' held' : ''}">${pipsHTML(d)}</span>`).join('')}</div>`
    : '';

/** Block in zwei Spalten: Oben mit Bonus, Unten mit Zusatzbonus für weitere Pasche */
function blockHTML(v: View): string {
  const fs = paFields(v);
  const { up, got } = paBonusState(v, App.me);
  const x = v.pa?.x[App.me] ?? 0;
  const bonus =
    `<div class="prw bonus${got ? ' got' : ''}"><span>Bonus <small>${up} von ${PA_BONUS_AT}</small></span>` +
    `<b>${got ? PA_BONUS : ''}</b></div>`;
  const extra = x ? `<div class="prw bonus got"><span>Weitere Pasche</span><b>${x}</b></div>` : '';
  const low = fs.filter((f) => PA_LOWER.includes(f));
  return (
    `<div class="pblock" id="pblock" role="group" aria-label="Dein Block">${headDice(v)}` +
    `<div class="pcol"><h4>Oben</h4>${fs
      .filter((f) => PA_UPPER.includes(f))
      .map((f) => fieldHTML(v, f))
      .join('')}${bonus}</div>` +
    `<div class="pcol"><h4>Unten</h4>${low.map((f) => fieldHTML(v, f)).join('')}${extra}</div></div>`
  );
}

/** Zu: die drei besten freien Felder groß, sonst eine ruhige Zeile mit dem Weg zum Bonus */
function picksHTML(v: View): string {
  const picks = turnId(v) === App.me && v.phase === 'play' ? paPicks(v, App.me) : [];
  if (picks.length)
    return `<div class="ppicks" role="group" aria-label="Beste freie Felder">${picks.map((p) => fieldHTML(v, p.f, true)).join('')}</div>`;
  // Wie viele Felder frei sind, steht schon im Knopf „Block“, hier nur der Weg zum Bonus
  const { up, got } = paBonusState(v, App.me);
  const note = got ? `Bonus geschafft, ${PA_BONUS} obendrauf` : `Oben ${up} von ${PA_BONUS_AT} für den Bonus`;
  return `<div class="ppicks note"><span>${note}</span></div>`;
}

/** Knöpfe: links der Block, rechts Würfeln mit den drei Würfen. Feste Plätze, gesperrt mit Grund. */
function paBar(v: View): BarModel {
  const P = v.pa;
  const roll = P?.roll ?? 0;
  const { done, all } = paDone(v, App.me);
  const free = all - done;
  const keep = roll > 0 ? heldIdx(v) : undefined;
  const why = paWhy(v, { type: 'paroll', keep });
  const dots = Array.from({ length: PA_ROLLS }, (_, i) => `<i${i < roll ? ' class="on"' : ''}></i>`).join('');
  const next = roll < PA_ROLLS ? `Wurf ${roll + 1} von ${PA_ROLLS}` : 'Feld eintragen';
  const btns: BarButton[] = [
    {
      act: 'pablock',
      intent: 'toggle',
      cls: 'ghost pablk',
      label: PA.open ? 'Block zu' : `<span>Block<small>${free} frei</small></span>`,
      ok: true,
      on: PA.open,
      aria: PA.open ? 'Block zuklappen' : `Block aufklappen, ${free} ${free === 1 ? 'Feld' : 'Felder'} frei`,
    },
    {
      act: 'paroll',
      intent: 'go',
      cls: 'primary paroll',
      label: `<span>Würfeln<span class="pthrow" aria-hidden="true">${dots}<small>${next}</small></span></span>`,
      ok: !why,
      why,
      aria: `Würfeln, ${next}`,
    },
  ];
  return { btns, slots: 2 };
}

/** Eigener Platz. Wer nicht mitspielt, bekommt einen Satz. */
function paMe(v: View): MeModel | MeOut | null {
  const P = v.pa;
  if (!P) return null;
  const me = pById(v, App.me);
  if (!me || !P.P[App.me]) return { out: 'Du spielst diese Partie nicht mit.', cls: ['shme', 'pame'] };
  const pts = paPoints(v, App.me);
  const turn = v.phase === 'play' && turnId(v) === App.me;
  const over = v.phase === 'over';
  const open = PA.open && !over;
  return {
    head: { marks: reignHTML(v, me.id), pill: `<span class="pill">${ptsText(pts)}</span>` },
    rows: open ? blockHTML(v) : over ? '' : picksHTML(v),
    bar: over ? null : paBar(v),
    st: turn ? ['turn'] : [],
    cls: ['shme', 'pame', ...(open ? ['paopen'] : [])],
    say: `${turn ? 'Du bist dran, ' : ''}${ptsText(pts)}`,
  };
}

export const paSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: paSeat,
  center: paCenter,
  me: paMe,
  drag: null,
};
