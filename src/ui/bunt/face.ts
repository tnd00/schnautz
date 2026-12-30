/*
 * Bunt: Vorderseite der Karten am Web-Tisch, Kartenbild D des Users (30.12.2026), Maße aus der Vorlage karten.swift im
 * Raster 100 x 140. Gebaut wird nur aus eigenen Texten und der geprüften Kennung (OWN in src/ui/cards.ts). Farben und
 * Größe der Ecke setzt bunt.css.
 */
import { BU_COLORS, buKind, isBuCard } from '../../game/bunt-karten';
import type { BuColor } from '../../game/bunt-typen';
import type { Card } from '../../game/types';
import { buName } from '../../content/texts/bunt-namen';
import type { OwnFace } from '../cards';

/** Zeichen der Farbe, Mitte im Ursprung, 100 hoch: Flamme, Blitz, Blatt, Tropfen */
const SIGN: Readonly<Record<BuColor, string>> = {
  1: 'M-26-24C-30-10-34 0-34 14C-34 37-20 50 0 50C20 50 34 37 34 14C34 2 33-9 28-21C26-12 22-8 18-6C20-26 14-42 3-50C4-30-14-24-14-4C-20-8-25-14-26-24Z',
  2: 'M18-50L-32 8L-4 8L-18 50L34-14L6-14Z',
  3: 'M-34 46C-62-22-10-48 38-48C46 6 24 58-34 46Z',
  4: 'M0-50C8-28 35-8 35 15C35 61-35 61-35 15C-35-8-8-28 0-50Z',
};
const VEIN = 'M-31 42L16-20M-11 16L-14-8M-8 12L15 12';

