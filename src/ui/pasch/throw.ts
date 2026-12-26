/*
 * Becher und Würfelflug (Pasch), so nah am echten Tisch wie möglich:
 *
 * - Becher halten: Er wackelt mit, die Würfel klappern als Schleife (cup.mp3), beim ersten Wackeln geht einmal
 *   `pashake` an den Gastgeber, dann hören und sehen es alle.
 * - Wischen oder Schnippen aus dem Becher zur Tischmitte: Erst beim Loslassen fliegen die Würfel, Richtung und Tempo
 *   werden zu `fl` (./dice3d.ts). Nach hinten wischen wirft nicht.
 * - Kurzer Tipp, Enter oder Leertaste: geradeaus mit mittlerem Schwung (über paTap in ./input.ts).
 * - Handy schütteln (./shake.ts): Klappern ab zwei, drei Schüttlern, Wurf, sobald das Handy ruhig ist. In der App
 *   meldet die Brücke Beginn und Ende (`paShake`), Klappern und Wackeln sind dieselben. Rührt dort ein Finger den
 *   Becher (W87), klappert er genauso und endet ohne Wurf. Ab dem zweiten Wurf erst nach dem Halten (`shakeLock`).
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
import { doAct } from '../../net/dispatch';
import { haptic } from '../a11y/haptic';
import { App, watch as app } from '../app';
import { reduceMotion } from '../dom';
import { emit, noteTap, showReject } from '../feedback';
import { frameOpen, onFrame } from '../frame-pause';
import { turnId } from '../helpers';
import { calm, prefs } from '../prefs';
import { startSample } from '../samples';
import { audio, master, sfx, unlockAudio } from '../sound';
import { whyText } from '../table/hand';
import {
  cubeTurn,
  flightMs,
  flightPath,
  flingOfSwipe,
  IMPACT,
  paDropOf,
  rng32,
  rollbackDue,
  spotsFor,
  SWIPE_MIN,
  TAP_FLING,
  type Pt,
} from './dice3d';
import {
  appShakeDue,
  appShakeInit,
  appShakeLanded,
  appShakeStep,
  appShakeThrown,
  askMotion,
  shakeLanded,
  watchShake,
} from './shake';
import { skinAttr, skinOf } from './skin';
import { CUP, heldIdx, PA, paWhy, pipsHTML } from './table';

type RollLog = Extract<LogEntry, { k: 'paroll' }>;
const NOOP = (): void => undefined;
const ALL = Array.from({ length: PA_DICE }, (_, i) => i);

/** So lange fliegt dieser Wurf, bis der letzte geworfene Würfel liegt */
export const rollMs = (e: RollLog): number =>
  flightMs(e.fl?.v ?? TAP_FLING.v, PA_DICE - 1 - (e.s || e.o ? 0 : (e.h?.length ?? 0)));
/**
 * So lange fliegt der Wurf als Kino in der App (W78). Der Web-Tisch darunter ist ruhig und ließe ihn sofort landen,
 * Punkte und Meldung kämen dann vor den Würfeln. 0 im Browser und mit „Ruhig“.
 */
export const appFlight = (e: RollLog): number => (app.scene?.('pasch') && !calm() ? rollMs(e) : 0);

/** Halten ab hier (ms) klappert der Becher */
const HOLD_MS = 160;
/** Schütteln aus der App klappert höchstens so lange ohne end */
const APP_SHAKE_MAX_MS = 6000;

/** Wurf mit meinen gehaltenen Würfeln als `keep`, wie bisher der Knopf „Würfeln“ */
export function rollAct(v: View, fl?: PaFling): Action {
  const P = v.pa;
  return { type: 'paroll', ...(P && P.roll > 0 ? { keep: heldIdx(v) } : {}), ...(fl ? { fl } : {}) };
}

