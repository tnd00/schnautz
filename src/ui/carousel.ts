/*
 * Gegner-Karussell: Gibt es mehr Gegner, als nebeneinander passen, stehen drei (am Desktop fünf) in der Mitte
 * und die nächsten schauen links und rechts angeschnitten hervor. Es dreht endlos im Uhrzeigersinn, ohne
 * Scrollbalken. Wer neu dran ist, rückt von selbst in die Mitte. Wischen geht jederzeit, beim Loslassen bleibt es dort
 * stehen (User 02.12.2026), erst der nächste Zugwechsel holt die Person am Zug. Die eigene Kachel „Du“ (.oppme) steht
 * mit im Kreis, zwischen dem letzten und dem ersten Gegner.
 * Jeder Gegner steht genau einmal im DOM, damit Flugkarten, Sprechblasen und Tests ihn weiter finden.
 */
import { szResult, unreachable } from '../game/games';
import type { View } from '../game/types';
import { App } from './app';
import { $, isMobile } from './dom';
import { dealerId, turnId } from './helpers';

/** Abstand zwischen den Gegnern und wie weit die nächsten am Rand hervorschauen. */
const GAP = { mobile: 5, desktop: 8 };
const PEEK = { mobile: 12, desktop: 30 };

export const CAR = {
  /** Angezeigter Versatz: Index des Gegners in der Mitte, beim Wischen auch gebrochen */
  shown: 0,
  /** Für wen zuletzt automatisch zentriert wurde */
  actor: null as string | null,
  n: 0,
  /** Zahl der Gegner; nur wenn sie sich ändert, beginnt das Karussell von vorn (die Kachel „Du“ kommt und geht) */
  opps: 0,
  step: 1,
  drag: null as { x: number; off: number; moved: boolean; id: number } | null,
  wheelT: 0,
  /** Gerade am Trackpad seitlich scrollen */
  wheeling: false,
  /** Bis dahin nicht von selbst zur Person am Zug drehen (eigener Wurf auf eine Kachel am Rand) */
  hold: 0,
  /** Letzter Tipp auf eine Kachel, damit der Klick danach nicht doppelt zählt */
  tapAt: 0,
  /**
   * Wer ins Karussell geholt wird, wenn das Spiel es selbst sagt: renderTable setzt specOf(game).actor eines
   * umgestellten Spiels (Kino P7), null heißt wie bisher. So hängt das Karussell nicht an den Render-Dateien.
   */
  who: null as ((v: View) => string | null) | null,
};

/** So lange gleitet das Karussell (CSS in fit.css). */
const SLIDE_MS = 450;
export const CAR_GLIDE_MS = SLIDE_MS;

/** So lange ohne Bewegung am Trackpad gilt als losgelassen. */
const WHEEL_IDLE_MS = 700;

function actorOf(v: View): string | null {
  switch (v.game) {
    case 'durak':
      // Kino P7: Der Verteidiger steht in der Mitte, auch wenn ich angreife. Verteidige ich selbst, der Angreifer
      if (v.phase !== 'play' || !v.dk) return null;
      return v.dk.def !== App.me ? v.dk.def : v.dk.att;
    case 'schnautz':
      // Kino P32: Am Rundenende springt es zuerst zu den Betroffenen (wer ein Leben verliert, schwimmt oder rausfliegt)
      if (v.phase === 'end' || v.phase === 'over')
        return szResult(v.result)?.losers.find((id) => id !== App.me) ?? null;
      return v.phase === 'choose' ? dealerId(v) : v.phase === 'play' ? turnId(v) : null;
    case 'shithead':
    case 'cabo':
    case 'pasch':
    case 'romme':
    case 'maumau':
    case 'bunt':
    case 'gier':
    case 'glocke':
    case 'raus':
      return v.phase === 'choose' ? dealerId(v) : v.phase === 'play' ? turnId(v) : null;
    case 'schocken':
      // Sagt alles über seine Spec: Beim Lüften ist niemand dran, der Stand verriete schon, wer verliert
      return null;
    default:
      return unreachable(v.game);
  }
}

/**
 * Durak entscheidet das Karussell selbst (Verteidiger), die anderen Spiele über ihre Spec (`CAR.who`). Sagt die Spec
 * nichts (Schnautz am Rundenende), gilt `actorOf`, so kann eine Show am Rundenende das Karussell trotzdem führen.
 */
const actorFor = (v: View): string | null => (v.game === 'durak' ? actorOf(v) : (CAR.who?.(v) ?? actorOf(v)));

