/*
 * Becher der Würfelspiele (Pasch, Schocken): halten, wischen, schütteln, wackeln und weiterrutschen. Was die Würfel nach
 * dem Loslassen tun, ist Sache des Spiels, es meldet sich mit `registerCup` an (CupGame).
 *
 * - Becher halten: Er wackelt mit, die Würfel klappern als Schleife (cup.mp3), beim ersten Wackeln geht einmal
 *   `rattle` an den Gastgeber, dann hören und sehen es alle.
 * - Wischen oder Schnippen aus dem Becher zur Tischmitte: Erst beim Loslassen fliegen die Würfel, Richtung und Tempo
 *   werden zu `fl` (./dice3d.ts). Nach hinten wischen wirft nicht.
 * - Kurzer Tipp, Enter oder Leertaste: geradeaus mit mittlerem Schwung (über den Tipp des Spiels, `throwCup`).
 * - Handy schütteln (./shake.ts): Klappern ab zwei, drei Schüttlern, Wurf, sobald das Handy ruhig ist. In der App
 *   meldet die Brücke Beginn und Ende (`cupShake`), Klappern und Wackeln sind dieselben. Rührt dort ein Finger den
 *   Becher (W87), klappert er genauso und endet ohne Wurf. Ab dem zweiten Wurf erst nach dem Halten (`CupGame.lock`).
 *
 * Lädt mit dem Stück eines Würfelspiels nach und kennt keinen Tisch (nie ./table importieren, sonst käme Pasch mit
 * Schocken mit).
 */
import type { Reject } from '../../game/reject';
import type { Action, GameKind, PaFling, View } from '../../game/types';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { reduceMotion } from '../dom';
import { emit, noteTap, showReject } from '../feedback';
import { frameOpen, onFrame } from '../frame-pause';
import { turnId } from '../helpers';
import { prefs } from '../prefs';
import { startSample } from '../samples';
import { audio, master, sfx, unlockAudio } from '../sound';
import { BAR_GUARD_MS } from '../table/consts';
import { flingOfSwipe, SWIPE_MIN, TAP_FLING, type Pt } from './dice3d';
import { skinOf } from './skin';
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

const NOOP = (): void => undefined;

/** Was der Becher von seinem Spiel wissen muss */
export interface CupGame {
  /** Der Wurf als Aktion, mit dem, was liegen bleibt */
  act(v: View, fl?: PaFling): Action;
  /** Grund, warum eine Aktion gerade nicht geht */
  why(v: View, a: Action): Reject | null;
  /** W125: Satz, wenn Schütteln gerade nicht wirft, obwohl ein Tipp es täte, sonst '' */
  lock(v: View): string;
  /** Klappern für alle am Tisch, einmal je Wurf. null: schon gemeldet oder gerade nicht erlaubt */
  rattle(v: View): Action | null;
  /** Mein Wurf ist unterwegs, die Antwort fehlt noch */
  flying(): boolean;
  /** Der neueste Wurf liegt noch nicht */
  landing(): boolean;
  /** Schlüssel des Wurfs innerhalb der Partie */
  key(v: View): string;
  /** Gleich beim Loslassen, vor der Antwort: Würfel verlassen den Becher */
  launch(v: View, fl: PaFling): void;
  /** Der Wurf ist abgeschickt */
  sent?(): void;
}

const CUPS: Partial<Record<GameKind, CupGame>> = {};
export function registerCup(g: GameKind, c: CupGame): void {
  CUPS[g] = c;
}
const cupOf = (v: View | null): CupGame | null => (v && CUPS[v.game]) || null;

/**
 * Würfelbecher als Sticker mit Rand und zwei Bändern, Farbe aus dem Knopf (currentColor). W130: Mit eigenen Würfeln
 * (`w` aus skinOf) trägt er deren Farben, sie stehen in cup-skin.css
 */
