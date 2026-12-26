/*
 * Pasch-Tisch als `NewTable` (Hub Stufe 3, Entwurf hub-varianten/tisch): Gegner als Kachel mit Mini-Block und
 * Punkten, in der Mitte die Wurfzone, in der geworfene Würfel verstreut liegen bleiben (Lage aus Lognummer und Index,
 * ./dice3d.ts), vor dem ersten Wurf liegen sie dort ruhig beieinander. Darunter die Bank mit fünf festen Plätzen für
 * gehaltene, nach Augen sortiert (hohe links), nach dem letzten Wurf liegen dort alle. Unten der eigene Platz mit den
 * drei besten freien Feldern, dem offenen Block oder dem Block eines Gegners (./peek.ts), dem Knopf „Block“ und dem
 * Becher, der den Knopf „Würfeln“ ersetzt. Der Hinweis zum Würfeln ist eine Meldung (./say.ts). Tipps
 * verarbeitet ./input.ts, Gesten am Becher ./throw.ts, Flüge und Stechen ./fx.ts. Was nur dieses Gerät betrifft (Block
 * offen, gerade angetippte Würfel bis zur Antwort, Würfel in der Luft), steht in `PA`.
 */
import '../../styles/table/pasch-hand.css';
import { PA_BONUS, PA_BONUS_AT, PA_DICE, PA_LOWER, PA_ROLLS, PA_UPPER } from '../../game/constants';
import { paRollsOf } from '../../game/clock';
import { paExtra, paOpen, paScore, paServed, paWhyNot } from '../../game/pasch';
import type { Action, PaField, Player, View } from '../../game/types';
import { rj, type Reject } from '../../game/reject';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { TABLE } from '../../content/texts/table';
import { PA_UI } from '../../content/texts/pasch-say';
import { paRollOf, paRound } from '../../content/texts/status-pasch';
import { App } from '../app';
import { esc, num } from '../dom';
import { nameOf, pById, turnId } from '../helpers';
import { reignHTML } from '../render/marks';
import { whyText } from '../table/hand';
import { valueHTML } from '../table/seat';
import type { NewTable } from '../table/spec';
import type { BarButton, BarModel, CenterModel, MeModel, MeOut, SeatModel, SeatState, TagModel } from '../table/types';
import { rng32, spotsFor } from './dice3d';
import {
  bankOrder,
  diceSum,
  INK,
  inkOf,
  paBonusState,
  paCalling,
  paDone,
  paFields,
  paMax,
  paOpens,
  paPicks,
  paPoints,
  paRules,
  paSaved,
  paSpent,
  paStich,
  STRIKE,
} from './logic';
import { peekHTML } from './peek';
import { skinAttr, skinOf } from './skin';

/**
 * Nur auf diesem Gerät: Block offen, Würfel, die ich gerade umgeschaltet habe, bis die Ansicht sie bestätigt, Würfel,
 * die gerade fliegen (der liegende Würfel bleibt bis zur Landung unsichtbar, auch wenn neu gezeichnet wird), und ob
 * der neueste Wurf noch landet (`land`: bis dahin keine Punkte in den Vorschlägen und nichts in die Bank).
 * `sheet`: Der offene Block liegt als Bogen über Gegnern und Mitte, weil er im Platz keinen Raum hat (fitSheet),
 * `fit` merkt, für welche Lage das gemessen ist. `shut`: nach dem Eintragen zuklappen, sobald die Zahl dasteht.
 */
export const PA = {
  open: false,
  pend: new Map<number, boolean>(),
  air: new Set<number>(),
  land: false,
  sheet: false,
  fit: '',
  shut: false,
  /** Mit Ansage: Modus „Feld ansagen“ über den Knopf „Ansagen“, nur auf diesem Gerät. Sonst trägt ein Tipp ein */
  call: false,
  /** W125: Seit der Landung habe ich einen Würfel gehalten oder freigegeben, erst dann wirft Schütteln wieder */
  grip: false,
};

/** Sagt ein Tipp auf ein Feld gerade an (Ansage-Modus offen und noch nichts angesagt)? */
export const callMode = (v: View): boolean => PA.call && PA.open && paCalling(v, App.me);

export const ptsText = (n: number): string => PA_UI.points(num(n));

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

/**
 * W125: Fünf Gleiche, die jetzt als Pasch oder als weiterer Pasch mit Bonus zählen. Besser wird es nicht, also kein Wurf
 * mehr. Frei bleibt er, wenn sie in keinem erlaubten Feld zählen (anderes Feld angesagt, der Reihe nach, Pasch
 * gestrichen) und wenn die wenigsten Punkte gewinnen. Nur Oberfläche: Der Gastgeber nimmt den Wurf weiter an.
 */
