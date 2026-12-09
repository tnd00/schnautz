/*
 * Pasch-Tisch als `NewTable` (Hub Stufe 3, Entwurf hub-varianten/tisch): Gegner als Kachel mit Mini-Block und
 * Punkten, in der Mitte die Wurfzone, in der geworfene Würfel verstreut liegen bleiben (Lage aus Lognummer und Index,
 * ./dice3d.ts), vor dem ersten Wurf liegen sie dort ruhig beieinander. Darunter die Bank mit fünf festen Plätzen für
 * gehaltene, nach Augen sortiert (hohe links), nach dem dritten Wurf liegen dort alle. Unten der eigene Platz mit den
 * drei besten freien Feldern, dem offenen Block oder dem Block eines Gegners (./peek.ts), dem Knopf „Block“ und dem
 * Becher, der den Knopf „Würfeln“ ersetzt. Der Hinweis zum Würfeln ist eine Meldung (./say.ts). Tipps
 * verarbeitet ./input.ts, Gesten am Becher ./throw.ts, Flüge und Stechen ./fx.ts. Was nur dieses Gerät betrifft (Block
 * offen, gerade angetippte Würfel bis zur Antwort, Würfel in der Luft), steht in `PA`.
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
import { rng32, spotsFor } from './dice3d';
import {
  bankOrder,
  diceSum,
  paBonusState,
  paDone,
  paFields,
  paMax,
  paPicks,
  paPoints,
  paRules,
  paStich,
} from './logic';
import { peekHTML } from './peek';

/**
 * Nur auf diesem Gerät: Block offen, Würfel, die ich gerade umgeschaltet habe, bis die Ansicht sie bestätigt, Würfel,
 * die gerade fliegen (der liegende Würfel bleibt bis zur Landung unsichtbar, auch wenn neu gezeichnet wird), und ob
 * der neueste Wurf noch landet (`land`: bis dahin keine Punkte in den Vorschlägen, nach Wurf 3 noch nicht in die Bank)
 */
export const PA = { open: false, pend: new Map<number, boolean>(), air: new Set<number>(), land: false };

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

/** Lognummer des Wurfs, der die Würfel gerade gelegt hat. Sie bestimmt, wo sie in der Wurfzone liegen. */
export function rollSeed(v: View): number {
  for (let i = v.log.length - 1; i >= 0; i--) {
    const e = v.log[i];
    if (e.k === 'paroll') return e.n ?? i;
    if (e.k === 'game') break;
  }
  return (v.pa?.t ?? 0) * 4 + (v.pa?.roll ?? 0);
}

/**
 * Ein Würfel. Antippbar nur für Leute mit Block, gesperrt mit Grund (aria-disabled). In der Wurfzone an seinem Platz,
 * in der Bank (`inBank`) in einer Reihe. Nach dem dritten Wurf liegen alle in der Bank, dann ohne Ring (`ring`).
 */
function dieHTML(v: View, i: number, inBank: boolean, seed = 0, ring = inBank): string {
  const P = v.pa;
  const n = P?.dice[i] ?? 0;
  const held = inBank && ring;
  const name = n ? `Würfel ${n}${held ? ', gehalten' : ''}` : 'Würfel, noch nicht geworfen';
  const cls = `pdie${held ? ' held' : ''}${n ? '' : ' blank'}${!inBank && PA.air.has(i) ? ' air' : ''}`;
  const sp = inBank ? null : spotsFor(seed)[i];
  const at = sp ? ` style="--x:${sp.x.toFixed(2)};--y:${sp.y.toFixed(2)};--r:${sp.r}deg"` : '';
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
  return REST.map(
    (sp, i) =>
      `<span class="pdie prest${gone}" data-i="${i}" aria-hidden="true" style="--x:${sp.x};--y:${sp.y};--r:${sp.r}deg">` +
      `${pipsHTML(faces[i])}</span>`,
  ).join('');
}

