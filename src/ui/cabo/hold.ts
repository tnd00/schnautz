/*
 * Cabo schnappen ohne Ziehen (2.9): Wer nicht dran ist, hält eine eigene Karte kurz gedrückt, ein Ring am Finger
 * füllt sich. Ist er voll, geht der Schnapp mit der Oberkarte raus, die beim Aufsetzen oben lag (Karenz beim
 * Gastgeber, src/game/cabo.ts). Ein kurzer Tipp schnappt nie, er nennt nur den Weg (cbTapMine). Wandert der Finger
 * so weit wie die Schwelle fürs Ziehen, gehört die Geste dem Ziehen. Am Zug bleibt alles beim Alten, Tastatur und
 * Vorleser nehmen den Knopf „Schnappen“. Mit der Hausregel „fremde Karten schnappen“ geht das auch auf fremden Karten,
 * danach wählt man die eigene, die man dafür abgibt (cbHoldSteal). Nachgeladen von ./input.ts beim ersten Cabo-Tisch,
 * ohne eigenes CSS.
 *
 * Cabo rufen (2.10): Den Knopf „Cabo!“ 0,6 s halten füllt einen Ring in Spielfarbe mit Trommelwirbel und ruft. Ein
 * kurzer Tipp, ein Klick vom Vorleser oder ein kurzes Enter öffnet stattdessen die Rückfrage (cbButton). Die Tastatur
 * hält Enter oder Leertaste.
 */
import { cbWhyNot } from '../../game/cabo';
import type { Action, Card } from '../../game/types';
import { haptic } from '../a11y/haptic';
import { App } from '../app';
import { cbCanSnap, cbRole } from '../render/cabo';
import { pastSlop, pointerKind, type PointerKind } from '../table/dragmath';
import { noteTap, showReject } from '../feedback';
import { frameOpen, onFrame } from '../frame-pause';
import { unlockAudio } from '../sound';
import { cbButton, cbCallNow, cbHoldSnap, cbStealPick } from './input';
import { drum } from './kino';

/** So lange hält der Finger, bis geschnappt wird */
export const HOLD_MS = 350;
/** Erst danach erscheint der Ring, damit ein kurzer Tipp nicht aufblitzt */
const RING_DELAY_MS = 90;
/** Den Klick nach dem Loslassen schluckt der Tisch noch so lange, sonst käme der Hinweis zum Halten hinterher */
const EAT_MS = 450;

const H = {
  id: -1,
  sid: -1,
  /** Wem die gehaltene Karte gehört */
  owner: '',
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
  return !!v && v.game === 'cabo' && !App.busy && !frameOpen() && !App.cs.snap && cbRole(v) === 'wait' && cbCanSnap(v);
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
  const { sid, top, id, owner } = H;
  stop();
  if (!canHold()) return;
  H.eat = id;
  haptic('small');
  if (owner === App.me) cbHoldSnap(sid, top);
  else steal(owner, sid, top);
}

/**
 * Fremde Karte gehalten (Hausregel): Schnapp-Modus an mit dieser Karte, danach wählt man die eigene, die man dafür
 * abgibt. Gesperrt (etwa geschützt nach dem Ruf) nennt sie nur ihren Grund.
 */
function steal(owner: string, id: number, top: Card | undefined): void {
  const v = App.view;
  if (!v?.cb?.P[owner]?.some((s) => s.id === id)) return;
  unlockAudio();
  const a: Action = { type: 'cbsnap', id, to: owner, top };
  const no = cbWhyNot(v, App.me, a);
  if (no && no.e !== 'cb.pickGive') {
    noteTap(a.type, [`#opps .opp[data-pid="${CSS.escape(owner)}"] .cbslot[data-sid="${CSS.escape(String(id))}"]`]);
    showReject(no, a.type);
  } else cbStealPick(owner, id, top, true);
}

function onDown(e: PointerEvent): void {
  const call = callBtn(e.target);
  if (call) {
    if (K.id === -1 && !K.key) callDown(e, call);
    return;
  }
  // Ein zweiter Finger bricht ab
  if (H.id !== -1) return stop();
  if (!e.isPrimary || e.button !== 0 || !canHold()) return;
  const el =
    e.target instanceof Element
      ? e.target.closest<HTMLElement>('#me .cbslot[data-act="cbm"], #opps .cbslot[data-o]')
      : null;
  const sid = Number(el?.dataset.sid);
  const owner = el?.closest('#me') ? App.me : (el?.dataset.o ?? '');
  // Fremde Karten nur mit der Hausregel, sonst gehört die Geste dem Karussell
  if (!el || !Number.isInteger(sid) || (owner !== App.me && !App.view?.rules.cb?.steal)) return;
  Object.assign(H, {
    id: e.pointerId,
    sid,
    owner,
    top: App.view?.cb?.pile.at(-1),
    x: e.clientX,
    y: e.clientY,
    kind: pointerKind(e.pointerType),
  });
  H.ringT = setTimeout(() => (H.ring = ringAt(H.x, H.y, HOLD_MS - RING_DELAY_MS)), RING_DELAY_MS);
  H.t = setTimeout(done, HOLD_MS);
}