const mid = (r: DOMRect): Pt => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const unit = (p: Pt): Pt => {
  const l = Math.hypot(p.x, p.y) || 1;
  return { x: p.x / l, y: p.y / l };
};

/** Wo der Becher steht (Bildmitte des Bechers im Knopf) */
function cupPt(): Pt {
  const c = document.querySelector('#me .pacup .pcupi') ?? document.querySelector('#me .pacup');
  return c ? mid(c.getBoundingClientRect()) : { x: innerWidth / 2, y: innerHeight - 60 };
}

/** Mitte der Wurfzone */
function trayPt(): Pt {
  const t = document.querySelector('#center .ptray') ?? document.querySelector('#center');
  return t ? mid(t.getBoundingClientRect()) : { x: innerWidth / 2, y: innerHeight / 2 };
}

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

/** Ebene über dem Tisch für fliegende Würfel und Becher an fremden Kacheln */
function layer(): HTMLElement {
  let l = document.getElementById('pafly');
  if (!l) {
    l = document.createElement('div');
    l.id = 'pafly';
    l.setAttribute('aria-hidden', 'true');
    document.body.append(l);
  }
  return l;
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
    { duration: 520, easing: 'ease-in', fill: 'forwards' },
  );
  const fall = el.animate(
    [
      { transform: `translate(${at.x - h}px, ${at.y - h}px) scale(1)`, opacity: 1 },
      {
        transform: `translate(${at.x + dir.x * size * 0.9 - h}px, ${at.y + dir.y * size * 0.9 + size * 0.6 - h}px) scale(.45)`,
        opacity: 0,
      },
    ],
    { duration: 520, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' },
  );
  fall.onfinish = () => el.remove();
  sfx('dieoff', mine ? 0.9 : 0.7);
  return 520;
}

/**
 * Würfe einer Ansicht fliegen ein (paFlights): mein eigener landet aus der Luft, fremde kommen vom Platz des Werfers.
 * Gehaltene bleiben liegen. Ohne Bewegung erscheinen die Würfel nur, mit einem Aufschlag. Selten fällt einer vom
 * Tisch (paDropOf) und wird gleich neu geworfen, bei allen gleich.
 */
export function flyIn(v: View, e: RollLog, done: () => void = NOOP): void {
  const kept = new Set(e.s || e.o ? [] : (e.h ?? []));
  const idx = ALL.filter((i) => !kept.has(i));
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
    setTimeout(() => impact(mine, 0), ms * IMPACT);
    setTimeout(fin, ms);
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
  const drop = v.phase === 'play' ? paDropOf(e, v.rules.pa, ffwdAt(v.log) >= 0) : null;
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
        }, wait + 120);
      },
    );
  });
  // Übrige Geister (Würfel inzwischen gehalten) verschwinden still
  p?.ghosts.forEach((g) => g.remove());
}

/** Becher an einer fremden Kachel wackelt kurz (pashake), an meinem Platz wackelt der Becher im Knopf */
export function cupWiggle(pid: string | undefined): void {
  if (!pid || reduceMotion()) return;
  if (pid === App.me) {
    const b = document.querySelector('#me .pacup');
    b?.classList.add('wig');
    setTimeout(() => document.querySelector('#me .pacup')?.classList.remove('wig'), 900);
    return;
  }
  const tile = document.querySelector(`#opps .opp[data-pid="${CSS.escape(pid)}"]`);
  const r = tile?.getBoundingClientRect();
  if (!r || !r.width || r.right < 0 || r.left > innerWidth) return;
  const el = document.createElement('div');
  el.className = 'pcupfx';
  el.innerHTML = CUP;
  el.style.left = `${r.right - 18}px`;
  el.style.top = `${r.bottom - 26}px`;
  layer().append(el);
  const a = el.animate(
    [
      { transform: 'scale(.4) rotate(0deg)', opacity: 0 },
      { transform: 'scale(1) rotate(-12deg)', opacity: 1, offset: 0.15 },
      { transform: 'rotate(12deg)', offset: 0.3 },
      { transform: 'rotate(-12deg)', offset: 0.45 },
      { transform: 'rotate(12deg)', offset: 0.6 },
      { transform: 'rotate(-8deg)', offset: 0.75 },
      { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 0.9 },
      { transform: 'scale(.8) rotate(0deg)', opacity: 0 },
    ],
    { duration: 1000, easing: 'ease-in-out' },
  );
  a.onfinish = () => el.remove();
}

