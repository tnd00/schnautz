/*
 * Klingelstreich bedienen: umdrehen und klingeln. Beim Klingeln zählt der Beginn der Berührung (event.timeStamp), deshalb
 * hört die Klingel selbst auf pointerdown statt auf den Klick. Der Klick bleibt der Weg für Vorleser. Leertaste klingelt
 * immer, egal welcher Knopf gerade den Fokus hat.
 */
import type { View } from '../../game/types';
import { glAim, glClock, glRing } from '../../net/glocke';
import { doAct } from '../../net/dispatch';
import { App } from '../app';
import { $opt } from '../dom';
import { noteTap, showReject } from '../feedback';
import { sfx, unlockAudio } from '../sound';
import { canRing, glBtnWhy, glOf, isOut, noteHit, ringWhy } from './logic';

/** So lange bleibt die Klingel gedrückt, und so lange gilt ein Klick danach als dieselbe Berührung */
const PRESS_MS = 450;
let last = -Infinity;
let up: ReturnType<typeof setTimeout> | undefined;

/** So lange nach dem Klingeln klingt das Urteil, so hat der User beides zusammen gehört und gewählt */
export const VERDICT_MS = 550;
let rang = -Infinity;

export function bell(vol = 1): void {
  sfx('gl_klingel', vol);
  rang = performance.now();
}
/** Wie lange das Urteil noch warten muss. Ein Rennen dauert mal kürzer und mal länger als sein Klang */
export const verdictIn = (): number => Math.max(0, Math.round(rang + VERDICT_MS - performance.now()));

/** `at` in der Uhr, in der auch glSeen gemeldet wird. Erst der Ton, dann die Rechnung. Auf jeden Schlag kommt eine Antwort */
export function ringAt(v: View, at: number): void {
  if (!canRing(v)) return;
  bell();
  const c = glAim(at);
  const no = ringWhy(v, c, at);
  // Beim Gastgeber fällt das Urteil schon in glRing, der Schlag muss also vorher gemerkt sein
  if (c && !no) noteHit(v, c);
  if (c && !c.again) glRing(c);
  if (!no) return;
  noteTap('glring', ['#glbell']);
  showReject(no, 'glring');
}

function ring(at: number): void {
  const v = App.view;
  if (!v || !glOf(v) || v.phase !== 'play') return;
  last = performance.now();
  unlockAudio();
  if (canRing(v)) {
    glClock(false);
    ringAt(v, at);
    $opt('#glbell')?.classList.add('an');
    clearTimeout(up);
    up = setTimeout(() => $opt('#glbell')?.classList.remove('an'), PRESS_MS);
    return;
  }
  if (!isOut(v, App.me)) return;
  noteTap('glring', ['#glbell']);
  showReject({ e: 'gl.out' }, 'glring');
}

const free = (t: EventTarget | null): boolean =>
  !$opt('#modal > *') && !(t instanceof Element && t.closest('input, textarea, select, [contenteditable]'));

if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button === 0 && e.target instanceof Element && e.target.closest('#glbell')) ring(e.timeStamp);
    },
    { capture: true, passive: true },
  );
  const space = (e: KeyboardEvent): boolean =>
    e.key === ' ' && App.view?.game === 'glocke' && App.view.phase === 'play' && free(e.target);
  document.addEventListener('keydown', (e) => {
    if (!space(e)) return;
    e.preventDefault();
    if (!e.repeat) ring(e.timeStamp);
  });
  // Sonst drückt der Browser beim Loslassen noch den Knopf mit dem Fokus
  document.addEventListener('keyup', (e) => space(e) && e.preventDefault());
}

/** Tipp auf ein `[data-act]` am Tisch (GameUI.tap). true: erledigt */
export function glTap(act: string): boolean {
  const v = App.view;
  if (!v || !glOf(v) || !act.startsWith('gl')) return false;
  if (act === 'glring') {
    if (performance.now() - last > PRESS_MS) ring(performance.now());
    return true;
  }
  if (act !== 'glflip' && act !== 'gldeck') return false;
  if (App.busy) return true;
  const no = glBtnWhy(v);
  if (no) {
    noteTap('glflip', [`#table [data-act="${act}"]`]);
    showReject(no, 'glflip');
    return true;
  }
  glFlipNow();
  return true;
}

export function glFlipNow(): void {
  unlockAudio();
  App.busy = true;
  doAct({ type: 'glflip' });
}
