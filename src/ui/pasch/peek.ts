/*
 * Pasch: Block eines Gegners ansehen (Welle 2 „Pasch zum Anfassen“). Ein Tipp auf einen Gegner öffnet wie überall die
 * Wurfleiste (#tosspick, src/ui/toss.ts), bei Pasch liegt dazu dessen Block als fremder Zettel dort, wo sonst der
 * eigene steht: über dem eigenen Platz, nach oben wachsend. Er lebt genau so lange wie die Wurfleiste für diese Person
 * (TOSS.pick), jede Art, sie zu schließen, nimmt ihn mit. Nur lesbar: keine Aktionen, keine möglichen Punkte, nur
 * Eingetragenes, Bonus „n von 63“ und Summe.
 *
 * Er verdeckt nie die Wurfleiste, die angetippte Kachel, den Becher (`[data-cup]`, Vertrag mit dem Wurf) und, wenn ich
 * dran bin, meine Knöpfe. Passt er nicht in die Lücke, wird er knapper (`.tight`), sonst kleiner skaliert.
 * Geöffnet wird er von aimAt in src/ui/events.ts (per import(), lädt mit dem Pasch-Stück).
 */
import '../../styles/table/pasch-peek.css';
import { PA_BONUS, PA_BONUS_AT, PA_UPPER } from '../../game/constants';
import type { View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { say } from '../a11y/say';
import { App } from '../app';
import { esc } from '../dom';
import { nameOf, turnId } from '../helpers';
import { TOSS } from '../toss';
import { paBonusState, paFields, paPoints } from './logic';

/** Wessen Block gerade offen ist (nur auf diesem Gerät), dazu gemessene Höhen je Breite, weit und knapp */
export const PEEK = { pid: null as string | null, raf: 0, html: '', w: 0, h: 0, ht: 0 };

const ptsText = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

/** Abstand zu allem, was frei bleiben muss */
const GAP = 8;
/** Breiter wird der Zettel auch am PC nicht */
const MAX_W = 440;
/** Kleiner als so skaliert er nicht, dann lieber knapp über die eigenen Knöpfe */
const MIN_SCALE = 0.6;

/** Markup des fremden Blocks, null, wenn kein Gegner mit Block gewählt ist */
export function peekHTML(v: View): string | null {
  const pid = PEEK.pid;
  const card = pid && pid !== App.me && v.game === 'pasch' && v.phase === 'play' ? v.pa?.P[pid] : undefined;
  if (!pid || !card || !v.pa) return null;
  const name = nameOf(v, pid);
  const fs = paFields(v);
  const row = (f: (typeof fs)[number]): string => {
    const x = card[f];
    const cls = x === undefined ? ' free' : x === 0 ? ' zero' : '';
    return `<div class="pkrow${cls}"><span>${PA_FIELD_NAME[f]}</span><b>${x ?? '<span class="sr">frei</span>'}</b></div>`;
  };
  const { up, got } = paBonusState(v, pid);
  const x = v.pa.x[pid] ?? 0;
  const bonus =
    `<div class="pkrow bonus${got ? ' got' : ''}"><span>Bonus <small>${up} von ${PA_BONUS_AT}</small></span>` +
    `<b>${got ? PA_BONUS : ''}</b></div>`;
  const extra = x ? `<div class="pkrow bonus got"><span>Weitere Pasche</span><b>${x}</b></div>` : '';
  const total = paPoints(v, pid);
  return (
    `<section id="papeek" class="papeek" aria-label="${esc(`Block von ${name}, nur zum Ansehen`)}">` +
    `<header class="pkhead"><span class="pkav" aria-hidden="true">${esc(name.charAt(0).toUpperCase())}</span>` +
    `<span class="pkname">Block von <b>${esc(name)}</b></span>` +
    `<b class="pksum" aria-label="${esc(ptsText(total))}">${total}</b></header>` +
    `<div class="pkgrid"><div class="pkcol">${fs
      .filter((f) => PA_UPPER.includes(f))
      .map(row)
      .join('')}${bonus}</div>` +
    `<div class="pkcol">${fs
      .filter((f) => !PA_UPPER.includes(f))
      .map(row)
      .join('')}${extra}</div></div></section>`
  );
}

/** Rechteck wie getBoundingClientRect, nur was gebraucht wird */
export interface Span {
  top: number;
  bottom: number;
}

/**
 * Freie Lücken zwischen `lo` und `hi` (Bildschirm-y), die keines der Hindernisse berühren, von unten nach oben. Jede
 * hält GAP Abstand zu den Hindernissen.
 */
export function peekGaps(lo: number, hi: number, obs: readonly Span[]): [number, number][] {
  const out: [number, number][] = [];
  let b = hi;
  for (const o of [...obs].sort((p, q) => q.bottom - p.bottom)) {
    if (o.top - GAP >= b) continue;
    if (o.bottom + GAP < b) out.push([Math.max(lo, o.bottom + GAP), b]);
    b = Math.min(b, o.top - GAP);
    if (b <= lo) break;
  }
  if (b > lo) out.push([lo, b]);
  return out.filter(([t, bb]) => bb > t);
}

/**
 * Wohin der Zettel kommt: in die unterste Lücke, in die er passt (`h`), sonst knapp (`ht`), sonst skaliert in die
 * größte (nur mit `shrink`). `bottom` ist seine Unterkante, `scale` höchstens 1.
 */
export function peekSlot(
  gaps: readonly [number, number][],
  h: number,
  ht: number,
  shrink = true,
): { bottom: number; tight: boolean; scale: number } | null {
  if (!gaps.length) return null;
  const fit = (need: number): [number, number] | undefined => gaps.find(([t, b]) => b - t >= need);
  const a = fit(h);
  if (a) return { bottom: a[1], tight: false, scale: 1 };
  const t = fit(ht);
  if (t) return { bottom: t[1], tight: true, scale: 1 };
  if (!shrink) return null;
  const [top, bottom] = gaps.reduce((m, g) => (g[1] - g[0] > m[1] - m[0] ? g : m));
  const scale = (bottom - top) / ht;
  return scale >= MIN_SCALE ? { bottom, tight: true, scale } : null;
}

const rectOf = (sel: string): DOMRect | null => {
  const el = document.querySelector<HTMLElement>(sel);
  if (!el?.getClientRects().length) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
};

/** Zettel über den eigenen Platz legen, ohne etwas zu verdecken, das frei bleiben muss */
function place(el: HTMLElement, v: View): void {
  const me = rectOf('#me');
  const tb = rectOf('#table');
  if (!me || !tb) return;
  const w = Math.min(me.width - 8, MAX_W);
  const left = me.left + (me.width - w) / 2;
  el.style.left = `${left}px`;
  el.style.width = `${w}px`;
  const sels = ['#tosspick', '[data-cup]', `#opps .opp[data-pid="${CSS.escape(PEEK.pid ?? '')}"]`];
  // Bin ich dran, bleiben meine Knöpfe frei (dort liegt „Würfeln“), sonst darf der Zettel über den ganzen Platz
  if (turnId(v) === App.me) sels.push('#me .actions');
  const spans = (ss: readonly string[]): Span[] =>
    ss
      .map(rectOf)
      .filter((r): r is DOMRect => !!r && r.right > left && r.left < left + w)
      .map((r) => ({ top: r.top, bottom: r.bottom }));
  const obs = spans(sels);
  // Würfel in der Mitte und Bank bleiben frei, wenn er daneben passt, sonst liegt er darüber wie der eigene Bogen
  const soft = spans(['#center [data-tray]', '#center [data-drop="hold"]', '#center .ptray', '#center .pbank']);
  // Höhen nur neu messen, wenn Inhalt oder Breite sich geändert haben (tick leert w beim neuen Inhalt)
  if (PEEK.w !== w) {
    el.classList.remove('tight');
    PEEK.h = el.offsetHeight;
    el.classList.add('tight');
    PEEK.ht = el.offsetHeight;
    PEEK.w = w;
  }
  const lo = tb.top + GAP;
  const s = peekSlot(peekGaps(lo, me.bottom, [...obs, ...soft]), PEEK.h, PEEK.ht, false) ??
    peekSlot(peekGaps(lo, me.bottom, obs), PEEK.h, PEEK.ht) ?? { bottom: me.bottom, tight: true, scale: MIN_SCALE };
  el.classList.toggle('tight', s.tight);
  // Skaliert wird zur Unterkante hin (transform-origin in pasch-peek.css), die Kante bleibt an der Lücke
  el.style.top = `${s.bottom - (s.tight ? PEEK.ht : PEEK.h)}px`;
  el.style.setProperty('--pk-scale', String(s.scale));
}

/** Einmal je Bild: noch offen? Inhalt neu, wenn sich der Block geändert hat, und Lage nachführen */
function tick(): void {
  PEEK.raf = 0;
  const v = App.view;
  const html = v && PEEK.pid && TOSS.pick === PEEK.pid ? peekHTML(v) : null;
  if (!v || !html) return closePeek();
  let el = document.getElementById('papeek');
  if (!el || html !== PEEK.html) {
    const fresh = !el;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const next = tpl.content.firstElementChild as HTMLElement;
    if (fresh) next.classList.add('in');
    if (el) el.replaceWith(next);
    else document.body.appendChild(next);
    el = next;
    PEEK.html = html;
    PEEK.w = 0;
  }
  place(el, v);
  PEEK.raf = requestAnimationFrame(tick);
}

/** Block dieser Person zeigen, solange die Wurfleiste für sie offen ist (aimAt in src/ui/events.ts) */
export function openPeek(pid: string): void {
  const v = App.view;
  if (PEEK.pid === pid && PEEK.raf) return;
  closePeek();
  PEEK.pid = pid;
  if (!v || !peekHTML(v)) return closePeek();
  say(`Block von ${nameOf(v, pid)}, ${ptsText(paPoints(v, pid))}`);
  tick();
}

export function closePeek(): void {
  cancelAnimationFrame(PEEK.raf);
  Object.assign(PEEK, { pid: null, raf: 0, html: '', w: 0 });
  document.getElementById('papeek')?.remove();
}