/** Wo der Becher an einem Platz steht: bei mir im Knopf, sonst unten an der Kachel, im Karussell außerhalb am Rand */
function seatPt(pid: string): Pt {
  if (pid === App.me) return cupPt();
  const r = document.querySelector(`#opps .opp[data-pid="${CSS.escape(pid)}"]`)?.getBoundingClientRect();
  if (!r?.width) return { x: innerWidth / 2, y: 0 };
  return { x: Math.max(24, Math.min(innerWidth - 24, r.left + r.width / 2)), y: r.bottom - 10 };
}

/**
 * Der Becher wandert weiter (nach dem Eintragen, beim Anwürfeln und Stechen nach jedem Wurf): Er rutscht in einem
 * flachen Bogen vom Platz von `from` zu `to`, mit Klang, bei allen am Tisch gleich. Ohne Bewegung nur der Klang.
 */
export function cupSlide(from: string, to: string): void {
  if (!from || !to || from === to) return;
  sfx('cupslide', from === App.me || to === App.me ? 0.9 : 0.6);
  if (reduceMotion()) return;
  const a = seatPt(from);
  const b = seatPt(to);
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist < 8) return;
  // Bogen zur Tischmitte hin, wie über den Tisch geschoben
  const c = trayPt();
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const bend = Math.min(0.35, 60 / dist + 0.1);
  const ctl = { x: m.x + (c.x - m.x) * bend, y: m.y + (c.y - m.y) * bend };
  const at = (u: number): Pt => ({
    x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * ctl.x + u ** 2 * b.x,
    y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * ctl.y + u ** 2 * b.y,
  });
  const el = document.createElement('div');
  el.className = 'pcupfx';
  el.innerHTML = CUP;
  el.style.left = '0';
  el.style.top = '0';
  layer().append(el);
  const tilt = b.x >= a.x ? 1 : -1;
  const frames = [0, 0.12, 0.3, 0.5, 0.7, 0.86, 1].map((o) => {
    // Schnell angeschoben, langsam ausgerutscht
    const p = at(1 - (1 - o) ** 2.2);
    const r = o < 0.86 ? tilt * 8 * Math.sin(o * Math.PI) : 0;
    return {
      offset: o * 0.8,
      transform: `translate(${(p.x - 17).toFixed(1)}px, ${(p.y - 17).toFixed(1)}px) rotate(${r.toFixed(1)}deg) scale(${o ? 1 : 0.7})`,
      opacity: o ? 1 : 0,
    };
  });
  const end = `translate(${(b.x - 17).toFixed(1)}px, ${(b.y - 17).toFixed(1)}px)`;
  const run = el.animate([...frames, { offset: 1, transform: `${end} scale(.8)`, opacity: 0 }], {
    duration: Math.round(Math.max(650, Math.min(1000, 450 + dist * 0.6)) / 0.8),
    easing: 'linear',
  });
  run.onfinish = () => el.remove();
  run.oncancel = () => el.remove();
}

/* ---------- Becher halten, wischen, schütteln ---------- */

/** `dead`: Der Rahmen der App ging während des Haltens auf (W11), Loslassen und der Klick danach würfeln nicht */
const HOLD = {
  id: -1,
  x0: 0,
  y0: 0,
  pts: [] as { x: number; y: number; t: number }[],
  timer: 0,
  eatAt: 0,
  dead: false,
};
let shaking = false;
let stopLoop = NOOP;
/** Schütteln aus der App: angenommenes start und Sperre nach dem Wurf (./shake.ts) */
const APP_SHAKE = appShakeInit();
let appDue = 0;
/** Es läuft höchstens ein Ticker: Nach stop kann gleich das nächste start kommen, mit eigener Frist und eigenem `finger` */
let appTick = 0;