/** Umrisse aus Bricolage Grotesque (800, Breite 90) wie in der Vorlage, Mitte im Ursprung, Ziffern 64 hoch */
const GLYPH: Readonly<Record<string, string>> = {
  0: 'M-.3 32Q-6 32-10.2 29.9Q-14.4 27.8-17.1 23.7Q-19.8 19.7-21.1 13.8Q-22.4 7.9-22.4 .4Q-22.4-10.3-19.9-17.5Q-17.5-24.7-12.5-28.4Q-7.5-32 .1-32Q7.7-32 12.7-28.4Q17.6-24.8 20-17.6Q22.4-10.5 22.4 0Q22.4 7.7 21 13.6Q19.6 19.5 16.9 23.6Q14.1 27.7 9.8 29.9Q5.5 32-.3 32ZM.1 20.4Q2.1 20.4 3.5 19.2Q4.9 18.1 5.7 15.7Q6.5 13.4 6.9 9.6Q7.2 5.9 7.2 .8Q7.2-6.3 6.5-10.9Q5.9-15.6 4.3-18Q2.7-20.3-.1-20.3Q-2.7-20.3-4.3-18.1Q-5.9-15.9-6.5-11.2Q-7.2-6.6-7.2 .8Q-7.2 5.9-6.8 9.6Q-6.5 13.3-5.6 15.7Q-4.7 18-3.3 19.2Q-2 20.4 .1 20.4Z',
  1: 'M-4 32L-4-10.5L-11.5-10.5L-11.5-24Q-7.8-24-5.3-25.6Q-2.9-27.2-2-32L11.5-32L11.5 32Z',
  2: 'M-21.1 32L-21.1 16.6L-1.7 1.6Q.3 0 1.8-1.7Q3.3-3.4 4.3-5.3Q5.3-7.1 5.9-9Q6.4-10.8 6.4-12.7Q6.4-15 5.6-16.5Q4.8-18.1 3.3-18.9Q1.9-19.7-.1-19.7Q-2.4-19.7-4-18.6Q-5.5-17.5-6.4-15.6Q-7.2-13.8-7.3-11.5Q-7.4-9.2-6.9-6.7L-21.4-8.1Q-22.5-15.6-20.2-20.9Q-17.9-26.3-12.6-29.1Q-7.4-32 .2-32Q7-32 11.8-29.7Q16.5-27.4 19-23.2Q21.5-19 21.5-13.4Q21.5-9 20.1-5.3Q18.7-1.6 16.4 1.5Q14.1 4.5 11.3 7Q8.5 9.6 5.5 11.7L-4.7 19.2L-4.7 19.6L21.7 19.4L21.7 32Z',
  3: 'M-.8 32Q-6.4 32-10.7 30.7Q-14.9 29.4-17.8 26.9Q-20.7 24.3-21.9 20.5Q-23.2 16.6-22.7 11.5L-8.7 9.3Q-8.9 11.7-8.5 13.8Q-8.2 15.8-7.1 17.3Q-6 18.8-4.4 19.6Q-2.7 20.4-.4 20.4Q1.9 20.4 3.6 19.6Q5.4 18.8 6.4 17Q7.4 15.3 7.4 12.6Q7.4 8.4 5.3 6Q3.3 3.5-1 2.4Q-5.3 1.4-12.1 1.6L-12.1-5.4L2.7-19.3L2.7-19.6L-20.4-19.6L-20.4-32L19.6-32L19.6-20.3L3.4-5.6L3.4-5.1Q10.2-4.6 14.4-2.1Q18.7 .4 20.8 4.4Q22.8 8.4 22.8 13.2Q22.8 19 20.2 23.2Q17.5 27.4 12.3 29.7Q7.1 32-.8 32Z',
  4: 'M-25 20.5L-25 5.9Q-21.1 .9-18.2-4.1Q-15.3-9.1-13.2-13.8Q-11.1-18.6-9.6-23.2Q-8.1-27.7-6.9-32L17.8-32L17.8 32L2.5 32L2.5-20.4L2.2-20.4Q.7-15.2-1.3-10.3Q-3.4-5.4-5.7-.9Q-8.1 3.5-10.8 7.5L-10.8 7.9L25 7.9L25 20.5Z',
  5: 'M-.9 32Q-8.3 32-13.1 29.8Q-17.9 27.5-20.1 23.3Q-22.4 19.1-22.1 13.2L-7.9 11.2Q-8 15.3-6.1 17.7Q-4.1 20.1-.7 20.1Q3.1 20.1 4.8 17.3Q6.6 14.4 6.6 9.1Q6.6 6.5 6.1 4.5Q5.7 2.5 4.9 1.1Q4.2-.3 3-1Q1.9-1.7 .3-1.7Q-.9-1.7-1.9-1.3Q-3-.8-3.8 0Q-4.6 .8-5.2 2Q-5.9 3.2-6.2 4.7L-21.4 4.7L-19.1-32L19.8-32L19.8-19.6L-6.4-19.6L-7.7 .4L-7.2 .4Q-6.1-5.6-3.1-8.9Q0-12.2 5.7-12.2Q11.1-12.2 14.8-9.4Q18.5-6.6 20.3-1.7Q22.2 3.2 22.2 9.6Q22.2 17.2 19.5 22.1Q16.9 27.1 11.8 29.6Q6.6 32-.9 32Z',
  6: 'M1.5 32Q-10.5 32-16.7 23.9Q-22.8 15.9-22.8 .7Q-22.8-10.3-19.8-17.5Q-16.7-24.8-11.2-28.4Q-5.7-32 1.5-32Q5.3-32 8.8-31Q12.4-30 15.1-27.6Q17.9-25.2 19.4-21.3Q20.8-17.4 20.4-11.6L6.4-10Q6.7-14 5.8-16.2Q4.9-18.3 3.5-19.2Q2.1-20 .6-20Q-1.6-20-3.3-18.5Q-4.9-16.9-6-14.2Q-7-11.5-7.5-8.1Q-8-4.7-8-1Q-8 1.2-7.8 3.8Q-7.7 6.4-7.4 8.5L-7 8.5Q-7 4-5.8 1Q-4.6-2-2.7-3.7Q-.7-5.5 1.6-6.2Q4-6.9 6.2-6.9Q10.8-6.9 14.5-4.9Q18.3-2.8 20.5 1.3Q22.8 5.3 22.8 11.2Q22.8 15 21.7 18.7Q20.6 22.4 18.1 25.4Q15.6 28.4 11.5 30.2Q7.4 32 1.5 32ZM1.4 20.4Q3 20.4 4.1 19.8Q5.3 19.1 6.2 17.9Q7.1 16.6 7.5 15.1Q8 13.5 8 11.8Q8 9.1 7.2 7.2Q6.4 5.2 4.9 4.1Q3.5 3 1.5 3Q-.4 3-1.9 4.2Q-3.5 5.3-4.3 7.3Q-5.1 9.3-5.1 12.1Q-5.1 13.9-4.7 15.4Q-4.2 17-3.4 18.1Q-2.6 19.2-1.4 19.8Q-.2 20.4 1.4 20.4Z',
  7: 'M-13.7 32Q-13.7 25.5-12.3 18.8Q-11 12-8.4 5.5Q-5.8-1.1-2.1-7.3Q1.7-13.4 6.5-18.8L6.5-19.3L-20.6-19.3L-20.6-32L20.6-32L20.6-19.4Q17.2-15.5 14.1-9.9Q10.9-4.2 8.4 2.7Q5.9 9.5 4.5 17Q3 24.4 3 32Z',
  8: 'M-.1 32Q-6.6 32-11.9 30.2Q-17.1 28.5-20.2 24.7Q-23.4 20.9-23.4 15Q-23.4 10.7-21.7 7.5Q-20 4.3-16.8 2.2Q-13.6 .2-9-.2L-9-.9L-.2-3.3L9-.9L9-.2Q13.4 .1 16.6 2.1Q19.8 4 21.6 7.2Q23.4 10.5 23.4 14.9Q23.4 20.9 20.2 24.6Q17.1 28.4 11.8 30.2Q6.5 32-.1 32ZM.2 20.2Q1.6 20.2 2.9 19.9Q4.3 19.5 5.5 18.7Q6.7 17.9 7.4 16.5Q8.1 15.1 8.1 12.8Q8.1 10.1 7 8.4Q6 6.7 4.1 6Q2.3 5.2 0 5.2Q-2.4 5.2-4.2 6Q-6 6.7-7 8.4Q-8 10-8 12.7Q-8 14.8-7.3 16.2Q-6.6 17.7-5.4 18.6Q-4.2 19.4-2.8 19.8Q-1.3 20.2 .2 20.2ZM0-5.5Q1.8-5.5 3.3-6.2Q4.7-7 5.5-8.6Q6.3-10.2 6.3-12.7Q6.3-14.8 5.7-16.2Q5.2-17.6 4.2-18.5Q3.3-19.3 2.2-19.7Q1-20.1-.1-20.1Q-1.6-20.1-3.1-19.4Q-4.5-18.7-5.4-17.1Q-6.3-15.5-6.3-12.8Q-6.3-10.2-5.5-8.6Q-4.6-7-3.2-6.2Q-1.8-5.5 0-5.5ZM-.2 3.3L-9-.1L-9-.9Q-13.3-1.7-16-3.4Q-18.8-5.1-20.1-8Q-21.4-10.8-21.4-14.8Q-21.4-21-18.5-24.8Q-15.6-28.6-10.8-30.3Q-5.9-32 0-32Q6.5-32 11.3-30.1Q16.1-28.2 18.7-24.4Q21.4-20.6 21.4-14.9Q21.4-9.2 18.6-5.7Q15.7-2.1 9-.9L9-.1Z',
  9: 'M-1.5 32Q-6.1 32-10 30.8Q-13.9 29.5-16.7 27Q-19.6 24.5-20.9 20.6Q-22.3 16.8-21.7 11.6L-7.8 10Q-7.9 12.8-7.4 14.7Q-6.8 16.6-5.8 17.8Q-4.8 19-3.5 19.5Q-2.2 20-.9 20Q1.5 20 3.2 18.8Q4.9 17.6 6.1 15.3Q7.2 13 7.8 9.9Q8.3 6.8 8.3 3.1Q8.3 1.6 8.2-.2Q8.1-2 8-4Q7.8-5.9 7.6-7.9L7-7.9Q7.1-3.7 6-.9Q4.9 1.9 2.9 3.7Q.9 5.4-1.5 6.1Q-3.9 6.9-6.5 6.9Q-10.8 6.9-14.6 4.8Q-18.4 2.7-20.7-1.4Q-23-5.5-23-11.4Q-23-15-21.8-18.7Q-20.7-22.3-18.2-25.3Q-15.7-28.3-11.6-30.2Q-7.5-32-1.5-32Q6.6-32 12.1-28.2Q17.5-24.3 20.2-17Q23-9.7 23 .5Q23 11.5 20 18.5Q17.1 25.4 11.6 28.7Q6.2 32-1.5 32ZM-1.5-3.1Q.6-3.1 2.2-4.2Q3.7-5.4 4.6-7.4Q5.4-9.5 5.4-12.1Q5.4-14.6 4.6-16.4Q3.8-18.3 2.3-19.4Q.8-20.5-1.3-20.5Q-2.9-20.5-4.1-19.8Q-5.4-19.1-6.3-17.9Q-7.2-16.7-7.6-15.1Q-8.1-13.6-8.1-11.9Q-8.1-9.3-7.3-7.3Q-6.4-5.3-5-4.2Q-3.5-3.1-1.5-3.1Z',
  '+2': 'M-23.1 16.2L-23.1-13.5L-12.9-13.5L-12.9 16.2ZM-32.5 6.1L-32.5-3.5L-3.5-3.5L-3.5 6.1ZM-4.1 27.3L-4.1 14.2L12.5 1.4Q14.2 0 15.5-1.5Q16.8-2.9 17.6-4.5Q18.5-6.1 18.9-7.7Q19.4-9.2 19.4-10.9Q19.4-12.8 18.7-14.1Q18-15.5 16.8-16.2Q15.5-16.8 13.8-16.8Q11.9-16.8 10.5-15.9Q9.2-15 8.5-13.4Q7.8-11.8 7.7-9.8Q7.6-7.9 8.1-5.8L-4.4-7Q-5.3-13.3-3.3-17.9Q-1.3-22.5 3.1-24.9Q7.6-27.3 14.1-27.3Q19.9-27.3 24-25.4Q28-23.4 30.1-19.8Q32.3-16.3 32.3-11.5Q32.3-7.7 31.1-4.5Q29.9-1.4 27.9 1.3Q26 3.9 23.6 6Q21.1 8.2 18.6 10L9.9 16.4L9.9 16.7L32.5 16.6L32.5 27.3Z',
  '+4': 'M-22.4 12.8L-22.4-11.4L-14-11.4L-14 12.8ZM-30 4.5L-30-3.2L-6.4-3.2L-6.4 4.5ZM-4.1 14L-4.1 4Q-1.4 .6 .5-2.8Q2.5-6.2 3.9-9.4Q5.4-12.7 6.4-15.8Q7.4-18.9 8.2-21.8L25.1-21.8L25.1 21.8L14.7 21.8L14.7-14L14.4-14Q13.4-10.4 12.1-7Q10.7-3.7 9.1-.6Q7.4 2.4 5.6 5.1L5.6 5.4L30 5.4L30 14Z',
};