/**
 * Schmaler darf eine Kachel am PC nicht werden, sonst ragen ihre Tischkarten in die Nachbarn (1024x768 zu acht, Restbefund
 * 2.7). Dann stehen drei statt fünf in der Mitte.
 */
const MIN_W_DESKTOP = 120;

/** Breite einer Kachel bei `vis` Kacheln in der Mitte und `W` Platz */
const tileW = (W: number, vis: number, gap: number, peek: number): number => (W - (vis + 1) * gap - 2 * peek) / vis;

/** Wie viele Gegner ganz in der Mitte stehen: am Handy drei, am PC fünf, wenn sie breit genug werden, sonst drei. */
function visible(W = $('#opps').clientWidth): number {
  if (isMobile()) return 3;
  return tileW(W, 5, GAP.desktop, PEEK.desktop) >= MIN_W_DESKTOP ? 5 : 3;
}

/** Abstand auf dem Kreis, zwischen -n/2 und n/2. */
function circ(d: number, n: number): number {
  const w = ((d % n) + n) % n;
  return w >= n / 2 ? w - n : w;
}

/**
 * Wer auf die andere Seite springt, soll nicht quer über den Tisch gleiten: Er startet um den Kreis versetzt von außen
 * (Rückgabe), sonst gleitet er von `from` (null). `from` ist die Lage gerade eben, mitten im Gleiten auch gebrochen.
 */
export function glideStart(s: number, from: number, n: number): number | null {
  return Number.isFinite(from) && Math.abs(s - from) >= n / 2 ? s - circ(s - from, n) : null;
}

/** Lage einer Kachel in Schritten, solange sie noch gleitet (ihr Ziel steht schon in data-slot), sonst null */
function slotNow(b: HTMLElement, x0: number): number | null {
  if (!b.getAnimations?.().length) return null;
  return (new DOMMatrixReadOnly(getComputedStyle(b).transform).m41 - x0) / CAR.step;
}

const boxesOf = (el: HTMLElement): HTMLElement[] =>
  [...el.children].filter((x) => x.matches('.opp, .oppme')) as HTMLElement[];

/** Versatz, bei dem `pid` auf kürzestem Weg in der Mitte steht, sonst NaN. Für mich die Kachel „Du“. */
function toward(el: HTMLElement, pid: string | null): number {
  const i = boxesOf(el).findIndex((b) => (pid === App.me ? b.matches('.oppme') : b.dataset.pid === pid));
  return i < 0 ? NaN : CAR.shown + circ(i - CAR.shown, CAR.n);
}

/** Setzt alle Gegner an ihren Platz. `animate`: gleitend, sonst sofort. */
function place(el: HTMLElement, off: number, animate: boolean): void {
  const boxes = boxesOf(el);
  const n = boxes.length;
  const W = el.clientWidth;
  const vis = visible(W);
  const cs = getComputedStyle(el);
  const pt = parseFloat(cs.paddingTop) || 0;
  const pb = parseFloat(cs.paddingBottom) || 0;
  const m = isMobile();
  const gap = m ? GAP.mobile : GAP.desktop;
  const peek = m ? PEEK.mobile : PEEK.desktop;
  const w = Math.max(60, tileW(W, vis, gap, peek));
  CAR.step = w + gap;
  const x0 = W / 2 - w / 2;
  // Mitte, Nachbarn und die angeschnittenen am Rand, alles weiter weg bleibt unsichtbar
  const reach = Math.floor(vis / 2) + 1;
  let h = 0;
  const at = (s: number) => `translateX(${(x0 + s * CAR.step).toFixed(1)}px)`;
  const jumped: [HTMLElement, number][] = [];
  boxes.forEach((b, i) => {
    const s = circ(i - off, n);
    const prev = Number(b.dataset.slot);
    // Er kommt von außen herein wie die anderen, sonst stünde er beim Drehen um zwei oder mehr sofort auf einem Platz,
    // über den ein Nachbar noch gleitet. Dreht es mitten im Gleiten neu, zählt die Lage gerade eben, nicht das alte Ziel
    const from = animate ? (slotNow(b, x0) ?? prev) : prev;
    const start = animate ? glideStart(s, from, n) : null;
    b.style.transition = animate && start === null ? '' : 'none';
    b.style.width = `${w}px`;
    b.style.top = `${pt}px`;
    b.style.transform = at(start ?? s);
    if (start !== null) jumped.push([b, s]);
    b.style.visibility = Math.abs(s) < reach + 0.5 ? '' : 'hidden';
    b.dataset.slot = String(s);
    if (b.matches('.opp')) h = Math.max(h, b.offsetHeight);
  });
  if (jumped.length) {
    void el.offsetWidth;
    for (const [b, s] of jumped) {
      b.style.transition = '';
      b.style.transform = at(s);
    }
  }
  // Die Kachel „Du“ ist so hoch wie die Gegner, bestimmt die Höhe aber nicht mit
  boxes.forEach((b) => b.matches('.oppme') && (b.style.height = `${h}px`));
  el.style.height = `${Math.ceil(h + pt + pb)}px`;
}