/** Meine Würfel liegen oder der Wurf ging nicht: Sperre gegen Nachwerfen endet (App und Browser) */
function shakeFree(): void {
  const t = performance.now();
  appShakeLanded(APP_SHAKE, t);
  shakeLanded(t);
}

/** Klappert mein Becher gerade (dann spielt paEffect das eigene pashake nicht noch einmal) */
export const isShaking = (): boolean => shaking;

/** Ein Klick direkt nach einer Geste am Becher gehört zur Geste */
export const cupAte = (): boolean => Date.now() - HOLD.eatAt < 600;

/** Würfel klappern im Becher, als Schleife, bis abgebrochen wird. Bis die Aufnahme da ist, der erzeugte Klang. */
function cupLoop(): () => void {
  const ac = audio();
  if (App.muted || !ac) return NOOP;
  return startSample(ac, 'cup', master(ac), 1, 0, true)?.stop ?? sfx('dice', 0.7);
}

function startShake(v: View): void {
  if (shaking) return;
  shaking = true;
  document.body.classList.add('pashaking');
  unlockAudio();
  stopLoop = cupLoop();
  if (!v.pa?.shk && !paWhy(v, { type: 'pashake' })) doAct({ type: 'pashake' });
}

export function stopShake(): void {
  document.body.style.removeProperty('--pacup-x');
  document.body.style.removeProperty('--pacup-y');
  if (!shaking) return;
  shaking = false;
  document.body.classList.remove('pashaking');
  stopLoop();
  stopLoop = NOOP;
}

/** Wurf auslösen: geht er nicht, wackelt der Becher mit Grund, sonst fliegen die Würfel sofort los */
export function throwDice(v: View, fl: PaFling): void {
  const a = rollAct(v, fl);
  const no = paWhy(v, a);
  stopShake();
  // Ein start aus der App gehört zu diesem Wurf, sein end wirft nicht noch einmal
  APP_SHAKE.armed = -1;
  if (no) {
    noteTap('paroll', ['#me [data-act="paroll"]']);
    showReject(no, 'paroll');
    shakeFree();
    return;
  }
  appShakeThrown(APP_SHAKE, performance.now());
  unlockAudio();
  launch(v, fl);
  App.busy = true;
  doAct(a);
  if (PEND) watch();
}

/** Darf gerade per Becher geworfen werden? Sonst übernimmt der normale Tipp (mit Grund). */
const cupReady = (v: View | null): v is View =>
  !!v && v.game === 'pasch' && !App.busy && !PEND && !paWhy(v, rollAct(v));

function onDown(e: PointerEvent): void {
  if (!e.isPrimary || e.button !== 0 || frameOpen()) return;
  const cup = e.target instanceof Element ? e.target.closest<HTMLElement>('#me .pacup') : null;
  const v = App.view;
  if (!cup || cup.getAttribute('aria-disabled') === 'true' || !cupReady(v)) return;
  HOLD.id = e.pointerId;
  HOLD.dead = false;
  HOLD.x0 = e.clientX;
  HOLD.y0 = e.clientY;
  HOLD.pts = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
  HOLD.timer = window.setTimeout(() => {
    const now = App.view;
    if (HOLD.id !== -1 && cupReady(now)) startShake(now);
  }, HOLD_MS);
}

