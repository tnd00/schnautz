/*
 * Bogen „Melden oder blockieren“ an jedem Tisch (2.16, privat seit W88) in #modal. Dazu das Melden mit Grund, das auch die Liste
 * offener Tische nutzt (src/open/tables.ts). Blockieren merkt sich nur dieses Gerät (src/open/blocked.ts).
 */
import '../styles/open.css';
import type { Player } from '../game/types';
import { BRIDGE_TEXT } from '../content/texts/ui-core';
import { doAct } from '../net/dispatch';
import { report } from '../net/directory';
import { App } from '../ui/app';
import { sheetHTML } from '../ui/dialog';
import { $, $opt, esc } from '../ui/dom';
import { toast } from '../ui/feedback';
import { blockDh, isBlocked } from './blocked';

export type Grund = 'name' | 'verhalten' | 'spam';
const WHY: readonly [Grund, string][] = [
  ['name', 'Name'],
  ['verhalten', 'Verhalten'],
  ['spam', 'Spam'],
];
const THANKS = 'Danke, wir schauen es uns an.';
const ISSUES = 'https://github.com/tnd00/schnautz/issues';

/** Knopf „Melden“ samt zugeklappter Auswahl des Grunds. Steht in einer Zeile .orow */
export const reportHTML = (name: string): string =>
  `<button type="button" class="ob" data-o="rep" aria-expanded="false" aria-label="${esc(name)} melden">Melden</button>` +
  `<div class="owhy" role="group" aria-label="Grund der Meldung" hidden>` +
  WHY.map(([g, t]) => `<button type="button" class="ob" data-why="${g}">${t}</button>`).join('') +
  '</div>';

/** Tipp auf „Melden“ oder einen Grund. Liefert true, wenn der Tipp dazu gehörte. */
export function reportTap(b: HTMLElement, send: (row: HTMLElement, g: Grund) => ReturnType<typeof report>): boolean {
  const row = b.closest<HTMLElement>('.orow');
  const box = row?.querySelector<HTMLElement>('.owhy');
  if (!row || !box) return false;
  const rep = row.querySelector<HTMLElement>('[data-o="rep"]');
  if (b.dataset.o === 'rep') {
    box.hidden = !box.hidden;
    b.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) box.querySelector<HTMLElement>('button')?.focus();
    return true;
  }
  const g = WHY.find(([w]) => w === b.dataset.why)?.[0];
  if (!g) return false;
  box.hidden = true;
  rep?.setAttribute('aria-expanded', 'false');
  rep?.focus();
  void send(row, g)
    .catch(() => false)
    .then((ok) => toast(ok ? THANKS : ok === null ? BRIDGE_TEXT.reportMany : BRIDGE_TEXT.again));
  return true;
}

/** Alle anderen Menschen am Tisch, ohne dich und ohne KI. Wer gegangen ist, bleibt meldbar (Platz mit KI und dh) */
const others = (): Player[] =>
  (App.view?.players ?? []).filter((p) => p.id !== App.me && (!p.bot || (p.left && !!p.dh)));

function rowHTML(p: Player): string {
  const done = isBlocked(p.dh);
  const off = done || !p.dh;
  return (
    `<div class="rrow orow" data-id="${esc(p.id)}"><span class="rt oname">${esc(p.name)}</span>` +
    `<span class="oacts">${reportHTML(p.name)}` +
    `<button type="button" class="ob" data-o="block"${off ? ' aria-disabled="true"' : ''}>` +
    `${done ? 'Blockiert' : 'Blockieren'}</button></span></div>`
  );
}

function bodyHTML(): string {
  const list = others();
  if (!list.length) return '<p class="oempty">Außer dir sitzen hier nur KIs.</p>';
  const v = App.view;
  const note =
    App.role === 'host' && v && v.phase !== 'lobby'
      ? '<p class="onote">Rauswerfen geht erst wieder in der Lobby.</p>'
      : '';
  return `<div class="rlist olist">${list.map(rowHTML).join('')}</div>${note}`;
}

function block(b: HTMLElement, p: Player): void {
  if (isBlocked(p.dh)) return void toast(`${p.name} ist schon blockiert.`);
  if (!p.dh) return void toast(`${p.name} lässt sich hier nicht blockieren, das Gerät ist unbekannt.`);
  blockDh(p.dh, p.name);
  b.textContent = 'Blockiert';
  b.setAttribute('aria-disabled', 'true');
  toast(`Von ${p.name} siehst du keine Sprüche und Reaktionen mehr.`);
  // Als Gastgeber in der Lobby fliegt der Platz gleich raus, der Wächter lässt das Gerät nicht wieder rein
  if (App.role === 'host' && App.view?.phase === 'lobby' && !p.bot) {
    doAct({ type: 'kick', id: p.id });
    b.closest('.orow')?.remove();
    const list = $opt('#modal .oreport .olist');
    if (list && !list.children.length) list.outerHTML = '<p class="oempty">Außer dir sitzen hier nur KIs.</p>';
  }
}

export function openReport(): void {
  $('#menu').hidden = true;
  const box = $opt('#modal');
  if (!box) return;
  const foot = `<p class="ofoot"><a href="${ISSUES}" target="_blank" rel="noopener">Problem melden auf GitHub</a></p>`;
  box.innerHTML = sheetHTML({ kind: 'gset open oreport', title: 'Melden oder blockieren', body: bodyHTML() + foot });
  const paper = $opt('#modal .paper.oreport');
  paper?.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button.ob') : null;
    if (!b) return;
    const p = others().find((x) => x.id === b.closest<HTMLElement>('.orow')?.dataset.id);
    if (!p) return;
    if (b.dataset.o === 'block') return block(b, p);
    reportTap(b, (_row, g) => report(App.code, p.name, g, p.dh));
  });
}