function five(v: View): Reject | null {
  const P = v.pa;
  const card = P?.P[App.me];
  const R = paRules(v);
  if (!P?.roll || P.s || !card || R.low || P.dice.some((d) => d !== P.dice[0])) return null;
  const more = paExtra(P.dice, card, R) > 0;
  const counts = paOpen(card, R).some(
    (f) =>
      (more || f === 'pasch') &&
      paScore(P.dice, f, card, R, P.roll) > 0 &&
      !paWhyNot(v, App.me, { type: 'pascore', f }),
  );
  return counts ? rj('pa.five') : null;
}

/** Grund, warum ein Zug gerade nicht geht, mit demselben Code wie beim Gastgeber (bis auf `five`) */
export const paWhy = (v: View, a: Action): Reject | null =>
  paWhyNot(v, App.me, a) ?? (a.type === 'paroll' ? five(v) : null);

/** Grund am Becher. Solange der Wurf fliegt, verrät er den Pasch nicht, geworfen wird trotzdem nicht (paWhy) */
export function cupWhy(v: View): Reject | null {
  const no = paWhy(v, { type: 'paroll', keep: v.pa?.roll ? heldIdx(v) : undefined });
  return PA.land && no?.e === 'pa.five' ? null : no;
}

/** Lognummer des Wurfs, der die Würfel gerade gelegt hat. Sie bestimmt, wo sie in der Wurfzone liegen. */
export function rollSeed(v: View): number {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'paroll') return e.n ?? i;
    if (e.k === 'game') break;
  }
  return (v.pa?.t ?? 0) * 4 + (v.pa?.roll ?? 0);
}

/** Wer die Würfel in der Mitte geworfen hat (seine Würfel-Kosmetik), vor dem ersten Wurf wer dran ist */
export function rollerOf(v: View): string | null | undefined {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'paroll') return e.p;
    if (e.k === 'game') break;
  }
  return turnId(v);
}

/**
 * Ein Würfel. Antippbar nur für Leute mit Block, gesperrt mit Grund (aria-disabled). In der Wurfzone an seinem Platz,
 * in der Bank (`inBank`) in einer Reihe. Nach dem letzten Wurf liegen alle in der Bank, dann ohne Ring (`ring`).
 */
function dieHTML(v: View, i: number, inBank: boolean, seed = 0, ring = inBank): string {
  const P = v.pa;
  const n = num(P?.dice[i]);
  const held = inBank && ring;
  const name = PA_UI.die(n, held);
  const cls = `pdie${held ? ' held' : ''}${n ? '' : ' blank'}${!inBank && PA.air.has(i) ? ' air' : ''}`;
  const sp = inBank ? null : spotsFor(seed)[i];
  const at =
    (sp ? ` style="--pdx:${sp.x.toFixed(2)};--pdy:${sp.y.toFixed(2)};--pdr:${sp.r}deg"` : '') +
    skinAttr(skinOf(v, rollerOf(v)), n);
  if (!mine(v)) return `<span class="${cls}" data-i="${i}" role="img" aria-label="${name}"${at}>${pipsHTML(n)}</span>`;
  const why = whyText(paWhy(v, { type: 'pahold', i }));
  return (
    // Ziehbar (./drag.ts) ist genau, was sich auch antippen lässt
    `<button type="button" class="${cls}" data-act="padie" data-i="${i}"${why ? '' : ` data-drag="${inBank ? 'bank' : 'tray'}"`}` +
    ` data-fk="mid:pa${i}" aria-pressed="${held}"` +
    ` aria-label="${name}"${why ? ` aria-disabled="true" aria-description="${esc(why)}"` : ''}${at}>${pipsHTML(n)}</button>`
  );
}

/** Ruhig liegende Würfel vor dem ersten Wurf, eng beieinander. Mit dem Schütteln wandern sie in den Becher. */
const REST = [
  { x: -1.6, y: 0.1, r: -7 },
  { x: -0.8, y: -0.12, r: 5 },
  { x: 0, y: 0.06, r: -3 },
  { x: 0.8, y: -0.1, r: 8 },
  { x: 1.6, y: 0.12, r: -5 },
];
function restHTML(v: View): string {
  const P = v.pa;
  if (!P) return '';
  // Fünf verschiedene Augen, damit es nicht nach einem Wurf aussieht, je Zug anders und auf allen Geräten gleich
  const r = rng32((P.t + 1) * 7919);
  const faces = [1, 2, 3, 4, 5, 6];
  for (let i = 5; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [faces[i], faces[j]] = [faces[j], faces[i]];
  }
  // Wer schüttelt, hat die Würfel schon im Becher: Sie rutschen zu ihm (an meinem Platz nach unten, sonst nach oben)
  const gone = P.shk ? ` gone${turnId(v) === App.me ? ' me' : ''}` : '';
  const w = skinOf(v, turnId(v));
  return REST.map(
    (sp, i) =>
      `<span class="pdie prest${gone}" data-i="${i}" aria-hidden="true" style="--pdx:${sp.x};--pdy:${sp.y};--pdr:${sp.r}deg"${skinAttr(w, faces[i])}>` +
      `${pipsHTML(faces[i])}</span>`,
  ).join('');
}

