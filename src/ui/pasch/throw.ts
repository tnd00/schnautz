/*
 * Becher und Würfelflug (Pasch), so nah am echten Tisch wie möglich:
 *
 * - Becher halten: Er wackelt mit, die Würfel klappern als Schleife (cup.mp3), beim ersten Wackeln geht einmal
 *   `pashake` an den Gastgeber, dann hören und sehen es alle.
 * - Wischen oder Schnippen aus dem Becher zur Tischmitte: Erst beim Loslassen fliegen die Würfel, Richtung und Tempo
 *   werden zu `fl` (./dice3d.ts). Nach hinten wischen wirft nicht.
 * - Kurzer Tipp, Enter oder Leertaste: geradeaus mit mittlerem Schwung (über paTap in ./input.ts).
 * - Handy schütteln (./shake.ts): Klappern ab zwei, drei Schüttlern, Wurf, sobald das Handy ruhig ist.
 *
 * Beim Werfer fliegen die Würfel sofort los (`PEND`) und landen, sobald die Ansicht des Gastgebers die Augen bringt,
 * bei einer Ablehnung rollen sie zurück in den Becher. Bei allen anderen kommen sie vom Platz des Werfers mit derselben
 * Bahn aus `fl` und Lognummer (`flyIn`, aufgerufen aus paFlights in ./fx.ts). Fliegende Würfel sind 3D-Würfel aus CSS
 * in der Ebene #pafly, der liegende Würfel am Tisch bleibt bis zur Landung unsichtbar (`PA.air`).
 */
import { PA_DICE } from '../../game/constants';
import type { Action, LogEntry, PaFling, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { haptic } from '../a11y/haptic';
import { App } from '../app';
import { reduceMotion } from '../dom';
import { noteTap, showReject } from '../feedback';
import { turnId } from '../helpers';
import { prefs } from '../prefs';
import { startSample } from '../samples';
import { audio, master, sfx, unlockAudio } from '../sound';
import {
  cubeTurn,
  flightMs,
  flightPath,
  flingOfSwipe,
  IMPACT,
  rng32,
  rollbackDue,
  spotsFor,
  SWIPE_MIN,
  TAP_FLING,
  type Pt,
} from './dice3d';
import { askMotion, watchShake } from './shake';
import { CUP, heldIdx, PA, paWhy, pipsHTML } from './table';

type RollLog = Extract<LogEntry, { k: 'paroll' }>;
const NOOP = (): void => undefined;
const ALL = Array.from({ length: PA_DICE }, (_, i) => i);
/** Halten ab hier (ms) klappert der Becher */
const HOLD_MS = 160;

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

const FACES = [1, 2, 3, 4, 5, 6].map((n) => `<span class="pdie pf f${n}">${pipsHTML(n)}</span>`).join('');

function cube(size: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'pfly';
  el.style.setProperty('--s', `${Math.round(size)}px`);
  el.innerHTML = `<div class="pcube">${FACES}</div>`;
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
  idx.forEach((i, k) => {
    const el = cube(size);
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
      { duration: 520 + k * 40, iterations: Infinity },
    );
    ghosts.set(i, el);
  });
  PEND = { t: performance.now(), fl, fwd, ghosts, size, v };
}