function onMove(e: PointerEvent): void {
  if (e.pointerId !== HOLD.id) return;
  HOLD.pts.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (HOLD.pts.length > 12) HOLD.pts.shift();
  // Der Becher geht ein Stück mit dem Finger mit
  const cl = (d: number): string => `${Math.max(-18, Math.min(18, d * 0.25)).toFixed(0)}px`;
  document.body.style.setProperty('--pacup-x', cl(e.clientX - HOLD.x0));
  document.body.style.setProperty('--pacup-y', cl(e.clientY - HOLD.y0));
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== HOLD.id) return;
  HOLD.id = -1;
  clearTimeout(HOLD.timer);
  HOLD.eatAt = Date.now();
  if (HOLD.dead) return void ((HOLD.dead = false), stopShake());
  askMotion();
  const v = App.view;
  if (!v || v.game !== 'pasch') return stopShake();
  const dx = e.clientX - HOLD.x0;
  const dy = e.clientY - HOLD.y0;
  // Tempo aus den letzten 90 ms, ein Schnipsen zählt mehr als der ganze Weg
  const last = HOLD.pts.filter((p) => e.timeStamp - p.t <= 90);
  const p0 = last[0] ?? HOLD.pts[0];
  const dt = Math.max(16, e.timeStamp - p0.t);
  const speed = Math.hypot(e.clientX - p0.x, e.clientY - p0.y) / dt;
  if (Math.hypot(dx, dy) >= SWIPE_MIN) {
    const fl = flingOfSwipe(dx, dy, speed);
    if (fl) return throwDice(v, fl);
    // Weg vom Tisch gewischt: kein Wurf, der Becher bleibt stehen
    return stopShake();
  }
  throwDice(v, shaking ? { a: 0, v: 60 } : TAP_FLING);
}

function onCancel(e: PointerEvent): void {
  if (e.pointerId !== HOLD.id) return;
  HOLD.id = -1;
  HOLD.dead = false;
  clearTimeout(HOLD.timer);
  stopShake();
}

/**
 * Könnte gerade geschüttelt werden: mein Zug, kein Wurf unterwegs, Tisch sichtbar, kein Fenster, Menü oder Eingabefeld.
 * `finger`: Am nativen Tisch rührt ein Finger den Becher (W87), das geht auch ohne „Schütteln zum Würfeln“
 */
