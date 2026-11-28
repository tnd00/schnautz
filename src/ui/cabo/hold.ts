/*
 * Cabo schnappen ohne Ziehen (2.9): Wer nicht dran ist, hält eine eigene Karte kurz gedrückt, ein Ring am Finger
 * füllt sich. Ist er voll, geht der Schnapp mit der Oberkarte raus, die beim Aufsetzen oben lag (Karenz beim
 * Gastgeber, src/game/cabo.ts). Ein kurzer Tipp schnappt nie, er nennt nur den Weg (cbTapMine). Wandert der Finger
 * so weit wie die Schwelle fürs Ziehen, gehört die Geste dem Ziehen. Am Zug bleibt alles beim Alten, Tastatur und
 * Vorleser nehmen den Knopf „Schnappen“. Nachgeladen von ./input.ts beim ersten Cabo-Tisch, ohne eigenes CSS.
 */
import type { Card } from '../../game/types';
import { haptic } from '../a11y/haptic';
import { App } from '../app';
import { cbCanSnap, cbRole } from '../render/cabo';
import { pastSlop, pointerKind, type PointerKind } from '../table/dragmath';
import { cbHoldSnap } from './input';

/** So lange hält der Finger, bis geschnappt wird */
export const HOLD_MS = 350;
/** Erst danach erscheint der Ring, damit ein kurzer Tipp nicht aufblitzt */
const RING_DELAY_MS = 90;
/** Den Klick nach dem Loslassen schluckt der Tisch noch so lange, sonst käme der Hinweis zum Halten hinterher */
const EAT_MS = 450;

const H = {
  id: -1,
  sid: -1,
  top: undefined as Card | undefined,
  x: 0,
  y: 0,
  kind: 'touch' as PointerKind,
  t: 0 as ReturnType<typeof setTimeout> | 0,
  ringT: 0 as ReturnType<typeof setTimeout> | 0,
  ring: null as HTMLElement | null,
  /** Zeiger, dessen Loslassen nach dem Schnapp noch kommt, und bis wann sein Klick verfällt */
  eat: -1,
  eatUntil: 0,
};

/** Geht Schnappen per Halten gerade? Nur nicht am Zug, ohne Schnapp-Knopf an und wenn die Ablage etwas hat. */
function canHold(): boolean {
  const v = App.view;
  return !!v && v.game === 'cabo' && !App.busy && !App.cs.snap && cbRole(v) === 'wait' && cbCanSnap(v);
}

function stop(): void {
  if (H.t) clearTimeout(H.t);
  if (H.ringT) clearTimeout(H.ringT);
  H.t = H.ringT = 0;
  H.id = -1;
  H.ring?.remove();
  H.ring = null;
}

/** Ring um die Fingerspitze, groß genug, dass er neben dem Finger zu sehen ist. Farben nur aus Tisch-Tokens. */
function ringAt(x: number, y: number, ms: number): HTMLElement {
  const r = 40;
  const len = 2 * Math.PI * 17;
  const el = document.createElement('div');
  el.className = 'cbhold-ring';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;left:${x - r}px;top:${y - r}px;width:${2 * r}px;height:${2 * r}px;pointer-events:none;z-index:60`;
  el.innerHTML =
    '<svg viewBox="0 0 40 40" width="100%" height="100%" style="transform:rotate(-90deg)">' +
    '<circle cx="20" cy="20" r="17" fill="none" stroke-width="5" style="stroke:color-mix(in srgb, var(--tb-shade) 40%, transparent)"/>' +
    `<circle cx="20" cy="20" r="17" fill="none" stroke-width="5" stroke-linecap="round" stroke-dasharray="${len}" style="stroke:var(--tb-accent)"/>` +
    '</svg>';
  document.body.append(el);
  el.querySelectorAll('circle')[1]?.animate([{ strokeDashoffset: `${len}px` }, { strokeDashoffset: '0px' }], {
    duration: ms,
    fill: 'forwards',
  });
  return el;
}

function done(): void {
  const { sid, top, id } = H;
  stop();
  if (!canHold()) return;
  H.eat = id;
  haptic('small');
  cbHoldSnap(sid, top);
}

function onDown(e: PointerEvent): void {
  // Ein zweiter Finger bricht ab
  if (H.id !== -1) return stop();
  if (!e.isPrimary || e.button !== 0 || !canHold()) return;
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('#me .cbslot[data-act="cbm"]') : null;
  const sid = Number(el?.dataset.sid);
  if (!el || !Number.isInteger(sid)) return;
  Object.assign(H, {
    id: e.pointerId,
    sid,
    top: App.view?.cb?.pile.at(-1),
    x: e.clientX,
    y: e.clientY,
    kind: pointerKind(e.pointerType),
  });
  H.ringT = setTimeout(() => (H.ring = ringAt(H.x, H.y, HOLD_MS - RING_DELAY_MS)), RING_DELAY_MS);
  H.t = setTimeout(done, HOLD_MS);
}

function onMove(e: PointerEvent): void {
  if (e.pointerId === H.id && pastSlop(H.kind, e.clientX - H.x, e.clientY - H.y)) stop();
}

function onEnd(e: PointerEvent): void {
  if (e.pointerId === H.eat) {
    H.eat = -1;
    H.eatUntil = Date.now() + EAT_MS;
  }
  if (e.pointerId === H.id) stop();
}

function eatClick(e: MouseEvent): void {
  if (!H.eatUntil || Date.now() > H.eatUntil || e.detail === 0) return;
  H.eatUntil = 0;
  if (!(e.target instanceof Element) || !e.target.closest('#table')) return;
  e.preventDefault();
  e.stopPropagation();
}

let on = false;

/** Hängt die Zeiger an, einmal. */
export function initHold(): void {
  if (on || typeof document === 'undefined') return;
  on = true;
  document.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);
  window.addEventListener('click', eatClick, true);
  // Langes Drücken öffnet sonst am Android das Kontextmenü
  window.addEventListener('contextmenu', (e) => {
    if (H.id !== -1 || H.eat !== -1) e.preventDefault();
  });
}
