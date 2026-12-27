/* Rommé: Karten am Web-Tisch samt Joker, den cardHTML nicht kennt (ohne Farbe und Wert), und Größe der Figuren im Feld */
import { isJoker } from '../../game/romme';
import type { RoFig } from '../../game/romme-typen';
import type { Card } from '../../game/types';
import { cardHTML } from '../cards';
import type { CardOpts } from '../table/types';
import { roName } from './logic';

const JOKER =
  '<span class="ix"><span>★</span></span><span class="rojok">★</span><span class="ix br"><span>★</span></span>';

/** Eine offene Karte. Den Joker zeichnet dieselbe Hülle, sonst wäre er ein Rücken */
export function roCard(c: Card, o: CardOpts, f?: RoFig): string {
  if (!isJoker(c)) return cardHTML(c, o);
  return cardHTML(null, { ...o, backName: roName(c, f), extra: JOKER + (o.extra ?? '') }).replace(
    'card back',
    'card joker',
  );
}

/** So viel jeder Karte schaut in einer Figur heraus, Lücken zwischen Figuren und Zeilen, alles in Kartenbreiten */
export const STEP = 0.62;
export const GAP_X = 0.4;
export const GAP_Y = 0.24;
const MIN_W = 12;

/**
 * Größte Kartenbreite, mit der alle Figuren ins Feld passen, und ihre Zeilen. Jede Figur geht in die erste Zeile, in der
 * sie Platz hat, so bleibt die Reihenfolge fast stehen und lange Reihen reißen keine Löcher
 */
export function fitFigs(ns: readonly number[], W: number, H: number, max: number): { w: number; rows: number[][] } {
  for (let w = Math.floor(max); ; w--) {
    const free: number[] = [];
    const rows: number[][] = [];
    ns.forEach((n, i) => {
      const b = w * (1 + STEP * (n - 1));
      let r = free.findIndex((x) => x >= b + GAP_X * w);
      if (r < 0) {
        r = rows.push([]) - 1;
        free.push(W + GAP_X * w);
      }
      rows[r].push(i);
      free[r] -= b + GAP_X * w;
    });
    const high = rows.length * w * 1.4 + (rows.length - 1) * GAP_Y * w;
    if ((high <= H && free.every((x) => x >= -0.5)) || w <= MIN_W) return { w: Math.max(w, MIN_W), rows };
  }
}

/** Nach dem Zeichnen: Karten im Feld so groß wie möglich, jede Figur in ihre Zeile */
export function fitField(): void {
  const el = document.querySelector<HTMLElement>('#center .rofigs');
  if (!el) return;
  // Nach der Kennung, denn beim zweiten Einpassen stehen sie schon in Zeilen
  const figs = Array.from(el.querySelectorAll<HTMLElement>('.rofig')).sort(
    (a, b) => Number(a.dataset.f) - Number(b.dataset.f),
  );
  if (!figs.length) return;
  const ns = figs.map((f) => Number(f.dataset.n));
  const { w, rows } = fitFigs(ns, el.clientWidth, el.clientHeight, el.clientWidth > 600 ? 64 : 46);
  el.style.setProperty('--fw', `${w}px`);
  const focus = document.activeElement;
  el.replaceChildren(
    ...rows.map((r) => {
      const row = document.createElement('div');
      row.className = 'rorow';
      row.append(...r.map((i) => figs[i]));
      return row;
    }),
  );
  // Umhängen nimmt den Fokus weg
  if (focus instanceof HTMLElement && el.contains(focus)) focus.focus({ preventScroll: true });
}