/** Stechen oder Anwürfeln im Gange: wer wirft, wer dran ist und die Summen dieser Runde */
function stichNowHTML(v: View): string {
  const S = v.pa?.s;
  if (!S) return '';
  const who = turnId(v);
  return (
    `<div class="pstichs" role="list" aria-label="${S.k === 'open' ? PA_UI.open : PA_UI.stich}">` +
    S.ids
      .map((id) => {
        const d = S.d[id];
        const now = id === who;
        return (
          `<div class="pstich${now ? ' now' : ''}" role="listitem" data-pid="${esc(id)}">` +
          `<span class="nm">${esc(nameOf(v, id))}</span><b>${d ? diceSum(d) : now ? '…' : '–'}</b></div>`
        );
      })
      .join('') +
    '</div>'
  );
}

/** Anwürfeln entschieden, noch niemand hat im ersten Zug gewürfelt: Würfe der letzten Runde, die höchsten zuerst */
export function openRows(v: View): { first: string; rows: [string, number[]][] } | null {
  const P = v.pa;
  if (!P || v.phase !== 'play' || P.s || P.t !== 0 || P.roll !== 0) return null;
  const last = paOpens(v.log).at(-1);
  if (!last?.first) return null;
  return { first: last.first, rows: Object.entries(last.d).sort(([, a], [, b]) => diceSum(b) - diceSum(a)) };
}

/** Dieselbe Runde mit Namen und Summen, wer beginnt, ist hervorgehoben. Leer sonst. */
function openDone(v: View): { html: string; first: string; say: string } | null {
  const last = openRows(v);
  if (!last) return null;
  const { rows } = last;
  return {
    first: last.first,
    say: rows.map(([id, d]) => `${nameOf(v, id)} ${diceSum(d)}`).join(', '),
    html:
      `<div class="pstichs" role="list" aria-label="${PA_UI.open}">` +
      rows
        .map(
          ([id, d]) =>
            `<div class="pstich${id === last.first ? ' win' : ''}" role="listitem" data-pid="${esc(id)}">` +
            `<span class="nm">${esc(nameOf(v, id))}</span><b>${diceSum(d)}</b></div>`,
        )
        .join('') +
      '</div>',
  };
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
              `<span class="pmini" aria-hidden="true">${d.map((x) => `<span class="pdie"${skinAttr(skinOf(v, id), x)}>${pipsHTML(x)}</span>`).join('')}</span>` +
              `<b>${diceSum(d)}</b></div>`
            );
          }),
        )
        .join('');
      const say = st.flatMap((e) => Object.entries(e.d).map(([id, d]) => `${nameOf(v, id)} ${diceSum(d)}`)).join(', ');
      return {
        cap: PA_UI.stichWin,
        label: `${PA_UI.stichWin}: ${say}`,
        stacks: [{ k: 'middle', cls: 'pamid pastich', title: '', body: rows }],
      };
    }
  }
  const all = Array.from({ length: PA_DICE }, (_, i) => i);
  const S = v.phase === 'play' ? P.s : undefined;
  const open = S?.k === 'open';
  const begun = openDone(v);
  // Vor dem ersten Wurf liegen die Würfel im Becher, im Stechen erst, wenn diese Runde jemand geworfen hat
  const out = S ? Object.keys(S.d).length > 0 : P.roll > 0;
  // Nach dem letzten Wurf wandern alle Würfel in die Bank, sobald sie gelandet sind (./fx.ts), nur zur Anzeige
  const done = !S && v.phase === 'play' && paSpent(v, turnId(v)) && !PA.land;
  const held = all.filter((i) => done || (P.roll > 0 && isHeld(v, i)));
  const seed = rollSeed(v);
  const tray = out
    ? all
        .filter((i) => !held.includes(i))
        .map((i) => dieHTML(v, i, false, seed))
        .join('')
    : v.phase === 'play'
      ? restHTML(v)
      : '';
  const bank = bankOrder(P.dice, held).map((i) => dieHTML(v, i, true, 0, !done));
  const slots = '<span class="pslot" aria-hidden="true"></span>'.repeat(PA_DICE - held.length);
  const n = paFields(v).length;
  const rounds = S ? (open ? paOpens(v.log) : paStich(v.log)).length : 0;
  const word = open ? PA_UI.open : PA_UI.stich;
  const cap: string = S
    ? rounds
      ? PA_UI.capRound(word, rounds + 1)
      : open
        ? PA_UI.openWho
        : PA_UI.stichWin
    : begun
      ? begun.first === App.me
        ? PA_UI.meBegins
        : PA_UI.begins(nameOf(v, begun.first))
      : v.phase === 'over'
        ? PA_UI.over
        : paRound(Math.min(P.r, n), n);
  const who = turnId(v);
  const dice = all.map((i) => P.dice[i]).join(', ');
  const say = S
    ? `${cap}${cap.endsWith('?') ? '' : '.'} ${S.ids.map((id) => `${nameOf(v, id)} ${S.d[id] ? diceSum(S.d[id]) : PA_UI.pending}`).join(', ')}`
    : begun
      ? PA_UI.sayOpen(cap, begun.say)
      : P.roll > 0
        ? `${cap}. ${nameOf(v, who)}, ${paRollOf(P.roll, paRollsOf(v, who))}: ${dice}`
        : cap;
  // Nach dem Anwürfeln stehen die Summen, bis der erste Zug würfelt, die Bank ist da ohnehin leer
  const below = S
    ? stichNowHTML(v)
    : begun
      ? begun.html
      : `<div class="pbank" data-drop="hold" role="group" aria-label="${PA_UI.held}"><span class="plbl">${PA_UI.heldLbl}</span>` +
        `<div class="prow">${bank.join('')}${slots}</div></div>`;
  return {
    // W55: cap ist Markup (pile.ts), hier nur Text mit Namen
    cap: esc(cap),
    label: say,
    stacks: [
      {
        k: 'middle',
        cls: `pamid${S ? ' pastich now' : ''}${open || begun ? ' paopening' : ''}`,
        title: '',
        body: `<div class="ptray" data-tray role="group" aria-label="${PA_UI.thrown}">${tray}</div>` + below,
      },
    ],
  };
}

