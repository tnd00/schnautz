/*
 * Rommé: Karten gleiten von ihrer alten Stelle an die neue. Vor dem Zeichnen merkt sich roSnap, wo jede offene Karte lag,
 * danach bewegt sich das echte Element (auch der Joker, und Figuren, die im Feld rücken). Was von anderen kommt, startet
 * an ihrem Platz, Verdecktes fliegt als Rücken vom Stapel.
 */
import { isJoker } from '../../game/romme';
import type { LogEntry, View } from '../../game/types';
import { flyG } from '../animations';
import { App } from '../app';
import { $opt, reduceMotion } from '../dom';
import { panelFor } from '../feedback';
import { sfxCalm } from '../sound';
import { dragLanded } from '../table/drag';
import { handCount } from './logic';

export type RoSnap = Map<string, DOMRect>;

const MS = 380;
/** Klang je Eintrag, bei allen am Tisch. Kommen mehrere im Schub, klingt nur der erste aus dieser Liste */
const KLANG = [
  ['roswap', 'rojoker'],
  ['rolay', 'meld'],
  ['roadd', 'layoff'],
  ['roback', 'card'],
  ['rodrop', 'card'],
  ['rodraw', 'card'],
] as const;
const cards = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('#center .card[data-fk], #me .rohand .card[data-fk]'));
const codeOf = (el: HTMLElement): string => el.dataset.fk!.replace(/^\w+:/, '');

export function roSnap(prev: View): RoSnap {
  const m: RoSnap = new Map();
  // Unter dem ganzen Schlüssel („hand:HA“) steht sie noch einmal, daran sieht man, ob sie den Bereich wechselt
  if (prev.game === 'romme')
    for (const el of cards()) for (const k of [codeOf(el), el.dataset.fk!]) m.set(k, el.getBoundingClientRect());
  return m;
}

export function roFlights(prev: View, v: View, snap: RoSnap | null, fresh: readonly LogEntry[]): void {
  if (!prev.ro || !v.ro || prev.games !== v.games || prev.ro.r !== v.ro.r) return;
  const drawn = fresh.some((e) => e.k === 'rodraw' && e.from === 'deck');
  if (drawn) sfxCalm('draw', 600);
  else {
    const s = KLANG.find(([k]) => fresh.some((e) => e.k === k))?.[1];
    if (s) sfxCalm(s, 200);
  }
  if (!snap || reduceMotion()) return;
  // Losgelassene Karten starten dort, wo der Finger sie ließ
  const land = dragLanded();
  if (land?.key.g === 'romme') {
    const k = land.key;
    const cs = k.from === 'hand' ? k.cards : k.from === 'fig' ? [k.c] : [];
    cs.forEach((c, i) => land.rects[i] && snap.set(c, land.rects[i]));
  }
  // Wer eine Karte bewegt hat, von dessen Platz kommt sie, wenn sie vorher nirgends offen lag
  const from = new Map<string, string>();
  for (const e of fresh) {
    if (e.k === 'rolay' || e.k === 'roadd') e.c.forEach((c) => from.set(c, e.p));
    else if (e.k === 'roswap' || e.k === 'rodrop') from.set(e.c, e.p);
  }
  const deck = $opt('#center [data-k="deck"]')?.getBoundingClientRect();
  const rectOf = (pid: string): DOMRect | undefined => panelFor(pid)?.getBoundingClientRect();
  let moved = false;
  for (const el of cards()) {
    const c = codeOf(el);
    const by = from.get(c);
    const a = snap.get(c) ?? (by && by !== App.me ? rectOf(by) : el.closest('#me') ? deck : undefined);
    const b = el.getBoundingClientRect();
    if (!a || !b.width || (Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2)) continue;
    const dx = a.left + a.width / 2 - b.left - b.width / 2;
    const dy = a.top + a.height / 2 - b.top - b.height / 2;
    const s = Math.min(3, Math.max(0.3, (snap.has(c) ? a.width : b.width * 0.8) / b.width));
    moved = true;
    // Was von weiter her kommt, fliegt über allen Figuren und über der angehobenen Mitte (5), was im Feld nur rückt, nicht
    const up = snap.has(el.dataset.fk!) ? {} : { zIndex: 6 };
    el.animate(
      [
        { translate: `${dx}px ${dy}px`, scale: s, ...up },
        { translate: '0 0', scale: 1, ...up },
      ],
      {
        duration: MS,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    );
  }
  // Die Mitte liegt im DOM vor dem eigenen Platz, ihre Karten flögen sonst darunter durch
  const center = $opt('#center');
  if (moved && center) {
    center.classList.add('rofly');
    setTimeout(() => center.classList.remove('rofly'), MS);
  }
  // Was andere vom Stapel oder der Ablage nehmen, verschwindet auf ihrer Hand. Von der Ablage haben es alle gesehen, einen
  // Joker kennt flyG aber nicht, er fliegt als Rücken
  const w = deck?.width ?? 50;
  for (const e of fresh) {
    if ((e.k !== 'rodraw' && e.k !== 'rotake') || e.p === App.me) continue;
    const start = e.k === 'rodraw' && e.from === 'deck' ? deck : e.c ? snap.get(e.c) : undefined;
    const face = e.c && !isJoker(e.c) ? e.c : null;
    if (start && handCount(v, e.p) >= 0) flyG(start, rectOf(e.p), face, { pid: e.p, w, fade: true, dur: 460 });
  }
}