function clear(el: HTMLElement): void {
  el.classList.remove('car');
  el.style.removeProperty('height');
  boxesOf(el).forEach((b) => {
    ['transition', 'width', 'top', 'transform', 'visibility', 'height'].forEach((k) => b.style.removeProperty(k));
    delete b.dataset.slot;
  });
}

/** Nach jedem Neuzeichnen der Gegner: Karussell an oder aus, wer dran ist, in die Mitte. */
export function layoutOpps(v: View): void {
  const el = $('#opps');
  const n = boxesOf(el).length;
  // In der Tauschrunde am Handy stehen alle als Kacheln da, wenn sie groß genug werden (layoutSwapOpps). Die eigene
  // Kachel zählt dafür nicht mit
  const opps = el.querySelectorAll(':scope > .opp').length;
  // Gier: eine Zeile je Person (Tisch B, Wahl des Users 27.12.2026). Klingelstreich zählt alle offenen Karten zusammen,
  // bei Rausschmiss stehen die Wartenden an ihrem Platz
  const on = opps > visible() && !el.dataset.grid && !['gier', 'glocke', 'raus'].includes(v.game);
  if (!on) {
    clear(el);
    CAR.n = n;
    CAR.opps = opps;
    return;
  }
  el.classList.add('car');
  if (CAR.opps !== opps) {
    CAR.shown = 0;
    CAR.actor = null;
  }
  CAR.n = n;
  CAR.opps = opps;
  const actor = actorFor(v);
  let target = CAR.shown;
  // Bei jedem Zugwechsel zur Person am Zug. Bin ich selbst dran (die Kachel „Du“ ist dann weg, der Kreis schließt sich)
  // oder wische gerade, bleibt es stehen
  if (actor !== CAR.actor && !CAR.drag && !CAR.wheeling && Date.now() >= CAR.hold) {
    CAR.actor = actor;
    const to = toward(el, actor);
    if (actor !== App.me && to === to) target = to;
  }
  place(el, CAR.shown, false);
  if (target !== CAR.shown) {
    void el.offsetWidth;
    CAR.shown = target;
    place(el, target, true);
  }
}

/** Nach Größenänderung neu ausmessen. */
export function relayoutOpps(): void {
  const el = $('#opps');
  if (el.classList.contains('car')) place(el, CAR.shown, false);
}

function snap(el: HTMLElement, to: number): void {
  CAR.shown = to;
  place(el, to, true);
}

/** Loslassen nach dem Wischen: auf die nächste ganze Kachel einrasten und dort bleiben. */
const rest = (el: HTMLElement): void => snap(el, Math.round(CAR.shown));

/** Zurück zur Person, die gerade dran ist (nach einem festgehaltenen Wurf). */
function snapBack(el: HTMLElement): void {
  const v = App.view;
  const actor = v ? actorFor(v) : null;
  CAR.actor = actor;
  const to = toward(el, actor);
  snap(el, actor !== App.me && to === to ? to : Math.round(CAR.shown));
}

/** Liegt die Mitte der Kachel außerhalb des sichtbaren Bereichs? */
export function offscreen(box: Element): boolean {
  const r = box.getBoundingClientRect();
  const o = $('#opps').getBoundingClientRect();
  const cx = r.left + r.width / 2;
  return (box as HTMLElement).style.visibility === 'hidden' || cx < o.left || cx > o.right;
}

/** Dreht eine Kachel in die Mitte und hält sie dort, bis carouselRelease (höchstens 10 s). Gibt zurück, wie lange das Drehen dauert. */
export function carouselShow(pid: string): number {
  const el = $('#opps');
  if (!el.classList.contains('car')) return 0;
  const box = boxesOf(el).find((b) => b.dataset.pid === pid);
  if (!box || !offscreen(box)) return 0;
  // Höchstens 10 s, falls die Freigabe ausbleibt; sonst folgt das Karussell nie wieder der Person am Zug
  CAR.hold = Date.now() + 10_000;
  snap(el, toward(el, pid));
  return SLIDE_MS;
}

