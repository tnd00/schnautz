/*
 * Pasch: Block eines Gegners ansehen (Welle 2 „Pasch zum Anfassen“). Ein Tipp auf einen Gegner öffnet wie überall die
 * Wurfleiste (#tosspick, src/ui/toss.ts), bei Pasch liegt dazu dessen Block genau dort, wo mein offener Block läge:
 * der Tisch (./table.ts, paMe) zeichnet ihn statt meiner Zeilen in meinen Platz, mit derselben Lage wie mein Block,
 * auf kurzen Handys also als Bogen darüber. Die Knopfleiste bleibt frei. Er lebt genau so lange wie die Wurfleiste für
 * diese Person (TOSS.pick), jede Art, sie zu schließen, nimmt ihn mit. Nur lesbar: keine Aktionen, keine möglichen
 * Punkte, nur Eingetragenes mit dem Höchstwert je Feld (in Handschrift, eine Null durchgestrichen, Neues schreibt sich
 * hinein), das angesagte Feld (Mit Ansage), Bonus „39/63 · –/35“ und Summe. Fremd erkennbar am gestrichelten Rand und am Kopf
 * „Block von …“ mit Initiale und Punkten. Geöffnet wird er von aimAt in src/ui/events.ts (per import()).
 */
import '../../styles/table/pasch-peek.css';
import { PA_BONUS, PA_BONUS_AT, PA_UPPER } from '../../game/constants';
import type { View } from '../../game/types';
import { PA_FIELD_NAME } from '../../content/texts/common';
import { PA_UI } from '../../content/texts/pasch-say';
import { say } from '../a11y/say';
import { App } from '../app';
import { esc, num, reduceMotion } from '../dom';
import { nameOf, turnId } from '../helpers';
import { render } from '../render/index';
import { TOSS } from '../toss';
import { inkOf, paBonusState, paFields, paMax, paPoints, STRIKE } from './logic';
import { ink as inkSign } from '../ink';

/** Wessen Block gerade offen ist (nur auf diesem Gerät) */
export const PEEK = { pid: null as string | null, raf: 0 };

const ptsText = (n: number): string => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

/** Markup des fremden Blocks, null, wenn kein Gegner mit Block gewählt ist */
export function peekHTML(v: View): string | null {
  const pid = PEEK.pid;
  const card = pid && pid !== App.me && v.game === 'pasch' && v.phase === 'play' ? v.pa?.P[pid] : undefined;
  if (!pid || !card || !v.pa) return null;
  const name = nameOf(v, pid);
  const fs = paFields(v);
  // Dieselbe Ordnung wie mein Block, je Feld der Höchstwert zum Vergleichen, aber keine möglichen Punkte
  const xp = num(v.pa.x[pid]);
  // Mit Ansage: Das angesagte Feld der Person am Zug ist markiert
  const called = turnId(v) === pid ? v.pa.c : undefined;
  const row = (f: (typeof fs)[number]): string => {
    const x = card[f];
    const ink = x === undefined ? { cls: '', style: '' } : inkOf(pid, f);
    const cls = (x === undefined ? ' free' : x === 0 ? ' zero' : '') + (f === called ? ' called' : '') + ink.cls;
    const val =
      x === undefined
        ? `<span aria-hidden="true">&ndash;</span><span class="sr">${PA_UI.freeTo} </span>`
        : `<span class="phand">${num(x)}</span>`;
    // Weitere Pasche klein am Feld Pasch, wie im eigenen Block
    const more = f === 'pasch' && xp ? ` <small><span class="sr">${PA_UI.moreSr} </span>+${xp}</small>` : '';
    const mark =
      f === called
        ? `<i class="pcallmk" aria-hidden="true">${inkSign('mega')}</i><span class="sr">${PA_UI.calledSr} </span>`
        : '';
    return (
      `<div class="pkrow${cls}"${ink.style}><span>${mark}${PA_FIELD_NAME[f]}${more}</span>` +
      `<b>${val}<small>/${paMax(f)}</small></b>${x === 0 ? STRIKE : ''}</div>`
    );
  };
  const { up, got } = paBonusState(v, pid);
  const bonus =
    `<div class="pkrow bonus"><span>Bonus <small>${num(up)}/${PA_BONUS_AT}</small></span>` +
    `<b>${got ? `<span class="phand">${PA_BONUS}</span>` : '–'}<small>/${PA_BONUS}</small></b></div>`;
  const total = num(paPoints(v, pid));
  return (
    `<section id="papeek" class="papeek" aria-label="${esc(PA_UI.peekSay(name))}">` +
    `<header class="pkhead"><span class="pkav" aria-hidden="true">${esc(name.charAt(0).toUpperCase())}</span>` +
    `<span class="pkname">${PA_UI.blockOf(`<b>${esc(name)}</b>`)}</span>` +
    `<b class="pksum" aria-label="${esc(ptsText(total))}">${total}</b></header>` +
    `<div class="pkgrid"><div class="pkcol">${fs
      .filter((f) => PA_UPPER.includes(f))
      .map(row)
      .join('')}${bonus}</div>` +
    `<div class="pkcol">${fs
      .filter((f) => !PA_UPPER.includes(f))
      .map(row)
      .join('')}</div></div></section>`
  );
}

/** Nur neu zeichnen, ohne dass etwas erneut hereinfliegt */
function redraw(): void {
  App.anim = {};
  render();
}

/** Einmal je Bild: Schließt die Wurfleiste oder wechselt sie die Person, geht der Block mit */
function tick(): void {
  PEEK.raf = 0;
  if (!PEEK.pid) return;
  if (TOSS.pick !== PEEK.pid || App.view?.game !== 'pasch') return closePeek();
  PEEK.raf = requestAnimationFrame(tick);
}

/** Block dieser Person zeigen, solange die Wurfleiste für sie offen ist (aimAt in src/ui/events.ts) */
export function openPeek(pid: string): void {
  const v = App.view;
  if (PEEK.pid === pid && PEEK.raf) return;
  cancelAnimationFrame(PEEK.raf);
  PEEK.pid = pid;
  if (!v || !peekHTML(v)) return closePeek();
  say(`${PA_UI.blockOf(nameOf(v, pid))}, ${ptsText(paPoints(v, pid))}`);
  redraw();
  // Hinlegen wie einen Zettel, nur beim Öffnen, nicht bei jedem Neuzeichnen
  if (!reduceMotion())
    document.getElementById('papeek')?.animate(
      [
        { opacity: 0, transform: 'translateY(12px) scale(.97)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 200,
        easing: 'cubic-bezier(.2,.8,.2,1)',
      },
    );
  PEEK.raf = requestAnimationFrame(tick);
}

export function closePeek(): void {
  cancelAnimationFrame(PEEK.raf);
  const was = PEEK.pid;
  Object.assign(PEEK, { pid: null, raf: 0 });
  if (was && document.getElementById('papeek')) redraw();
}