/** Zuletzt eingetragenes Feld einer Person in dieser Partie, für die Kachel */
export function lastEntry(v: View, pid: string): string {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'game') break;
    if (e.k === 'pascore' && e.p === pid)
      return e.pts > 0 ? `${PA_FIELD_NAME[e.f]} ${e.pts}` : PA_UI.struck(PA_FIELD_NAME[e.f]);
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
  // Mit Ansage: Das angesagte Feld steht an der Kachel, solange der Zug läuft, statt des letzten Eintrags
  const call = has && v.phase === 'play' && turnId(v) === p.id && v.pa.c ? PA_FIELD_NAME[v.pa.c] : '';
  const last = has ? lastEntry(v, p.id) : '';
  const saved = paSaved(v, p.id);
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
        (call
          ? `<span class="palast call" aria-hidden="true">📣 ${esc(call)}</span>`
          : `<span class="palast" aria-hidden="true">${esc(last) || '&nbsp;'}</span>`)
      : `<div class="tnone">${PA_UI.notIn}</div>`,
    st,
    aim: v.players.some((q) => q.id === App.me),
    cls: ['sh', 'pa'],
    say:
      [
        p.bot ? PA_UI.ai : '',
        marks ? TABLE.crown : '',
        has ? PA_UI.seatPts(ptsText(pts), done, all) : '',
        // Nur für den Vorleser, an der Kachel ist kein Platz dafür
        saved ? PA_UI.saved(saved) : '',
        tag?.text ?? '',
      ]
        .filter(Boolean)
        .join(', ') + (call ? `, ${PA_UI.seatCall(call)}` : last ? `, ${PA_UI.seatLast(last)}` : ''),
  };
}

/** Gründe, die ein Feld nur ruhig stellen (frei, mit Grund beim Tipp) statt es zu sperren: Ansage und Reihenfolge */
const calm = (why: Reject | null): boolean => !!why && !why.e.startsWith('pa.joker');

/** Zusatz für den Vorleser, wenn `f` mit diesem Wurf serviert wäre („, serviert, 5 extra“), sonst leer */
const servedSay = (v: View, f: PaField): string => {
  const n = v.pa ? paServed(v.pa.dice, f, paRules(v), v.pa.roll) : 0;
  return n ? `, ${PA_UI.served(n)}` : '';
};

/** Null Punkte sind blass, außer sie sind das Ziel (Wenigste Punkte gewinnen) */
const pale = (v: View, pts: number | null): boolean => pts === 0 && !paRules(v).low;

/**
 * Ein Feld als großer Vorschlag (Block zu). Antippbar trägt es ein, gesperrt nennt es seinen Grund. Das angesagte Feld
 * trägt das Zeichen 📣. Angesagt wird nur im Block über den Knopf „Ansagen“.
 */