export const cupSvg = (w = ''): string =>
  `<svg class="pcupi" data-cup${w && ` data-w="${w}"`} viewBox="0 0 24 28" aria-hidden="true"><path class="pcb" d="M4.5 5h15l-2.2 20.5H6.7z"/>` +
  '<path class="pcl" d="M3.5 5h17M5.4 10.5h13.2M6.4 20h11.2"/></svg>';

const cupOfSeat = (pid: string): string => cupSvg(App.view ? skinOf(App.view, pid) : '');

/** Mein Becher: am eigenen Platz, bei Rausschmiss auf dem Brett */
const CUP = ':is(#me, #center) .pacup';
/** Halten ab hier (ms) klappert der Becher */
const HOLD_MS = 160;
/** Schütteln aus der App klappert höchstens so lange ohne end */
const APP_SHAKE_MAX_MS = 6000;

export const mid = (r: DOMRect): Pt => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
/** Wo der Becher steht (Bildmitte des Bechers im Knopf) */
export function cupPt(): Pt {
  const c = document.querySelector(`${CUP} .pcupi`) ?? document.querySelector(CUP);
  return c ? mid(c.getBoundingClientRect()) : { x: innerWidth / 2, y: innerHeight - 60 };
}

/** Mitte der Wurfzone */
export function trayPt(): Pt {
  const t = document.querySelector('#center .ptray') ?? document.querySelector('#center');
  return t ? mid(t.getBoundingClientRect()) : { x: innerWidth / 2, y: innerHeight / 2 };
}

