/*
 * Klingelstreich: den Rücken im richtigen Moment wegnehmen und messen, wann das Motiv zu sehen war. Dazu die Flüge nach
 * einem Urteil. Zeichnet die App den Tisch, misst sie selbst (src/native/tisch/glocke.ts), hier klingt es dann nur.
 */
import type { LogEntry, View } from '../../game/types';
import { GL_STILL_MS } from '../../game/glocke-zeit';
import { GL_FLY_MS, glClock, glQuiet, glSeen } from '../../net/glocke';
import { App, watch } from '../app';
import { say } from '../a11y/say';
import { $opt, reduceMotion } from '../dom';
import { nameOf } from '../helpers';
import { render } from '../render/index';
import { sfx } from '../sound';
import { GL, glLook, glOf, openSay, quietTil } from './logic';

/** Eine Berührung kann schon da sein, bevor der Browser sie meldet: So weit liegt „bis hier nichts“ zurück */
const LATE_MS = 50;
/** Misst gerade die App? */
const native = (): boolean => !!watch.scene?.('glocke');

let quiet: ReturnType<typeof setInterval> | undefined;

function listen(): void {
  clearInterval(quiet);
  quiet = setInterval(() => {
    const v = App.view;
    if (!v || Date.now() > quietTil(v)) {
      clearInterval(quiet);
      // Die Szene sagt der App, dass sie nicht mehr melden muss
      watch.table?.();
    } else if (!native()) {
      glClock(false);
      glQuiet(performance.now() - LATE_MS);
    }
  }, GL_STILL_MS);
}

/** Jetzt darf man die Karte sehen */
function reveal(bild: number): void {
  const v = App.view;
  const S = glOf(v);
  if (!v || !S || S.t !== bild || GL.bild !== bild) return;
  GL.open = true;
  for (const el of document.querySelectorAll<HTMLElement>('#table .glopen[data-say]')) {
    el.setAttribute('aria-label', el.dataset.say!);
    delete el.dataset.say;
    el.querySelector('.zu')?.classList.remove('zu');
  }
  if (GL.neu) sfx('gl_karte');
  watch.table?.();
  if (native()) return;
  requestAnimationFrame((ts) => {
    glClock(false);
    glSeen(S, ts);
  });
  if (GL.neu && v.phase === 'play') say(`${nameOf(v, GL.neu.p)}, ${openSay(S, GL.neu.p)}`);
}

/** Vor dem Zeichnen (GameUI.sync): Liegt ein neues Bild da, die Uhr zum Aufdecken stellen */
export function glSync(v: View): void {
  if (!glLook(v)) return;
  const bild = GL.bild;
  setTimeout(() => reveal(bild), Math.max(0, GL.at - Date.now()));
  if (quietTil(v)) listen();
  // Danach geht „Umdrehen“ wieder
  if (GL.free > Date.now()) setTimeout(() => App.view?.game === 'glocke' && render(), GL_FLY_MS + 20);
}

/** Lage aller Karten vor dem Zeichnen, dazu wer sie bekommt */
export type GlSnap = { src: DOMRect; pic: string; zu: boolean; pid: string }[];

export const glSnap = (): GlSnap =>
  Array.from(document.querySelectorAll<HTMLElement>('#table .glopen .glc, #table .glpot .glc')).map((el) => ({
    src: el.getBoundingClientRect(),
    pic: el.style.getPropertyValue('--pic'),
    zu: el.classList.contains('zu'),
    pid: el.closest<HTMLElement>('.glopen')?.dataset.gl ?? '',
  }));

const seatBox = (id: string): DOMRect | undefined =>
  (id === App.me
    ? ($opt('#me .gldeck') ?? $opt('#me'))
    : $opt(`#opps .opp[data-pid="${CSS.escape(id)}"]`)
  )?.getBoundingClientRect();

function fly(src: DOMRect, to: DOMRect, delay: number, pic: string): void {
  if (!src.width || !to.width) return;
  const el = document.createElement('span');
  el.className = `glc glfly${pic ? '' : ' zu'}`;
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${src.left}px;top:${src.top}px;width:${src.width}px;height:${src.height}px`;
  if (pic) el.style.setProperty('--pic', pic);
  document.body.append(el);
  const dx = to.left + to.width / 2 - src.left - src.width / 2;
  const dy = to.top + to.height / 2 - src.top - src.height / 2;
  const a = el.animate(
    [
      { translate: '0 0', scale: 1 },
      { translate: `${dx}px ${dy}px`, scale: 0.45, opacity: 0.6 },
    ],
    { duration: 520, delay, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' },
  );
  const weg = (): void => el.remove();
  a.finished.then(weg, weg);
}

/** Nach dem Zeichnen (GameUI.flights): Der Haufen fliegt zu wem er gehört, Strafkarten zu den anderen */
export function glFlights(prev: View, v: View, snap: GlSnap | null, fresh: readonly LogEntry[]): void {
  if (!snap || prev.games !== v.games || native() || reduceMotion()) return;
  for (const e of fresh) {
    if (e.k === 'glwin' || e.k === 'gltie' || (e.k === 'glfalse' && e.cnt !== undefined)) {
      const to =
        e.k === 'gltie' ? $opt('#center .glpot')?.getBoundingClientRect() : seatBox(e.k === 'glwin' ? e.p : e.who[0]);
      if (to) snap.forEach((s, i) => fly(s.src, to, i * 25, s.zu ? '' : s.pic));
    } else if (e.k === 'glfalse') {
      const src = seatBox(e.p);
      // Klein wie eine Karte, sonst flöge die ganze Kachel
      const w = snap[0]?.src.width ?? 48;
      if (src)
        e.who.forEach((id, i) => {
          const to = seatBox(id);
          if (to) fly(new DOMRect(src.x + src.width / 2 - w / 2, src.y, w, w * 1.4), to, i * 40, '');
        });
    }
  }
}