function fieldHTML(v: View, f: PaField): string {
  const P = v.pa;
  const card = P?.P[App.me] ?? {};
  const name = PA_FIELD_NAME[f];
  const why = paWhy(v, { type: 'pascore', f });
  const pts = P && P.roll > 0 && card[f] === undefined ? paScore(P.dice, f, card, paRules(v), P.roll) : null;
  const called = P?.c === f;
  const cls = ['prw', 'pick', 'free', !why && 'can', pale(v, pts) && 'zero', called && 'called']
    .filter(Boolean)
    .join(' ');
  const w = whyText(why);
  const say = PA_UI.fieldSay(name, called, pts) + (pts == null ? '' : servedSay(v, f));
  return (
    `<button type="button" class="${cls}" data-act="pafield" data-f="${f}" data-fk="zone:pa-${f}"` +
    ` aria-label="${esc(say)}"${w ? ` aria-disabled="true" aria-description="${esc(w)}"` : ''}>` +
    `<span>${called ? '<i class="pcallmk" aria-hidden="true">📣</i>' : ''}${name}</span><b>${pts ?? '–'}</b></button>`
  );
}

const LOCK =
  '<svg class="plk" viewBox="0 0 12 14" aria-hidden="true"><rect x="1.5" y="6" width="9" height="7" rx="1.5"/>' +
  '<path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" fill="none"/></svg>';

/** Eingetragene Zahl in Handschrift, eine Null mit Stiftstrich über das Feld. Schreibt sich gerade hinein: `ink`. */
export const handHTML = (n: number): string => `<span class="phand">${num(n)}</span>`;

/** Mögliche Punkte nur in meinem Zug nach einem Wurf, nicht im Stechen oder Anwürfeln */
export const blockLive = (v: View): boolean =>
  !!v.pa && v.phase === 'play' && turnId(v) === App.me && v.pa.roll > 0 && !v.pa.s;

/** Lage eines Felds in meinem Block. `call`: Ein Tipp sagt an, statt einzutragen. */
export function tileOf(
  v: View,
  f: PaField,
  call: boolean,
): {
  st: 'set' | 'free' | 'lock' | 'can';
  set?: number;
  pts: number | null;
  why: Reject | null;
  called: boolean;
  x: number;
} {
  const P = v.pa;
  const card = P?.P[App.me] ?? {};
  const set = card[f];
  const live = blockLive(v);
  const why = paWhy(v, call ? { type: 'pacall', f } : { type: 'pascore', f });
  const pts = live && P && set === undefined ? paScore(P.dice, f, card, paRules(v), P.roll) : null;
  return {
    st: set !== undefined ? 'set' : pts == null || calm(why) ? 'free' : why ? 'lock' : 'can',
    set,
    pts,
    why,
    called: live && !call && P?.c === f,
    // Weitere Pasche stehen klein am Feld Pasch, dort gehören sie hin
    x: f === 'pasch' ? num(P?.x[App.me]) : 0,
  };
}

/**
 * Ein Feld im offenen Block als Kachel mit Höchstwert („20/30“). Wählbar (`can`) ist sie in der Spielfarbe gefüllt
 * mit den möglichen Punkten groß, eingetragen (`set`) tritt sie zurück und trägt die Zahl in Handschrift (eine Null ist
 * durchgestrichen), gesperrt (`lock`, Joker) ist sie schraffiert mit Schloss, sonst (`free`: vor dem Wurf, nicht dran,
 * nicht angesagt, nicht an der Reihe) ruhig mit „–“. Gesperrte und freie nennen beim Tipp ihren Grund. Im Modus
 * „Feld ansagen“ (`call`) sagt der Tipp an, das angesagte Feld trägt `called`.
 */
function tileHTML(v: View, f: PaField, call: boolean): string {
  const name = PA_FIELD_NAME[f];
  const max = paMax(f, paRules(v));
  const { st, set, pts, why, called, x } = tileOf(v, f, call);
  const ink = set !== undefined ? inkOf(App.me, f) : { cls: '', style: '' };
  const cls = ['pf', st, st === 'can' && pale(v, pts) && 'zero', called && 'called', set === 0 && 'struck']
    .filter(Boolean)
    .join(' ');
  const say =
    st === 'set'
      ? set
        ? PA_UI.tile.set(name, set, max)
        : PA_UI.tile.struck(name)
      : st === 'can'
        ? call
          ? PA_UI.tile.call(name, pts ?? 0, max) + servedSay(v, f)
          : PA_UI.tile.can(name, called, pts ?? 0, max) + servedSay(v, f)
        : st === 'lock'
          ? PA_UI.tile.lock(name)
          : PA_UI.tile.free(name, max);
  const w = whyText(why);
  const val = st === 'set' ? handHTML(set ?? 0) : `<span>${st === 'can' ? pts : '–'}</span>`;
  return (
    `<button type="button" class="${cls}${ink.cls}"${ink.style} data-act="${call ? 'pacall' : 'pafield'}" data-f="${f}"` +
    ` data-fk="zone:pa-${f}" aria-label="${esc(say + (x ? `, ${PA_UI.more(x)}` : ''))}"` +
    `${w ? ` aria-disabled="true" aria-description="${esc(w)}"` : ''}>` +
    `<span class="pn">${called ? '<i class="pcallmk" aria-hidden="true">📣</i>' : ''}${name}${x ? ` <small>+${x}</small>` : ''}</span>` +
    `<b class="pv">${st === 'lock' ? LOCK : ''}${val}<small>/${max}</small></b>${set === 0 ? STRIKE : ''}</button>`
  );
}

