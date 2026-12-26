/*
 * Würfelflug (Pasch), so nah am echten Tisch wie möglich. Halten, Wischen und Schütteln am Becher stehen in ./cup.ts.
 *
 * Beim Werfer fliegen die Würfel sofort los (`PEND`) und landen, sobald die Ansicht des Gastgebers die Augen bringt,
 * bei einer Ablehnung rollen sie zurück in den Becher. Bei allen anderen kommen sie vom Platz des Werfers mit derselben
 * Bahn aus `fl` und Lognummer (`flyIn`, aufgerufen aus paFlights in ./fx.ts). Fliegende Würfel sind 3D-Würfel aus CSS
 * in der Ebene #pafly, der liegende Würfel am Tisch bleibt bis zur Landung unsichtbar (`PA.air`).
 */
import { PA_SAY } from '../../content/texts/pasch-say';
import { PA_DICE } from '../../game/constants';
import type { Action, LogEntry, PaFling, View } from '../../game/types';
import { ffwdAt } from '../../game/view';
import { haptic } from '../a11y/haptic';
import { App, seesFall, watch as app } from '../app';
import { reduceMotion } from '../dom';
import { calm } from '../prefs';
import { sfx } from '../sound';
import { whyText } from '../table/hand';
import { cupPt, layer, mid, registerCup, resetCup, shakeFree, trayPt } from './cup';
import {
  cubeTurn,
  flightMs,
  flightPath,
  IMPACT,
  paDropOf,
  pipsHTML,
  rng32,
  rollbackDue,
  spotsFor,
  TAP_FLING,
  type Pt,
} from './dice3d';
import { skinAttr, skinOf } from './skin';
import { heldIdx, openRows, PA, paWhy } from './table';

export {
  cupAte,
  cupShake as paShake,
  cupSlide,
  cupWiggle,
  initCup as initThrow,
  isShaking,
  stopShake,
  throwCup as throwDice,
} from './cup';

type RollLog = Extract<LogEntry, { k: 'paroll' }>;
const NOOP = (): void => undefined;
const ALL = Array.from({ length: PA_DICE }, (_, i) => i);

/** Ein Würfel fällt vom Tisch: so lange kullert er hinunter, und nach dieser Pause fliegt er neu */
const FALL_MS = 520;
const AGAIN_MS = 120;
/** Würfel, die in diesem Wurf geflogen sind */
const flown = (e: RollLog): number[] => (e.s || e.o ? ALL : ALL.filter((i) => !e.h?.includes(i)));

/** Welcher Würfel dieses Wurfs vom Tisch fällt, null ohne. Nur aus der Schale, nicht in die Zeilen des Anwürfelns */
export const fallsAt = (v: View | null, e: RollLog): number | null =>
  v?.phase === 'play' && seesFall() && !openRows(v) ? paDropOf(e, v.rules.pa, ffwdAt(v.log) >= 0) : null;

/** So lange fliegt der Wurf ohne den Würfel, der vom Tisch fällt */
export const flugMs = (e: RollLog): number => flightMs(e.fl?.v ?? TAP_FLING.v, flown(e).length - 1);
/** So lange fliegt dieser Wurf, bis der letzte geworfene Würfel liegt, auch der vom Tisch gefallene */
export function rollMs(e: RollLog): number {
  const i = fallsAt(App.view, e);
  const v = e.fl?.v ?? TAP_FLING.v;
  if (i === null) return flugMs(e);
  return Math.max(flugMs(e), flightMs(v, flown(e).indexOf(i)) + FALL_MS + AGAIN_MS + flightMs(v, 0));
}
/**
 * So lange fliegt der Wurf als Kino in der App (W78). Der Web-Tisch darunter ist ruhig und ließe ihn sofort landen,
 * Punkte und Meldung kämen dann vor den Würfeln. 0 im Browser und mit „Ruhig“.
 */
export const appFlight = (e: RollLog): number => (app.scene?.('pasch') && !calm() ? rollMs(e) : 0);

/** Wurf mit meinen gehaltenen Würfeln als `keep`, wie bisher der Knopf „Würfeln“ */
export function rollAct(v: View, fl?: PaFling): Action {
  const P = v.pa;
  return { type: 'paroll', ...(P && P.roll > 0 ? { keep: heldIdx(v) } : {}), ...(fl ? { fl } : {}) };
}

const unit = (p: Pt): Pt => {
  const l = Math.hypot(p.x, p.y) || 1;
  return { x: p.x / l, y: p.y / l };
};