/** Ebene über dem Tisch für fliegende Würfel und Becher an fremden Kacheln */
export function layer(): HTMLElement {
  let l = document.getElementById('pafly');
  if (!l) {
    l = document.createElement('div');
    l.id = 'pafly';
    l.setAttribute('aria-hidden', 'true');
    document.body.append(l);
  }
  return l;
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
  el.innerHTML = cupOfSeat(pid);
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
  el.innerHTML = cupOfSeat(to);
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
export function shakeFree(): void {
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
  const a = cupOf(v)?.rattle(v);
  if (a) doAct(a);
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

/** Mein letzter Wurf. Solange er fliegt, wirft nichts noch einmal, höchstens so lange, falls die Landung ausbleibt */
let thrown = -Infinity;
const FLY_MAX_MS = 3000;

/** Neue Ansicht: Waren andere dran, ist mein Wurf vorbei. Was dann noch fliegt, gehört ihnen und hält meinen nicht auf */
export function cupSync(v: View): void {
  if (turnId(v) !== App.me) thrown = -Infinity;
}

/** Wurf auslösen: geht er nicht, wackelt der Becher mit Grund, sonst fliegen die Würfel sofort los */
export function throwCup(v: View, fl: PaFling): void {
  const g = cupOf(v);
  if (!g) return;
  const a = g.act(v, fl);
  const no = g.why(v, a);
  stopShake();
  // Ein start aus der App gehört zu diesem Wurf, sein end wirft nicht noch einmal
  APP_SHAKE.armed = -1;
  if (no) {
    noteTap(a.type, [`:is(#me, #center) [data-act="${a.type}"]`]);
    showReject(no, a.type);
    shakeFree();
    return;
  }
  // Der zweite Tipp eines Doppeltipps: Was liegt, hat noch niemand gesehen
  const age = performance.now() - thrown;
  if (age < BAR_GUARD_MS || (g.landing() && age < FLY_MAX_MS)) return;
  thrown = performance.now();
  appShakeThrown(APP_SHAKE, thrown);
  unlockAudio();
  g.launch(v, fl);
  App.busy = true;
  doAct(a);
  g.sent?.();
}

/** Darf gerade per Becher geworfen werden? Sonst übernimmt der normale Tipp (mit Grund). */
const cupReady = (v: View | null): v is View => {
  const g = cupOf(v);
  return !!v && !!g && !App.busy && !g.flying() && !g.why(v, g.act(v));
};

function onDown(e: PointerEvent): void {
  if (!e.isPrimary || e.button !== 0 || frameOpen()) return;
  const cup = e.target instanceof Element ? e.target.closest<HTMLElement>(CUP) : null;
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
  if (!v || !cupOf(v)) return stopShake();
  const dx = e.clientX - HOLD.x0;
  const dy = e.clientY - HOLD.y0;
  // Tempo aus den letzten 90 ms, ein Schnipsen zählt mehr als der ganze Weg
  const last = HOLD.pts.filter((p) => e.timeStamp - p.t <= 90);
  const p0 = last[0] ?? HOLD.pts[0];
  const dt = Math.max(16, e.timeStamp - p0.t);
  const speed = Math.hypot(e.clientX - p0.x, e.clientY - p0.y) / dt;
  if (Math.hypot(dx, dy) >= SWIPE_MIN) {
    const fl = flingOfSwipe(dx, dy, speed);
    if (fl) return throwCup(v, fl);
    // Weg vom Tisch gewischt: kein Wurf, der Becher bleibt stehen
    return stopShake();
  }
  throwCup(v, shaking ? { a: 0, v: 60 } : TAP_FLING);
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
  const g = cupOf(v);
  if (!v || !g || v.phase !== 'play' || turnId(v) !== App.me || HOLD.id !== -1) return null;
  if (document.hidden || frameOpen() || !(finger || prefs().shake) || App.busy || g.flying()) return null;
  if (!document.querySelector('#scr-game')?.getClientRects().length) return null;
  if (document.querySelector('#modal')?.childElementCount) return null;
  const menu = document.getElementById('menu');
  if ((menu && !menu.hidden) || document.body.classList.contains('emoopen')) return null;
  return document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') ? null : v;
}

const lockNow = (): string => {
  const v = shakeView(false);
  return (v && cupOf(v)?.lock(v)) || '';
};

function shakeOk(finger = false): boolean {
  const v = shakeView(finger);
  return cupReady(v) && (finger || !cupOf(v)?.lock(v));
}

/**
 * Schütteln aus der App (GameUI.shake, W26): start klappert wie beim Halten, end wirft wie das Ende einer
 * Schüttelgeste. Dieselben Sperren wie die Geste, true heißt erledigt, auch ein start oder end, das nach einem Wurf
 * noch zur selben Geste gehört und verworfen wird. Während es klappert, prüft ein Ticker die Sperren wie
 * watchShake, damit der Becher nicht weiterklappert, wenn etwa die Uhr den Zug beendet.
 * stop (W87) beendet das Klappern ohne Wurf und vergisst jedes start, auch ein wartendes. Ohne start tut es nichts und
 * gilt trotzdem als erledigt. Die Sperre nach einem Wurf (`fly`, `grace`) bleibt.
 * Bleibt der Wurf liegen (`CupGame.lock`), kommt auf start der Satz dazu zurück, sein end tut dann nichts.
 */
export function cupShake(phase: 'start' | 'end' | 'stop', finger = false): boolean | string {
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
    throwCup(v, { a: 0, v: 60 });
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

/** Gesten anhängen, einmal je Seite (aus der index.ts jedes Spiels mit Becher) */
export function initCup(): void {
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
      if (ev.ev === 'throw') return dull ? shakeFree() : throwCup(v, { a: 0, v: ev.v });
      const why = lockNow();
      dull = !!why;
      if (!why) return startShake(v);
      // Einmal je Wurf, und nie, bevor er liegt
      const g = cupOf(v);
      const key = `${v.game}:${v.games}:${g?.key(v)}`;
      if (g?.landing() || told === key) return;
      told = key;
      emit({ level: 'small' }, { text: why, now: true });
    },
  );
}

/** Tisch verlassen oder neue Partie: nichts klappert mehr, nichts hängt nach */
export function resetCup(): void {
  thrown = -Infinity;
  clearTimeout(appDue);
  Object.assign(APP_SHAKE, appShakeInit());
  HOLD.id = -1;
  HOLD.dead = false;
  clearTimeout(HOLD.timer);
  stopShake();
}