/** Würfel klein im Kopf des Bogens (kurze Handys), damit man beim Eintragen sieht, was liegt */
const headDice = (v: View): string =>
  v.pa && v.pa.roll > 0
    ? `<div class="pbdice" aria-hidden="true">${v.pa.dice.map((d, i) => `<span class="pdie${isHeld(v, i) ? ' held' : ''}"${skinAttr(skinOf(v, rollerOf(v)), d)}>${pipsHTML(d)}</span>`).join('')}</div>`
    : '';

/** Bonus oben: „39/63 · –/35“, die Summe steht schon in der Pille am Namen */
const bonusHTML = (up: number, got: boolean): string =>
  `<div class="psum"><span>Bonus <small>${num(up)}/${PA_BONUS_AT}</small></span>` +
  `<b>${got ? handHTML(PA_BONUS) : '–'}<small>/${PA_BONUS}</small></b></div>`;

/**
 * Block in zwei Spalten wie auf dem Papier: Oben mit Bonus, Unten. Das beste Feld des Wurfs ist dezent markiert. Im
 * Ansage-Modus (Knopf „Ansagen“) steht statt „Oben“ und „Unten“ das Band „Feld ansagen“ darüber, ein Tipp sagt an und
 * „Lieber eintragen“ schaltet zurück aufs Eintragen.
 */
function blockHTML(v: View): string {
  const fs = paFields(v);
  const { up, got } = paBonusState(v, App.me);
  const live = blockLive(v);
  const call = callMode(v);
  const col = (part: readonly PaField[]): string =>
    fs
      .filter((f) => part.includes(f))
      .map((f) => tileHTML(v, f, call))
      .join('');
  const cls = ['pblock', live && PA.land && 'pawait', call && 'pcalling'].filter(Boolean).join(' ');
  return (
    `<div class="${cls}" id="pblock" role="group" aria-label="${call ? PA_UI.myBlockCall : PA_UI.myBlock}">${headDice(v)}` +
    (call
      ? `<p class="pmode"><span aria-hidden="true">${PA_UI.callMode}</span>` +
        `<button type="button" class="pmodex" data-act="pacallmode">${PA_UI.callBack}</button></p>`
      : '') +
    `<div class="pcol"><h4>${PA_UI.upper}</h4>${col(PA_UPPER)}${bonusHTML(up, got)}</div>` +
    `<div class="pcol"><h4>${PA_UI.lower}</h4>${col(PA_LOWER)}</div></div>`
  );
}

/**
 * Zeile unter dem zugeklappten Block, am Web-Tisch und in der Szene: der Weg zum Bonus, mit gesparten Würfen (Würfe
 * aufsparen) beides kurz. Mit „Wenigste Punkte gewinnen“ ist der Bonus eine Gefahr und so steht er auch da.
 */
export function meNote(v: View): string {
  const { up, got } = paBonusState(v, App.me);
  const saved = paSaved(v, App.me);
  if (saved) return `${PA_UI.saved(saved)} · ${got ? `Bonus +${PA_BONUS}` : `Bonus ${num(up)}/${PA_BONUS_AT}`}`;
  if (paRules(v).low) return got ? PA_UI.bonusHit(PA_BONUS) : PA_UI.bonusNear(num(up), PA_BONUS_AT);
  return got ? PA_UI.bonusDone(PA_BONUS) : PA_UI.bonusWay(num(up), PA_BONUS_AT);
}

/**
 * Zu: die drei besten freien Felder groß zum Eintragen, sonst eine ruhige Zeile mit dem Weg
 * zum Bonus. Gerade eingetragen: das Feld, in das sich die Zahl schreibt.
 */
