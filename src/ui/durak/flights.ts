/*
 * Durak: Karten fliegen sichtbar. Neue Karten auf dem Tisch kommen vom Platz der Person (eigene von ihrer Stelle
 * in der Hand). Endet ein Angriff, fliegt alles zu den weggelegten Karten oder zu dem, der aufnimmt. Danach
 * kommen die nachgezogenen Karten vom Stapel. Vor dem Zeichnen merkt sich dkSnap, wo die alten Karten lagen.
 */
import type { Card, LogEntry, View } from '../../game/types';
import { flyG, type Rect } from '../animations';
import { App } from '../app';
import { $opt, reduceMotion } from '../dom';
import { panelFor } from '../feedback';
import { dragLanded } from '../table/drag';
import { dkCount } from '../../game/durak';
import { dkSlowFly } from '../ceremony';
import { sfxCalm } from '../sound';

export interface DkSnap {
  /** Karte und wo sie vor dem Zeichnen lag */
  cards: Map<Card, DOMRect>;
  /** Der offene Trumpf unter dem Stapel */
  trump: DOMRect | null;
}

const rectOf = (el: Element | null | undefined): DOMRect | null => (el ? el.getBoundingClientRect() : null);

/** Vor dem Zeichnen: Positionen der Karten auf dem Tisch. */
export function dkSnap(prev: View | null): DkSnap | null {
  const D = prev?.dk;
  if (!D || prev?.game !== 'durak') return null;
  const cards = new Map<Card, DOMRect>();
  D.table.forEach((p, i) => {
    const pair = $opt(`#center .dkpair[data-i="${i}"]`);
    const a = rectOf(pair?.querySelector('.dka'));
    if (a) cards.set(p.a, a);
    const d = rectOf(pair?.querySelector('.dkd'));
    if (p.d && d) cards.set(p.d, d);
  });
  return { cards, trump: rectOf($opt('#center .dktrump .card')) };
}

/** Mitte eines Platzes als kleines Rechteck, von dem eine Karte losfliegt. */
export function seatRect(pid: string | undefined, w: number): Rect | null {
  const el = panelFor(pid);
  const r = el?.getBoundingClientRect();
  if (!r) return null;
  return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 3 - w * 0.7, width: w, height: w * 1.4 };
}

export const cardW = (): number => $opt<HTMLElement>('#center .dkpair .card, #center .deck .card')?.offsetWidth ?? 60;