/** Zeremonie: Kachel in die Mitte holen, ohne sie festzuhalten. Gibt zurück, ob gedreht wird. */
export function focusOpp(pid: string): boolean {
  const el = $('#opps');
  if (!el.classList.contains('car') || CAR.drag || CAR.wheeling) return false;
  const to = toward(el, pid);
  // Fehlt die Kachel, ist `to` NaN und der Vergleich falsch
  if (!(Math.abs(to - CAR.shown) >= 0.01)) return false;
  CAR.actor = pid;
  snap(el, to);
  return true;
}

/** Ziehen hält am Rand (Cabo-Blindtausch): einen Platz weiter drehen, -1 holt die linke Kachel. Gibt zurück, ob gedreht. */
export function carouselNudge(dir: -1 | 1): boolean {
  const el = $('#opps');
  if (!el.classList.contains('car') || CAR.drag || CAR.wheeling) return false;
  snap(el, Math.round(CAR.shown) + dir);
  return true;
}

/** Wieder frei: zurück zur Person am Zug, außer es wischt gerade jemand. */
export function carouselRelease(): void {
  if (CAR.hold === 0) return;
  CAR.hold = 0;
  const el = $('#opps');
  if (el.classList.contains('car') && !CAR.drag && !CAR.wheeling) snapBack(el);
}

/**
 * Wischen mit Finger oder Maus und seitliches Scrollen am Trackpad. `onTap`: Tipp ohne Wischen auf eine Kachel, die
 * Wurfziel ist. `onAct`: Tipp ohne Wischen auf etwas anderes Antippbares in einer Kachel (Cabo: fremde Karte).
 */
export function initCarousel(onTap?: (pid: string) => void, onAct?: (el: HTMLElement) => void): void {
  const el = $('#opps');
  // Im resize-Ereignis und im Frame danach liefert der Browser manchmal noch Abstände und Höhen der vorigen Größe
  // (gesehen mit „Bewegung reduzieren“, dann wird das Karussell zu hoch). Erst im übernächsten Frame stimmen sie,
  // dann noch einmal setzen. Gleitend, damit ein laufendes Drehen nicht abbricht, ohne Änderung bewegt sich nichts
  let settle = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(settle);
    settle = requestAnimationFrame(() => {
      settle = requestAnimationFrame(() => {
        if (el.classList.contains('car') && !CAR.drag) place(el, CAR.shown, true);
      });
    });
  });
  el.addEventListener('pointerdown', (e) => {
    if (!el.classList.contains('car') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    CAR.drag = { x: e.clientX, off: CAR.shown, moved: false, id: e.pointerId };
    // Sofort festhalten: Die Gegner werden bei jedem Zug neu gezeichnet, ohne Festhalten gingen die Ereignisse verloren
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    const d = CAR.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 6) return;
    d.moved = true;
    CAR.shown = d.off - dx / CAR.step;
    place(el, CAR.shown, false);
  });
  const end = (e: PointerEvent) => {
    const d = CAR.drag;
    if (!d || d.id !== e.pointerId) return;
    CAR.drag = null;
    if (d.moved) {
      rest(el);
      return;
    }
    // Mit Festhalten erreicht der Klick die Kachel nicht immer, deshalb hier selbst nachsehen
    if (e.type !== 'pointerup') return;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const box = hit?.closest<HTMLElement>('.opp[data-pid]');
    if (!box?.dataset.pid) return;
    // Liegt unter dem Finger etwas anderes als das Wurfziel, gilt der Tipp dem (etwa eine fremde Karte bei Cabo)
    const target = hit?.closest<HTMLElement>('[data-act]');
    if (target && target.dataset.act !== 'aim' && box.contains(target)) {
      onAct?.(target);
      // Erst danach: Der Klick, den der Browser vielleicht noch hinterherschickt, zählt dann nicht doppelt
      CAR.tapAt = Date.now();
      return;
    }
    if (!onTap || box.dataset.act !== 'aim') return;
    CAR.tapAt = Date.now();
    onTap(box.dataset.pid);
  };
  // Bis drei Gegner öffnet der Klick am document. WebKit schickt ihn nach einem Tipp nur, wenn unterwegs jemand horcht
  el.addEventListener('click', () => undefined);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
  el.addEventListener(
    'wheel',
    (e) => {
      if (!el.classList.contains('car') || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      CAR.wheeling = true;
      CAR.shown += e.deltaX / CAR.step;
      place(el, CAR.shown, false);
      clearTimeout(CAR.wheelT);
      // Das Trackpad meldet kein Loslassen, nur Bewegung samt Nachschwingen. Erst wenn eine Weile nichts kommt, zurück
      CAR.wheelT = window.setTimeout(() => {
        CAR.wheeling = false;
        rest(el);
      }, WHEEL_IDLE_MS);
    },
    { passive: false },
  );
}