function picksHTML(v: View): string {
  const inked = INK.p === App.me ? (paFields(v).find((f) => f === INK.f) ?? null) : null;
  const ink = inked ? inkOf(App.me, inked) : null;
  const set = inked ? v.pa?.P[App.me]?.[inked] : undefined;
  if (inked && ink?.cls && set !== undefined)
    return (
      `<div class="ppicks" role="group" aria-label="${PA_UI.entered}"><div class="prw pick set${set ? '' : ' struck'}${ink.cls}"${ink.style}>` +
      `<span>${PA_FIELD_NAME[inked]}</span><b>${handHTML(set)}</b>${set ? '' : STRIKE}</div></div>`
    );
  const picks = turnId(v) === App.me && v.phase === 'play' ? paPicks(v, App.me) : [];
  // Solange die Würfel fliegen, stehen die Punkte noch nicht da (./fx.ts nimmt `pawait` bei der Landung ab). Die
  // Vorschläge tragen immer ein, auch mit Ansage, angesagt wird über den Knopf „Ansagen“
  if (picks.length)
    return (
      `<div class="ppicks${PA.land ? ' pawait' : ''}" role="group"` +
      ` aria-label="${PA_UI.best}">${picks.map((p) => fieldHTML(v, p.f)).join('')}</div>`
    );
  // Wie viele Felder frei sind, steht schon im Knopf „Block“, hier nur der Weg zum Bonus
  return `<div class="ppicks note"><span>${meNote(v)}</span></div>`;
}

/** Würfelbecher als Sticker: Lederbecher mit Rand und zwei Bändern, Farbe aus dem Knopf (currentColor) */
export const CUP =
  '<svg class="pcupi" data-cup viewBox="0 0 24 28" aria-hidden="true"><path class="pcb" d="M4.5 5h15l-2.2 20.5H6.7z"/>' +
  '<path class="pcl" d="M3.5 5h17M5.4 10.5h13.2M6.4 20h11.2"/></svg>';

/**
 * Knöpfe: links der Block, rechts der Becher mit den Würfen des Zugs. Antippen wirft, Halten klappert, Wischen zur Mitte
 * wirft in die Richtung (./throw.ts). Feste Plätze, gesperrt mit Grund.
 */
function paBar(v: View): BarModel {
  const P = v.pa;
  const roll = P?.roll ?? 0;
  const { done, all } = paDone(v, App.me);
  const free = all - done;
  const why = cupWhy(v);
  const stich = !!P?.s && v.phase === 'play';
  const open = stich && P?.s?.k === 'open';
  // Stechen und Anwürfeln: ein Wurf mit allen fünf, nur das Wort ist anders
  const word = open ? PA_UI.open : stich ? PA_UI.stich : PA_UI.roll;
  const verb = open ? PA_UI.verb.open : stich ? PA_UI.verb.stich : PA_UI.verb.roll;
  const call = paCalling(v, App.me);
  // Wer nicht dran ist, sieht nicht den Wurfstand der anderen, sondern wer gerade würfelt
  const who = v.phase === 'play' ? turnId(v) : '';
  const other = !!who && who !== App.me;
  const max = paRollsOf(v, App.me);
  const more = roll < max && why?.e !== 'pa.five';
  // Mit gesparten Würfen reicht der Platz nur für den Text „Wurf 2 von 5“
  const dots =
    max > PA_ROLLS
      ? ''
      : Array.from({ length: PA_ROLLS }, (_, i) => `<i${i < roll ? ' class="on"' : ''}></i>`).join('');
  const next: string = other
    ? `${nameOf(v, who)} ${verb}`
    : stich
      ? PA_UI.oneRoll
      : call
        ? PA_UI.callFirst
        : more
          ? paRollOf(roll + 1, max)
          : PA_UI.enter;
  // Lange Namen kürzen, „würfelt“ bleibt stehen
  const small = other
    ? `<small class="pwho"><span>${esc(nameOf(v, who))}</span> ${verb}</small>`
    : `<small>${next}</small>`;
  const btns: BarButton[] = [
    {
      act: 'pablock',
      intent: 'toggle',
      // Mit Ansage nach dem Wurf: Der Knopf öffnet den Block im Ansage-Modus, die Vorschläge tragen weiter ein
      cls: `ghost pablk${call && !PA.open ? ' pacallb' : ''}`,
      label: PA.open ? PA_UI.blockClose : call ? PA_UI.blockCall : PA_UI.block(free),
      ok: true,
      on: PA.open,
      aria: PA.open ? PA_UI.blockCloseSay : call ? PA_UI.blockCallSay : PA_UI.blockSay(free),
    },
    {
      act: 'paroll',
      intent: 'go',
      cls: 'primary paroll pacup',
      label:
        `${CUP}<span>${word}<span class="pthrow" aria-hidden="true">` +
        // Nach dem letzten Wurf sagen die Punkte nichts mehr, „Feld eintragen“ braucht den Platz
        `${stich || other || !more ? '' : dots}${small}</span></span>`,
      ok: !why,
      why,
      aria: PA_UI.cup(word, next),
    },
  ];
  return { btns, slots: 2 };
}