/** Stechen im Gange: wer sticht, wer dran ist und die Summen dieser Runde */
function stichNowHTML(v: View): string {
  const S = v.pa?.s;
  if (!S) return '';
  const who = turnId(v);
  return (
    `<div class="pstichs" role="list" aria-label="Stechen">` +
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
  const S = v.phase === 'play' ? P.s : undefined;
  // Vor dem ersten Wurf liegen die Würfel im Becher, im Stechen erst, wenn diese Runde jemand geworfen hat
  const out = S ? Object.keys(S.d).length > 0 : P.roll > 0;
  // Nach dem dritten Wurf wandern alle Würfel in die Bank, sobald sie gelandet sind (./fx.ts), nur zur Anzeige
  const done = !S && v.phase === 'play' && P.roll >= PA_ROLLS && !PA.land;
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
  const rounds = S ? paStich(v.log).length : 0;
  const cap = S
    ? rounds
      ? `Stechen, Runde ${rounds + 1}`
      : 'Stechen um den Sieg'
    : v.phase === 'over'
      ? 'Partie vorbei'
      : `Runde ${Math.min(P.r, n)} von ${n}`;
  const who = turnId(v);
  const dice = all.map((i) => P.dice[i]).join(', ');
  const say = S
    ? `${cap}. ${S.ids.map((id) => `${nameOf(v, id)} ${S.d[id] ? diceSum(S.d[id]) : 'noch offen'}`).join(', ')}`
    : P.roll > 0
      ? `${cap}. ${nameOf(v, who)}, Wurf ${P.roll} von ${PA_ROLLS}: ${dice}`
      : cap;
  const below = S
    ? stichNowHTML(v)
    : `<div class="pbank" data-drop="hold" role="group" aria-label="Gehalten"><span class="plbl">gehalten</span>` +
      `<div class="prow">${bank.join('')}${slots}</div></div>`;
  return {
    cap,
    label: say,
    stacks: [
      {
        k: 'middle',
        cls: `pamid${S ? ' pastich now' : ''}`,
        title: '',
        body: `<div class="ptray" data-tray role="group" aria-label="Geworfen">${tray}</div>` + below,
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

/** Ein Feld als großer Vorschlag (Block zu). Antippbar trägt es ein, gesperrt nennt es seinen Grund. */
function fieldHTML(v: View, f: PaField): string {
  const P = v.pa;
  const card = P?.P[App.me] ?? {};
  const name = PA_FIELD_NAME[f];
  const why = paWhy(v, { type: 'pascore', f });
  const pts = P && P.roll > 0 && card[f] === undefined ? paScore(P.dice, f, card, paRules(v)) : null;
  const cls = ['prw', 'pick', 'free', !why && 'can', pts === 0 && 'zero'].filter(Boolean).join(' ');
  const w = whyText(why);
  return (
    `<button type="button" class="${cls}" data-act="pafield" data-f="${f}" data-fk="zone:pa-${f}"` +
    ` aria-label="${esc(pts != null ? `${name}, möglich ${pts}` : `${name}, frei`)}"` +
    `${w ? ` aria-disabled="true" aria-description="${esc(w)}"` : ''}><span>${name}</span><b>${pts ?? '–'}</b></button>`
  );
}

const LOCK =
  '<svg class="plk" viewBox="0 0 12 14" aria-hidden="true"><rect x="1.5" y="6" width="9" height="7" rx="1.5"/>' +
  '<path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" fill="none"/></svg>';

/**
 * Ein Feld im offenen Block als Kachel mit Höchstwert („20/30“). Wählbar (`can`) ist sie in der Spielfarbe gefüllt
 * mit den möglichen Punkten groß, eingetragen (`set`) tritt sie zurück, gesperrt (`lock`, Joker) ist sie schraffiert
 * mit Schloss, sonst (`free`: vor dem Wurf, nicht dran) ruhig mit „–“. Gesperrte und freie nennen beim Tipp ihren Grund.
 */
function tileHTML(v: View, f: PaField, live: boolean, best: PaField | null): string {
  const P = v.pa;
  const card = P?.P[App.me] ?? {};
  const set = card[f];
  const name = PA_FIELD_NAME[f];
  const max = paMax(f);
  const why = paWhy(v, { type: 'pascore', f });
  const pts = live && P && set === undefined ? paScore(P.dice, f, card, paRules(v)) : null;
  const st = set !== undefined ? 'set' : pts == null ? 'free' : why ? 'lock' : 'can';
  // Weitere Pasche stehen klein am Feld Pasch, dort gehören sie hin
  const x = f === 'pasch' ? (P?.x[App.me] ?? 0) : 0;
  const cls = ['pf', st, st === 'can' && pts === 0 && 'zero', st === 'can' && f === best && 'best']
    .filter(Boolean)
    .join(' ');
  const say =
    st === 'set'
      ? `${name}, eingetragen ${set} von ${max}`
      : st === 'can'
        ? `${name}, möglich ${pts} von ${max}${f === best ? ', bestes Feld' : ''}`
        : st === 'lock'
          ? `${name}, gesperrt`
          : `${name}, frei, bis ${max}`;
  const w = whyText(why);
  return (
    `<button type="button" class="${cls}" data-act="pafield" data-f="${f}" data-fk="zone:pa-${f}"` +
    ` aria-label="${esc(say + (x ? `, weitere Pasche ${x}` : ''))}"` +
    `${w ? ` aria-disabled="true" aria-description="${esc(w)}"` : ''}>` +
    `<span class="pn">${name}${x ? ` <small>+${x}</small>` : ''}</span>` +
    `<b class="pv">${st === 'lock' ? LOCK : ''}<span>${st === 'set' ? set : st === 'can' ? pts : '–'}</span><small>/${max}</small></b></button>`
  );
}

/** Würfel klein im Kopf des Bogens (kurze Handys), damit man beim Eintragen sieht, was liegt */
const headDice = (v: View): string =>
  v.pa && v.pa.roll > 0
    ? `<div class="pbdice" aria-hidden="true">${v.pa.dice.map((d, i) => `<span class="pdie${isHeld(v, i) ? ' held' : ''}">${pipsHTML(d)}</span>`).join('')}</div>`
    : '';

/** Bonus oben: „39/63 · –/35“, die Summe steht schon in der Pille am Namen */
const bonusHTML = (up: number, got: boolean): string =>
  `<div class="psum"><span>Bonus <small>${up}/${PA_BONUS_AT}</small></span>` +
  `<b>${got ? PA_BONUS : '–'}<small>/${PA_BONUS}</small></b></div>`;

/** Block in zwei Spalten wie auf dem Papier: Oben mit Bonus, Unten. Das beste Feld des Wurfs ist dezent markiert. */
function blockHTML(v: View): string {
  const P = v.pa;
  const fs = paFields(v);
  const { up, got } = paBonusState(v, App.me);
  // Mögliche Punkte nur in meinem Zug nach einem Wurf, nicht im Stechen
  const live = !!P && v.phase === 'play' && turnId(v) === App.me && P.roll > 0 && !P.s;
  const top = live ? paPicks(v, App.me, 1)[0] : undefined;
  const best = top && top.pts > 0 ? top.f : null;
  const col = (part: readonly PaField[]): string =>
    fs
      .filter((f) => part.includes(f))
      .map((f) => tileHTML(v, f, live, best))
      .join('');
  return (
    `<div class="pblock${live && PA.land ? ' pawait' : ''}" id="pblock" role="group" aria-label="Dein Block">${headDice(v)}` +
    `<div class="pcol"><h4>Oben</h4>${col(PA_UPPER)}${bonusHTML(up, got)}</div>` +
    `<div class="pcol"><h4>Unten</h4>${col(PA_LOWER)}</div></div>`
  );
}

/** Zu: die drei besten freien Felder groß, sonst eine ruhige Zeile mit dem Weg zum Bonus */
function picksHTML(v: View): string {
  const picks = turnId(v) === App.me && v.phase === 'play' ? paPicks(v, App.me) : [];
  // Solange die Würfel fliegen, stehen die Punkte noch nicht da (./fx.ts nimmt `pawait` bei der Landung ab)
  if (picks.length)
    return `<div class="ppicks${PA.land ? ' pawait' : ''}" role="group" aria-label="Beste freie Felder">${picks.map((p) => fieldHTML(v, p.f)).join('')}</div>`;
  // Wie viele Felder frei sind, steht schon im Knopf „Block“, hier nur der Weg zum Bonus
  const { up, got } = paBonusState(v, App.me);
  const note = got ? `Bonus geschafft, ${PA_BONUS} obendrauf` : `Oben ${up} von ${PA_BONUS_AT} für den Bonus`;
  return `<div class="ppicks note"><span>${note}</span></div>`;
}

/** Würfelbecher als Sticker: Lederbecher mit Rand und zwei Bändern, Farbe aus dem Knopf (currentColor) */
export const CUP =
  '<svg class="pcupi" data-cup viewBox="0 0 24 28" aria-hidden="true"><path class="pcb" d="M4.5 5h15l-2.2 20.5H6.7z"/>' +
  '<path class="pcl" d="M3.5 5h17M5.4 10.5h13.2M6.4 20h11.2"/></svg>';

/**
 * Knöpfe: links der Block, rechts der Becher mit den drei Würfen. Antippen wirft, Halten klappert, Wischen zur Mitte
 * wirft in die Richtung (./throw.ts). Feste Plätze, gesperrt mit Grund.
 */
function paBar(v: View): BarModel {
  const P = v.pa;
  const roll = P?.roll ?? 0;
  const { done, all } = paDone(v, App.me);
  const free = all - done;
  const keep = roll > 0 ? heldIdx(v) : undefined;
  const why = paWhy(v, { type: 'paroll', keep });
  const stich = !!P?.s && v.phase === 'play';
  // Wer nicht dran ist, sieht nicht den Wurfstand der anderen, sondern wer gerade würfelt
  const who = v.phase === 'play' ? turnId(v) : '';
  const other = !!who && who !== App.me;
  const dots = Array.from({ length: PA_ROLLS }, (_, i) => `<i${i < roll ? ' class="on"' : ''}></i>`).join('');
  const next = other
    ? `${nameOf(v, who)} ${stich ? 'sticht' : 'würfelt'}`
    : stich
      ? 'ein Wurf, alle fünf'
      : roll < PA_ROLLS
        ? `Wurf ${roll + 1} von ${PA_ROLLS}`
        : 'Feld eintragen';
  // Lange Namen kürzen, „würfelt“ bleibt stehen
  const small = other
    ? `<small class="pwho"><span>${esc(nameOf(v, who))}</span> ${stich ? 'sticht' : 'würfelt'}</small>`
    : `<small>${next}</small>`;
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
      cls: 'primary paroll pacup',
      label:
        `${CUP}<span>${stich ? 'Stechen' : 'Würfeln'}<span class="pthrow" aria-hidden="true">` +
        // Nach dem dritten Wurf sagen die Punkte nichts mehr, „Feld eintragen“ braucht den Platz
        `${stich || other || roll >= PA_ROLLS ? '' : dots}${small}</span></span>`,
      ok: !why,
      why,
      aria: `Becher, ${stich ? 'Stechen' : 'Würfeln'}, ${next}`,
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
  // Block eines Gegners (./peek.ts) liegt genau dort, wo mein offener Block läge, und verdrängt ihn so lange
  const peek = over ? null : peekHTML(v);
  const open = (PA.open || !!peek) && !over;
  return {
    head: { marks: reignHTML(v, me.id), pill: `<span class="pill">${ptsText(pts)}</span>` },
    rows: peek ?? (open ? blockHTML(v) : over ? '' : picksHTML(v)),
    bar: over ? null : paBar(v),
    st: turn ? ['turn'] : [],
    cls: ['shme', 'pame', ...(open ? ['paopen'] : []), ...(peek ? ['papeeking'] : [])],
    say: `${turn ? 'Du bist dran, ' : ''}${ptsText(pts)}`,
  };
}

export const paSpecBase: Omit<NewTable, 'status' | 'sheet'> = {
  badge: false,
  actor: (v) => (v.phase === 'play' ? turnId(v) : null),
  seat: paSeat,
  center: paCenter,
  me: paMe,
  drag: true,
};
