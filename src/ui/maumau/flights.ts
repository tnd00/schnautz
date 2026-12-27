/*
 * Mau-Mau: Karten gleiten von ihrer alten Stelle an die neue. Vor dem Zeichnen merkt sich mmSnap, wo jede eigene Karte
 * lag, danach bewegt sich das echte Element. Was andere legen, kommt von ihrem Platz, Verdecktes fliegt als Rücken.
 */
import type { LogEntry, View } from '../../game/types';
import { flyG } from '../animations';
import { App } from '../app';
import { $opt, reduceMotion } from '../dom';
import { panelFor } from '../feedback';
import { SAY } from '../levels';
import { sfxCalm } from '../sound';
import { dragLanded } from '../table/drag';

export type MmSnap = Map<string, DOMRect>;

const MS = 360;
/** So viele Rücken fliegen höchstens hintereinander, die Zahl am Platz sagt den Rest */
const BACKS = 4;
const cards = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('#center .mmpile .card[data-fk], #me .mmhand .card[data-fk]'));
const codeOf = (el: HTMLElement): string => el.dataset.fk!.replace(/^\w+:/, '');

export function mmSnap(prev: View): MmSnap {
  const m: MmSnap = new Map();
  if (prev.game === 'maumau') for (const el of cards()) m.set(codeOf(el), el.getBoundingClientRect());
  return m;
}

export function mmFlights(prev: View, v: View, snap: MmSnap | null, fresh: readonly LogEntry[]): void {
  if (!prev.mm || !v.mm || prev.games !== v.games || prev.mm.r !== v.mm.r) return;
  const took = fresh.flatMap((e) => ((e.k === 'mmdraw' || e.k === 'mmforgot') && e.cnt ? [e] : []));
  const laid = fresh.flatMap((e) => (e.k === 'mmplay' ? [e] : []));
  const pile = took.some((e) => e.k === 'mmdraw' && e.p === App.me && e.cnt >= SAY.mmChain);
  if (fresh.some((e) => e.k === 'mmmix')) sfxCalm('deal', 600);
  // Muss ich im selben Schub den Haufen ziehen, klingt nur das Pech (say.ts)
  else if (laid.length) sfxCalm(laid.at(-1)?.pen && !pile ? 'mm_sieben' : 'card', 200);
  // Bei „Mau“ vergessen sind die Karten schon im Klang
  else if (took.some((e) => e.k === 'mmdraw')) sfxCalm('draw', 600);
  if (laid.some((e) => e.rev)) sfxCalm('mm_richtung', 600);
  if (fresh.some((e) => e.k === 'mmsit')) sfxCalm('mm_aussetzen', 600);
  if (fresh.some((e) => e.k === 'mmwish')) sfxCalm('mm_wunsch', 600);
  if (!snap || reduceMotion()) return;
  // Losgelassene Karten starten dort, wo der Finger sie ließ
  const land = dragLanded();
  if (land?.key.g === 'maumau' && land.key.from === 'hand' && land.rects[0]) snap.set(land.key.card, land.rects[0]);
  const deck = $opt('#center [data-k="deck"]')?.getBoundingClientRect();
  const rectOf = (pid: string): DOMRect | undefined => panelFor(pid)?.getBoundingClientRect();
  let moved = false;
  for (const el of cards()) {
    const c = codeOf(el);
    const by = laid.filter((e) => e.c === c).pop()?.p;
    const a = snap.get(c) ?? (by && by !== App.me ? rectOf(by) : el.closest('#me') ? deck : undefined);
    const b = el.getBoundingClientRect();
    if (!a || !b.width || (Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2)) continue;
    const dx = a.left + a.width / 2 - b.left - b.width / 2;
    const dy = a.top + a.height / 2 - b.top - b.height / 2;
    const s = Math.min(3, Math.max(0.3, (snap.has(c) ? a.width : b.width * 0.8) / b.width));
    moved ||= !!el.closest('#center');
    el.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: s, zIndex: 6 },
        { translate: '0 0', scale: 1, zIndex: 6 },
      ],
      { duration: MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }
  // Die Mitte liegt im DOM vor dem eigenen Platz, ihre Karte flöge sonst darunter durch
  const center = $opt('#center');
  if (moved && center) {
    center.classList.add('mmfly');
    setTimeout(() => center.classList.remove('mmfly'), MS);
  }
  if (!deck) return;
  for (const e of took) {
    if (e.p === App.me) continue;
    for (let i = 0; i < Math.min(e.cnt, BACKS); i++)
      setTimeout(
        () => App.view === v && flyG(deck, rectOf(e.p), null, { pid: e.p, w: deck.width, fade: true, dur: 460 }),
        i * 110,
      );
  }
}