/** Nach dem Zeichnen: Flüge zwischen alter und neuer Ansicht. */
export function dkFlights(prev: View, v: View, snap: DkSnap | null, fresh: LogEntry[]): void {
  const P = prev.dk;
  const D = v.dk;
  if (!P || !D || !snap || prev.games !== v.games) return;
  const end = fresh.find((e) => e.k === 'dkbito' || e.k === 'dkpickup');
  // Stempel, Richtungschip, Packen und offener Trumpf laden nach, damit das Einstiegsstück klein bleibt
  KINO ??= import('./kino');
  KINO.then(
    (m) => m.dkKino(prev, v, snap, fresh),
    () => (KINO = null),
  );
  // Nachziehen klingt einmal, wenn die Karten vom Stapel losfliegen, auch ohne Bewegung
  if (num(D.deck) < num(P.deck)) setTimeout(() => sfxCalm('draw', 600), 520);
  if (reduceMotion()) return;
  const w = cardW();
  const mine = App.playRects && Date.now() - App.playRects.t < 6000 ? App.playRects : null;
  // Nach einem Abwurf gleiten die eigenen Karten von der Abwurfstelle ohne Bogen an ihren Platz
  const glide = !!mine && dragLanded()?.rects === mine.rects;
  let own = 0;
  // Neue Karten auf dem Tisch
  D.table.forEach((p, i) => {
    const pair = $opt(`#center .dkpair[data-i="${i}"]`);
    const fly = (c: Card, by: string, sel: string) => {
      if (snap.cards.has(c)) return;
      const to = pair?.querySelector<HTMLElement>(sel);
      if (!to) return;
      const r = by === App.me ? mine?.rects[own] : undefined;
      if (r) own++;
      const def = sel === '.dkd';
      flyG(r ?? seatRect(by, w), to.getBoundingClientRect(), c, {
        pid: by,
        ...(r && glide ? { from: r } : {}),
        w: to.offsetWidth,
        hideEl: to,
        dur: 420,
        spin: by === App.me ? -6 : 8,
        // Die Abwehr landet schon gedreht wie auf dem Tisch (durak.css) und mit kleinem Aufprall
        ...(def ? { rot: '9deg' } : {}),
      });
      if (def) to.animate([{ scale: 1.08 }, { scale: 1 }], { duration: 120, delay: 420 });
    };
    fly(p.a, p.by, '.dka');
    if (p.d) fly(p.d, D.def, '.dkd');
  });
  if (mine && own) App.playRects = null;
  // Schummeln: Ertappte Karten gehen zurück, dahin fliegen sie auch, wenn der Angriff damit endet
  const home = new Map<Card, string>();
  fresh.forEach((e) => {
    if (e.k !== 'dkcatch' || !e.ok) return;
    home.set(e.c, e.to);
    if (e.back) home.set(e.back, P.def);
  });
  home.forEach((id, c) => {
    const r = snap.cards.get(c);
    const to = id === App.me ? rectOf($opt('#me .dkhand') ?? panelFor(id)) : seatRect(id, w);
    if (r) flyG(r, to, c, { pid: id, w: r.width, fade: true, dur: 480, spin: -10 });
  });
  // Angriff vorbei: alles weg oder zu dem, der aufnimmt. Ab sechs Karten fliegt das Aufnehmen als ein Packen
  if (end && !D.table.length) {
    const pack = end.k === 'dkpickup' && num(end.cnt) >= 6;
    const gap = pack ? 6 : 40;
    // Partieende mit Durak: alles in Zeitlupe (Zeiten in ceremony-plan.ts dkSlowMs)
    const slow = dkSlowFly(v, fresh);
    const target =
      end.k === 'dkbito'
        ? rectOf($opt('#center .dkbito'))
        : rectOf(end.p === App.me ? ($opt('#me .dkhand') ?? panelFor(App.me)) : panelFor(end.p));
    let k = 0;
    snap.cards.forEach((r, c) => {
      if (home.has(c)) return;
      flyG(r, target, c, {
        ...slow?.(k === 0),
        pid: end.k === 'dkpickup' ? end.p : undefined,
        w: r.width,
        fade: true,
        dur: 520,
        delay: 80 + k++ * gap,
        spin: end.k === 'dkbito' ? 14 : -10,
      });
    });
    // Karten, die im selben Schub gelegt wurden, lagen nie sichtbar auf dem Tisch: Sie fliegen vom Platz mit
    fresh.forEach((e) => {
      const late = e.k === 'dkdefend' ? [e.d] : e.k === 'dkattack' || e.k === 'dktransfer' ? e.cards : [];
      late.forEach((c) => {
        if (snap.cards.has(c)) return;
        const from = e.p === App.me && mine?.rects[own] ? mine.rects[own++] : seatRect(e.p, w);
        flyG(from, target, c, { ...slow?.(k === 0), pid: e.p, w, fade: true, dur: 520, delay: 80 + k++ * gap });
      });
    });
  }
  // Nachziehen: Kartenrücken vom Stapel zu allen, die mehr Karten haben als vorher
  if (num(D.deck) < num(P.deck)) {
    const deck = rectOf($opt('#center .dkdeck'));
    let d = 0;
    v.players.forEach((p) => {
      if (p.id === App.me) return;
      const gain = dkCount(v, p.id) - dkCount(prev, p.id);
      const took = end?.k === 'dkpickup' && end.p === p.id;
      if (gain <= 0 || took) return;
      for (let i = 0; i < Math.min(gain, 3); i++)
        flyG(deck, seatRect(p.id, w), null, { pid: p.id, w, fade: true, dur: 480, delay: 520 + d++ * 70 });
    });
    // Eigene neue Karten: von hinten aufdecken
    const before = new Set(Array.isArray(P.P[App.me]) ? (P.P[App.me] as Card[]) : []);
    const hand = D.P[App.me];
    if (Array.isArray(hand)) {
      const els = Array.from(document.querySelectorAll<HTMLElement>('#me .dkhand .card'));
      hand.forEach((c, i) => {
        if (before.has(c) || snap.cards.has(c) || !els[i]) return;
        const open = c === D.trump && num(D.deck) === 0;
        flyG(open ? (snap.trump ?? deck) : deck, els[i].getBoundingClientRect(), c, {
          w: els[i].offsetWidth,
          hideEl: els[i],
          flip: !open,
          dur: 560,
          delay: 560 + d++ * 80,
        });
      });
    }
  }
}

const num = (x: unknown): number => (typeof x === 'number' ? x : 0);

let KINO: Promise<typeof import('./kino')> | null = null;