function shakeView(finger: boolean): View | null {
  const v = App.view;
  if (!v || v.game !== 'pasch' || v.phase !== 'play' || turnId(v) !== App.me || HOLD.id !== -1) return null;
  if (document.hidden || frameOpen() || !(finger || prefs().shake) || App.busy || PEND) return null;
  if (!document.querySelector('#scr-game')?.getClientRects().length) return null;
  if (document.querySelector('#modal')?.childElementCount) return null;
  const menu = document.getElementById('menu');
  if ((menu && !menu.hidden) || document.body.classList.contains('emoopen')) return null;
  return document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ? null : v;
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
const lockNow = (): string => {
  const v = shakeView(false);
  return v ? shakeLock(v) : '';
};

function shakeOk(finger = false): boolean {
  const v = shakeView(finger);
  return cupReady(v) && (finger || !shakeLock(v));
}

/**
 * Schütteln aus der App (GameUI.shake, W26): start klappert wie beim Halten, end wirft wie das Ende einer
 * Schüttelgeste. Dieselben Sperren wie die Geste, true heißt erledigt, auch ein start oder end, das nach einem Wurf
 * noch zur selben Geste gehört und verworfen wird. Während es klappert, prüft ein Ticker die Sperren wie
 * watchShake, damit der Becher nicht weiterklappert, wenn etwa die Uhr den Zug beendet.
 * stop (W87) beendet das Klappern ohne Wurf und vergisst jedes start, auch ein wartendes. Ohne start tut es nichts und
 * gilt trotzdem als erledigt. Die Sperre nach einem Wurf (`fly`, `grace`) bleibt.
 * Bleibt der Wurf liegen (`shakeLock`), kommt auf start der Satz dazu zurück, sein end tut dann nichts.
 */
export function paShake(phase: 'start' | 'end' | 'stop', finger = false): boolean | string {
  if (phase === 'stop') {
    clearTimeout(appDue);
    Object.assign(APP_SHAKE, { armed: -1, held: -1, pend: -1 });
    stopShake();
    return true;
  }
  const v = App.view;
  const run = appShakeStep(APP_SHAKE, phase, shakeOk(finger) && !!v, performance.now());
  if (run === 'hold') return true;
  if (run === 'stop') stopShake();
  const lock = phase === 'start' && !finger ? lockNow() : '';
  if (lock) {
    Object.assign(APP_SHAKE, { pend: -1, held: performance.now() });
    return lock;
  }
  if (run === 'wait') {
    // Kurz nach der Landung: das start gilt erst nach der Nachlaufzeit, falls bis dahin kein end kam
    clearTimeout(appDue);
    appDue = window.setTimeout(
      () => {
        const now = App.view;
        if (appShakeDue(APP_SHAKE, shakeOk(finger) && !!now, performance.now()) === 'start' && now)
          appClatter(now, finger);
      },
      Math.max(0, APP_SHAKE.grace - performance.now()) + 5,
    );
    return true;
  }
  if (!v || (run !== 'start' && run !== 'throw')) return false;
  if (run === 'throw') {
    throwDice(v, { a: 0, v: 60 });
    return true;
  }
  appClatter(v, finger);
  return true;
}

/** Becher klappert nach einem start aus der App, ein Ticker prüft die Sperren wie watchShake */
function appClatter(v: View, finger: boolean): void {
  if (shaking) return;
  startShake(v);
  const t0 = Date.now();
  // Kommt nach start nie ein end (Brücke weg, App hängt), hört der Becher nach APP_SHAKE_MAX_MS auf. Ein spätes end
  // wirft trotzdem, solange werfen geht (appShakeStep)
  clearInterval(appTick);
  appTick = window.setInterval(() => {
    if (!shaking) clearInterval(appTick);
    else if (HOLD.id !== -1) return;
    else if (!shakeOk(finger)) {
      // Geht es nicht mehr, hängt kein Wurf nach
      APP_SHAKE.armed = -1;
      stopShake();
    } else if (Date.now() - t0 > APP_SHAKE_MAX_MS) stopShake();
  }, 250);
}

let started = false;

/** Gesten anhängen, einmal je Seite (aus ./index.ts) */
export function initThrow(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  document.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopShake();
  });
  // Rahmen der App geht auf (W11): Becher loslassen ohne Wurf
  onFrame((open) => {
    if (!open) return;
    HOLD.dead = HOLD.id !== -1;
    clearTimeout(HOLD.timer);
    stopShake();
  });
  // W125: Begann die Geste, als der Wurf liegen bleiben sollte, wirft auch ihr Ende nicht
  let dull = false;
  let told = '';
  watchShake(
    () => shakeOk() || !!lockNow(),
    (ev) => {
      const v = App.view;
      if (ev.ev === 'stop' || !v) return stopShake();
      if (ev.ev === 'throw') return dull ? shakeFree() : throwDice(v, { a: 0, v: ev.v });
      const why = lockNow();
      dull = !!why;
      if (!why) return startShake(v);
      // Einmal je Wurf, und nie, bevor er liegt
      const key = `${v.games}:${v.pa?.t}:${v.pa?.roll}`;
      if (PA.land || told === key) return;
      told = key;
      emit({ level: 'small' }, { text: why, now: true });
    },
  );
}

/** Tisch verlassen oder neue Partie: nichts fliegt mehr, nichts klappert */
export function resetThrow(): void {
  PEND = null;
  clearTimeout(appDue);
  Object.assign(APP_SHAKE, appShakeInit());
  HOLD.id = -1;
  HOLD.dead = false;
  clearTimeout(HOLD.timer);
  stopShake();
  PA.air.clear();
  document.getElementById('pafly')?.replaceChildren();
}