/** Ablehnung oder keine Antwort: Die Würfel rollen zurück in den Becher */
function rollback(): void {
  const p = PEND;
  PEND = null;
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
 * Würfe einer Ansicht fliegen ein (paFlights): mein eigener landet aus der Luft, fremde kommen vom Platz des Werfers.
 * Gehaltene bleiben liegen. Ohne Bewegung erscheinen die Würfel nur, mit einem Aufschlag.
 */
export function flyIn(_v: View, e: RollLog, done: () => void = NOOP): void {
  const kept = new Set(e.s ? [] : (e.h ?? []));
  const idx = ALL.filter((i) => !kept.has(i));
  const mine = e.p === App.me;
  const els = idx.map((i) => document.querySelector<HTMLElement>(`#center .ptray .pdie[data-i="${i}"]`));
  const p = mine ? PEND : null;
  PEND = null;
  if (reduceMotion()) {
    p?.ghosts.forEach((g) => g.remove());
    [...PA.air].forEach(show);
    els.forEach((el) => el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }));
    impact(mine, 0);
    done();
    return;
  }
  const fl = e.fl ?? p?.fl ?? TAP_FLING;
  const spots = spotsFor(e.n ?? 0);
  const size = dieSize();
  const o = originOf(e.p);
  const c = trayPt();
  const fwd = p?.fwd ?? unit({ x: c.x - o.at.x, y: c.y - o.at.y });
  const late = p ? performance.now() - p.t : 0;
  // Stechen: Die Summe steht erst da, wenn alle Würfel liegen
  const chip = e.s ? document.querySelector(`#center .pstichs .pstich[data-pid="${CSS.escape(e.p ?? '')}"] b`) : null;
  const sum = chip?.textContent ?? '';
  if (chip) chip.textContent = '…';
  let left = idx.length;
  if (!left) done();
  const landed = (i: number): void => {
    show(i);
    if (--left) return;
    if (chip?.isConnected) chip.textContent = sum;
    done();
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
    const fly = ghost ?? cube(size);
    fly.style.setProperty('--s', `${Math.round(size)}px`);
    const full = flightMs(fl.v, k);
    flyCube(
      fly,
      {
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
      },
      () => impact(mine, k),
      () => landed(i),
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

/* ---------- Becher halten, wischen, schütteln ---------- */

const HOLD = { id: -1, x0: 0, y0: 0, pts: [] as { x: number; y: number; t: number }[], timer: 0, eatAt: 0 };
let shaking = false;
let stopLoop = NOOP;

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
  if (no) {
    noteTap('paroll', ['#me [data-act="paroll"]']);
    showReject(no, 'paroll');
    return;
  }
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
  if (!e.isPrimary || e.button !== 0) return;
  const cup = e.target instanceof Element ? e.target.closest<HTMLElement>('#me .pacup') : null;
  const v = App.view;
  if (!cup || cup.getAttribute('aria-disabled') === 'true' || !cupReady(v)) return;
  HOLD.id = e.pointerId;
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
  const cl = (d: number): string => `${Math.max(-18, Math.min(18, d * 0.25)).toFixed(1)}px`;
  document.body.style.setProperty('--pacup-x', cl(e.clientX - HOLD.x0));
  document.body.style.setProperty('--pacup-y', cl(e.clientY - HOLD.y0));
}

function onUp(e: PointerEvent): void {
  if (e.pointerId !== HOLD.id) return;
  HOLD.id = -1;
  clearTimeout(HOLD.timer);
  HOLD.eatAt = Date.now();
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
  clearTimeout(HOLD.timer);
  stopShake();
}

/** Darf gerade geschüttelt werden: mein Zug mit Würfen übrig, Tisch sichtbar, kein Fenster, Menü oder Eingabefeld */
function shakeOk(): boolean {
  const v = App.view;
  if (!v || v.game !== 'pasch' || v.phase !== 'play' || turnId(v) !== App.me || HOLD.id !== -1) return false;
  if (document.hidden || !prefs().shake || !cupReady(v)) return false;
  if (!document.querySelector('#scr-game')?.getClientRects().length) return false;
  if (document.querySelector('#modal')?.childElementCount) return false;
  const menu = document.getElementById('menu');
  if ((menu && !menu.hidden) || document.body.classList.contains('emoopen')) return false;
  return !document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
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
  watchShake(shakeOk, (ev) => {
    const v = App.view;
    if (ev.ev === 'stop' || !v) return stopShake();
    if (ev.ev === 'start') return startShake(v);
    throwDice(v, { a: 0, v: ev.v });
  });
}

/** Tisch verlassen oder neue Partie: nichts fliegt mehr, nichts klappert */
export function resetThrow(): void {
  PEND = null;
  HOLD.id = -1;
  clearTimeout(HOLD.timer);
  stopShake();
  PA.air.clear();
  document.getElementById('pafly')?.replaceChildren();
}