/** Würfelgröße am Tisch (px), aus der Wurfzone (6,4 Würfel breit) */
function dieSize(): number {
  const d = document.querySelector<HTMLElement>('#center .ptray .pdie');
  if (d?.offsetWidth) return d.offsetWidth;
  const t = document.querySelector<HTMLElement>('#center .ptray');
  return t?.offsetWidth ? t.offsetWidth / 6.4 : 48;
}

/** Wo ein Wurf herkommt: mein Becher oder die Kachel des Werfers, im Karussell außerhalb der obere Rand */
function originOf(pid: string | undefined): { at: Pt; s0: number } {
  if (!pid || pid === App.me) return { at: cupPt(), s0: 0.6 };
  const tile = document.querySelector(`#opps .opp[data-pid="${CSS.escape(pid)}"]`);
  const r = tile?.getBoundingClientRect();
  if (r && r.width && r.right > 0 && r.left < innerWidth)
    return { at: { x: r.left + r.width / 2, y: r.bottom }, s0: 0.45 };
  return { at: { x: innerWidth / 2, y: 0 }, s0: 0.45 };
}

/** Sechs Seiten eines fliegenden Würfels, mit der Würfel-Kosmetik `w` des Werfers (./skin.ts) */
const faces = (w: string): string =>
  [1, 2, 3, 4, 5, 6].map((n) => `<span class="pdie pf f${n}"${skinAttr(w, n)}>${pipsHTML(n)}</span>`).join('');

/**
 * Würfelgröße für die ganze Ebene. Am einzelnen Würfel gesetzt bekämen seine Seiten und Augen bei jedem Flug einen neuen
 * Stil, auch bei gleicher Größe, und WebKit merkt sich jeden davon (siehe pasch.css)
 */
function sizeCubes(size: number): void {
  const s = `${Math.round(size)}px`;
  const { style } = layer();
  if (style.getPropertyValue('--s') !== s) style.setProperty('--s', s);
}

function cube(size: number, w: string): HTMLElement {
  sizeCubes(size);
  const el = document.createElement('div');
  el.className = 'pfly';
  el.innerHTML = `<div class="pcube">${faces(w)}</div>`;
  layer().append(el);
  return el;
}

/** Liegender Würfel am Tisch wieder zeigen */
function show(i: number): void {
  PA.air.delete(i);
  document.querySelector(`#center .ptray .pdie[data-i="${i}"]`)?.classList.remove('air');
}

/** Liegende Würfel verstecken, solange sie fliegen (oder im Becher sind) */
function hide(idx: readonly number[]): void {
  idx.forEach((i) => {
    PA.air.add(i);
    document.querySelector(`#center .ptray .pdie[data-i="${i}"]`)?.classList.add('air');
  });
}

interface Fly {
  from: Pt;
  to: Pt;
  fwd: Pt;
  fl: PaFling;
  n: number;
  z: number;
  dur: number;
  seed: number;
  s0: number;
  size: number;
}

/** Ein Würfel fliegt seine Bahn, rollt nach dem Aufschlag auf die richtige Seite und liegt dann still */
function flyCube(el: HTMLElement, f: Fly, onImpact: () => void, done: () => void): void {
  const h = f.size / 2;
  const path = flightPath(f.from, f.to, f.fwd, f.fl, f.s0);
  const r = rng32(f.seed);
  const spin = (): number => (2 + Math.floor(r() * 2)) * 360 * (r() < 0.5 ? -1 : 1);
  const roll = r() < 0.5;
  const tip = (r() < 0.5 ? -1 : 1) * 90;
  const move = el.animate(
    path.map((p) => ({ offset: p.o, transform: `translate(${p.x - h}px, ${p.y - h}px) scale(${p.s.toFixed(3)})` })),
    { duration: f.dur, easing: 'linear', fill: 'forwards' },
  );
  const inner = el.firstElementChild as HTMLElement | null;
  inner?.animate(
    [
      { offset: 0, transform: cubeTurn(f.n, f.z + (r() * 2 - 1) * 200, spin(), spin()) },
      // Beim Aufschlag fehlt noch eine Vierteldrehung, er kippt danach auf seine Seite
      { offset: IMPACT, transform: cubeTurn(f.n, f.z + (r() * 2 - 1) * 20, roll ? tip : 0, roll ? 0 : tip) },
      { offset: 1, transform: cubeTurn(f.n, f.z) },
    ],
    { duration: f.dur, easing: 'cubic-bezier(.25,.6,.35,1)', fill: 'forwards' },
  );
  const hit = setTimeout(onImpact, f.dur * IMPACT);
  move.onfinish = () => {
    el.remove();
    done();
  };
  move.oncancel = () => clearTimeout(hit);
}

