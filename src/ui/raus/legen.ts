/*
 * Rausschmiss: Maße des Bretts ans DOM bringen. Jeder Ort hat eine Klasse (lage in ./table.ts), hier entsteht dazu ein
 * Stylesheet aus brettPlan, neu nur bei anderer Größe oder anderer Runde. Inline-Stile an 80 Feldern füllten sonst bei
 * jedem Zeichnen den Stil-Speicher von WebKit.
 */
import { raFeld, raOf } from '../../game/raus';
import { App } from '../app';
import { brettPlan, type Pt } from './brett';
import { gedreht, ringOf } from './logic';

let blatt: CSSStyleSheet | null = null;
let auge: ResizeObserver | null = null;
let gelegt = '';

const px = (n: number): string => `${n.toFixed(1)}px`;
const an = (cls: string, p: Pt): string => `.${cls}{left:${px(p.x)};top:${px(p.y)}}`;

/** Wer am Brett sitzt, mit wie vielen Figuren und von welchem Platz aus gesehen */
function runde(): string {
  const S = App.view && raOf(App.view);
  return S ? `${S.P[S.ids[0]].length},${S.ids.join()},${App.me}` : '';
}

function neu(el: HTMLElement): void {
  const S = App.view && raOf(App.view);
  const brett = el.querySelector<HTMLElement>('.rabrett');
  if (!S || !brett) return;
  const [w, h] = [brett.clientWidth, brett.clientHeight];
  const key = `${w}|${h}|${runde()}`;
  if (!w || !h || key === gelegt) return;
  gelegt = key;
  const ein = S.ids.map((id) => gedreht(S, raFeld(S, id, S.W - 1)));
  const b = brettPlan(ringOf(S), ein, S.P[S.ids[0]].length, w, h);
  if (!blatt) {
    blatt = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, blatt];
  }
  const r = Math.min(b.frei.r, 74);
  blatt.replaceSync(
    [
      // Gleiches Gewicht wie die 0px in raus.css, dann gilt die spätere Regel
      `#table[data-game='raus'] .rabrett{--feld:${px(b.feld)};--figur:${px(b.figur)};--tipp:${px(b.tipp)};--becher:${px(2 * r)}}`,
      an('rabecher', b.frei),
      ...b.ring.map((p, i) => an(`ralr${i}`, p)),
      ...b.ziele.flatMap((z, q) => z.map((p, k) => an(`ralz${q}-${k}`, p))),
    ].join(''),
  );
}

/** Nach dem Schreiben der Mitte. Die erste Messung kommt vom Beobachter, noch vor dem ersten Bild */
export function raLegen(el: HTMLElement): void {
  auge ??= new ResizeObserver(() => neu(el));
  auge.observe(el);
  // Nur messen, wenn eine andere Runde am Brett sitzt, sonst erzwänge jedes Zeichnen ein Layout
  if (gelegt && !gelegt.endsWith(`|${runde()}`)) neu(el);
}