function onMove(e: PointerEvent): void {
  if (e.pointerId === K.id && pastSlop(K.kind, e.clientX - K.x, e.clientY - K.y)) callStop();
  if (e.pointerId === H.id && pastSlop(H.kind, e.clientX - H.x, e.clientY - H.y)) stop();
}

function onEnd(e: PointerEvent): void {
  if (e.pointerId === H.eat) {
    H.eat = -1;
    H.eatUntil = Date.now() + EAT_MS;
  }
  if (e.pointerId === H.id) stop();
  if (e.pointerId === K.id) callStop();
}

function eatClick(e: MouseEvent): void {
  if (!H.eatUntil || Date.now() > H.eatUntil || e.detail === 0) return;
  H.eatUntil = 0;
  if (!(e.target instanceof Element) || !e.target.closest('#table')) return;
  e.preventDefault();
  e.stopPropagation();
}

/** So lange hält man „Cabo!“, bis gerufen wird */
export const CALL_MS = 600;

const K = {
  id: -1,
  key: false,
  x: 0,
  y: 0,
  kind: 'touch' as PointerKind,
  t: 0 as ReturnType<typeof setTimeout> | 0,
  ring: null as HTMLElement | null,
  hush: null as (() => void) | null,
};

const callBtn = (t: EventTarget | null): HTMLElement | null =>
  t instanceof Element ? t.closest<HTMLElement>('#me [data-act="cbcabo"]') : null;

/** Darf ich gerade rufen? Sonst nennt der Knopf beim Tipp seinen Grund wie bisher. */
function canCall(): boolean {
  const v = App.view;
  return (
    !!v &&
    v.game === 'cabo' &&
    !App.busy &&
    !frameOpen() &&
    cbRole(v) === 'draw' &&
    !cbWhyNot(v, App.me, { type: 'cbcabo' })
  );
}

function callStop(): void {
  if (K.t) clearTimeout(K.t);
  K.t = 0;
  K.id = -1;
  K.key = false;
  K.ring?.remove();
  K.ring = null;
  K.hush?.();
  K.hush = null;
}

function callStart(btn: HTMLElement): void {
  const r = btn.getBoundingClientRect();
  K.ring = ringAt(r.left + r.width / 2, r.top + r.height / 2, CALL_MS);
  K.hush = drum(CALL_MS);
  K.t = setTimeout(() => {
    const id = K.id;
    K.t = 0;
    K.hush = null;
    callStop();
    if (!canCall()) return;
    // Den Klick nach dem Loslassen schlucken, sonst käme die Rückfrage hinterher
    H.eat = id;
    if (id === -1) H.eatUntil = Date.now() + EAT_MS;
    haptic('mid');
    cbCallNow();
  }, CALL_MS);
}

/** Zeiger auf „Cabo!“: halten ruft, früh loslassen lässt den Klick durch (Rückfrage) */
function callDown(e: PointerEvent, btn: HTMLElement): void {
  if (!e.isPrimary || e.button !== 0 || !canCall()) return;
  Object.assign(K, { id: e.pointerId, x: e.clientX, y: e.clientY, kind: pointerKind(e.pointerType) });
  callStart(btn);
}

const isHoldKey = (e: KeyboardEvent): boolean => e.key === 'Enter' || e.key === ' ';

function onKeyDown(e: KeyboardEvent): void {
  if (!isHoldKey(e) || !callBtn(e.target)) return;
  e.preventDefault();
  if (e.repeat || K.key || K.t) return;
  if (!canCall()) {
    cbButton('cbcabo');
    return;
  }
  K.key = true;
  callStart(callBtn(e.target) as HTMLElement);
}

function onKeyUp(e: KeyboardEvent): void {
  if (!isHoldKey(e) || !callBtn(e.target)) return;
  e.preventDefault();
  if (!K.key) return;
  // Zu früh losgelassen: wie ein kurzer Tipp, also die Rückfrage
  const early = !!K.t;
  callStop();
  if (early) cbButton('cbcabo');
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
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);
  // Langes Drücken öffnet sonst am Android das Kontextmenü
  window.addEventListener('contextmenu', (e) => {
    if (H.id !== -1 || H.eat !== -1 || K.id !== -1) e.preventDefault();
  });
  // Rahmen der App geht auf (W11): Halten bricht ohne Schnapp und ohne Ruf ab
  onFrame((open) => {
    if (!open) return;
    stop();
    callStop();
  });
}