const n = (v: number): number => Math.round(v * 100) / 100;
const at = (x: number, y: number, s: number, body: string, turn = 0): string =>
  `<g transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${turn})` : ''} scale(${n(s)})">${body}</g>`;
const path = (d: string, cls: string, w = 0): string =>
  `<path class="${cls}" d="${d}"${w ? ` stroke-width="${n(w)}"` : ''}/>`;
const dot = (x: number, y: number, r: number): string =>
  `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Zwei Pfeile im Kreis, Radius `r`, Strich `w`: Bögen und Spitzen */
function arrows(r: number, w: number): [arcs: string, tips: string] {
  let arcs = '';
  let tips = '';
  for (const a of [205, 25]) {
    const [s, e] = [a, a + 108].map((d) => (d * Math.PI) / 180);
    const [c, k] = [Math.cos(e), Math.sin(e)];
    const p = (t: number, o: number): string =>
      `${n(r * c - k * t * w + c * o * w)} ${n(r * k + c * t * w + k * o * w)}`;
    arcs += `M${n(r * Math.cos(s))} ${n(r * Math.sin(s))}A${r} ${r} 0 0 1 ${n(r * c)} ${n(r * k)}`;
    tips += `M${p(1.6, 0)}L${p(-0.2, 1.4)}L${p(-0.2, -1.4)}Z`;
  }
  return [arcs, tips];
}
/** Karte mit runden Ecken um `x` 0, `w` breit, `h` hoch, Unterkante bei `y` */
const rcard = (w: number, h: number, y: number): string => {
  const r = n(w * 0.2);
  return `M${n(-w / 2)} ${n(y - r)}V${n(y - h + r)}a${r} ${r} 0 0 1 ${r} ${-r}H${n(w / 2 - r)}a${r} ${r} 0 0 1 ${r} ${r}V${n(y - r)}a${r} ${r} 0 0 1 ${-r} ${r}H${n(r - w / 2)}a${r} ${r} 0 0 1 ${-r} ${-r}Z`;
};
/** „Alles weg“: ein Fächer, der nach unten auf den Stapel geht, 100 hoch, auf jeder Farbe weiß. Zeichnung von tisch */
function fan(edge: number): string {
  const card = [-34, 34, 0].map((a) => ({ a, d: a ? rcard(38, 72, 0) : rcard(40, 92, 12) }));
  const put = (i: number, cls: string, w = 0): string => at(0, 34, 1, path(card[i].d, cls, w), card[i].a);
  const gap = Math.max(5, edge * 0.7);
  return (
    [0, 1, 2].map((i) => put(i, 'ink', edge)).join('') +
    [0, 1, 2].map((i) => (i ? put(i, 'ink', gap) : '') + put(i, 'eye')).join('') +
    path('M0-24V20M-11 9L0 21L11 9', 'ink', 10)
  );
}
/** Wert um den Ursprung. `h` ist die Höhe der Ziffer, `edge` die Kontur in Tinte dahinter. Auf Gelb und blass steht er
 * ganz in Tinte, das regelt bunt.css über `o` (Kontur), `w` (Fläche) und `l` (Strich) */
function valueSVG(k: string, big: boolean): string {
  const edge = big ? 9 : 4;
  if (k === 's') {
    const [r, w] = big ? [25, 11] : [7.2, 3.4];
    const d = `${dot(0, 0, r)}M${n(-0.7 * r)} ${n(-0.7 * r)}L${n(0.7 * r)} ${n(0.7 * r)}`;
    return path(d, 'o', w + edge) + path(d, 'l', w);
  }
  if (k === 'r') {
    const [r, w] = big ? [24.5, 11] : [7.2, 3.4];
    const [arcs, tips] = arrows(r, w);
    return path(arcs, 'o', w + edge) + path(tips, 'o', edge) + path(arcs, 'l', w) + path(tips, 'w');
  }
  if (k === 'a') {
    const s = big ? 0.62 : 0.2;
    return at(big ? 0 : 0.5, 0, s, fan(edge / s));
  }
  // In der Ecke höchstens 18 hoch und 22 breit
  const s = big ? 1 : k === '+2' ? 22 / 65 : k === '+4' ? 22 / 60 : 18 / 64;
  const d = GLYPH[k];
  return at(
    0,
    0,
    s,
    `<path class="o" d="${d}" stroke-width="${n(edge / s)}" transform="translate(0 ${n(2.4 / s)})"/>` +
      path(d, 'o', edge / s) +
      path(d, 'w'),
  );
}
const leaf = (f: BuColor, w: number): string => (f === 3 ? path(VEIN, 'v', w) : '');
/** Vier Punkte in den vier Farben */
const dots = (r: number): string =>
  BU_COLORS.map((f, i) => {
    const d = dot((i % 2 ? 1.1 : -1.1) * r, (i > 1 ? 1.1 : -1.1) * r, n(r * 0.86));
    return path(d, 'rim', r * 0.5) + path(d, `c bk${f}`);
  }).join('');

/** Ein Zeichen mit Gesicht, gut gelaunt (Farbwahl) oder böse (+4) */
function figure(f: BuColor, angry: boolean): string {
  const [x, y, gap] = { 1: [0, 13, 12], 2: [1, -5, 9], 3: [-3, 0, 12], 4: [0, 11, 12] }[f];
  const r = f === 2 ? 7.5 : 9.5;
  let h = path(SIGN[f], 'rim', 19) + path(SIGN[f], 'ink', 9) + path(SIGN[f], `c bk${f}`);
  for (const v of [-1, 1]) {
    const [ex, px, py] = [x + v * gap, angry ? 0 : -v * 0.2 * r, (angry ? 0.2 : -0.3) * r];
    const eye = dot(ex, y, r);
    h += path(eye, 'ink', r * 0.5) + path(eye, 'eye') + path(dot(ex + px, y + py, n(r * 0.5)), 'pup');
    h += path(dot(ex + px - r * 0.16, y + py - r * 0.18, n(r * 0.17)), 'eye');
    if (angry)
      h += path(
        `M${n(ex + v * r * 1.15)} ${n(y - r * 1.75)}L${n(ex - v * r * 0.95)} ${n(y - r * 0.95)}`,
        'ink',
        r * 0.55,
      );
  }
  if (f === 2) return h;
  const m = angry
    ? `M${n(x - 7.25)} ${n(y + 21.6)}A8 8 0 0 1 ${n(x + 7.25)} ${n(y + 21.6)}`
    : `M${n(x + 7.25)} ${n(y + 16.4)}A8 8 0 0 1 ${n(x - 7.25)} ${n(y + 16.4)}`;
  return h + path(m, 'ink', 4.5);
}
const HAPPY =
  at(63, 37, 0.42, figure(1, false), 8) +
  at(29, 73, 0.42, figure(2, false), -8) +
  at(70, 78, 0.42, figure(3, false), 4) +
  at(47, 104, 0.42, figure(4, false), -4);
const ANGRY =
  at(21, 108, 0.27, figure(1, true), -8) +
  at(40, 112, 0.27, figure(2, true), -2) +
  at(79, 108, 0.27, figure(4, true), 8) +
  at(59, 112, 0.225, figure(3, true));

/** Zeichen einer Farbe, wo ihr Name daneben steht */
export const signHTML = (f: BuColor): string =>
  `<i class="busign" aria-hidden="true"><svg viewBox="-60 -60 120 120">${path(SIGN[f], 'rim', 19)}${path(SIGN[f], 'ink', 9)}${path(SIGN[f], `c bk${f}`)}${leaf(f, 6)}</svg></i>`;

/** Alles in der Karte außer dem Rand: Grund, große Mitte, Ecke. `bkv` und `bkz` schiebt und vergrößert bunt.css */
function bodyHTML(f: BuColor | undefined, k: string): string {
  if (!f) {
    const four = k === 'uw4';
    const corner = four ? at(3, -0.5, 1, valueSVG('+4', false)) : at(2, 3.5, 1, dots(5.2));
    return (
      `<g class="bkf">${four ? ANGRY : HAPPY}</g>` +
      (four ? `<g class="bkm">${at(58, 64, 1, valueSVG('+4', true))}</g>` : '') +
      `<g class="bkc"><g class="bkv">${corner}</g>${four ? `<g class="bkz">${at(2.5, -4.5, 1, dots(4.2))}</g>` : ''}</g>`
    );
  }
  const v = k[2] === 'p' ? '+2' : k[2];
  const [x, y] = v === 's' || v === 'r' ? [53, 83] : v === '+2' ? [52, 84] : v === 'a' ? [54, 84] : [57, 82];
  const back =
    v === '+2'
      ? at(63, 56, 0.98, path(SIGN[f], 't2')) + at(43, 82, 0.98, path(SIGN[f], 't'))
      : at(f === 3 ? 53 : 51, 77, f === 3 ? 0.98 : 1.06, path(SIGN[f], 't'));
  return (
    `<g class="bkf">${back}</g><g class="bkm">${at(x, y, 1, valueSVG(v, true))}</g>` +
    `<g class="bkc"><g class="bkv">${at(v === '+2' ? 1.5 : 0, 0, 1, valueSVG(v, false))}</g>` +
    `<g class="bkz">${at(0, 0, 0.19, path(SIGN[f], 'o', 4 / 0.19) + path(SIGN[f], 'w') + leaf(f, 7))}</g></g>`
  );
}
/** Jede der 58 Vorderseiten wird einmal gebaut, eine Hand mit 40 Karten zeichnet sie oft */
const cache = new Map<string, string>();

export function buFace(c: Card): OwnFace | null {
  if (!isBuCard(c)) return null;
  const { k, f } = buKind(c);
  let html = cache.get(k);
  if (!html) {
    html = `<svg class="bkp" viewBox="0 0 100 140" aria-hidden="true">${bodyHTML(f, k)}<rect class="rim" width="100" height="140" rx="14" stroke-width="12.5"/><rect class="ink" width="100" height="140" rx="14" stroke-width="4"/></svg>`;
    cache.set(k, html);
  }
  return { cls: `bk bk${f ?? 0}`, html, name: buName(c) };
}