/** Klänge und Stöße beim Aufschlag: jeder Würfel einmal, eigene Würfe vibrieren bei den ersten zwei */
function impact(mine: boolean, k: number): void {
  sfx('land', (mine ? 0.9 : 0.6) * (k ? 0.75 : 1));
  if (mine && k < 2) haptic('small');
}

/** Mein Wurf, bevor die Antwort da ist */
let PEND: {
  t: number;
  fl: PaFling;
  fwd: Pt;
  ghosts: Map<number, HTMLElement>;
  size: number;
  v: View;
} | null = null;

/** Die Würfel verlassen meinen Becher sofort, taumeln Richtung Mitte und warten auf die Augen */
function launch(v: View, fl: PaFling): void {
  const idx = v.pa?.s ? ALL : ALL.filter((i) => !heldIdx(v).includes(i) || (v.pa?.roll ?? 0) === 0);
  hide(idx);
  if (reduceMotion()) return;
  const size = dieSize();
  const from = cupPt();
  const c = trayPt();
  const fwd = unit({ x: c.x - from.x, y: c.y - from.y });
  const a = (fl.a * Math.PI) / 180;
  const dir = { x: fwd.x * Math.cos(a) - fwd.y * Math.sin(a), y: fwd.y * Math.cos(a) + fwd.x * Math.sin(a) };
  const ghosts = new Map<number, HTMLElement>();
  const w = skinOf(v, App.me);
  idx.forEach((i, k) => {
    const el = cube(size, w);
    const reach = Math.hypot(c.x - from.x, c.y - from.y) * (0.55 + fl.v / 400);
    const side = (k - (idx.length - 1) / 2) * size * 0.7;
    const to = { x: from.x + dir.x * reach - dir.y * side, y: from.y + dir.y * reach + dir.x * side };
    el.animate(
      [
        { transform: `translate(${from.x - size / 2}px, ${from.y - size / 2}px) scale(.6)` },
        { transform: `translate(${to.x - size / 2}px, ${to.y - size / 2}px) scale(1.25)` },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
    );
    el.firstElementChild?.animate(
      [
        { transform: 'rotateX(0deg) rotateY(0deg)' },
        { transform: `rotateX(${k % 2 ? 360 : -360}deg) rotateY(720deg)` },
      ],
      // Länger als jedes Warten (rollbackDue), aber mit Ende, sonst gibt freeAnimations sie nie frei
      { duration: 520 + k * 40, iterations: 10 },
    );
    ghosts.set(i, el);
  });
  PEND = { t: performance.now(), fl, fwd, ghosts, size, v };
}

/** Ablehnung oder keine Antwort: Die Würfel rollen zurück in den Becher */
function rollback(): void {
  const p = PEND;
  PEND = null;
  shakeFree();
  const home = cupPt();
  p?.ghosts.forEach((el) => {
    const r = el.getBoundingClientRect();
    const h = p.size / 2;
    el.getAnimations().forEach((a) => a.cancel());
    const back = el.animate(
      [
        { transform: `translate(${r.left + r.width / 2 - h}px, ${r.top + r.height / 2 - h}px) scale(1)` },
        { transform: `translate(${home.x - h}px, ${home.y - h}px) scale(.4)`, opacity: 0 },
      ],
      { duration: 320, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' },
    );
    back.onfinish = () => el.remove();
  });
  [...PA.air].forEach(show);
}

/** Wartet auf die Antwort des Gastgebers: Landung macht flyIn, Ablehnung oder keine Antwort rollt zurück */
function watch(): void {
  const tick = (): void => {
    if (!PEND) return;
    const v = App.view;
    const moved = v !== PEND.v;
    const blocked = moved && (!v || v.game !== 'pasch' || !!paWhy(v, rollAct(v)));
    if (rollbackDue({ age: performance.now() - PEND.t, busy: App.busy, moved, blocked })) return rollback();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Wohin ein Würfel vom Tisch kullert: zur näheren Seite über den Rand der Tischfläche, gerade noch zu sehen. Zur
 * Seite, weil oben die Gegner und unten die Bank liegen.
 */
function overEdge(to: Pt, size: number): { at: Pt; dir: Pt } {
  const box = (
    document.querySelector('#center .pamid') ?? document.querySelector('#center .ptray')
  )?.getBoundingClientRect();
  const c = box?.width ? mid(box) : trayPt();
  const side = to.x < c.x ? -1 : 1;
  const dir = unit({ x: side, y: Math.max(-0.35, Math.min(0.35, (to.y - c.y) / (size * 4))) });
  const h = size / 2;
  const x = box?.width ? (side < 0 ? box.left : box.right) + side * size * 0.15 : to.x + side * size * 3;
  return { at: { x: Math.max(h, Math.min(innerWidth - h, x)), y: to.y + dir.y * Math.abs(x - to.x) }, dir };
}

/** Ein Würfel liegt über dem Rand und fällt vom Tisch: kippt, wird kleiner und ist weg, mit Klang */
function fallOff(at: Pt, dir: Pt, n: number, z: number, size: number, mine: boolean, w: string): number {
  const el = cube(size, w);
  const h = size / 2;
  const turn = cubeTurn(n, z);
  (el.firstElementChild as HTMLElement | null)?.animate(
    [
      { transform: turn },
      { transform: `${turn} rotateX(${dir.y > 0 ? -160 : 160}deg) rotateY(${dir.x > 0 ? 120 : -120}deg)` },
    ],
    { duration: FALL_MS, easing: 'ease-in', fill: 'forwards' },
  );
  const fall = el.animate(
    [
      { transform: `translate(${at.x - h}px, ${at.y - h}px) scale(1)`, opacity: 1 },
      {
        transform: `translate(${at.x + dir.x * size * 0.9 - h}px, ${at.y + dir.y * size * 0.9 + size * 0.6 - h}px) scale(.45)`,
        opacity: 0,
      },
    ],
    { duration: FALL_MS, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' },
  );
  fall.onfinish = () => el.remove();
  sfx('dieoff', mine ? 0.9 : 0.7);
  return FALL_MS;
}

/**
 * Würfe einer Ansicht fliegen ein (paFlights): mein eigener landet aus der Luft, fremde kommen vom Platz des Werfers.
 * Gehaltene bleiben liegen. Ohne Bewegung erscheinen die Würfel nur, mit einem Aufschlag. Selten fällt einer vom
 * Tisch (paDropOf) und wird gleich neu geworfen, bei allen gleich.
 */
export function flyIn(v: View, e: RollLog, done: () => void = NOOP): void {
  const idx = flown(e);
  const mine = e.p === App.me;
  const w = skinOf(v, e.p);
  const els = idx.map((i) => document.querySelector<HTMLElement>(`#center .ptray .pdie[data-i="${i}"]`));
  const p = mine ? PEND : null;
  PEND = null;
  // Liegen meine Würfel, endet die Sperre gegen Nachwerfen beim Schütteln
  const fin = mine ? (): void => (shakeFree(), done()) : done;
  if (reduceMotion()) {
    p?.ghosts.forEach((g) => g.remove());
    [...PA.air].forEach(show);
    // Am nativen Tisch sieht es niemand, und WebKit hielte jede dieser Animationen samt Würfel im Speicher
    if (!app.scene?.('pasch')) els.forEach((el) => el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }));
    const ms = appFlight(e);
    if (!ms) {
      impact(mine, 0);
      fin();
      return;
    }
    // Auch beim Anwürfeln und Stechen, dort wartet die Summe
    PA.land = true;
    // Jeder Würfel schlägt für sich auf, der vom Tisch gefallene am Ende noch einmal
    const at = (i: number, f: () => void): unknown => setTimeout(f, i);
    const s = e.fl?.v ?? TAP_FLING.v;
    const fall = fallsAt(v, e);
    idx.forEach((i, k) => {
      at(flightMs(s, k) * IMPACT, () => impact(mine, k));
      if (i !== fall) return;
      at(flightMs(s, k), () => sfx('dieoff', mine ? 0.9 : 0.7));
      at(ms - flightMs(s, 0) * (1 - IMPACT), () => impact(mine, 0));
    });
    at(ms, fin);
    return;
  }
  const fl = e.fl ?? p?.fl ?? TAP_FLING;
  const spots = spotsFor(e.n ?? 0);
  const size = dieSize();
  const o = originOf(e.p);
  const c = trayPt();
  const fwd = p?.fwd ?? unit({ x: c.x - o.at.x, y: c.y - o.at.y });
  const late = p ? performance.now() - p.t : 0;
  // Stechen und Anwürfeln: Die Summe steht erst da, wenn alle Würfel liegen
  const chip =
    e.s || e.o ? document.querySelector(`#center .pstichs .pstich[data-pid="${CSS.escape(e.p ?? '')}"] b`) : null;
  const sum = chip?.textContent ?? '';
  if (chip) chip.textContent = '…';
  const drop = fallsAt(v, e);
  let left = idx.length;
  if (!left) fin();
  const landed = (i: number): void => {
    show(i);
    if (--left) return;
    if (chip?.isConnected) chip.textContent = sum;
    fin();
  };
  idx.forEach((i, k) => {
    const el = els[k];
    const ghost = p?.ghosts.get(i);
    p?.ghosts.delete(i);
    if (!el) {
      ghost?.remove();
      landed(i);
      return;
    }
    hide([i]);
    let from = o.at;
    let s0 = o.s0;
    if (ghost && late > 60) {
      // Schon unterwegs: ab der Stelle in der Luft weiter
      const r = ghost.getBoundingClientRect();
      from = mid(r);
      s0 = 1.15;
    }
    ghost?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    const fly = ghost ?? cube(size, w);
    sizeCubes(size);
    const full = flightMs(fl.v, k);
    const f: Fly = {
      from,
      to: mid(el.getBoundingClientRect()),
      fwd,
      fl,
      n: e.d[i] || 1,
      z: spots[i].r,
      dur: ghost && late > 60 ? Math.max(380, full - late) : full,
      seed: (e.n ?? 0) * 8 + i,
      s0,
      size,
    };
    if (i !== drop) {
      flyCube(
        fly,
        f,
        () => impact(mine, k),
        () => landed(i),
      );
      return;
    }
    // Vom Tisch: erst über den Rand, dann fällt er runter, der Werfer wirft ihn sofort neu auf die richtigen Augen
    const off = overEdge(f.to, size);
    const miss = { ...f, to: off.at, n: (f.n % 6) + 1 };
    flyCube(
      fly,
      miss,
      () => impact(mine, k),
      () => {
        const wait = fallOff(off.at, off.dir, miss.n, miss.z, size, mine, w);
        setTimeout(() => {
          const to = document.querySelector(`#center .ptray .pdie[data-i="${i}"]`);
          if (!to?.isConnected) return landed(i);
          const again = cube(size, w);
          const re = { ...f, from: o.at, s0: o.s0, to: mid(to.getBoundingClientRect()), dur: flightMs(fl.v, 0) };
          flyCube(
            again,
            { ...re, seed: f.seed + 97 },
            () => impact(mine, 0),
            () => landed(i),
          );
        }, wait + AGAIN_MS);
      },
    );
  });
  // Übrige Geister (Würfel inzwischen gehalten) verschwinden still
  p?.ghosts.forEach((g) => g.remove());
}

/** Tisch verlassen oder neue Partie: nichts fliegt mehr, nichts klappert */
export function resetThrow(): void {
  PEND = null;
  resetCup();
  PA.air.clear();
  document.getElementById('pafly')?.replaceChildren();
}

/**
 * W125: Warum der Wurf beim Schütteln liegen bleibt, obwohl ich noch Würfe habe. Es ist schon ein Pasch, oder ich habe
 * seit der Landung keinen Würfel gehalten oder freigegeben: Wer sich freut, soll nichts aus Versehen neu würfeln.
 * Tippen, Wischen, Rühren sowie Halten und Loslassen fragen hier nicht. '' heißt, dass Schütteln wirft.
 */
export function shakeLock(v: View): string {
  if (!v.pa?.roll || v.pa.s) return '';
  const no = paWhy(v, rollAct(v));
  if (no) return no.e === 'pa.five' ? (whyText(no) ?? '') : '';
  return PA.grip ? '' : PA_SAY.shakeLock;
}

registerCup('pasch', {
  act: rollAct,
  why: paWhy,
  lock: shakeLock,
  rattle: (v) => (!v.pa?.shk && !paWhy(v, { type: 'pashake' }) ? { type: 'pashake' } : null),
  flying: () => !!PEND,
  landing: () => PA.land,
  key: (v) => `${v.pa?.t}:${v.pa?.roll}`,
  launch,
  sent: () => {
    if (PEND) watch();
  },
});