/** Eigener Platz. Wer nicht mitspielt, bekommt einen Satz. */
function paMe(v: View): MeModel | MeOut | null {
  const P = v.pa;
  if (!P) return null;
  const me = pById(v, App.me);
  if (!me || !P.P[App.me]) return { out: PA_UI.out, cls: ['shme', 'pame'] };
  const pts = paPoints(v, App.me);
  const saved = paSaved(v, App.me);
  const turn = v.phase === 'play' && turnId(v) === App.me;
  const over = v.phase === 'over';
  // Block eines Gegners (./peek.ts) liegt genau dort, wo mein offener Block läge, und verdrängt ihn so lange
  const peek = over ? null : peekHTML(v);
  const open = (PA.open || !!peek) && !over;
  if (open)
    fitLater(`${peek ? 'peek' : 'own'}:${P.s ? 's' : ''}:${paCalling(v, App.me) ? 'c' : ''}:${v.players.length}`);
  return {
    head: { marks: reignHTML(v, me.id), pill: `<span class="pill">${ptsText(pts)}</span>` },
    rows: peek ?? (open ? blockHTML(v) : over ? '' : picksHTML(v)),
    bar: over ? null : paBar(v),
    st: turn ? ['turn'] : [],
    cls: [
      'shme',
      'pame',
      ...(open ? ['paopen'] : []),
      ...(open && PA.sheet ? ['pasheet'] : []),
      ...(peek ? ['papeeking'] : []),
    ],
    say: PA_UI.meSay(turn, ptsText(pts)) + (saved ? `, ${PA_UI.saved(saved)}` : ''),
  };
}

/**
 * Klappt der Block im eigenen Platz auf, ohne dass etwas leidet? Im Platz (ohne `pasheet`) darf der Tisch nicht
 * überlaufen, der Platz nicht unter den Rand (samt Abstand für die Leiste unten) rutschen und die Mitte nicht auf die
 * Gegner. Sonst liegt der Block als Bogen über Gegnern und Mitte. Gemessen wird nach dem Zeichnen, aber vor dem
 * nächsten Bild (Mikrotask), und nur, wenn sich Größe oder Inhalt der Lage (`key`) geändert haben.
 */
let fitKey = '';
function fitLater(key: string): void {
  if (typeof document === 'undefined') return;
  fitKey = key;
  queueMicrotask(() => fitSheet(`${key}:${innerWidth}x${innerHeight}`));
}
// Drehen oder die Leisten von Safari ändern die Höhe ohne neues Zeichnen: offenen Block neu einpassen
if (typeof window !== 'undefined')
  window.addEventListener('resize', () => fitSheet(`${fitKey}:${innerWidth}x${innerHeight}`));

export function fitSheet(key: string): void {
  const me = document.querySelector<HTMLElement>('#table[data-game="pasch"] .pame.paopen');
  const tbl = me?.closest<HTMLElement>('#table');
  if (!me || !tbl) return;
  if (key !== PA.fit) {
    me.classList.remove('pasheet');
    PA.sheet = !inlineFits(tbl, me);
    PA.fit = key;
  }
  me.classList.toggle('pasheet', PA.sheet);
}

function inlineFits(tbl: HTMLElement, me: HTMLElement): boolean {
  const T = tbl.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(tbl).paddingBottom) || 0;
  if (tbl.scrollHeight > tbl.clientHeight + 1) return false;
  if (me.getBoundingClientRect().bottom > T.bottom - pad + 1) return false;
  // Läuft der Tisch oben über (die Spalte verteilt den Überhang nach beiden Seiten), zählt scrollHeight das nicht mit
  for (const c of tbl.children) {
    const r = c.getBoundingClientRect();
    if (r.height > 0 && r.top < T.top - 1) return false;
  }
  const opps = tbl.querySelector('#opps')?.getBoundingClientRect();
  const mid = tbl.querySelector('#center .pamid');
  const box = mid?.getBoundingClientRect();
  // Die Mitte braucht ihren Inhalt ganz und bleibt unter den Gegnern
  if (mid && box && mid.scrollHeight > mid.clientHeight + 1) return false;
  return !(opps && box && opps.height > 0 && box.top < opps.bottom - 1);
}

/**
 * WebKit merkt sich zu jedem neuen style-Attribut den fertigen Stil samt Raster, also fünf je Wurf, und hält ihn lange fest
 * (MatchedDeclarationsCache). Einmal über `.style` angefasst gilt der Stil als veränderlich und wird nie gemerkt.
 */
function unkeep(center: HTMLElement): void {
  center.querySelectorAll<HTMLElement>('.ptray .pdie[style]').forEach(({ style }) => {
    style.setProperty('--pdr', style.getPropertyValue('--pdr'));
  });
}

export const paSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: paSeat,
  center: paCenter,
  wrote: unkeep,
  me: paMe,
  drag: true,
};
